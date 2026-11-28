import { describe, expect, it } from 'vitest';
import { consumeRateLimit } from './rate-limit';

describe('consumeRateLimit', () => {
  it('permite intentos hasta el límite y bloquea el siguiente', () => {
    const store = new Map<string, number[]>();

    for (let now = 1000; now <= 1002; now++) {
      expect(consumeRateLimit(store, '192.168.1.1', 3, 60_000, now).allowed).toBe(true);
    }

    const blocked = consumeRateLimit(store, '192.168.1.1', 3, 60_000, 1004);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('libera el contador cuando expira la ventana', () => {
    const store = new Map<string, number[]>();
    expect(consumeRateLimit(store, 'ip', 2, 1000, 1000).allowed).toBe(true);
    expect(consumeRateLimit(store, 'ip', 2, 1000, 1001).allowed).toBe(true);
    expect(consumeRateLimit(store, 'ip', 2, 1000, 1002).allowed).toBe(false);
    expect(consumeRateLimit(store, 'ip', 2, 1000, 2100).allowed).toBe(true);
  });

  it('mantiene contadores independientes por clave', () => {
    const store = new Map<string, number[]>();
    expect(consumeRateLimit(store, 'ip-a', 1, 60_000, 1000).allowed).toBe(true);
    expect(consumeRateLimit(store, 'ip-b', 1, 60_000, 1000).allowed).toBe(true);
    expect(consumeRateLimit(store, 'ip-a', 1, 60_000, 1001).allowed).toBe(false);
  });
});
