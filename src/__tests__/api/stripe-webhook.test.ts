import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/stripe/webhook/route';
import {
  mockWebhooksConstructEvent,
  mockWhereGet,
  mockCollectionAdd,
  mockResendEmailsSend,
} from '../../../vitest.setup';

function createWebhookRequest(rawBody: string, signature?: string): NextRequest {
  const headers = new Headers();
  if (signature) {
    headers.set('stripe-signature', signature);
  }
  return {
    headers,
    text: async () => rawBody,
  } as unknown as NextRequest;
}

describe('POST /api/stripe/webhook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 400 if Stripe signature verification fails', async () => {
    mockWebhooksConstructEvent.mockImplementationOnce(() => {
      throw new Error('Invalid signature');
    });

    const req = createWebhookRequest('{"id":"evt_1"}', 'bad_sig');
    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe('Invalid webhook signature');
  });

  it('returns 200 and skips processing for unhandled event types', async () => {
    mockWebhooksConstructEvent.mockReturnValueOnce({
      id: 'evt_unhandled',
      type: 'charge.refunded',
      data: { object: {} },
    });

    const req = createWebhookRequest('{}', 'valid_sig');
    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toEqual({ received: true });
    expect(mockCollectionAdd).not.toHaveBeenCalled();
  });

  it('skips creating a duplicate order if stripePaymentIntentId already exists (idempotency check)', async () => {
    mockWebhooksConstructEvent.mockReturnValueOnce({
      id: 'evt_dup',
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_existing',
          amount: 10000,
          metadata: {},
        },
      },
    });
    mockWhereGet.mockResolvedValueOnce({ empty: false });

    const req = createWebhookRequest('{}', 'valid_sig');
    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toEqual({ received: true });
    expect(mockCollectionAdd).not.toHaveBeenCalled();
  });

  it('correctly parses metadata and writes order to Firestore on success', async () => {
    const items = [{ productId: 'p1', name: 'Whey', price: 1500, quantity: 2 }];
    const shippingAddress = {
      name: 'Harsh',
      phone: '9999999999',
      line1: '123 Main St',
      city: 'Delhi',
      state: 'DL',
      pincode: '110001',
    };

    mockWebhooksConstructEvent.mockReturnValueOnce({
      id: 'evt_ok',
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_new_123',
          amount: 300000,
          metadata: {
            userId: 'user-1',
            userEmail: 'harsh@example.com',
            userName: 'Harsh',
            shippingAddress: JSON.stringify(shippingAddress),
            items: JSON.stringify(items),
          },
        },
      },
    });
    mockWhereGet.mockResolvedValueOnce({ empty: true });
    mockCollectionAdd.mockResolvedValueOnce({ id: 'order-abc' });
    mockResendEmailsSend.mockResolvedValueOnce({ id: 'email-1' });

    const req = createWebhookRequest('{}', 'valid_sig');
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(mockCollectionAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        userEmail: 'harsh@example.com',
        total: 3000,
        stripePaymentIntentId: 'pi_new_123',
        status: 'confirmed',
        shippingAddress,
        items,
      })
    );
  });

  it('sends confirmation email via Resend on success', async () => {
    mockWebhooksConstructEvent.mockReturnValueOnce({
      id: 'evt_email',
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_email_123',
          amount: 50000,
          metadata: {
            userId: 'user-1',
            userEmail: 'buyer@example.com',
            userName: 'Buyer',
            shippingAddress: JSON.stringify({ name: 'Buyer', line1: 'Street 1' }),
            items: JSON.stringify([{ name: 'Creatine', price: 500, quantity: 1 }]),
          },
        },
      },
    });
    mockWhereGet.mockResolvedValueOnce({ empty: true });
    mockCollectionAdd.mockResolvedValueOnce({ id: 'order-email-1' });
    mockResendEmailsSend.mockResolvedValueOnce({ id: 'email-ok' });

    const req = createWebhookRequest('{}', 'valid_sig');
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(mockResendEmailsSend).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'buyer@example.com',
        subject: 'Order Confirmed — #order-email-1',
      })
    );
  });

  it('BUG TEST: truncated 500-char metadata.items causes JSON.parse SyntaxError', async () => {
    const largeCart = Array.from({ length: 15 }, (_, i) => ({
      productId: `prod-${i}`,
      name: `Supplement Product ${i}`,
      price: 1000,
      quantity: 1,
    }));
    const truncatedItems = JSON.stringify(largeCart).slice(0, 500);

    mockWebhooksConstructEvent.mockReturnValueOnce({
      id: 'evt_truncated',
      type: 'payment_intent.succeeded',
      data: {
        object: {
          id: 'pi_truncated',
          amount: 1500000,
          metadata: {
            userId: 'user-1',
            userEmail: 'buyer@example.com',
            items: truncatedItems,
          },
        },
      },
    });
    mockWhereGet.mockResolvedValueOnce({ empty: true });

    const req = createWebhookRequest('{}', 'valid_sig');
    const res = await POST(req);
    const data = await res.json();

    // Route catches the SyntaxError and returns 200 with error message so Stripe stops retrying
    expect(res.status).toBe(200);
    expect(data.error).toBe('Handler failed — check logs');
    expect(mockCollectionAdd).not.toHaveBeenCalled();
  });
});
