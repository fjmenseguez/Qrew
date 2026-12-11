import { HttpException, HttpStatus } from '@nestjs/common';

export class AppException extends HttpException {
  readonly code: string;

  constructor(code: string, message: string, status: HttpStatus) {
    super({ error: { code, message } }, status);
    this.code = code;
  }
}

export function unauthenticated(message = 'Authentication required.') {
  return new AppException('UNAUTHENTICATED', message, HttpStatus.UNAUTHORIZED);
}

export function forbidden(message = 'You do not have permission to perform this action.') {
  return new AppException('FORBIDDEN', message, HttpStatus.FORBIDDEN);
}

export function notFound(message = 'Resource not found.') {
  return new AppException('NOT_FOUND', message, HttpStatus.NOT_FOUND);
}

export function conflict(message: string) {
  return new AppException('CONFLICT', message, HttpStatus.CONFLICT);
}

export function validationError(message: string) {
  return new AppException('VALIDATION_ERROR', message, HttpStatus.BAD_REQUEST);
}

export function moduleNotEnabled(moduleKey: string) {
  return new AppException(
    'MODULE_NOT_ENABLED',
    `Module ${moduleKey} is not enabled for the organization.`,
    HttpStatus.FORBIDDEN,
  );
}

export function featureNotEnabled(featureKey: string) {
  return new AppException(
    'FEATURE_NOT_ENABLED',
    `Feature ${featureKey} is not enabled for the organization.`,
    HttpStatus.FORBIDDEN,
  );
}

export function rateLimited(message = 'Too many attempts. Try again later.') {
  return new AppException('RATE_LIMITED', message, HttpStatus.TOO_MANY_REQUESTS);
}
