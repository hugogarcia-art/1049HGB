import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { MetaCloudProvider } from './meta-cloud';
import { SecretBox } from './crypto';

const provider = new MetaCloudProvider({
  accessToken: 'token-de-prueba',
  appSecret: 'secreto-de-prueba',
  verifyToken: 'verify-de-prueba',
});

describe('MetaCloudProvider', () => {
  it('verifica el challenge solo con modo y token correctos', () => {
    expect(provider.verifyWebhook('subscribe', 'verify-de-prueba', '12345')).toBe('12345');
    expect(provider.verifyWebhook('subscribe', 'incorrecto', '12345')).toBeNull();
    expect(provider.verifyWebhook('otro', 'verify-de-prueba', '12345')).toBeNull();
  });

  it('valida la firma HMAC SHA-256', () => {
    const body = '{"object":"whatsapp_business_account"}';
    const signature = `sha256=${createHmac('sha256', 'secreto-de-prueba').update(body).digest('hex')}`;
    expect(provider.verifySignature(body, signature)).toBe(true);
    expect(provider.verifySignature(body, 'sha256=invalida')).toBe(false);
    expect(provider.verifySignature(body, undefined)).toBe(false);
  });

  it('normaliza mensajes y estados del webhook sin perder el wamid', () => {
    const payload = {
      entry: [
        {
          changes: [
            {
              value: {
                waba_id: 'waba-1',
                metadata: { phone_number_id: 'phone-1' },
                contacts: [{ wa_id: '59170000000', profile: { name: 'Ana' } }],
                messages: [{ id: 'wamid.1', from: '59170000000', timestamp: '1760000000', type: 'text', text: { body: 'Hola' } }],
                statuses: [{ id: 'wamid.2', status: 'delivered', timestamp: '1760000001', pricing: { category: 'service', billable: false } }],
              },
            },
          ],
        },
      ],
    };
    const parsed = provider.parseWebhook(payload);
    expect(parsed.phoneNumberId).toBe('phone-1');
    expect(parsed.wabaId).toBe('waba-1');
    expect(parsed.messages[0]).toMatchObject({
      wamid: 'wamid.1',
      phoneE164: '+59170000000',
      name: 'Ana',
      type: 'text',
      text: 'Hola',
    });
    expect(parsed.statuses[0]).toMatchObject({ wamid: 'wamid.2', status: 'delivered', billable: false });
    expect(parsed.changes).toHaveLength(1);
  });

  it('procesa todos los cambios y entries del mismo payload sin descartar ninguno', () => {
    const value = (phone: string, id: string) => ({
      metadata: { phone_number_id: phone },
      waba_id: `waba-${phone}`,
      messages: [{ id: `wamid.${id}`, from: '59170000001', timestamp: '1760000000', type: 'text', text: { body: id } }],
      statuses: [{ id: `status.${id}`, status: 'read', timestamp: '1760000001' }],
    });
    const payload = {
      entry: [
        { changes: [{ value: value('phone-1', 'a') }, { value: value('phone-2', 'b') }] },
        { changes: [{ value: value('phone-3', 'c') }] },
      ],
    };

    const parsed = provider.parseWebhook(payload);

    expect(parsed.messages.map((item) => item.wamid)).toEqual(['wamid.a', 'wamid.b', 'wamid.c']);
    expect(parsed.statuses.map((item) => item.wamid)).toEqual(['status.a', 'status.b', 'status.c']);
    expect(parsed.changes).toHaveLength(3);
    expect(parsed.changes.map((item) => item.phoneNumberId)).toEqual(['phone-1', 'phone-2', 'phone-3']);
    expect(parsed.changes.map((item) => item.wabaId)).toEqual(['waba-phone-1', 'waba-phone-2', 'waba-phone-3']);
    expect(parsed.phoneNumberId).toBe('phone-1');
  });

  it('devuelve cambios vacíos para un payload sin entradas', () => {
    const parsed = provider.parseWebhook({ object: 'whatsapp_business_account' });
    expect(parsed.messages).toEqual([]);
    expect(parsed.statuses).toEqual([]);
    expect(parsed.changes).toEqual([]);
    expect(parsed.phoneNumberId).toBeUndefined();
  });
});

describe('SecretBox', () => {
  const key = 'a'.repeat(64);

  it('cifra y descifra tokens con AES-256-GCM', () => {
    const box = new SecretBox(key);
    const encrypted = box.encrypt('token-secreto');
    expect(encrypted.ciphertext).not.toContain('token-secreto');
    expect(box.decrypt(encrypted.ciphertext, encrypted.iv, encrypted.tag)).toBe('token-secreto');
  });

  it('rechaza claves inválidas', () => {
    expect(() => new SecretBox('corta')).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });
});
