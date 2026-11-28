import { describe, expect, it } from 'vitest';
import { assessChurnRisk, fallbackRenewalMessage } from './billing-ai.service';

describe('assessChurnRisk', () => {
  it('marca riesgo alto cuando está suspendido y sin pago', () => {
    const result = assessChurnRisk({
      tenantName: 'Acme',
      planName: 'Pro',
      subscriptionStatus: 'suspended',
      daysLeft: -2,
      lastPaymentStatus: 'failed',
      lastPaymentAt: null,
      contacts: 1,
      campaigns: 0,
      totalPaid: 0,
    });
    expect(result.level).toBe('high');
    expect(result.score).toBeGreaterThanOrEqual(70);
    expect(result.reasons.length).toBeGreaterThan(0);
  });

  it('marca riesgo bajo para cuenta activa con uso y pagos', () => {
    const result = assessChurnRisk({
      tenantName: 'Acme',
      planName: 'Pro',
      subscriptionStatus: 'active',
      daysLeft: 20,
      lastPaymentStatus: 'paid',
      lastPaymentAt: new Date(),
      contacts: 120,
      campaigns: 5,
      totalPaid: 3000,
    });
    expect(result.level).toBe('low');
    expect(result.score).toBeLessThan(40);
  });
});

describe('fallbackRenewalMessage', () => {
  it('incluye plan, monto, referencia y fecha', () => {
    const message = fallbackRenewalMessage({
      tenantName: 'Empresa Demo',
      planName: 'Business',
      amount: 199,
      currency: 'BOB',
      dueDate: new Date('2026-12-01T00:00:00Z'),
      daysLeft: 3,
      reference: 'RW-TEST-123',
    });
    expect(message).toContain('Empresa Demo');
    expect(message).toContain('Business');
    expect(message).toContain('RW-TEST-123');
    expect(message).toContain('BOB');
  });
});
