import { Inject, Injectable } from '@nestjs/common';
import { ROLE_KEYS } from '@qrew/types';
import type { MembershipStatus, Prisma } from '@qrew/database';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { validationError } from '../../common/app.exception.js';
import {
  columnClauses,
  insensitiveContains,
  paginationMeta,
  parseListQuery,
} from '../../common/pagination.js';
import { sortRoleKeys } from './membership-roles.js';

const ASSIGNABLE_ROLE_KEYS = new Set<string>(Object.values(ROLE_KEYS));

@Injectable()
export class MembershipService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async list(
    organizationId: string,
    query: Record<string, string | undefined> = {},
  ) {
    const list = parseListQuery(query);
    const q = query.q?.trim();
    const status: MembershipStatus | undefined =
      query.status === 'ACTIVE' || query.status === 'DISABLED' ? query.status : undefined;
    const extras = columnClauses(list.columns, {
      name: (value) => ({ user: { name: insensitiveContains(value) } }),
      email: (value) => ({ user: { email: insensitiveContains(value) } }),
      status: (value) =>
        value === 'ACTIVE' || value === 'DISABLED' ? { status: value as MembershipStatus } : null,
      joinedAt: (value) => ({ createdAt: { gte: new Date(value) } }),
    });
    const where: Prisma.MembershipWhereInput = {
      organizationId,
      ...(status ? { status } : {}),
      ...(q
        ? {
            OR: [
              { user: { name: { contains: q, mode: 'insensitive' as const } } },
              { user: { email: { contains: q, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
      ...(extras.length > 0 ? { AND: extras } : {}),
    };
    const orderBy =
      list.sort === 'name' && list.order
        ? { user: { name: list.order } }
        : list.sort === 'email' && list.order
          ? { user: { email: list.order } }
          : list.sort === 'status' && list.order
            ? { status: list.order }
            : list.sort === 'joinedAt' && list.order
              ? { createdAt: list.order }
              : { createdAt: 'asc' as const };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.membership.count({ where }),
      this.prisma.membership.findMany({
        where,
        include: {
          user: true,
          roles: { include: { role: true } },
        },
        orderBy,
        skip: list.skip,
        take: list.pageSize,
      }),
    ]);

    const userIds = rows.map((row) => row.userId);
    const emails = rows.map((row) => row.user.email.toLowerCase());
    const talent =
      userIds.length === 0
        ? []
        : await this.prisma.talentProfile.findMany({
            where: {
              organizationId,
              deletedAt: null,
              OR: [{ userId: { in: userIds } }, { email: { in: emails } }],
            },
            select: { userId: true, email: true, personalEmail: true },
          });
    const personalByUserId = new Map(
      talent.filter((row) => row.userId && row.personalEmail).map((row) => [row.userId as string, row.personalEmail]),
    );
    const personalByEmail = new Map(
      talent.filter((row) => row.personalEmail).map((row) => [row.email.toLowerCase(), row.personalEmail]),
    );

    return {
      data: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        name: row.user.name,
        email: row.user.email,
        personalEmail:
          personalByUserId.get(row.userId) ?? personalByEmail.get(row.user.email.toLowerCase()) ?? null,
        status: row.status,
        roles: sortRoleKeys(row.roles.map((item) => item.role.key)),
        joinedAt: row.createdAt.toISOString(),
      })),
      pagination: paginationMeta(list.page, list.pageSize, total),
    };
  }

  async findById(organizationId: string, membershipId: string) {
    return this.prisma.membership.findFirst({
      where: { id: membershipId, organizationId },
    });
  }

  async setStatus(
    organizationId: string,
    actorUserId: string,
    membershipId: string,
    status: 'ACTIVE' | 'DISABLED',
  ) {
    const membership = await this.findById(organizationId, membershipId);
    if (!membership) {
      return null;
    }
    if (membership.userId === actorUserId && status === 'DISABLED') {
      throw validationError('You cannot disable your own membership.');
    }

    const updated = await this.prisma.membership.update({
      where: { id: membership.id },
      data: { status, updatedBy: actorUserId },
    });

    if (status === 'DISABLED') {
      await this.prisma.session.updateMany({
        where: { userId: membership.userId, organizationId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await this.audit.record({
      organizationId,
      actorUserId,
      action: status === 'DISABLED' ? 'membership.disabled' : 'membership.enabled',
      resourceType: 'membership',
      resourceId: membership.id,
    });

    return updated;
  }

  async setRole(
    organizationId: string,
    actorUserId: string,
    membershipId: string,
    roleKey: string,
  ) {
    return this.setRoles(organizationId, actorUserId, membershipId, [roleKey]);
  }

  async setRoles(
    organizationId: string,
    actorUserId: string,
    membershipId: string,
    roleKeys: string[],
  ) {
    const membership = await this.prisma.membership.findFirst({
      where: { id: membershipId, organizationId },
      include: { roles: { include: { role: true } } },
    });
    if (!membership) {
      return null;
    }

    const normalized = [...new Set(roleKeys.map((key) => key.trim().toLowerCase()).filter(Boolean))];
    if (normalized.length === 0) {
      throw validationError('Select at least one role.');
    }
    for (const key of normalized) {
      if (!ASSIGNABLE_ROLE_KEYS.has(key)) {
        throw validationError(`Unknown role: ${key}`);
      }
    }

    const roles = await this.prisma.role.findMany({
      where: { organizationId, key: { in: normalized } },
    });
    if (roles.length !== normalized.length) {
      const found = new Set(roles.map((row) => row.key));
      const missing = normalized.filter((key) => !found.has(key));
      throw validationError(`Unknown role: ${missing[0]}`);
    }

    const currentKeys = membership.roles.map((row) => row.role.key);
    const removingAdmin =
      currentKeys.includes(ROLE_KEYS.ADMIN) && !normalized.includes(ROLE_KEYS.ADMIN);
    if (membership.userId === actorUserId && removingAdmin) {
      const adminCount = await this.prisma.membershipRole.count({
        where: {
          role: { organizationId, key: ROLE_KEYS.ADMIN },
          membership: { organizationId, status: 'ACTIVE', NOT: { id: membership.id } },
        },
      });
      if (adminCount === 0) {
        throw validationError('You cannot remove your own admin role while you are the only admin.');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.membershipRole.deleteMany({ where: { membershipId: membership.id } });
      await tx.membershipRole.createMany({
        data: roles.map((role) => ({ membershipId: membership.id, roleId: role.id })),
      });
      await tx.membership.update({
        where: { id: membership.id },
        data: { updatedBy: actorUserId },
      });
      await tx.session.updateMany({
        where: { userId: membership.userId, organizationId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'membership.role_updated',
      resourceType: 'membership',
      resourceId: membership.id,
      metadata: { roleKeys: normalized },
    });

    return membership;
  }

  async remove(organizationId: string, actorUserId: string, membershipId: string) {
    const membership = await this.findById(organizationId, membershipId);
    if (!membership) {
      return null;
    }
    if (membership.userId === actorUserId) {
      throw validationError('You cannot remove your own membership.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.session.updateMany({
        where: { userId: membership.userId, organizationId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.membership.delete({ where: { id: membership.id } });
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'membership.removed',
      resourceType: 'membership',
      resourceId: membership.id,
    });

    return { removed: true };
  }
}
