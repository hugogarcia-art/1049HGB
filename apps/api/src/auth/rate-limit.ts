import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Limite fijo en memoria para endpoints sensibles (login/registro).
 * No evade ninguna restricción de Meta: protege la propia API contra fuerza bruta.
 * En despliegues multi-réplica se sustituye el Map por Redis conservando esta firma.
 */
export function consumeRateLimit(
  store: Map<string, number[]>,
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): RateLimitResult {
  const cutoff = now - windowMs;
  const hits = (store.get(key) ?? []).filter((timestamp) => timestamp > cutoff);

  if (hits.length >= limit) {
    store.set(key, hits);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000)),
    };
  }

  hits.push(now);
  store.set(key, hits);
  return { allowed: true, remaining: Math.max(0, limit - hits.length), retryAfterSeconds: 0 };
}

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly hits = new Map<string, number[]>();
  private readonly limit = Math.max(1, Number(process.env.AUTH_RATE_LIMIT ?? 10));
  private readonly windowMs = Math.max(1000, Number(process.env.AUTH_RATE_WINDOW_MS ?? 60_000));

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const key = request.ip ?? request.socket?.remoteAddress ?? 'unknown';
    const result = consumeRateLimit(this.hits, key, this.limit, this.windowMs);

    if (!result.allowed) {
      throw new HttpException(
        `Demasiados intentos. Intenta de nuevo en ${result.retryAfterSeconds} segundos.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
