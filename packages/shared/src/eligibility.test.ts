import { describe, expect, it } from 'vitest';
import { evaluateEligibility, clampRateLimit, tierToDailyCap } from './eligibility';
import type { ContactForEligibility } from './eligibility';

const base: ContactForEligibility = {
  id: '11111111-1111-4111-8111-111111111111',
  consentStatus: 'opted_in',
  archived: false,
  classification: 'hot',
  tagNames: ['interesado'],
  productInterest: 'reloj',
  campaignOrigin: null,
  lastInteractionAt: new Date().toISOString(),
  hasPurchase: false,
  excluded: false,
};

describe('evaluateEligibility', () => {
  it('permite un contacto con consentimiento y clasificación coincidente', () => {
    const result = evaluateEligibility(base, { classifications: ['hot'], consentRequired: true });
    expect(result.eligible).toBe(true);
    expect(result.reasons).toEqual([]);
  });

  it('rechaza bajas, archivados y ausencia de consentimiento', () => {
    const result = evaluateEligibility(
      { ...base, consentStatus: 'opted_out', archived: true, excluded: true },
      {},
    );
    expect(result.eligible).toBe(false);
    expect(result.reasons).toContain('Sin consentimiento vigente');
    expect(result.reasons).toContain('Contacto archivado');
    expect(result.reasons).toContain('Contacto en lista de exclusión');
  });

  it('respeta inactividad y compra verificada', () => {
    const old = new Date(Date.now() - 10 * 86_400_000).toISOString();
    const result = evaluateEligibility(
      { ...base, lastInteractionAt: old, hasPurchase: false },
      { inactiveDays: 15 },
    );
    expect(result.eligible).toBe(false);
    expect(result.reasons).toContain('Interacción reciente');

    const buyers = evaluateEligibility({ ...base, hasPurchase: true }, { hasPurchased: false });
    expect(buyers.eligible).toBe(false);
  });
});

describe('límites oficiales', () => {
  it('normaliza el ritmo de envío sin superar el máximo', () => {
    expect(clampRateLimit(undefined)).toBe(60);
    expect(clampRateLimit(0)).toBe(1);
    expect(clampRateLimit(999999)).toBe(4800);
  });

  it('traduce los tiers de Meta a topes diarios', () => {
    expect(tierToDailyCap('TIER_250')).toBe(250);
    expect(tierToDailyCap('TIER_100K')).toBe(100_000);
    expect(tierToDailyCap('TIER_UNLIMITED')).toBeNull();
  });
});
