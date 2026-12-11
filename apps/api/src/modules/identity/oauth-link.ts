import { AUTH_PROVIDERS } from '@qrew/types';

export type SsoProvider = typeof AUTH_PROVIDERS.GOOGLE | typeof AUTH_PROVIDERS.MICROSOFT;

export function decideUserLink(input: {
  identityUserId?: string;
  emailUserId?: string;
}): 'existing-identity' | 'link-email' | 'create' {
  if (input.identityUserId) {
    return 'existing-identity';
  }
  if (input.emailUserId) {
    return 'link-email';
  }
  return 'create';
}

export function oauthRedirectUri(webOrigin: string, provider: SsoProvider) {
  return `${webOrigin.replace(/\/$/, '')}/api/v1/auth/oauth/${provider}/callback`;
}
