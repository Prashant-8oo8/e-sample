import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/stripe/create-payment-intent/route';
import { adminAuth } from '@/lib/firebase-admin';
import { mockDocGet, mockPaymentIntentsCreate } from '../../../vitest.setup';

function createMockRequest(body: unknown, authHeader?: string): NextRequest {
  const headers = new Headers();
  if (authHeader) {
    headers.set('Authorization', authHeader);
  }
  return {
    headers,
    json: async () => body,
  } as unknown as NextRequest;
}

describe('POST /api/stripe/create-payment-intent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 if no Authorization header is present', async () => {
    const req = createMockRequest({ userId: 'user-1', items: [] });
    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(401);
    expect(data.error).toBe('Unauthorized');
  });

  it('returns 403 if authUserId !== userId in the request body', async () => {
    vi.mocked(adminAuth.verifyIdToken).mockResolvedValueOnce({ uid: 'user-1' } as never);

    const req = createMockRequest(
      {
        userId: 'user-2',
        userEmail: 'u2@example.com',
        shippingAddress: { line1: '123 St' },
        items: [{ productId: 'p1', quantity: 1 }],
      },
      'Bearer valid-token'
    );

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.error).toBe('Unauthorized access');
  });

  it('returns 400 if cart items array is empty or missing', async () => {
    vi.mocked(adminAuth.verifyIdToken).mockResolvedValueOnce({ uid: 'user-1' } as never);

    const req = createMockRequest(
      {
        userId: 'user-1',
        userEmail: 'u1@example.com',
        shippingAddress: { line1: '123 St' },
        items: [],
      },
      'Bearer valid-token'
    );

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe('Missing or invalid required fields');
  });

  it('correctly recalculates total from Firestore prices (ignores client price)', async () => {
    vi.mocked(adminAuth.verifyIdToken).mockResolvedValueOnce({ uid: 'user-1' } as never);
    mockDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ price: 1500 }),
    });
    mockPaymentIntentsCreate.mockResolvedValueOnce({ client_secret: 'pi_secret_123' });

    const req = createMockRequest(
      {
        amount: 1, // tampered client amount
        userId: 'user-1',
        userEmail: 'u1@example.com',
        shippingAddress: { line1: '123 St' },
        items: [{ productId: 'p1', name: 'Protein', price: 1, quantity: 2 }],
      },
      'Bearer valid-token'
    );

    await POST(req);

    expect(mockPaymentIntentsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 300000, // 1500 * 2 * 100 paise
        currency: 'inr',
      })
    );
  });

  it('correctly converts INR total to paise (Math.round(total * 100))', async () => {
    vi.mocked(adminAuth.verifyIdToken).mockResolvedValueOnce({ uid: 'user-1' } as never);
    mockDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ price: 199.99 }),
    });
    mockPaymentIntentsCreate.mockResolvedValueOnce({ client_secret: 'pi_secret_456' });

    const req = createMockRequest(
      {
        userId: 'user-1',
        userEmail: 'u1@example.com',
        shippingAddress: { line1: '123 St' },
        items: [{ productId: 'p1', quantity: 1 }],
      },
      'Bearer valid-token'
    );

    await POST(req);

    expect(mockPaymentIntentsCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 19999,
      })
    );
  });

  it('returns 200 with clientSecret on success', async () => {
    vi.mocked(adminAuth.verifyIdToken).mockResolvedValueOnce({ uid: 'user-1' } as never);
    mockDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ price: 500 }),
    });
    mockPaymentIntentsCreate.mockResolvedValueOnce({ client_secret: 'pi_secret_ok' });

    const req = createMockRequest(
      {
        userId: 'user-1',
        userEmail: 'u1@example.com',
        userName: 'Harsh',
        shippingAddress: { line1: '123 St' },
        items: [{ productId: 'p1', quantity: 1 }],
      },
      'Bearer valid-token'
    );

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data).toEqual({ clientSecret: 'pi_secret_ok' });
  });
});
