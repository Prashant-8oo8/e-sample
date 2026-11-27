import '@testing-library/jest-dom';
import { vi } from 'vitest';

// Environment variables
process.env.STRIPE_SECRET_KEY = 'sk_test_mock';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_mock';
process.env.IMAGEKIT_PUBLIC_KEY = 'public_mock';
process.env.IMAGEKIT_PRIVATE_KEY = 'private_mock';
process.env.IMAGEKIT_URL_ENDPOINT = 'https://ik.imagekit.io/mock';
process.env.RESEND_API_KEY = 're_mock';
process.env.RESEND_FROM_EMAIL = 'test@example.com';
process.env.ADMIN_EMAIL_1 = 'admin1@example.com';
process.env.ADMIN_EMAIL_2 = 'admin2@example.com';
process.env.NEXT_PUBLIC_ADMIN_EMAIL_1 = 'admin1@example.com';
process.env.NEXT_PUBLIC_ADMIN_EMAIL_2 = 'admin2@example.com';

// Mock @/lib/firebase-admin
export const mockDocGet = vi.fn();
export const mockDocSet = vi.fn();
export const mockDocUpdate = vi.fn();
export const mockCollectionAdd = vi.fn();
export const mockCollectionGet = vi.fn();
export const mockWhereGet = vi.fn();
export const mockOrderByGet = vi.fn();

const mockWhereChain = {
  where: vi.fn(() => mockWhereChain),
  orderBy: vi.fn(() => ({ get: mockOrderByGet })),
  get: mockWhereGet,
};

export const mockCollection = vi.fn(() => ({
  doc: vi.fn(() => ({
    get: mockDocGet,
    set: mockDocSet,
    update: mockDocUpdate,
  })),
  where: vi.fn(() => mockWhereChain),
  add: mockCollectionAdd,
  get: mockCollectionGet,
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminAuth: {
    verifyIdToken: vi.fn(),
  },
  adminDb: {
    collection: mockCollection,
  },
}));

// Mock @/lib/firebase
vi.mock('@/lib/firebase', () => ({
  auth: {},
  db: {},
}));

// Mock stripe
export const mockPaymentIntentsCreate = vi.fn();
export const mockWebhooksConstructEvent = vi.fn();

vi.mock('stripe', () => {
  return {
    default: vi.fn().mockImplementation(function () {
      return {
        paymentIntents: {
          create: mockPaymentIntentsCreate,
        },
        webhooks: {
          constructEvent: mockWebhooksConstructEvent,
        },
      };
    }),
  };
});

// Mock imagekit
export const mockImageKitUpload = vi.fn();
export const mockImageKitDeleteFile = vi.fn();

vi.mock('imagekit', () => {
  return {
    default: vi.fn().mockImplementation(function () {
      return {
        upload: mockImageKitUpload,
        deleteFile: mockImageKitDeleteFile,
      };
    }),
  };
});

// Mock resend
export const mockResendEmailsSend = vi.fn();

vi.mock('resend', () => {
  return {
    Resend: vi.fn().mockImplementation(function () {
      return {
        emails: {
          send: mockResendEmailsSend,
        },
      };
    }),
  };
});

// Mock next/server
vi.mock('next/server', () => ({
  NextResponse: {
    json: vi.fn((body: unknown, init?: ResponseInit) => ({
      status: init?.status ?? 200,
      json: async () => body,
    })),
    next: vi.fn(() => ({ status: 200 })),
  },
}));
