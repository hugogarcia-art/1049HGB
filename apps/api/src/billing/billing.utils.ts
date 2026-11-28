import { createHmac, timingSafeEqual } from 'node:crypto';
import type { HeaderMap } from './billing.types';

export function headerValue(headers: HeaderMap, name: string): string {
  const direct = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(direct)) return direct[0] ?? '';
  return direct ?? '';
}

export function hmacSha256Hex(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
}

export function safeEqualHex(expected: string, received: string): boolean {
  const left = Buffer.from(expected.toLowerCase(), 'utf8');
  const right = Buffer.from(received.toLowerCase(), 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function parseJson<T = Record<string, any>>(raw: string): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error('El cuerpo del webhook no es JSON válido');
  }
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

export function daysUntil(date: Date | null | undefined, from = new Date()): number | null {
  if (!date) return null;
  return Math.ceil((date.getTime() - from.getTime()) / (24 * 60 * 60 * 1000));
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function decimalString(value: number): string {
  return roundMoney(value).toFixed(2);
}

export function shortReference(value: string, max = 32): string {
  return value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, max);
}

/**
 * Convierte el monto del plan a la moneda que acepta la pasarela.
 * Si la moneda es la misma, la tasa es 1. Si difiere, la tasa debe venir
 * configurada explícitamente para no inventar tipos de cambio.
 */
export function resolveCharge(amount: number, sourceCurrency: string, targetCurrency: string, rate: number): { amount: number; currency: string; rate: number } {
  const source = (sourceCurrency || 'BOB').toUpperCase();
  const target = (targetCurrency || source).toUpperCase();
  if (source === target) return { amount: roundMoney(amount), currency: target, rate: 1 };
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error(`Falta la tasa de cambio ${source}->${target}. Configura la variable correspondiente.`);
  }
  return { amount: roundMoney(amount * rate), currency: target, rate };
}

export function readRate(name: string): number {
  const value = Number(process.env[name] ?? '0');
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function appPublicUrl(): string {
  return (process.env.APP_PUBLIC_URL ?? process.env.WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
}
