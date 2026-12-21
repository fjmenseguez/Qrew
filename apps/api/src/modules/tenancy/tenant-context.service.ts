import { Inject, Injectable } from '@nestjs/common';
import { PERMISSIONS, ROLE_KEYS } from '@qrew/types';
import { notFound, unauthenticated } from '../../common/app.exception.js';
import type { RequestContext } from '../../common/request-context.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { EntitlementService } from '../entitlements/entitlement.service.js';
import { sortRoleKeys } from './membership-roles.js';
import { ensureOrganizationRoleTemplates } from './provision-organization.js';

@Injectable()
export class TenantContextService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EntitlementService) private readonly entitlements: EntitlementService,
  ) {}

  async resolve(userId: string, organizationId: string): Promise<RequestContext> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status === 'DEACTIVATED' || user.status === 'SUSPENDED') {
      throw unauthenticated('Session is no longer valid.');
    }
    if (user.status !== 'ACTIVE') {
      throw unauthenticated('Account is not active.');
    }

    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });
    if (!organization || organization.status !== 'ACTIVE') {
      throw notFound();
    }

    await ensureOrganizationRoleTemplates(this.prisma, organizationId);

    const membership = await this.prisma.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      include: {
        roles: {
          include: {
            role: { include: { permissions: true } },
          },
        },
      },
    });

    if (!membership || membership.status !== 'ACTIVE') {
      throw notFound();
    }

    const roles = sortRoleKeys(membership.roles.map((item) => String(item.role.key)));
    const permissions = [
      ...new Set(
        membership.roles.flatMap((item) =>
          item.role.permissions.map((row: { permissionKey: string }) => row.permissionKey),
        ),
      ),
    ];
    if (roles.includes(ROLE_KEYS.ADMIN) && !permissions.includes(PERMISSIONS.ERROR_LOGS_READ)) {
      permissions.push(PERMISSIONS.ERROR_LOGS_READ);
    }
    const modules = await this.entitlements.enabledModuleKeys(organizationId);
    const features = await this.entitlements.enabledFeatureKeys(organizationId);

    return {
      requestId: '',
      userId,
      organizationId,
      membershipId: membership.id,
      roles: roles as string[],
      permissions: permissions as string[],
      modules,
      features,
    };
  }

  hasPermission(context: RequestContext, permission: string) {
    return context.permissions.includes(permission);
  }
}
