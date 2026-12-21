import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { ErrorLogService } from '../modules/error-log/error-log.service.js';
import { publicErrorFromUnknown } from './public-error.js';
import { getRequestContext } from './request-context.js';

@Catch()
@Injectable()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(@Optional() @Inject(ErrorLogService) private readonly errorLogs?: ErrorLogService) {}

  async catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const response = http.getResponse<Response>();
    const request = http.getRequest<Request>();
    const requestId = String(request.headers['x-request-id'] ?? randomUUID());

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const { code, message } = publicErrorFromUnknown(exception, status);

    if (status >= 500) {
      this.logger.error(
        exception instanceof Error ? exception.message : message,
        exception instanceof Error ? exception.stack : undefined,
      );
      const context = getRequestContext(request);
      const path = request.originalUrl?.split('?')[0] ?? request.path ?? '';
      if (
        this.errorLogs &&
        context?.organizationId &&
        !/\/(error-logs|health)(?:\/|$)/.test(path)
      ) {
        await this.errorLogs.record({
          organizationId: context.organizationId,
          actorUserId: context.userId,
          section: `api.${request.method} ${path.replace(/^\/api\/v1/, '') || '/'}`,
          message,
          payload: {
            method: request.method,
            path,
            query: request.query ?? {},
            body: request.body ?? {},
            code,
          },
          requestId,
        });
      }
    }

    response.status(status).json({
      error: {
        code,
        message,
        requestId,
      },
    });
  }
}
