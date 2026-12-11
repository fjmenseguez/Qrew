import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import { forbidden, unauthenticated } from './app.exception.js';
import { getRequestContext } from './request-context.js';

export const PERMISSION_KEY = 'qrew:permission';

export const RequirePermission = (permission: string) => SetMetadata(PERMISSION_KEY, permission);

@Injectable()
export class PermissionGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const permission =
      (Reflect.getMetadata(PERMISSION_KEY, context.getHandler()) as string | undefined) ??
      (Reflect.getMetadata(PERMISSION_KEY, context.getClass()) as string | undefined);
    if (!permission) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request>();
    const qrew = getRequestContext(request);
    if (!qrew) {
      throw unauthenticated();
    }
    if (!qrew.permissions.includes(permission)) {
      throw forbidden();
    }
    return true;
  }
}
