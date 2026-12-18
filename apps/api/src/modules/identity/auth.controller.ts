import { Body, Controller, Get, Inject, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { loadEnv } from '@qrew/config';
import { SESSION_COOKIE } from '@qrew/types';
import type { Request, Response } from 'express';
import { AppException, unauthenticated, validationError } from '../../common/app.exception.js';
import { AuthGuard } from '../../common/auth.guard.js';
import { HttpCache, NoStore } from '../../common/http-cache.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.guard.js';
import { getRequestContext } from '../../common/request-context.js';
import { AuthService } from './auth.service.js';
import { OauthService } from './oauth.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(OauthService) private readonly oauth: OauthService,
  ) {}

  @Get('providers')
  @HttpCache({ visibility: 'public', maxAge: 60, swr: 300, etag: true })
  async providers() {
    const env = loadEnv();
    const base = await this.oauth.status();
    const loginMode = env.AUTH_LOGIN_MODE;
    return {
      data: {
        password: loginMode !== 'SSO_ONLY',
        google: loginMode !== 'PASSWORD_ONLY' && base.google,
        microsoft: loginMode !== 'PASSWORD_ONLY' && base.microsoft,
        loginMode,
        tenantName: env.TENANT_NAME,
        tenantLogoUrl: env.TENANT_LOGO_URL.trim() || null,
      },
    };
  }

  @Get('oauth/:provider')
  @NoStore()
  async startOauth(@Param('provider') provider: string, @Res() response: Response) {
    try {
      return response.redirect(await this.oauth.start(provider));
    } catch (cause) {
      return response.redirect(this.loginErrorUrl(this.oauthErrorMessage(cause)));
    }
  }

  @Get('oauth/:provider/callback')
  @NoStore()
  async oauthCallback(
    @Param('provider') provider: string,
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') oauthError: string | undefined,
    @Res() response: Response,
  ) {
    if (oauthError) {
      return response.redirect(this.loginErrorUrl('SSO was cancelled.'));
    }
    try {
      const result = await this.oauth.finish(provider, code, state);
      response.cookie(this.auth.cookieName(), result.token, this.auth.cookieOptions());
      return response.redirect(`${loadEnv().WEB_ORIGIN}/`);
    } catch (cause) {
      return response.redirect(this.loginErrorUrl(this.oauthErrorMessage(cause)));
    }
  }

  private loginErrorUrl(message: string) {
    const url = new URL('/login', loadEnv().WEB_ORIGIN);
    url.searchParams.set('error', message);
    return url.toString();
  }

  private oauthErrorMessage(cause: unknown) {
    if (cause instanceof AppException) {
      const payload = cause.getResponse() as { error?: { message?: string } };
      return payload.error?.message ?? 'Unable to sign in with SSO.';
    }
    return 'Unable to sign in with SSO.';
  }

  @Post('register')
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 5, windowSeconds: 60, keyPrefix: 'auth:register' })
  @ApiOperation({ summary: 'Self-service registration. Creates a user and provisions a new organization.' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name', 'email', 'password', 'organizationName'],
      properties: {
        name: { type: 'string', example: 'Ada Lovelace' },
        email: { type: 'string', example: 'ada@analytical.io' },
        password: { type: 'string', example: 'SecurePass123!' },
        organizationName: { type: 'string', example: 'Analytical Labs' },
        slug: { type: 'string', example: 'analytical-labs' },
      },
    },
  })
  async register(
    @Body()
    body: {
      name?: string;
      email?: string;
      password?: string;
      organizationName?: string;
      slug?: string;
    },
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!body.name || !body.email || !body.password || !body.organizationName) {
      throw validationError('Name, email, password, and organization name are required.');
    }
    const result = await this.auth.register({
      name: body.name,
      email: body.email,
      password: body.password,
      organizationName: body.organizationName,
      slug: body.slug,
    });
    response.cookie(this.auth.cookieName(), result.token, this.auth.cookieOptions());
    return { data: result.session };
  }

  @Post('login')
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'auth:login' })
  @ApiOperation({ summary: 'Email/password login. Sets the qrew_session cookie for Swagger Try it out.' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'password'],
      properties: {
        email: { type: 'string', example: 'alice@acme.test' },
        password: { type: 'string', example: 'QrewAdmin123!' },
      },
    },
  })
  async login(
    @Body() body: { email?: string; password?: string },
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!body.email || !body.password) {
      throw validationError('Email and password are required.');
    }
    const result = await this.auth.login(body.email, body.password);
    response.cookie(this.auth.cookieName(), result.token, this.auth.cookieOptions());
    return { data: result.session };
  }

  @Post('logout')
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const token = request.cookies?.[SESSION_COOKIE] as string | undefined;
    await this.auth.logout(token);
    response.clearCookie(this.auth.cookieName(), { path: '/' });
    return { data: { ok: true } };
  }

  @Get('me')
  @NoStore()
  @UseGuards(AuthGuard)
  async me(@Req() request: Request) {
    const token = request.cookies?.[SESSION_COOKIE] as string | undefined;
    return { data: await this.auth.sessionFromToken(token) };
  }

  @Get('profile')
  @NoStore()
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'General directory fields for the signed-in employee. Compensation is never returned.' })
  async profile(@Req() request: Request) {
    const context = getRequestContext(request);
    if (!context) {
      throw unauthenticated();
    }
    return { data: await this.auth.myProfile(context.userId, context.organizationId) };
  }

  @Post('organization')
  @UseGuards(AuthGuard)
  async switchOrganization(
    @Req() request: Request,
    @Body() body: { organizationId?: string },
  ) {
    if (!body.organizationId) {
      throw validationError('organizationId is required.');
    }
    const token = request.cookies?.[SESSION_COOKIE] as string | undefined;
    return { data: await this.auth.switchOrganization(token, body.organizationId) };
  }

  @Post('verify-email')
  @ApiOperation({ summary: 'Verify a user email address with a one-time token.' })
  async verifyEmail(@Body() body: { token?: string }) {
    if (!body.token) {
      throw validationError('Verification token is required.');
    }
    return { data: await this.auth.verifyEmail(body.token) };
  }

  @Post('verify-email/resend')
  @UseGuards(AuthGuard)
  @ApiOperation({ summary: 'Resend the email verification link for the authenticated user.' })
  async resendVerification(@Req() request: Request) {
    const ctx = getRequestContext(request);
    if (!ctx) {
      throw unauthenticated();
    }
    return { data: await this.auth.resendVerification(ctx.userId) };
  }

  @Post('forgot-password')
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 5, windowSeconds: 60, keyPrefix: 'auth:forgot' })
  @ApiOperation({ summary: 'Request a password reset email. Always returns ok to prevent account enumeration.' })
  async forgotPassword(@Body() body: { email?: string }) {
    if (!body.email) {
      throw validationError('Email is required.');
    }
    return { data: await this.auth.forgotPassword(body.email) };
  }

  @Post('reset-password')
  @UseGuards(RateLimitGuard)
  @RateLimit({ limit: 5, windowSeconds: 60, keyPrefix: 'auth:reset' })
  @ApiOperation({ summary: 'Set a new password using a one-time reset token and revoke existing sessions.' })
  async resetPassword(@Body() body: { token?: string; password?: string }) {
    if (!body.token || !body.password) {
      throw validationError('Token and new password are required.');
    }
    return { data: await this.auth.resetPassword(body.token, body.password) };
  }

  @Get('invitations/preview')
  @NoStore()
  @ApiOperation({ summary: 'Inspect an invitation token before accepting.' })
  async previewInvitation(@Query('token') token: string | undefined) {
    if (!token) {
      throw validationError('Invitation token is required.');
    }
    return { data: await this.auth.previewInvitation(token) };
  }

  @Post('invitations/accept')
  async accept(
    @Body() body: { token?: string; name?: string; password?: string },
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!body.token || !body.password) {
      throw validationError('Token and password are required.');
    }
    const result = await this.auth.acceptInvitation(body.token, body.name ?? '', body.password);
    response.cookie(this.auth.cookieName(), result.token, this.auth.cookieOptions());
    return { data: result.session };
  }
}
