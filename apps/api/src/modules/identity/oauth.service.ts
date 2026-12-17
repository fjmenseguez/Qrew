import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { loadEnv } from '@qrew/config';
import { AUTH_PROVIDERS } from '@qrew/types';
import { newId } from '../../common/ids.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { AuthService } from './auth.service.js';
import { IntegrationsService } from '../integrations/integrations.service.js';
import { decideUserLink, httpsAvatarUrl, oauthRedirectUri, type SsoProvider } from './oauth-link.js';
import { unauthenticated, validationError } from '../../common/app.exception.js';

@Injectable()
export class OauthService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(IntegrationsService) private readonly integrations: IntegrationsService,
  ) {}

  async status() {
    const env = loadEnv();
    const google = await this.googleCredentials();
    return {
      password: true as const,
      google: Boolean(google),
      microsoft: Boolean(env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET),
    };
  }

  async start(provider: string) {
    const sso = await this.requireProvider(provider);
    const env = loadEnv();
    const config = await this.client(sso);
    const state = randomBytes(24).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');

    await this.prisma.authState.create({
      data: {
        id: state,
        provider: sso,
        codeVerifier: verifier,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const url = new URL(config.authorizeUrl);
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('redirect_uri', oauthRedirectUri(env.WEB_ORIGIN, sso));
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', config.scope);
    url.searchParams.set('state', state);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    if (sso === AUTH_PROVIDERS.GOOGLE) {
      url.searchParams.set('access_type', 'online');
      url.searchParams.set('prompt', 'select_account');
    } else {
      url.searchParams.set('response_mode', 'query');
      url.searchParams.set('prompt', 'select_account');
    }
    return url.toString();
  }

  async finish(provider: string, code: string | undefined, state: string | undefined) {
    const sso = await this.requireProvider(provider);
    if (!code || !state) {
      throw validationError('Missing OAuth code or state.');
    }

    const stored = await this.prisma.authState.findUnique({ where: { id: state } });
    await this.prisma.authState.deleteMany({ where: { id: state } });
    if (!stored || stored.provider !== sso || stored.expiresAt.getTime() < Date.now()) {
      throw unauthenticated('SSO state is invalid or expired.');
    }

    const profile = await this.exchange(sso, code, stored.codeVerifier);
    const userId = await this.upsertUser(sso, profile);
    return this.auth.startSessionForUser(userId, { autoProvisionWorkspace: true });
  }

  private async upsertUser(
    provider: SsoProvider,
    profile: { subject: string; email: string; name: string; avatarUrl: string | null },
  ) {
    const email = profile.email.trim().toLowerCase();
    if (!email) {
      throw unauthenticated('The identity provider did not return an email.');
    }

    const bySubject = await this.prisma.userIdentity.findUnique({
      where: { provider_subject: { provider, subject: profile.subject } },
    });
    const byEmail = await this.prisma.user.findUnique({ where: { email } });
    const decision = decideUserLink({
      identityUserId: bySubject?.userId,
      emailUserId: byEmail?.id,
    });

    if (decision === 'existing-identity' && bySubject) {
      await this.activateForSso(bySubject.userId, profile.name, profile.avatarUrl);
      return bySubject.userId;
    }

    if (decision === 'link-email' && byEmail) {
      await this.activateForSso(byEmail.id, profile.name, profile.avatarUrl);
      await this.prisma.userIdentity.upsert({
        where: { userId_provider: { userId: byEmail.id, provider } },
        update: { subject: profile.subject },
        create: { id: newId(), userId: byEmail.id, provider, subject: profile.subject },
      });
      return byEmail.id;
    }

    const user = await this.prisma.user.create({
      data: {
        id: newId(),
        email,
        name: profile.name || email,
        avatarUrl: profile.avatarUrl,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        identities: {
          create: { id: newId(), provider, subject: profile.subject },
        },
      },
    });
    return user.id;
  }

  private async activateForSso(userId: string, name: string, avatarUrl: string | null) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      throw unauthenticated('This account is disabled.');
    }
    const activate = user.status === 'INVITED' || !user.emailVerifiedAt;
    if (activate || avatarUrl) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          ...(activate
            ? {
                status: 'ACTIVE' as const,
                emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
                name: user.name || name,
              }
            : {}),
          ...(avatarUrl ? { avatarUrl } : {}),
        },
      });
    }
  }

  private async exchange(provider: SsoProvider, code: string, verifier: string) {
    const env = loadEnv();
    const config = await this.client(provider);
    const body = new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: oauthRedirectUri(env.WEB_ORIGIN, provider),
    });

    const tokenResponse = await fetch(config.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const tokenJson = (await tokenResponse.json()) as {
      access_token?: string;
      error?: string;
    };
    if (!tokenResponse.ok || !tokenJson.access_token) {
      throw unauthenticated('SSO token exchange failed.');
    }

    const userResponse = await fetch(config.userInfoUrl, {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    const profile = (await userResponse.json()) as Record<string, unknown>;
    if (!userResponse.ok) {
      throw unauthenticated('SSO profile lookup failed.');
    }

    if (provider === AUTH_PROVIDERS.GOOGLE) {
      return {
        subject: String(profile.sub ?? ''),
        email: String(profile.email ?? ''),
        name: String(profile.name ?? ''),
        avatarUrl: httpsAvatarUrl(profile.picture),
      };
    }

    return {
      subject: String(profile.id ?? ''),
      email: String(profile.mail ?? profile.userPrincipalName ?? ''),
      name: String(profile.displayName ?? ''),
      // Graph /me photo is binary and not a public URL; persist only if a https picture is present.
      avatarUrl: httpsAvatarUrl(profile.picture),
    };
  }

  private async requireProvider(provider: string): Promise<SsoProvider> {
    if (provider !== AUTH_PROVIDERS.GOOGLE && provider !== AUTH_PROVIDERS.MICROSOFT) {
      throw validationError('Unsupported identity provider.');
    }
    const status = await this.status();
    if (!status[provider]) {
      const label = provider === AUTH_PROVIDERS.GOOGLE ? 'Google' : 'Microsoft';
      throw validationError(`${label} sign-in is not configured.`);
    }
    return provider;
  }

  private async googleCredentials() {
    const fromOrg = await this.integrations.findGoogleSso();
    if (fromOrg) {
      return fromOrg;
    }
    const env = loadEnv();
    if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
      return { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET };
    }
    return null;
  }

  private async client(provider: SsoProvider) {
    const env = loadEnv();
    if (provider === AUTH_PROVIDERS.GOOGLE) {
      const google = await this.googleCredentials();
      return {
        clientId: google?.clientId ?? '',
        clientSecret: google?.clientSecret ?? '',
        authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: 'https://oauth2.googleapis.com/token',
        userInfoUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
        scope: 'openid email profile',
      };
    }
    const tenant = env.MICROSOFT_TENANT || 'common';
    return {
      clientId: env.MICROSOFT_CLIENT_ID,
      clientSecret: env.MICROSOFT_CLIENT_SECRET,
      authorizeUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
      tokenUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
      userInfoUrl: 'https://graph.microsoft.com/v1.0/me',
      scope: 'openid email profile User.Read',
    };
  }
}
