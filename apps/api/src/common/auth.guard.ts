import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { SESSION_COOKIE } from '@qrew/types';
import { randomUUID } from 'node:crypto';
import { AuthService } from '../modules/identity/auth.service.js';
import { ApiKeyService } from '../modules/identity/api-key.service.js';
import { TenantContextService } from '../modules/tenancy/tenant-context.service.js';
import { unauthenticated } from './app.exception.js';
import { setRequestContext } from './request-context.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(ApiKeyService) private readonly apiKeys: ApiKeyService,
    @Inject(TenantContextService) private readonly tenants: TenantContextService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    const requestId = String(request.headers['x-request-id'] ?? randomUUID());
    const cookie = request.cookies?.[SESSION_COOKIE] as string | undefined;
    if (cookie) {
      const session = await this.auth.sessionFromToken(cookie);
      const resolved = await this.tenants.resolve(session.user.id, session.organization.id);
      setRequestContext(request, { ...resolved, requestId });
      return true;
    }
    const apiKey = this.readApiKey(request);
    if (apiKey) {
      const resolved = await this.apiKeys.authenticate(apiKey);
      setRequestContext(request, { ...resolved, requestId });
      return true;
    }
    throw unauthenticated();
  }

  private readApiKey(request: Request) {
    const header = request.headers['x-api-key'];
    if (typeof header === 'string' && header.trim()) {
      return header.trim();
    }
    const authorization = request.headers.authorization;
    if (typeof authorization === 'string' && authorization.toLowerCase().startsWith('bearer ')) {
      return authorization.slice(7).trim();
    }
    return undefined;
  }
}
