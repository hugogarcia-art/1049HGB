import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/** Cifrado AES-256-GCM para tokens de Meta en reposo. La clave nunca llega al frontend. */
export class SecretBox {
  private readonly key: Buffer;

  constructor(keyHex?: string) {
    if (!keyHex || !/^[0-9a-f]{64}$/i.test(keyHex)) {
      throw new Error('TOKEN_ENCRYPTION_KEY debe ser 64 caracteres hexadecimales (AES-256)');
    }
    this.key = Buffer.from(keyHex, 'hex');
  }

  encrypt(plaintext: string): { ciphertext: string; iv: string; tag: string } {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return {
      ciphertext: encrypted.toString('base64'),
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
    };
  }

  decrypt(ciphertext: string, iv: string, tag: string): string {
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
  }
}
