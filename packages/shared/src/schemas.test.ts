import { describe, expect, it } from 'vitest';
import {
  contactCreateSchema,
  contactUpdateSchema,
  financialSettingsSchema,
  financialTransactionSchema,
  oauthEmailVerificationSchema,
} from './schemas';

describe('oauthEmailVerificationSchema', () => {
  it('accepts a six-digit code and a challenge UUID', () => {
    expect(oauthEmailVerificationSchema.safeParse({
      challengeId: '4b9d930b-21a4-4bd0-9e03-9ebbb752c1d9',
      code: '042781',
    }).success).toBe(true);
  });

  describe('contact profile fields', () => {
    const baseContact = { phoneE164: '+59171234567' };

    it('accepts optional city and self-reported gender', () => {
      expect(contactCreateSchema.safeParse({
        ...baseContact,
        city: 'Cochabamba',
        gender: 'female',
      }).success).toBe(true);
    });

    it('rejects unsupported gender values', () => {
      expect(contactCreateSchema.safeParse({ ...baseContact, gender: 'guessed' }).success).toBe(false);
    });

    it('allows clearing optional profile values', () => {
      expect(contactUpdateSchema.safeParse({ city: null, gender: null, name: null }).success).toBe(true);
    });
  });

  describe('financial tracking schemas', () => {
    it('accepts a paid sale payment and defaults its currency to BOB', () => {
      const result = financialTransactionSchema.safeParse({
        type: 'income',
        category: 'sale_payment',
        amount: 125,
      });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.currency).toBe('BOB');
    });

    it('rejects income entered as an expense category', () => {
      expect(financialTransactionSchema.safeParse({
        type: 'income',
        category: 'shipping',
        amount: 25,
      }).success).toBe(false);
    });

    it('accepts an opening balance with its baseline date', () => {
      expect(financialSettingsSchema.safeParse({
        openingCapital: 500,
        asOf: '2026-12-03T04:00:00.000Z',
      }).success).toBe(true);
    });
  });

  it('rejects codes with a non-six-digit format', () => {
    expect(oauthEmailVerificationSchema.safeParse({
      challengeId: '4b9d930b-21a4-4bd0-9e03-9ebbb752c1d9',
      code: '42781',
    }).success).toBe(false);
  });
});
