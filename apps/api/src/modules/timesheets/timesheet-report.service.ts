import { Inject, Injectable } from '@nestjs/common';
import { canViewTalentCompensation, MODULE_KEYS, PERMISSIONS, type TimesheetHoursReport } from '@qrew/types';
import { forbidden, validationError } from '../../common/app.exception.js';
import type { RequestContext } from '../../common/request-context.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { buildHoursReport, monthBounds } from './timesheet-report.js';

@Injectable()
export class TimesheetReportService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async hoursReport(context: RequestContext, monthRaw?: string): Promise<TimesheetHoursReport> {
    if (!context.permissions.includes(PERMISSIONS.TIMESHEETS_READ)) {
      throw forbidden('You do not have permission to view org timesheet reports.');
    }
    if (!context.modules.includes(MODULE_KEYS.TIMESHEETS)) {
      throw forbidden('Timesheets is not enabled.');
    }
    const month = monthRaw?.trim() || new Date().toISOString().slice(0, 7);
    let bounds: { start: Date; end: Date };
    try {
      bounds = monthBounds(month);
    } catch {
      throw validationError('month must use YYYY-MM format.');
    }
    const includeAmounts =
      context.permissions.includes(PERMISSIONS.FINANCE_READ) || canViewTalentCompensation(context.roles);

    const [people, allocations, entries] = await Promise.all([
      this.prisma.talentProfile.findMany({
        where: { organizationId: context.organizationId, deletedAt: null, status: 'ACTIVE' },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          clientBillRate: true,
          hoursPerWorkday: true,
        },
      }),
      this.prisma.allocation.findMany({
        where: {
          organizationId: context.organizationId,
          status: 'ACTIVE',
          projectId: { not: null },
          startDate: { lte: bounds.end },
          OR: [{ endDate: null }, { endDate: { gte: bounds.start } }],
        },
        select: {
          talentProfileId: true,
          billingRate: true,
          projectId: true,
          project: {
            select: {
              id: true,
              accountId: true,
              account: { select: { id: true, name: true } },
            },
          },
        },
      }),
      this.prisma.timesheetEntry.findMany({
        where: {
          workDate: { gte: bounds.start, lte: bounds.end },
          timesheet: { organizationId: context.organizationId },
        },
        select: {
          minutes: true,
          billable: true,
          description: true,
          projectId: true,
          timesheet: { select: { talentProfileId: true } },
          project: {
            select: {
              id: true,
              name: true,
              accountId: true,
              billRate: true,
              billRatePeriod: true,
              currency: true,
              account: { select: { id: true, name: true } },
              tasks: { select: { name: true, billRate: true, billable: true } },
            },
          },
        },
      }),
    ]);

    return buildHoursReport({ month, includeAmounts, people, allocations, entries });
  }
}
