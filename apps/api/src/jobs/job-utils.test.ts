import { describe, expect, it } from 'vitest';
import { computeBackoffMs, isRetryableProviderError, readRetryMarker, retryMarker } from './job-utils';

describe('job-utils', () => {
  it('detecta los códigos reintentables de Meta y HTTP 429', () => {
    expect(isRetryableProviderError({ statusCode: 400, details: { code: 130429 } })).toBe(true);
    expect(isRetryableProviderError({ statusCode: 400, details: { code: 131057 } })).toBe(true);
    expect(isRetryableProviderError({ statusCode: 429 })).toBe(true);
    expect(isRetryableProviderError({ statusCode: 400, details: { code: 131000 } })).toBe(false);
    expect(isRetryableProviderError(new Error('sin código'))).toBe(false);
  });

  it('round-trip de la marca de reintento', () => {
    const marker = retryMarker(130429, 'Rate limit');
    expect(marker).toContain('Rate limit');
    expect(readRetryMarker(marker)).toBe(130429);
    expect(readRetryMarker('Error permanente')).toBeNull();
    expect(readRetryMarker(null)).toBeNull();
  });

  it('calcula backoff exponencial acotado', () => {
    expect(computeBackoffMs(0)).toBe(60_000);
    expect(computeBackoffMs(1)).toBe(120_000);
    expect(computeBackoffMs(2)).toBe(240_000);
    expect(computeBackoffMs(20)).toBe(3_600_000);
  });
});
