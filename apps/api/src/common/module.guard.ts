import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import { moduleNotEnabled, unauthenticated } from './app.exception.js';
import { getRequestContext } from './request-context.js';

export const MODULE_KEY = 'qrew:module';

export const RequireModule = (moduleKey: string) => SetMetadata(MODULE_KEY, moduleKey);

@Injectable()
export class ModuleGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const moduleKey =
      (Reflect.getMetadata(MODULE_KEY, context.getHandler()) as string | undefined) ??
      (Reflect.getMetadata(MODULE_KEY, context.getClass()) as string | undefined);
    if (!moduleKey) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request>();
    const qrew = getRequestContext(request);
    if (!qrew) {
      throw unauthenticated();
    }
    if (!qrew.modules.includes(moduleKey)) {
      throw moduleNotEnabled(moduleKey);
    }
    return true;
  }
}
