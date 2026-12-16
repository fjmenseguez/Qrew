import { Inject, Injectable } from '@nestjs/common';
import {
  MODULE_KEYS,
  PERMISSIONS,
  type GlobalSearchItem,
  type GlobalSearchResult,
} from '@qrew/types';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import type { RequestContext } from '../../common/request-context.js';

@Injectable()
export class SearchService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async search(ctx: RequestContext, rawQuery: string, rawLimit?: number): Promise<GlobalSearchResult> {
    const query = rawQuery.trim();
    const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? Number(rawLimit) : 8, 1), 20);
    if (query.length < 2) {
      return { query, items: [] };
    }

    const perEntity = Math.max(2, Math.ceil(limit / 3));
    const modules = new Set(ctx.modules);
    const permissions = new Set(ctx.permissions);
    const orgId = ctx.organizationId;

    const tasks: Promise<GlobalSearchItem[]>[] = [];

    if (modules.has(MODULE_KEYS.RECRUITING) && permissions.has(PERMISSIONS.CANDIDATES_READ)) {
      tasks.push(
        this.prisma.candidate
          .findMany({
            where: {
              organizationId: orgId,
              deletedAt: null,
              OR: [
                { firstName: { contains: query, mode: 'insensitive' } },
                { lastName: { contains: query, mode: 'insensitive' } },
                { email: { contains: query, mode: 'insensitive' } },
                { currentTitle: { contains: query, mode: 'insensitive' } },
              ],
            },
            take: perEntity,
            orderBy: { updatedAt: 'desc' },
            select: { id: true, firstName: true, lastName: true, email: true, currentTitle: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              id: r.id,
              type: 'candidate' as const,
              title: `${r.firstName} ${r.lastName}`.trim(),
              subtitle: r.currentTitle ?? r.email ?? null,
              href: `/recruiting/candidates/${r.id}`,
            })),
          ),
      );
    }

    if (modules.has(MODULE_KEYS.RECRUITING) && permissions.has(PERMISSIONS.JOBS_READ)) {
      tasks.push(
        this.prisma.job
          .findMany({
            where: {
              organizationId: orgId,
              deletedAt: null,
              OR: [
                { title: { contains: query, mode: 'insensitive' } },
                { location: { contains: query, mode: 'insensitive' } },
              ],
            },
            take: perEntity,
            orderBy: { updatedAt: 'desc' },
            select: { id: true, title: true, location: true, status: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              id: r.id,
              type: 'job' as const,
              title: r.title,
              subtitle: [r.location, r.status].filter(Boolean).join(' · ') || null,
              href: `/recruiting/jobs/${r.id}`,
            })),
          ),
      );
    }

    if (modules.has(MODULE_KEYS.CRM) && permissions.has(PERMISSIONS.ACCOUNTS_READ)) {
      tasks.push(
        this.prisma.account
          .findMany({
            where: {
              organizationId: orgId,
              deletedAt: null,
              OR: [
                { name: { contains: query, mode: 'insensitive' } },
                { industry: { contains: query, mode: 'insensitive' } },
              ],
            },
            take: perEntity,
            orderBy: { updatedAt: 'desc' },
            select: { id: true, name: true, industry: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              id: r.id,
              type: 'account' as const,
              title: r.name,
              subtitle: r.industry ?? null,
              href: `/crm/accounts/${r.id}`,
            })),
          ),
      );
    }

    if (modules.has(MODULE_KEYS.CRM) && permissions.has(PERMISSIONS.CONTACTS_READ)) {
      tasks.push(
        this.prisma.contact
          .findMany({
            where: {
              organizationId: orgId,
              deletedAt: null,
              OR: [
                { firstName: { contains: query, mode: 'insensitive' } },
                { lastName: { contains: query, mode: 'insensitive' } },
                { email: { contains: query, mode: 'insensitive' } },
              ],
            },
            take: perEntity,
            orderBy: { updatedAt: 'desc' },
            select: { id: true, firstName: true, lastName: true, email: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              id: r.id,
              type: 'contact' as const,
              title: `${r.firstName} ${r.lastName}`.trim(),
              subtitle: r.email ?? null,
              href: `/crm/contacts/${r.id}`,
            })),
          ),
      );
    }

    if (modules.has(MODULE_KEYS.TALENT) && permissions.has(PERMISSIONS.TALENT_READ)) {
      tasks.push(
        this.prisma.talentProfile
          .findMany({
            where: {
              organizationId: orgId,
              deletedAt: null,
              OR: [
                { firstName: { contains: query, mode: 'insensitive' } },
                { lastName: { contains: query, mode: 'insensitive' } },
                { email: { contains: query, mode: 'insensitive' } },
                { jobTitle: { contains: query, mode: 'insensitive' } },
              ],
            },
            take: perEntity,
            orderBy: { updatedAt: 'desc' },
            select: { id: true, firstName: true, lastName: true, email: true, jobTitle: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              id: r.id,
              type: 'talent' as const,
              title: `${r.firstName} ${r.lastName}`.trim(),
              subtitle: r.jobTitle ?? r.email ?? null,
              href: `/talent/people/${r.id}`,
            })),
          ),
      );
    }

    if (modules.has(MODULE_KEYS.DELIVERY) && permissions.has(PERMISSIONS.DELIVERY_READ)) {
      tasks.push(
        this.prisma.deliveryProject
          .findMany({
            where: {
              organizationId: orgId,
              deletedAt: null,
              OR: [
                { name: { contains: query, mode: 'insensitive' } },
                { managerName: { contains: query, mode: 'insensitive' } },
              ],
            },
            take: perEntity,
            orderBy: { updatedAt: 'desc' },
            select: { id: true, name: true, status: true },
          })
          .then((rows) =>
            rows.map((r) => ({
              id: r.id,
              type: 'project' as const,
              title: r.name,
              subtitle: r.status ?? null,
              href: `/delivery/projects/${r.id}`,
            })),
          ),
      );
    }

    const groups = await Promise.all(tasks);
    return {
      query,
      items: groups.flat().slice(0, limit),
    };
  }
}
