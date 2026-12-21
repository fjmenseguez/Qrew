import { HttpException, HttpStatus } from '@nestjs/common';
import { AppException } from './app.exception.js';

const GENERIC = 'An unexpected error occurred.';
const MAX_MESSAGE = 800;

export function publicErrorFromUnknown(
  exception: unknown,
  status = HttpStatus.INTERNAL_SERVER_ERROR,
): { code: string; message: string } {
  if (exception instanceof AppException) {
    const payload = exception.getResponse();
    return {
      code: exception.code,
      message: sanitizeClientMessage(messageFromPayload(payload) ?? exception.message),
    };
  }

  if (exception instanceof HttpException) {
    return {
      code: httpStatusCode(exception.getStatus()),
      message: sanitizeClientMessage(
        messageFromPayload(exception.getResponse()) ?? exception.message,
      ),
    };
  }

  if (isPrismaLike(exception)) {
    return { code: 'DATABASE_ERROR', message: prismaClientMessage(exception) };
  }

  const raw = firstErrorMessage(exception);
  if (raw) {
    return {
      code: status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED',
      message: sanitizeClientMessage(raw),
    };
  }

  return { code: 'INTERNAL_ERROR', message: GENERIC };
}

function httpStatusCode(status: number): string {
  if (status === HttpStatus.NOT_FOUND) {
    return 'NOT_FOUND';
  }
  if (status === HttpStatus.BAD_REQUEST) {
    return 'VALIDATION_ERROR';
  }
  if (status === HttpStatus.UNAUTHORIZED) {
    return 'UNAUTHENTICATED';
  }
  if (status === HttpStatus.FORBIDDEN) {
    return 'FORBIDDEN';
  }
  if (status === HttpStatus.CONFLICT) {
    return 'CONFLICT';
  }
  if (status >= 500) {
    return 'INTERNAL_ERROR';
  }
  return 'REQUEST_FAILED';
}

function messageFromPayload(payload: unknown): string | null {
  if (typeof payload === 'string' && payload.trim()) {
    return payload.trim();
  }
  const row = asRecord(payload);
  if (!row) {
    return null;
  }
  const nested = asRecord(row.error);
  const fromNested = stringifyMessage(nested?.message);
  if (fromNested) {
    return fromNested;
  }
  return stringifyMessage(row.message);
}

function stringifyMessage(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  if (Array.isArray(value)) {
    const parts = value
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
    return parts.length > 0 ? parts.join(' ') : null;
  }
  return null;
}

function firstErrorMessage(exception: unknown): string | null {
  const seen = new Set<unknown>();
  let current: unknown = exception;
  while (current && !seen.has(current)) {
    seen.add(current);
    if (current instanceof Error && current.message.trim()) {
      return current.message.trim();
    }
    const row = asRecord(current);
    if (row) {
      const fromMessage = stringifyMessage(row.message);
      if (fromMessage) {
        return fromMessage;
      }
      current = row.cause;
      continue;
    }
    break;
  }
  return null;
}

function isPrismaLike(
  value: unknown,
): value is { code: string; message: string; meta?: unknown } {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const row = value as { code?: unknown; message?: unknown };
  return typeof row.code === 'string' && /^P\d{4}$/.test(row.code) && typeof row.message === 'string';
}

function prismaClientMessage(error: { code: string; message: string; meta?: unknown }): string {
  const meta = asRecord(error.meta);
  const model = typeof meta?.modelName === 'string' ? meta.modelName : null;
  const targetRaw = meta?.target;
  const target = Array.isArray(targetRaw)
    ? targetRaw.filter((item): item is string => typeof item === 'string').join(', ')
    : typeof targetRaw === 'string'
      ? targetRaw
      : typeof meta?.field_name === 'string'
        ? meta.field_name
        : null;
  const onModel = model ? ` (${model})` : '';
  const onFields = target ? ` [${target}]` : '';
  if (error.code === 'P2002') {
    return sanitizeClientMessage(`Duplicate record${onModel}${onFields}.`);
  }
  if (error.code === 'P2025') {
    return sanitizeClientMessage(`Record not found${onModel}.`);
  }
  if (error.code === 'P2003') {
    return sanitizeClientMessage(`Missing related record${onModel}${onFields}.`);
  }
  if (error.code === 'P2014' || error.code === 'P2018') {
    return sanitizeClientMessage(`Required relation is missing${onModel}.`);
  }
  if (error.code === 'P2021' || error.code === 'P2022') {
    return sanitizeClientMessage(
      `Database schema is missing a table or column${onModel}${onFields}. ${firstLine(error.message)}`,
    );
  }
  return sanitizeClientMessage(`Database error ${error.code}${onModel}. ${firstLine(error.message)}`);
}

function firstLine(message: string): string {
  return message.split('\n')[0]?.trim() || message.trim();
}

export function sanitizeClientMessage(message: string): string {
  const cleaned = message
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[redacted-db-url]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\b(api[_-]?secret|client_secret|password)\s*[:=]\s*\S+/gi, '$1=[redacted]')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || /^internal server error$/i.test(cleaned)) {
    return GENERIC;
  }
  return cleaned.length > MAX_MESSAGE ? `${cleaned.slice(0, MAX_MESSAGE - 1)}…` : cleaned;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}
