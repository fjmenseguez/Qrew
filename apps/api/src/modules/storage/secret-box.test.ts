import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SecretBox } from './secret-box.js';

const KEY = randomBytes(32).toString('base64');

describe('SecretBox', () => {
  it('round-trips plaintext and never returns the same ciphertext twice', () => {
    const box = new SecretBox(() => KEY);
    const sealed = box.seal('{"accessKeyId":"AKIAEXAMPLE"}');

    expect(sealed).not.toContain('AKIAEXAMPLE');
    expect(box.open(sealed)).toBe('{"accessKeyId":"AKIAEXAMPLE"}');
    expect(box.seal('same')).not.toBe(box.seal('same'));
  });

  it('rejects tampered ciphertext without revealing the key or plaintext', () => {
    const box = new SecretBox(() => KEY);
    const [version, iv, tag, ciphertext] = box.seal('secret-value').split('.') as [string, string, string, string];
    const flipped = Buffer.from(ciphertext, 'base64');
    flipped[0] = (flipped[0] ?? 0) ^ 0xff;
    const tampered = [version, iv, tag, flipped.toString('base64')].join('.');

    expect(() => box.open(tampered)).toThrow(/failed authentication/);
  });

  it('fails when the key changes', () => {
    const sealed = new SecretBox(() => KEY).seal('secret-value');
    const other = new SecretBox(() => randomBytes(32).toString('base64'));

    expect(() => other.open(sealed)).toThrow(/failed authentication/);
  });

  it('refuses to operate without a 32-byte key', () => {
    const messageOf = (fn: () => unknown) => {
      try {
        fn();
      } catch (error) {
        return (error as { getResponse: () => { error: { code: string; message: string } } }).getResponse().error;
      }
      return null;
    };

    expect(messageOf(() => new SecretBox(() => '').seal('x'))).toMatchObject({
      code: 'STORAGE_ENCRYPTION_NOT_CONFIGURED',
      message: expect.stringContaining('STORAGE_ENCRYPTION_KEY must be set'),
    });
    expect(messageOf(() => new SecretBox(() => randomBytes(16).toString('base64')).seal('x'))).toMatchObject({
      code: 'STORAGE_ENCRYPTION_NOT_CONFIGURED',
      message: expect.stringContaining('32-byte key'),
    });
  });

  it('rejects unknown sealed formats', () => {
    expect(() => new SecretBox(() => KEY).open('v0.a.b.c')).toThrow(/unsupported format/);
  });
});
