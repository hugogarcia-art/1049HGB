import { describe, expect, it } from 'vitest';
import { oauthEmailVerificationSchema } from './schemas';

describe('oauthEmailVerificationSchema', () => {
  it('accepts a six-digit code and a challenge UUID', () => {
    expect(oauthEmailVerificationSchema.safeParse({
      challengeId: '4b9d930b-21a4-4bd0-9e03-9ebbb752c1d9',
      code: '042781',
    }).success).toBe(true);
  });

  it('rejects codes with a non-six-digit format', () => {
    expect(oauthEmailVerificationSchema.safeParse({
      challengeId: '4b9d930b-21a4-4bd0-9e03-9ebbb752c1d9',
      code: '42781',
    }).success).toBe(false);
  });
});
