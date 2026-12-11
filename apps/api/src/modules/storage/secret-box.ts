import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { AppException } from '../../common/app.exception.js';
import { HttpStatus } from '@nestjs/common';

const FORMAT_VERSION = 'v1';
const IV_BYTES = 12;

/**
 * AES-256-GCM sealing for organization storage credentials. The key comes from
 * STORAGE_ENCRYPTION_KEY (base64, 32 bytes) and is read lazily so the API can
 * boot without it; storage operations fail with a clear error instead.
 *
 * Sealed format: `v1.<iv>.<authTag>.<ciphertext>` (all base64). Plaintext and
 * key material are never included in errors.
 */
export class SecretBox {
  constructor(private readonly keySource: () => string) {}

  seal(plaintext: string): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [FORMAT_VERSION, iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join('.');
  }

  open(sealed: string): string {
    const parts = sealed.split('.');
    if (parts.length !== 4 || parts[0] !== FORMAT_VERSION) {
      throw new Error('Sealed value has an unsupported format.');
    }
    const [, ivB64, tagB64, ciphertextB64] = parts as [string, string, string, string];
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key(), Buffer.from(ivB64, 'base64'));
      decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
      return Buffer.concat([
        decipher.update(Buffer.from(ciphertextB64, 'base64')),
        decipher.final(),
      ]).toString('utf8');
    } catch {
      throw new Error('Sealed value failed authentication. The encryption key may have changed.');
    }
  }

  private key(): Buffer {
    const raw = this.keySource().trim();
    if (!raw) {
      throw new AppException(
        'STORAGE_ENCRYPTION_NOT_CONFIGURED',
        'STORAGE_ENCRYPTION_KEY must be set before file storage can be configured.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32) {
      throw new AppException(
        'STORAGE_ENCRYPTION_NOT_CONFIGURED',
        'STORAGE_ENCRYPTION_KEY must be a base64-encoded 32-byte key.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return key;
  }
}
