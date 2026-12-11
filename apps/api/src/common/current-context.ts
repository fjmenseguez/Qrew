import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { unauthenticated } from './app.exception.js';
import { getRequestContext, type RequestContext } from './request-context.js';

export const CurrentContext = createParamDecorator(
  (_data: unknown, context: ExecutionContext): RequestContext => {
    const request = context.switchToHttp().getRequest<Request>();
    const qrew = getRequestContext(request);
    if (!qrew) {
      throw unauthenticated();
    }
    return qrew;
  },
);
