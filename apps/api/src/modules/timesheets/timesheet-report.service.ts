import { Inject, Injectable } from '@nestjs/common';
import { canViewTalentCompensation, MODULE_KEYS, PERMISSIONS, type TimesheetHoursReport } from '@qrew/types';
import { forbidden, validationError } from '../../common/app.exception.js';
import type { RequestContext } from '../../common/request-context.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { buildHoursReport, groupProjectTasks, monthBounds } from './timesheet-report.js';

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

    const [people, allocations, sheets] = await Promise.all([
      this.prisma.talentProfile.findMany({
        where: { organizationId: context.organizationId, deletedAt: null, status: 'ACTIVE' },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          hoursPerWorkday: true,
          clientBillRate: true,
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
          projectId: true,
          billingRate: true,
          project: {
            select: {
              id: true,
              accountId: true,
              account: { select: { id: true, name: true } },
            },
          },
        },
      }),
      this.prisma.timesheet.findMany({
        where: {
          organizationId: context.organizationId,
          periodEnd: { gte: bounds.start },
          periodStart: { lte: bounds.end },
        },
        select: { id: true, talentProfileId: true },
      }),
    ]);

    const sheetIds = sheets.map((sheet) => sheet.id);
    const talentBySheet = new Map(sheets.map((sheet) => [sheet.id, sheet.talentProfileId]));
    const rawEntries =
      sheetIds.length === 0
        ? []
        : await this.prisma.timesheetEntry.findMany({
            where: {
              timesheetId: { in: sheetIds },
              workDate: { gte: bounds.start, lte: bounds.end },
            },
            select: {
              minutes: true,
              billable: true,
              locked: true,
              description: true,
              projectId: true,
              timesheetId: true,
              project: {
                select: {
                  id: true,
                  name: true,
                  accountId: true,
                  billRate: true,
                  billRatePeriod: true,
                  account: { select: { id: true, name: true } },
                },
              },
            },
          });

    const projectIds = [
      ...new Set(rawEntries.map((entry) => entry.projectId).filter((id): id is string => Boolean(id))),
    ];
    const tasks =
      !includeAmounts || projectIds.length === 0
        ? []
        : await this.prisma.deliveryProjectTask.findMany({
            where: { projectId: { in: projectIds } },
            select: { projectId: true, name: true, billRate: true, billable: true },
          });
    const tasksByProject = groupProjectTasks(tasks);

    return buildHoursReport({
      month,
      includeAmounts,
      people,
      allocations,
      entries: rawEntries.map((entry) => ({
        minutes: entry.minutes,
        billable: entry.billable,
        locked: entry.locked,
        description: entry.description,
        projectId: entry.projectId,
        timesheet: { talentProfileId: talentBySheet.get(entry.timesheetId) ?? '' },
        project: entry.project
          ? { ...entry.project, tasks: tasksByProject.get(entry.project.id) ?? [] }
          : null,
      })),
    });
  }
}
