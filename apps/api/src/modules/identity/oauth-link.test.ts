import { describe, expect, it } from 'vitest';
import { AUTH_PROVIDERS } from '@qrew/types';
import { decideUserLink, httpsAvatarUrl, oauthRedirectUri } from './oauth-link.js';

describe('oauth identity linking', () => {
  it('reuses a user already linked to the provider subject', () => {
    expect(decideUserLink({ identityUserId: 'a', emailUserId: 'b' })).toBe('existing-identity');
  });

  it('links SSO to an existing account when the verified email matches', () => {
    expect(decideUserLink({ emailUserId: 'a' })).toBe('link-email');
  });

  it('creates a new global identity when nothing matches', () => {
    expect(decideUserLink({})).toBe('create');
  });

  it('builds the OAuth callback on the browser origin so the session cookie sticks', () => {
    expect(oauthRedirectUri('http://localhost:5173', AUTH_PROVIDERS.GOOGLE)).toBe(
      'http://localhost:5173/api/v1/auth/oauth/google/callback',
    );
    expect(oauthRedirectUri('http://localhost:5173/', AUTH_PROVIDERS.MICROSOFT)).toBe(
      'http://localhost:5173/api/v1/auth/oauth/microsoft/callback',
    );
  });

  it('accepts public https avatar URLs from Google userinfo', () => {
    expect(httpsAvatarUrl('https://lh3.googleusercontent.com/a/photo=s96-c')).toBe(
      'https://lh3.googleusercontent.com/a/photo=s96-c',
    );
  });

  it('rejects non-https and Graph-style non-URLs', () => {
    expect(httpsAvatarUrl('http://lh3.googleusercontent.com/a/photo')).toBeNull();
    expect(httpsAvatarUrl('not-a-url')).toBeNull();
    expect(httpsAvatarUrl(undefined)).toBeNull();
  });
});
