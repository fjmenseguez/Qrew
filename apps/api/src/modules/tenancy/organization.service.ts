import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { notFound } from '../../common/app.exception.js';

@Injectable()
export class OrganizationService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  async get(organizationId: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });
    if (!organization) {
      throw notFound();
    }
    return {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      timezone: organization.timezone,
      locale: organization.locale,
      currency: organization.currency,
    };
  }

  async update(
    organizationId: string,
    actorUserId: string,
    patch: { name?: string; timezone?: string; locale?: string; currency?: string },
  ) {
    const organization = await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        ...patch,
        updatedBy: actorUserId,
      },
    });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'organization.updated',
      resourceType: 'organization',
      resourceId: organizationId,
    });
    return {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      timezone: organization.timezone,
      locale: organization.locale,
      currency: organization.currency,
    };
  }
}
