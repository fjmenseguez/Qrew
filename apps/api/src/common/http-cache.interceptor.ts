import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { EMPTY, Observable, of } from 'rxjs';
import { mergeMap } from 'rxjs/operators';
import {
  applyHttpCacheHeaders,
  defaultCachePolicy,
  etagMatches,
  HTTP_CACHE_KEY,
  type HttpCachePolicy,
  weakEtag,
} from './http-cache.js';

@Injectable()
export class HttpCacheInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      mergeMap((data) => {
        const http = context.switchToHttp();
        const request = http.getRequest<Request>();
        const response = http.getResponse<Response>();
        if (response.headersSent) {
          return of(data);
        }

        const override = this.reflector?.getAllAndOverride<HttpCachePolicy | undefined>(HTTP_CACHE_KEY, [
          context.getHandler(),
          context.getClass(),
        ]);
        const alreadySet = Boolean(response.getHeader('Cache-Control'));
        const setCookie = Boolean(response.getHeader('Set-Cookie'));
        const policy: HttpCachePolicy = setCookie
          ? { visibility: 'no-store' }
          : (override ?? defaultCachePolicy(request.method, request.originalUrl || request.url));

        if (!alreadySet) {
          applyHttpCacheHeaders((name, value) => response.setHeader(name, value), policy);
        }

        if (policy.visibility === 'no-store' || policy.etag === false || data instanceof StreamableFile) {
          return of(data);
        }

        const etag = weakEtag(data);
        if (!etag) {
          return of(data);
        }
        response.setHeader('ETag', etag);
        const noneMatch = request.headers['if-none-match'];
        if (etagMatches(typeof noneMatch === 'string' ? noneMatch : noneMatch?.[0], etag)) {
          response.status(304);
          response.end();
          return EMPTY;
        }
        return of(data);
      }),
    );
  }
}
