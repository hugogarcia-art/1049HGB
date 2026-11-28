import { SecretBox } from '@sr/whatsapp-provider';
import { describe, expect, it } from 'vitest';
import { toStoredToken } from './workspace.service';

const KEY = 'a'.repeat(64);

describe('toStoredToken', () => {
  it('traduce el resultado del cifrador a las columnas de whatsapp_accounts', () => {
    expect(toStoredToken({ ciphertext: 'cifrado', iv: 'iv', tag: 'tag' })).toEqual({
      tokenCiphertext: 'cifrado',
      tokenIv: 'iv',
      tokenTag: 'tag',
    });
  });

  it('mantiene un token cifrado que puede descifrarse con la misma clave', () => {
    const box = new SecretBox(KEY);
    const stored = toStoredToken(box.encrypt('token-de-meta'));
    expect(box.decrypt(stored.tokenCiphertext, stored.tokenIv, stored.tokenTag)).toBe('token-de-meta');
  });
});
