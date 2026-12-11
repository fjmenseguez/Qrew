import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import { featureNotEnabled, unauthenticated } from './app.exception.js';
import { getRequestContext } from './request-context.js';

export const FEATURE_KEY = 'qrew:feature';

export const RequireFeature = (featureKey: string) => SetMetadata(FEATURE_KEY, featureKey);

@Injectable()
export class FeatureGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const featureKey =
      (Reflect.getMetadata(FEATURE_KEY, context.getHandler()) as string | undefined) ??
      (Reflect.getMetadata(FEATURE_KEY, context.getClass()) as string | undefined);
    if (!featureKey) {
      return true;
    }
    const request = context.switchToHttp().getRequest<Request>();
    const qrew = getRequestContext(request);
    if (!qrew) {
      throw unauthenticated();
    }
    if (!qrew.features.includes(featureKey)) {
      throw featureNotEnabled(featureKey);
    }
    return true;
  }
}
