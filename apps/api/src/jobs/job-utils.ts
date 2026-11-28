/** Códigos de Meta que indican presión de tasa/throughput, no error permanente. */
export const RETRYABLE_META_CODES = new Set([130429, 131057]);

export function isRetryableProviderError(error: unknown): boolean {
  const candidate = error as { statusCode?: number; details?: unknown } | null;
  const code = Number((candidate?.details as { code?: number | string } | undefined)?.code ?? 0);
  return candidate?.statusCode === 429 || RETRYABLE_META_CODES.has(code);
}

/** Marca legible que permite recuperar el destinatario fallido en el siguiente intento. */
export function retryMarker(code: number, message: string): string {
  return `RETRYABLE:${code}: ${message}`;
}

export function readRetryMarker(value: string | null | undefined): number | null {
  const match = /^RETRYABLE:(\d+):/.exec(value ?? '');
  return match ? Number(match[1]) : null;
}

/** Backoff exponencial acotado: 1 min, 2 min, 4 min... hasta 60 min. */
export function computeBackoffMs(attempts: number, baseMs = 60_000, maxMs = 3_600_000): number {
  const exponent = Math.max(0, Math.min(Math.floor(attempts), 6));
  return Math.min(maxMs, baseMs * 2 ** exponent);
}
