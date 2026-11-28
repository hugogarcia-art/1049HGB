import { afterEach, describe, expect, it } from 'vitest';
import { WebhookService } from './webhook.service';

const service = new WebhookService({} as any);
const query = (verifyToken: string) => ({
  'hub.mode': 'subscribe',
  'hub.verify_token': verifyToken,
  'hub.challenge': 'challenge-123',
});

const originalVerify = process.env.META_WEBHOOK_VERIFY_TOKEN;
const originalSecret = process.env.META_APP_SECRET;

describe('WebhookService.verification', () => {
  afterEach(() => {
    process.env.META_WEBHOOK_VERIFY_TOKEN = originalVerify;
    process.env.META_APP_SECRET = originalSecret;
  });

  it('acepta el verify token configurado', () => {
    process.env.META_WEBHOOK_VERIFY_TOKEN = 'verify-123';
    process.env.META_APP_SECRET = 'secret-456';
    expect(service.verification(query('verify-123'))).toBe('challenge-123');
  });

  it('acepta el App Secret como fallback del panel de WhatsApp', () => {
    process.env.META_WEBHOOK_VERIFY_TOKEN = 'verify-123';
    process.env.META_APP_SECRET = 'secret-456';
    expect(service.verification(query('secret-456'))).toBe('challenge-123');
  });

  it('rechaza cualquier otro token', () => {
    process.env.META_WEBHOOK_VERIFY_TOKEN = 'verify-123';
    process.env.META_APP_SECRET = 'secret-456';
    expect(service.verification(query('otro'))).toBeNull();
  });
});
