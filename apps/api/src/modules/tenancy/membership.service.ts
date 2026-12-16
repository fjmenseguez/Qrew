import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { validationError } from '../../common/app.exception.js';

@Injectable()
export class MembershipService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async list(organizationId: string) {
    const rows = await this.prisma.membership.findMany({
      where: { organizationId },
      include: {
        user: true,
        roles: { include: { role: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      name: row.user.name,
      email: row.user.email,
      status: row.status,
      roles: row.roles.map((item) => item.role.key),
      joinedAt: row.createdAt.toISOString(),
    }));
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
    const membership = await this.findById(organizationId, membershipId);
    if (!membership) {
      return null;
    }
    const role = await this.prisma.role.findUnique({
      where: { organizationId_key: { organizationId, key: roleKey } },
    });
    if (!role) {
      throw validationError(`Unknown role: ${roleKey}`);
    }
    if (membership.userId === actorUserId && roleKey !== 'admin') {
      throw validationError('You cannot remove your own admin role.');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.membershipRole.deleteMany({ where: { membershipId: membership.id } });
      await tx.membershipRole.create({
        data: { membershipId: membership.id, roleId: role.id },
      });
      await tx.membership.update({
        where: { id: membership.id },
        data: { updatedBy: actorUserId },
      });
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'membership.role_updated',
      resourceType: 'membership',
      resourceId: membership.id,
      metadata: { roleKey },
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
