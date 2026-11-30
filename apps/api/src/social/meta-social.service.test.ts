import { afterEach, describe, expect, it } from 'vitest';
import { MetaSocialService } from './meta-social.service';

const META_ENV_KEYS = [
  'META_ADS_ACCESS_TOKEN',
  'META_SYSTEM_USER_TOKEN',
  'META_AD_ACCOUNT_ID',
  'META_PAGE_ID',
] as const;

const originalEnv = Object.fromEntries(META_ENV_KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of META_ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('MetaSocialService.missingPublishConfig', () => {
  it('accepts token, page and ad account saved by Facebook OAuth', () => {
    for (const key of META_ENV_KEYS) delete process.env[key];

    const service = new MetaSocialService();

    expect(service.missingPublishConfig({
      accessTokenEncrypted: 'encrypted-user-token',
      selectedPageId: 'page-123',
      selectedAdAccountId: '123456',
    })).toEqual([]);
  });

  it('reports the environment requirements when no connection exists', () => {
    for (const key of META_ENV_KEYS) delete process.env[key];

    const service = new MetaSocialService();

    expect(service.missingPublishConfig()).toEqual([
      'META_ADS_ACCESS_TOKEN o META_SYSTEM_USER_TOKEN',
      'META_AD_ACCOUNT_ID',
      'META_PAGE_ID',
    ]);
  });

  it('falls back to the system user token when the ads token is blank', () => {
    process.env.META_ADS_ACCESS_TOKEN = '';
    process.env.META_SYSTEM_USER_TOKEN = 'system-user-token';
    process.env.META_AD_ACCOUNT_ID = '123456';
    process.env.META_PAGE_ID = 'page-123';

    const service = new MetaSocialService();

    expect(service.missingPublishConfig()).toEqual([]);
  });
});
