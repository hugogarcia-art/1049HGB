import { describe, expect, it } from 'vitest';
import { addDays, daysUntil, decimalString, hmacSha256Hex, resolveCharge, safeEqualHex, shortReference } from './billing.utils';

describe('billing utils', () => {
  it('calcula días hasta vencimiento', () => {
    const from = new Date('2026-01-01T00:00:00Z');
    expect(daysUntil(new Date('2026-01-04T00:00:00Z'), from)).toBe(3);
    expect(daysUntil(null, from)).toBeNull();
  });

  it('agrega días conservando hora', () => {
    const date = new Date('2026-01-01T10:00:00Z');
    expect(addDays(date, 30).toISOString()).toBe('2026-01-31T10:00:00.000Z');
  });

  it('resuelve conversión solo con tasa explícita', () => {
    expect(resolveCharge(100, 'BOB', 'BOB', 0)).toEqual({ amount: 100, currency: 'BOB', rate: 1 });
    expect(resolveCharge(100, 'BOB', 'USD', 0.145)).toEqual({ amount: 14.5, currency: 'USD', rate: 0.145 });
    expect(() => resolveCharge(100, 'BOB', 'USD', 0)).toThrow(/tasa de cambio/i);
  });

  it('formatea montos y referencias', () => {
    expect(decimalString(10)).toBe('10.00');
    expect(shortReference('RW-ABC/123!?', 8)).toBe('RW-ABC12');
  });

  it('compara HMAC de forma segura', () => {
    const sig = hmacSha256Hex('secret', 'payload');
    expect(safeEqualHex(sig, sig)).toBe(true);
    expect(safeEqualHex(sig, 'deadbeef')).toBe(false);
  });
});
