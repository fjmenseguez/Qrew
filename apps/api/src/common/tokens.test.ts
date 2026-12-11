import { describe, expect, it } from 'vitest';
import { hashToken, randomToken } from './tokens.js';

describe('tokens', () => {
  it('hashes session tokens without reversible encoding', () => {
    const token = randomToken();
    expect(hashToken(token)).not.toBe(token);
    expect(hashToken(token)).toBe(hashToken(token));
  });
});
