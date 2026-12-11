import { Inject, Injectable } from '@nestjs/common';
import type { ApiKeyCreatedRecord, ApiKeyRecord } from '@qrew/types';
import { conflict, notFound, unauthenticated, validationError } from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import { hashToken, randomToken, tokensMatch } from '../../common/tokens.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { TenantContextService } from '../tenancy/tenant-context.service.js';
import type { RequestContext } from '../../common/request-context.js';

const PREFIX_LENGTH = 12;

@Injectable()
export class ApiKeyService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(TenantContextService) private readonly tenants: TenantContextService,
  ) {}

  async list(organizationId: string): Promise<ApiKeyRecord[]> {
    const rows = await this.prisma.organizationApiKey.findMany({
      where: { organizationId },
      include: { role: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.toRecord(row));
  }

  async create(
    organizationId: string,
    actorUserId: string,
    body: { name?: string; roleKey?: string; expiresAt?: string },
  ): Promise<ApiKeyCreatedRecord> {
    const name = body.name?.trim();
    if (!name) {
      throw validationError('name is required.');
    }
    const roleKey = body.roleKey?.trim() || 'recruiter';
    const role = await this.prisma.role.findUnique({
      where: { organizationId_key: { organizationId, key: roleKey } },
    });
    if (!role) {
      throw validationError('Unknown role.');
    }
    const token = `qrew_${randomToken()}`;
    const prefix = token.slice(0, PREFIX_LENGTH);
    const existing = await this.prisma.organizationApiKey.findUnique({ where: { prefix } });
    if (existing) {
      throw conflict('Could not issue a unique API key. Try again.');
    }
    const row = await this.prisma.organizationApiKey.create({
      data: {
        id: newId(),
        organizationId,
        name,
        prefix,
        secretHash: hashToken(token),
        roleId: role.id,
        expiresAt: this.parseDate(body.expiresAt),
        createdBy: actorUserId,
      },
      include: { role: true },
    });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'ApiKeyCreated',
      resourceType: 'api_key',
      resourceId: row.id,
    });
    return { ...this.toRecord(row), token };
  }

  async revoke(organizationId: string, actorUserId: string, id: string) {
    const existing = await this.prisma.organizationApiKey.findFirst({ where: { id, organizationId } });
    if (!existing) {
      throw notFound('API key not found.');
    }
    if (existing.revokedAt) {
      return this.toRecord({ ...existing, role: { key: '' } });
    }
    const row = await this.prisma.organizationApiKey.update({
      where: { id },
      data: { revokedAt: new Date() },
      include: { role: true },
    });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'ApiKeyRevoked',
      resourceType: 'api_key',
      resourceId: id,
    });
    return this.toRecord(row);
  }

  async authenticate(token: string): Promise<RequestContext> {
    const prefix = token.slice(0, PREFIX_LENGTH);
    const row = await this.prisma.organizationApiKey.findUnique({
      where: { prefix },
      include: {
        role: { include: { permissions: true } },
      },
    });
    if (!row || row.revokedAt || !tokensMatch(row.secretHash, hashToken(token))) {
      throw unauthenticated('Invalid API key.');
    }
    if (row.expiresAt && row.expiresAt.getTime() < Date.now()) {
      throw unauthenticated('API key has expired.');
    }
    const base = await this.tenants.resolve(row.createdBy, row.organizationId);
    await this.prisma.organizationApiKey.update({
      where: { id: row.id },
      data: { lastUsedAt: new Date() },
    });
    return {
      ...base,
      roles: [row.role.key],
      permissions: row.role.permissions.map((item) => item.permissionKey),
    };
  }

  private parseDate(value?: string) {
    if (!value) {
      return null;
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      throw validationError('Invalid expiresAt.');
    }
    return parsed;
  }

  private toRecord(row: {
    id: string;
    name: string;
    prefix: string;
    lastUsedAt: Date | null;
    expiresAt: Date | null;
    revokedAt: Date | null;
    createdAt: Date;
    role: { key: string };
  }): ApiKeyRecord {
    return {
      id: row.id,
      name: row.name,
      prefix: row.prefix,
      roleKey: row.role.key,
      lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      revokedAt: row.revokedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
