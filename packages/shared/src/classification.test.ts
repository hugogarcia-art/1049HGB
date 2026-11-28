import { describe, expect, it } from 'vitest';
import { classifyContact, detectProductInterest } from './classification';

const now = new Date('2026-01-30T12:00:00Z');

const input = {
  lastInteractionAt: '2026-01-30T11:00:00Z',
  purchaseVerified: false,
  purchaseCount: 0,
  totalSpent: 0,
  previousClassification: null,
  now,
} as const;

describe('classifyContact', () => {
  it('clasifica como caliente una consulta comercial clara', () => {
    const result = classifyContact({ ...input, messages: ['¿Cuánto cuesta y hay stock?'] });
    expect(result.classification).toBe('hot');
    expect(result.interestLevel).toBeGreaterThan(30);
  });

  it('nunca convierte una frase de compra en venta sin evidencia verificable', () => {
    const result = classifyContact({ ...input, messages: ['Ya pagué, ¿cuándo llega?'] });
    expect(['hot', 'interested']).toContain(result.classification);
    expect(result.reason).toContain('pendiente de verificación');
  });

  it('solo marca comprador con compra verificada', () => {
    const result = classifyContact({
      ...input,
      messages: ['Gracias'],
      purchaseVerified: true,
      purchaseCount: 1,
      totalSpent: 150.5,
    });
    expect(result.classification).toBe('buyer');

    const vip = classifyContact({
      ...input,
      messages: [],
      purchaseVerified: true,
      purchaseCount: 6,
      totalSpent: 1200,
    });
    expect(vip.classification).toBe('vip');
  });

  it('marca frío el contacto inactivo sin conversión', () => {
    const result = classifyContact({
      ...input,
      messages: [],
      lastInteractionAt: '2025-11-01T12:00:00Z',
    });
    expect(result.classification).toBe('cold');
  });
});

describe('detectProductInterest', () => {
  it('encuentra el producto por nombre normalizado', () => {
    expect(detectProductInterest('Me interesa el Reloj Crono', ['Reloj Crono', 'Pulsera'])).toBe('Reloj Crono');
    expect(detectProductInterest('Hola', ['Reloj Crono'])).toBeNull();
  });
});
