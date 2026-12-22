import { Inject, Injectable, Logger } from '@nestjs/common';
import { newId } from '../../common/ids.js';
import {
  columnClauses,
  insensitiveContains,
  orderByField,
  paginationMeta,
  parseListQuery,
} from '../../common/pagination.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import type { ErrorLogRecord } from '@qrew/types';

const SECRET_KEY = /(password|secret|token|authorization|cookie|apikey|api_key|client_secret|bearer)/i;
const MAX_MESSAGE = 2_000;
const MAX_SECTION = 160;
const MAX_JSON = 8_000;

@Injectable()
export class ErrorLogService {
  private readonly logger = new Logger(ErrorLogService.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async record(input: {
    organizationId: string | null | undefined;
    actorUserId?: string | null;
    section: string;
    message: string;
    payload?: unknown;
    requestId?: string | null;
  }): Promise<void> {
    const organizationId = input.organizationId?.trim();
    if (!organizationId) {
      return;
    }
    try {
      await this.prisma.errorLog.create({
        data: {
          id: newId(),
          organizationId,
          actorUserId: input.actorUserId ?? null,
          section: clip(input.section || 'app', MAX_SECTION),
          message: clip(input.message || 'Unknown error.', MAX_MESSAGE),
          payload: sanitizePayload(input.payload) as never,
          requestId: input.requestId?.trim() || null,
        },
      });
    } catch (error) {
      this.logger.warn(
        `Could not persist error log: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async recordMany(
    entries: Array<{
      organizationId: string;
      actorUserId?: string | null;
      section: string;
      message: string;
      payload?: unknown;
    }>,
  ): Promise<void> {
    const rows = entries.slice(0, 2_000).filter((entry) => entry.organizationId.trim());
    if (rows.length === 0) {
      return;
    }
    try {
      await this.prisma.errorLog.createMany({
        data: rows.map((entry) => ({
          id: newId(),
          organizationId: entry.organizationId,
          actorUserId: entry.actorUserId ?? null,
          section: clip(entry.section || 'app', MAX_SECTION),
          message: clip(entry.message || 'Unknown error.', MAX_MESSAGE),
          payload: sanitizePayload(entry.payload) as never,
        })),
      });
    } catch (error) {
      this.logger.warn(
        `Could not persist error log batch: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async listBySectionPrefix(
    organizationId: string,
    sectionPrefix: string,
    since?: Date | null,
    take = 5_000,
  ): Promise<ErrorLogRecord[]> {
    const prefix = sectionPrefix.trim();
    if (!prefix) {
      return [];
    }
    try {
      const rows = await this.prisma.errorLog.findMany({
        where: {
          organizationId,
          section: { startsWith: prefix },
          ...(since ? { createdAt: { gte: since } } : {}),
        },
        orderBy: { createdAt: 'asc' },
        take,
      });
      return rows.map((row) => this.toRecord(row));
    } catch (error) {
      this.logger.warn(
        `Could not list error logs: ${error instanceof Error ? error.message : String(error)}`,
      );
      return [];
    }
  }

  async list(
    organizationId: string,
    query: Record<string, string | undefined>,
  ) {
    const list = parseListQuery(query);
    const q = query.q?.trim();
    const section = query.section?.trim();
    const extras = columnClauses(list.columns, {
      section: (value) => ({ section: insensitiveContains(value) }),
      message: (value) => ({ message: insensitiveContains(value) }),
    });
    const where = {
      organizationId,
      ...(section ? { section: { contains: section, mode: 'insensitive' as const } } : {}),
      ...(q
        ? {
            OR: [
              { message: { contains: q, mode: 'insensitive' as const } },
              { section: { contains: q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
      ...(extras.length > 0 ? { AND: extras } : {}),
    };
    try {
      const [total, rows] = await this.prisma.$transaction([
        this.prisma.errorLog.count({ where }),
        this.prisma.errorLog.findMany({
          where,
          orderBy:
            list.sort === 'when' && list.order
              ? { createdAt: list.order }
              : orderByField(list.sort, list.order, ['section', 'message', 'createdAt'], { createdAt: 'desc' }),
          skip: list.skip,
          take: list.pageSize,
        }),
      ]);
      return {
        data: rows.map((row) => this.toRecord(row)),
        pagination: paginationMeta(list.page, list.pageSize, total),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/error_logs/i.test(message) && /does not exist/i.test(message)) {
        this.logger.warn('error_logs table is missing; returning an empty list until migrate creates it.');
        return { data: [], pagination: paginationMeta(list.page, list.pageSize, 0) };
      }
      throw error;
    }
  }

  private toRecord(row: {
    id: string;
    section: string;
    message: string;
    payload: unknown;
    requestId: string | null;
    actorUserId: string | null;
    createdAt: Date;
  }): ErrorLogRecord {
    return {
      id: row.id,
      section: row.section,
      message: row.message,
      payload: row.payload,
      requestId: row.requestId,
      actorUserId: row.actorUserId,
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    };
  }
}

export function sanitizePayload(value: unknown, depth = 0): unknown {
  if (depth > 5) {
    return '[truncated]';
  }
  if (value == null) {
    return {};
  }
  if (typeof value === 'string') {
    return clip(value, 2_000);
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 40).map((item) => sanitizePayload(item, depth + 1));
  }
  if (typeof value !== 'object') {
    return String(value);
  }
  const next: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_KEY.test(key)) {
      next[key] = '[redacted]';
      continue;
    }
    next[key] = sanitizePayload(item, depth + 1);
  }
  const encoded = JSON.stringify(next);
  if (encoded.length <= MAX_JSON) {
    return next;
  }
  return { truncated: true, preview: clip(encoded, MAX_JSON) };
}

function clip(value: string, max: number) {
  const trimmed = value.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}
