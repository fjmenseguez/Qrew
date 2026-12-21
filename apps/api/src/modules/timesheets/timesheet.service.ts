import { Inject, Injectable } from '@nestjs/common';
import {
  FEATURE_KEYS,
  MODULE_KEYS,
  PERMISSIONS,
  type HolidayCalendarRecord,
  type HumandImportResult,
  type OrganizationHolidayRecord,
  type TimesheetEntryRecord,
  type TimesheetListItem,
  type TimesheetAccountCapacity,
  type TimesheetMonthGrid,
  type TimesheetMonthSummary,
  type TimesheetOptions,
  type TimesheetProjectOption,
  type TimesheetQuickWeekResult,
  type TimesheetRecord,
  type TimesheetSnapshot,
} from '@qrew/types';
import type { Prisma } from '@qrew/database';
import { conflict, featureNotEnabled, forbidden, notFound, validationError } from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import {
  columnClauses,
  insensitiveContains,
  orderByField,
  paginationMeta,
  parseListQuery,
} from '../../common/pagination.js';
import type { RequestContext } from '../../common/request-context.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { DomainEventService } from '../events/domain-event.service.js';
import { holidaySourceCountries, normalizeCountryList } from './holiday-country.js';
import { matchesHoursCell } from './timesheet-entries.js';
import {
  accountTargetMinutes,
  clampHoursPerWorkday,
  countWorkingDays,
  isoDateUtc,
  keepOnPartialSubmit,
  monthlyTargetMinutes,
  utcTodayIso,
} from './timesheet-capacity.js';

const STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'] as const;
const MAX_MINUTES_PER_DAY = 12 * 60;
const DEFAULT_BASIC_ITEMS = [
  'PTO / Vacation',
  'Holiday',
  'Sick Leave',
  'Internal / Admin',
  'Training',
];

@Injectable()
export class TimesheetService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(DomainEventService) private readonly events: DomainEventService,
  ) {}

  async snapshot(organizationId: string): Promise<TimesheetSnapshot> {
    const groups = await this.prisma.timesheet.groupBy({
      by: ['status'],
      where: { organizationId },
      _count: { id: true },
      orderBy: { status: 'asc' },
    });
    const countFor = (status: (typeof STATUSES)[number]) =>
      groups.find((row) => row.status === status)?._count.id ?? 0;
    return {
      draftCount: countFor('DRAFT'),
      submittedCount: countFor('SUBMITTED'),
      approvedCount: countFor('APPROVED'),
      rejectedCount: countFor('REJECTED'),
    };
  }

  private isEmployeeOnlyRead(context: RequestContext): boolean {
    return (
      !context.permissions.includes(PERMISSIONS.TIMESHEETS_READ) &&
      context.permissions.includes(PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER)
    );
  }

  private isEmployeeOnlyWrite(context: RequestContext): boolean {
    return (
      !context.permissions.includes(PERMISSIONS.TIMESHEETS_WRITE) &&
      context.permissions.includes(PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER)
    );
  }

  private canAdminEdit(context: RequestContext): boolean {
    return (
      context.permissions.includes(PERMISSIONS.TIMESHEETS_APPROVE) &&
      context.permissions.includes(PERMISSIONS.TIMESHEETS_WRITE)
    );
  }

  private async resolveOwnTalentProfileId(
    organizationId: string,
    userId: string,
    autoCreate: boolean,
  ): Promise<string | null> {
    const byUser = await this.prisma.talentProfile.findFirst({
      where: { organizationId, userId, deletedAt: null },
      select: { id: true },
    });
    if (byUser) {
      return byUser.id;
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true },
    });
    if (!user) {
      return null;
    }
    const byEmail = await this.prisma.talentProfile.findFirst({
      where: { organizationId, email: user.email, deletedAt: null },
      select: { id: true, userId: true },
    });
    if (byEmail) {
      if (!byEmail.userId) {
        await this.prisma.talentProfile.update({
          where: { id: byEmail.id },
          data: { userId: user.id },
        });
      }
      return byEmail.id;
    }
    if (!autoCreate) {
      return null;
    }
    const parts = user.name.trim().split(/\s+/);
    const firstName = parts[0] || user.email.split('@')[0] || 'Employee';
    const lastName = parts.slice(1).join(' ') || 'User';
    const created = await this.prisma.talentProfile.create({
      data: {
        id: newId(),
        organizationId,
        userId: user.id,
        firstName,
        lastName,
        email: user.email,
        createdBy: user.id,
        updatedBy: user.id,
      },
      select: { id: true },
    });
    return created.id;
  }

  async getBasicItems(organizationId: string): Promise<string[]> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { timesheetBasicItems: true },
    });
    const raw = org?.timesheetBasicItems;
    if (Array.isArray(raw)) {
      const cleaned = raw
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean);
      if (cleaned.length > 0) {
        return cleaned;
      }
    }
    return [...DEFAULT_BASIC_ITEMS];
  }

  async saveBasicItems(organizationId: string, actorUserId: string, rawItems: unknown): Promise<string[]> {
    if (!Array.isArray(rawItems)) {
      throw validationError('items must be an array of strings.');
    }
    const cleaned = [
      ...new Set(
        rawItems
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter((item) => item.length > 0 && item.length <= 80),
      ),
    ];
    if (cleaned.length === 0) {
      throw validationError('Provide at least one basic item.');
    }
    if (cleaned.length > 30) {
      throw validationError('Maximum 30 basic items allowed.');
    }
    await this.prisma.organization.update({
      where: { id: organizationId },
      data: {
        timesheetBasicItems: cleaned as unknown as Prisma.InputJsonValue,
        updatedBy: actorUserId,
      },
    });
    return cleaned;
  }

  async options(
    context: RequestContext,
    requestedTalentProfileId?: string,
    rawPeriodStart?: string,
  ): Promise<TimesheetOptions> {
    const ownTalentProfileId = await this.resolveOwnTalentProfileId(
      context.organizationId,
      context.userId,
      false,
    );
    const targetTalentId = this.isEmployeeOnlyRead(context)
      ? ownTalentProfileId
      : (requestedTalentProfileId?.trim() || ownTalentProfileId);

    const rangeStart = rawPeriodStart?.trim()
      ? this.startOfWeek(this.requireDate(rawPeriodStart, 'periodStart'))
      : null;
    const rangeEnd = rangeStart ? new Date(rangeStart.getTime() + 6 * 86_400_000) : null;

    const [basicItems, activeAllocations, assignedMemberships, holidayCalendars, talentPrefs] =
      await Promise.all([
      this.getBasicItems(context.organizationId),
      targetTalentId && context.modules.includes(MODULE_KEYS.DELIVERY)
        ? this.prisma.allocation.findMany({
            where: {
              organizationId: context.organizationId,
              talentProfileId: targetTalentId,
              status: 'ACTIVE',
              projectId: { not: null },
              ...(rangeStart && rangeEnd
                ? {
                    startDate: { lte: rangeEnd },
                    OR: [{ endDate: null }, { endDate: { gte: rangeStart } }],
                  }
                : {}),
              project: { organizationId: context.organizationId, deletedAt: null },
            },
            include: {
              project: {
                select: {
                  id: true,
                  name: true,
                  account: { select: { name: true } },
                  tasks: {
                    orderBy: { sortOrder: 'asc' },
                    select: { id: true, name: true, billable: true },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
      targetTalentId && context.modules.includes(MODULE_KEYS.DELIVERY)
        ? this.prisma.deliveryProjectMember.findMany({
            where: {
              talentProfileId: targetTalentId,
              project: { organizationId: context.organizationId, deletedAt: null },
            },
            select: {
              project: {
                select: {
                  id: true,
                  name: true,
                  account: { select: { name: true } },
                  tasks: {
                    orderBy: { sortOrder: 'asc' },
                    select: { id: true, name: true, billable: true },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
      this.prisma.organizationHolidayCalendar.findMany({
        where: { organizationId: context.organizationId },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, countries: true, memberCountries: true },
      }),
      targetTalentId
        ? this.prisma.talentProfile.findFirst({
            where: { id: targetTalentId, organizationId: context.organizationId, deletedAt: null },
            select: { timesheetCopyLastWeek: true, holidayCalendarId: true, hoursPerWorkday: true },
          })
        : Promise.resolve(null),
    ]);

    const defaultTasks = [
      { id: 'default-1', name: '1.Regular', billable: true },
      { id: 'default-2', name: '2.Overtime', billable: true },
      { id: 'default-3', name: '3.Internal Projects', billable: false },
      { id: 'default-4', name: '4.PTO', billable: false },
      { id: 'default-5', name: '5.Candidate Interview', billable: false },
      { id: 'default-6', name: '6.Bench', billable: false },
      { id: 'default-7', name: '7.Holiday', billable: false },
      { id: 'default-8', name: 'Unpaid Time Off', billable: false },
    ];
    const tasksOrDefault = (
      tasks: Array<{ id: string; name: string; billable: boolean }> | null | undefined,
    ) => (Array.isArray(tasks) && tasks.length > 0 ? tasks : defaultTasks);

    const byProject = new Map<string, TimesheetProjectOption>();
    for (const alloc of activeAllocations) {
      if (!alloc.project) continue;
      const existing = byProject.get(alloc.project.id);
      const nextPercent = (existing?.allocationPercent ?? 0) + alloc.percent;
      byProject.set(alloc.project.id, {
        id: alloc.project.id,
        name: alloc.project.name,
        accountName: alloc.project.account?.name ?? null,
        allocationPercent: nextPercent,
        startDate: alloc.startDate.toISOString().slice(0, 10),
        endDate: alloc.endDate ? alloc.endDate.toISOString().slice(0, 10) : null,
        tasks: tasksOrDefault(alloc.project.tasks),
      });
    }
    for (const row of assignedMemberships) {
      if (!row.project?.id || byProject.has(row.project.id)) {
        continue;
      }
      byProject.set(row.project.id, {
        id: row.project.id,
        name: row.project.name,
        accountName: row.project.account?.name ?? null,
        allocationPercent: null,
        startDate: null,
        endDate: null,
        tasks: tasksOrDefault(row.project.tasks),
      });
    }
    const projects = [...byProject.values()].sort((a, b) => a.name.localeCompare(b.name));

    return {
      projects,
      basicItems,
      ownTalentProfileId,
      copyLastWeek: talentPrefs?.timesheetCopyLastWeek ?? false,
      holidayCalendarId: talentPrefs?.holidayCalendarId ?? null,
      holidayCalendars,
      hoursPerWorkday: clampHoursPerWorkday(talentPrefs?.hoursPerWorkday),
    };
  }

  private async isProjectAvailableOnDate(
    organizationId: string,
    talentProfileId: string,
    projectId: string,
    workDate: Date,
  ): Promise<boolean> {
    const [activeAlloc, member] = await Promise.all([
      this.prisma.allocation.findFirst({
        where: {
          organizationId,
          talentProfileId,
          projectId,
          status: 'ACTIVE',
          startDate: { lte: workDate },
          OR: [{ endDate: null }, { endDate: { gte: workDate } }],
        },
        select: { id: true },
      }),
      this.prisma.deliveryProjectMember.findFirst({
        where: { projectId, talentProfileId },
        select: { id: true },
      }),
    ]);
    return Boolean(activeAlloc || member);
  }

  async openMyWeek(
    context: RequestContext,
    rawPeriodStart?: unknown,
    rawTalentProfileId?: unknown,
  ): Promise<TimesheetRecord> {
    const ownTalentProfileId = await this.resolveOwnTalentProfileId(
      context.organizationId,
      context.userId,
      true,
    );
    const requestedTalentId = this.optionalString(rawTalentProfileId);
    let talentProfileId = ownTalentProfileId;
    if (requestedTalentId && requestedTalentId !== ownTalentProfileId) {
      if (this.isEmployeeOnlyWrite(context)) {
        throw forbidden('You can only open your own timesheets.');
      }
      const talent = await this.prisma.talentProfile.findFirst({
        where: { id: requestedTalentId, organizationId: context.organizationId, deletedAt: null },
        select: { id: true },
      });
      if (!talent) {
        throw notFound('Talent profile not found.');
      }
      talentProfileId = talent.id;
    }
    if (!talentProfileId) {
      throw notFound('Unable to resolve employee profile.');
    }
    const targetDate =
      typeof rawPeriodStart === 'string' && rawPeriodStart.trim()
        ? this.requireDate(rawPeriodStart, 'periodStart')
        : new Date();
    const periodStart = this.startOfWeek(targetDate);
    const existing = await this.prisma.timesheet.findFirst({
      where: { organizationId: context.organizationId, talentProfileId, periodStart },
      select: { id: true },
    });
    if (existing) {
      return this.get(context, existing.id);
    }
    const periodEnd = new Date(periodStart);
    periodEnd.setUTCDate(periodEnd.getUTCDate() + 6);
    const created = await this.prisma.timesheet.create({
      data: {
        id: newId(),
        organizationId: context.organizationId,
        talentProfileId,
        periodStart,
        periodEnd,
        createdBy: context.userId,
        updatedBy: context.userId,
      },
      select: { id: true },
    });
    return this.get(context, created.id);
  }

  private async holidaysForTalent(
    organizationId: string,
    talentProfileId: string,
    periodStart: Date,
    periodEnd: Date,
  ) {
    const countries = await this.holidayCountriesForTalent(organizationId, talentProfileId);
    return this.prisma.organizationHoliday.findMany({
      where: {
        organizationId,
        date: { gte: periodStart, lte: periodEnd },
        ...(countries.length > 0 ? { country: { in: countries } } : {}),
      },
      orderBy: { date: 'asc' },
    });
  }

  private async holidayCountriesForTalent(organizationId: string, talentProfileId: string): Promise<string[]> {
    const [talent, calendars] = await Promise.all([
      this.prisma.talentProfile.findFirst({
        where: { id: talentProfileId, organizationId, deletedAt: null },
        select: {
          country: true,
          location: true,
          holidayCalendar: { select: { name: true, countries: true, memberCountries: true } },
        },
      }),
      this.prisma.organizationHolidayCalendar.findMany({
        where: { organizationId },
        select: { name: true, countries: true, memberCountries: true },
      }),
    ]);
    return holidaySourceCountries({
      employeeCountry: talent?.country,
      location: talent?.location,
      assigned: talent?.holidayCalendar ?? null,
      calendars,
    });
  }

  private async autoPopulateHolidays(
    organizationId: string,
    timesheetId: string,
    talentProfileId: string,
    periodStart: Date,
    periodEnd: Date,
  ): Promise<number> {
    const holidays = await this.holidaysForTalent(organizationId, talentProfileId, periodStart, periodEnd);
    const existing = await this.prisma.timesheetEntry.findMany({
      where: { timesheetId },
      select: { workDate: true, projectId: true, description: true, locked: true, minutes: true },
    });
    const usedDates = new Set(
      existing
        .filter(
          (entry) =>
            entry.locked ||
            (!entry.projectId &&
              (entry.description === 'Holiday' || holidays.some((h) => h.name === entry.description))),
        )
        .map((entry) => entry.workDate.toISOString().slice(0, 10)),
    );
    const minutesByDate = new Map<string, number>();
    for (const entry of existing) {
      const iso = entry.workDate.toISOString().slice(0, 10);
      minutesByDate.set(iso, (minutesByDate.get(iso) ?? 0) + entry.minutes);
    }
    const seenHolidayDates = new Set<string>();
    const toCreate: Array<{
      id: string;
      timesheetId: string;
      workDate: Date;
      projectId: null;
      minutes: number;
      description: string;
      billable: false;
      locked: true;
    }> = [];
    for (const h of holidays) {
      const iso = h.date.toISOString().slice(0, 10);
      const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
      if (dow === 0 || dow === 6) continue;
      if (usedDates.has(iso) || seenHolidayDates.has(iso)) continue;
      seenHolidayDates.add(iso);
      if ((minutesByDate.get(iso) ?? 0) + 480 > MAX_MINUTES_PER_DAY) continue;
      toCreate.push({
        id: newId(),
        timesheetId,
        workDate: h.date,
        projectId: null,
        minutes: 480,
        description: h.name || 'Holiday',
        billable: false,
        locked: true,
      });
    }
    if (toCreate.length > 0) {
      await this.prisma.timesheetEntry.createMany({ data: toCreate });
    }
    return toCreate.length;
  }

  async monthSummary(
    context: RequestContext,
    talentProfileId: string,
    month: string,
  ): Promise<TimesheetMonthSummary> {
    const bundle = await this.loadMonthBundle(context, talentProfileId, month);
    return bundle.summary;
  }

  async monthGrid(
    context: RequestContext,
    talentProfileId: string,
    month: string,
  ): Promise<TimesheetMonthGrid> {
    const bundle = await this.loadMonthBundle(context, talentProfileId, month);
    return bundle.grid;
  }

  async monthView(
    context: RequestContext,
    talentProfileId: string,
    month: string,
  ): Promise<{
    summary: TimesheetMonthSummary;
    grid: TimesheetMonthGrid;
    accountCapacities: TimesheetAccountCapacity[];
  }> {
    const bundle = await this.loadMonthBundle(context, talentProfileId, month);
    return { summary: bundle.summary, grid: bundle.grid, accountCapacities: bundle.accountCapacities };
  }

  private async loadMonthBundle(context: RequestContext, talentProfileIdRaw: string, monthRaw: string) {
    let talentProfileId = talentProfileIdRaw.trim();
    if (!talentProfileId) {
      const ownId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, false);
      if (!ownId) {
        throw validationError('talentProfileId is required.');
      }
      talentProfileId = ownId;
    }
    if (this.isEmployeeOnlyRead(context)) {
      const ownId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, false);
      if (!ownId || ownId !== talentProfileId) {
        throw forbidden('You can only view your own timesheet calendar.');
      }
    }
    const match = /^(\d{4})-(\d{2})$/.exec(monthRaw.trim());
    if (!match) {
      throw validationError('month must use YYYY-MM format.');
    }
    const year = Number(match[1]);
    const monthIndex = Number(match[2]) - 1;
    if (monthIndex < 0 || monthIndex > 11) {
      throw validationError('Invalid month.');
    }
    const monthStart = new Date(Date.UTC(year, monthIndex, 1));
    const monthEnd = new Date(Date.UTC(year, monthIndex + 1, 0));
    const month = monthRaw.trim();

    const [profile, holidays, entries, sheets, allocations] = await Promise.all([
      this.prisma.talentProfile.findFirst({
        where: { id: talentProfileId, organizationId: context.organizationId, deletedAt: null },
        select: { hoursPerWorkday: true },
      }),
      this.holidaysForTalent(context.organizationId, talentProfileId, monthStart, monthEnd),
      this.prisma.timesheetEntry.findMany({
        where: {
          workDate: { gte: monthStart, lte: monthEnd },
          timesheet: { organizationId: context.organizationId, talentProfileId },
        },
        select: {
          workDate: true,
          minutes: true,
          description: true,
          project: { select: { account: { select: { id: true, name: true } } } },
        },
      }),
      this.prisma.timesheet.findMany({
        where: {
          organizationId: context.organizationId,
          talentProfileId,
          periodEnd: { gte: monthStart },
          periodStart: { lte: monthEnd },
        },
        select: { id: true, periodStart: true, periodEnd: true },
      }),
      this.prisma.allocation.findMany({
        where: {
          organizationId: context.organizationId,
          talentProfileId,
          status: 'ACTIVE',
          startDate: { lte: monthEnd },
          OR: [{ endDate: null }, { endDate: { gte: monthStart } }],
          projectId: { not: null },
        },
        select: {
          percent: true,
          project: { select: { account: { select: { id: true, name: true } } } },
        },
      }),
    ]);

    const hoursPerWorkday = clampHoursPerWorkday(profile?.hoursPerWorkday);
    const workingDays = countWorkingDays(
      monthStart,
      monthEnd,
      holidays.map((holiday) => isoDateUtc(holiday.date)),
    );
    const targetMinutes = monthlyTargetMinutes(workingDays, hoursPerWorkday);
    const loggedMinutes = entries.reduce((sum, entry) => sum + entry.minutes, 0);
    const holidayByDate = new Map(holidays.map((h) => [h.date.toISOString().slice(0, 10), h.name]));
    const minutesByDate = new Map<string, number>();
    const ptoDates = new Set<string>();
    for (const e of entries) {
      const iso = e.workDate.toISOString().slice(0, 10);
      minutesByDate.set(iso, (minutesByDate.get(iso) ?? 0) + e.minutes);
      if (e.description && /pto|vacation|sick|leave/i.test(e.description)) {
        ptoDates.add(iso);
      }
    }

    const days: TimesheetMonthGrid['days'] = [];
    for (let day = 1; day <= monthEnd.getUTCDate(); day++) {
      const d = new Date(Date.UTC(year, monthIndex, day));
      const iso = d.toISOString().slice(0, 10);
      const matchingSheet = sheets.find((s) => d >= s.periodStart && d <= s.periodEnd);
      days.push({
        date: iso,
        minutes: minutesByDate.get(iso) ?? 0,
        holidayName: holidayByDate.get(iso) ?? null,
        hasPto: ptoDates.has(iso),
        timesheetId: matchingSheet?.id ?? null,
      });
    }

    const percentByAccount = new Map<string, { accountId: string | null; accountName: string; percent: number }>();
    for (const alloc of allocations) {
      const accountId = alloc.project?.account?.id ?? null;
      const accountName = alloc.project?.account?.name ?? 'Unassigned account';
      const key = accountId ?? accountName;
      const existing = percentByAccount.get(key);
      percentByAccount.set(key, {
        accountId,
        accountName,
        percent: (existing?.percent ?? 0) + alloc.percent,
      });
    }
    const loggedByAccount = new Map<string, number>();
    for (const entry of entries) {
      const accountId = entry.project?.account?.id ?? null;
      const accountName = entry.project?.account?.name ?? 'Unassigned account';
      const key = accountId ?? accountName;
      if (!percentByAccount.has(key) && !entry.project?.account) {
        continue;
      }
      if (!percentByAccount.has(key)) {
        percentByAccount.set(key, { accountId, accountName, percent: 0 });
      }
      loggedByAccount.set(key, (loggedByAccount.get(key) ?? 0) + entry.minutes);
    }
    const accountCapacities: TimesheetAccountCapacity[] = [...percentByAccount.entries()]
      .map(([key, row]) => {
        const accountTarget = accountTargetMinutes(targetMinutes, row.percent);
        const accountLogged = loggedByAccount.get(key) ?? 0;
        return {
          accountId: row.accountId,
          accountName: row.accountName,
          allocationPercent: row.percent,
          targetMinutes: accountTarget,
          loggedMinutes: accountLogged,
          remainingMinutes: Math.max(0, accountTarget - accountLogged),
        };
      })
      .sort((a, b) => a.accountName.localeCompare(b.accountName));

    return {
      summary: {
        month,
        talentProfileId,
        workingDays,
        hoursPerWorkday,
        targetMinutes,
        loggedMinutes,
        remainingMinutes: Math.max(0, targetMinutes - loggedMinutes),
      } satisfies TimesheetMonthSummary,
      grid: { month, talentProfileId, days } satisfies TimesheetMonthGrid,
      accountCapacities,
    };
  }

  async listHolidayCalendars(organizationId: string, actorUserId?: string): Promise<HolidayCalendarRecord[]> {
    let rows = await this.prisma.organizationHolidayCalendar.findMany({
      where: { organizationId },
      orderBy: { name: 'asc' },
    });
    if (rows.length === 0) {
      const defaults = [
        { name: 'United States', countries: ['US'], memberCountries: ['US'] },
        { name: 'Argentina', countries: ['AR'], memberCountries: ['AR'] },
        { name: 'Mexico', countries: ['MX'], memberCountries: ['MX'] },
        { name: 'Peru', countries: ['US'], memberCountries: ['PE'] },
      ];
      for (const item of defaults) {
        await this.prisma.organizationHolidayCalendar.create({
          data: {
            id: newId(),
            organizationId,
            name: item.name,
            countries: item.countries,
            memberCountries: item.memberCountries,
            createdBy: actorUserId ?? null,
            updatedBy: actorUserId ?? null,
          },
        });
      }
      rows = await this.prisma.organizationHolidayCalendar.findMany({
        where: { organizationId },
        orderBy: { name: 'asc' },
      });
    } else if (!rows.some((row) => row.memberCountries.includes('PE') || /peru/i.test(row.name))) {
      await this.prisma.organizationHolidayCalendar.create({
        data: {
          id: newId(),
          organizationId,
          name: 'Peru',
          countries: ['US'],
          memberCountries: ['PE'],
          createdBy: actorUserId ?? null,
          updatedBy: actorUserId ?? null,
        },
      });
      rows = await this.prisma.organizationHolidayCalendar.findMany({
        where: { organizationId },
        orderBy: { name: 'asc' },
      });
    }
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      countries: row.countries,
      memberCountries: row.memberCountries,
    }));
  }

  async saveHolidayCalendar(
    organizationId: string,
    actorUserId: string,
    body: { id?: string; name?: string; countries?: string[]; memberCountries?: string[] },
  ): Promise<HolidayCalendarRecord[]> {
    const name = (body.name ?? '').trim();
    const countries = normalizeCountryList(body.countries ?? []);
    const memberCountries = normalizeCountryList(body.memberCountries ?? []);
    if (!name) {
      throw validationError('Calendar name is required.');
    }
    if (memberCountries.length === 0) {
      throw validationError('Select at least one employee country (PE, AR, MX, US, …).');
    }
    if (countries.length === 0) {
      throw validationError('Select at least one holiday country code (US, AR, MX, …).');
    }
    if (body.id) {
      const existing = await this.prisma.organizationHolidayCalendar.findFirst({
        where: { id: body.id, organizationId },
      });
      if (!existing) {
        throw notFound('Holiday calendar not found.');
      }
      await this.prisma.organizationHolidayCalendar.update({
        where: { id: body.id },
        data: { name, countries, memberCountries, updatedBy: actorUserId },
      });
    } else {
      await this.prisma.organizationHolidayCalendar.create({
        data: {
          id: newId(),
          organizationId,
          name,
          countries,
          memberCountries,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        },
      });
    }
    return this.listHolidayCalendars(organizationId);
  }

  async deleteHolidayCalendar(organizationId: string, calendarId: string): Promise<HolidayCalendarRecord[]> {
    const existing = await this.prisma.organizationHolidayCalendar.findFirst({
      where: { id: calendarId, organizationId },
    });
    if (!existing) {
      throw notFound('Holiday calendar not found.');
    }
    await this.prisma.organizationHolidayCalendar.delete({ where: { id: calendarId } });
    return this.listHolidayCalendars(organizationId);
  }

  async saveTimesheetPreferences(
    context: RequestContext,
    body: { copyLastWeek?: boolean; holidayCalendarId?: string | null },
  ) {
    const talentProfileId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, false);
    if (!talentProfileId) {
      throw notFound('Unable to resolve employee profile.');
    }
    if (body.holidayCalendarId) {
      const calendar = await this.prisma.organizationHolidayCalendar.findFirst({
        where: { id: body.holidayCalendarId, organizationId: context.organizationId },
      });
      if (!calendar) {
        throw notFound('Holiday calendar not found.');
      }
    }
    await this.prisma.talentProfile.update({
      where: { id: talentProfileId },
      data: {
        ...(body.copyLastWeek !== undefined ? { timesheetCopyLastWeek: body.copyLastWeek } : {}),
        ...(body.holidayCalendarId !== undefined ? { holidayCalendarId: body.holidayCalendarId } : {}),
      },
    });
    return this.options(context, talentProfileId);
  }

  async listHolidays(
    organizationId: string,
    year?: number,
    country?: string,
  ): Promise<OrganizationHolidayRecord[]> {
    const start = year ? new Date(Date.UTC(year, 0, 1)) : undefined;
    const end = year ? new Date(Date.UTC(year, 11, 31)) : undefined;
    const rows = await this.prisma.organizationHoliday.findMany({
      where: {
        organizationId,
        ...(start && end ? { date: { gte: start, lte: end } } : {}),
        ...(country?.trim() ? { country: country.trim().toUpperCase() } : {}),
      },
      orderBy: { date: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      date: r.date.toISOString().slice(0, 10),
      name: r.name,
      country: r.country || null,
    }));
  }

  async preloadHolidays(
    organizationId: string,
    actorUserId: string,
    body: { holidays?: Array<{ date: string; name: string; country?: string }>; preset?: string; year?: number },
  ): Promise<OrganizationHolidayRecord[]> {
    const year = body.year && Number.isFinite(body.year) ? Math.round(body.year) : new Date().getUTCFullYear();
    const toInsert: Array<{ date: string; name: string; country: string }> = [];

    if (body.preset) {
      const preset = body.preset.trim().toUpperCase();
      const presets: Record<string, Array<{ md: string; name: string }>> = {
        US: [
          { md: '01-01', name: "New Year's Day" },
          { md: '05-25', name: 'Memorial Day' },
          { md: '07-04', name: 'Independence Day' },
          { md: '09-07', name: 'Labor Day' },
          { md: '11-26', name: 'Thanksgiving Day' },
          { md: '12-25', name: 'Christmas Day' },
        ],
        AR: [
          { md: '01-01', name: 'Año Nuevo' },
          { md: '03-24', name: 'Día de la Memoria' },
          { md: '04-02', name: 'Día del Veterano y de los Caídos en Malvinas' },
          { md: '05-01', name: 'Día del Trabajador' },
          { md: '05-25', name: 'Revolución de Mayo' },
          { md: '06-20', name: 'Día de la Bandera' },
          { md: '07-09', name: 'Día de la Independencia' },
          { md: '12-08', name: 'Inmaculada Concepción' },
          { md: '12-25', name: 'Navidad' },
        ],
        MX: [
          { md: '01-01', name: 'Año Nuevo' },
          { md: '02-02', name: 'Día de la Constitución' },
          { md: '03-16', name: 'Natalicio de Benito Juárez' },
          { md: '05-01', name: 'Día del Trabajo' },
          { md: '09-16', name: 'Día de la Independencia' },
          { md: '11-16', name: 'Revolución Mexicana' },
          { md: '12-25', name: 'Navidad' },
        ],
      };
      const rows = presets[preset];
      if (!rows) {
        throw validationError('Unsupported holiday preset. Use US, AR, or MX.');
      }
      for (const r of rows) {
        toInsert.push({ date: `${year}-${r.md}`, name: r.name, country: preset });
      }
    }

    if (Array.isArray(body.holidays)) {
      for (const h of body.holidays) {
        const name = h.name?.trim();
        if (!name || !h.date?.trim()) continue;
        toInsert.push({
          date: h.date.trim(),
          name,
          country: normalizeCountryList([h.country ?? ''])[0] ?? '',
        });
      }
    }

    if (toInsert.length === 0) {
      throw validationError('Provide a preset (US, AR, MX) or at least one holiday.');
    }

    for (const item of toInsert) {
      if (!item.country) {
        throw validationError('Country is required so holidays for different countries can share the same date and name.');
      }
      const date = this.requireDate(item.date, 'date');
      await this.prisma.organizationHoliday.upsert({
        where: {
          organizationId_date_name_country: {
            organizationId,
            date,
            name: item.name,
            country: item.country,
          },
        },
        update: {},
        create: {
          id: newId(),
          organizationId,
          date,
          name: item.name,
          country: item.country,
          createdBy: actorUserId,
        },
      });
    }

    return this.listHolidays(organizationId, year);
  }

  async deleteHoliday(organizationId: string, holidayId: string) {
    const existing = await this.prisma.organizationHoliday.findFirst({
      where: { id: holidayId, organizationId },
      select: { id: true },
    });
    if (!existing) {
      throw notFound('Holiday not found.');
    }
    await this.prisma.organizationHoliday.delete({ where: { id: holidayId } });
    return { ok: true };
  }

  async applyHolidays(context: RequestContext, id: string) {
    const sheet = await this.requireEditable(context, id);
    if (this.isEmployeeOnlyWrite(context)) {
      const ownId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, false);
      if (!ownId || sheet.talentProfileId !== ownId) {
        throw forbidden('You can only edit your own timesheets.');
      }
    }
    const before = sheet.entries.filter((entry) => entry.locked).length;
    await this.autoPopulateHolidays(
      context.organizationId,
      id,
      sheet.talentProfileId,
      sheet.periodStart,
      sheet.periodEnd,
    );
    const timesheet = await this.get(context, id, { populateHolidays: false });
    return {
      timesheet,
      addedCount: Math.max(0, timesheet.entries.filter((entry) => entry.locked).length - before),
    };
  }

  async importHumandVacations(
    organizationId: string,
    actorUserId: string,
    entries: Array<{ email: string; startDate: string; endDate: string; type?: string }>,
  ): Promise<HumandImportResult> {
    if (!Array.isArray(entries) || entries.length === 0) {
      throw validationError('Provide at least one Humand time-off entry.');
    }

    let importedDays = 0;
    const touchedSheets = new Set<string>();
    const skipped: HumandImportResult['skipped'] = [];

    for (const row of entries) {
      const result = await this.applyLeaveRange(organizationId, actorUserId, {
        email: row.email,
        startDate: row.startDate,
        endDate: row.endDate,
        type: row.type,
        minutes: 480,
      });
      importedDays += result.importedDays;
      for (const id of result.timesheetIds) {
        touchedSheets.add(id);
      }
      skipped.push(...result.skipped);
    }

    return { importedDays, affectedTimesheets: touchedSheets.size, skipped };
  }

  async applyLeaveRange(
    organizationId: string,
    actorUserId: string | null,
    row: { email?: string; startDate?: string; endDate?: string; type?: string; minutes?: number },
  ): Promise<{ importedDays: number; timesheetIds: string[]; skipped: HumandImportResult['skipped'] }> {
    const skipped: HumandImportResult['skipped'] = [];
    const timesheetIds: string[] = [];
    const email = row.email?.trim().toLowerCase();
    if (!email || !row.startDate || !row.endDate) {
      skipped.push({ email: email || '(missing)', reason: 'Missing email, startDate, or endDate.' });
      return { importedDays: 0, timesheetIds, skipped };
    }
    const profile = await this.prisma.talentProfile.findFirst({
      where: { organizationId, email, deletedAt: null },
      select: { id: true },
    });
    if (!profile) {
      skipped.push({ email, reason: 'Employee email not found in Talent.' });
      return { importedDays: 0, timesheetIds, skipped };
    }

    const start = this.requireDate(row.startDate, 'startDate');
    const end = this.requireDate(row.endDate, 'endDate');
    if (end < start) {
      skipped.push({ email, reason: 'endDate is before startDate.' });
      return { importedDays: 0, timesheetIds, skipped };
    }

    const rawType = row.type?.trim() || 'PTO / Vacation';
    const label = /sick|medical|illness/i.test(rawType)
      ? 'Sick Leave'
      : /vacation|pto|annual/i.test(rawType)
        ? 'PTO / Vacation'
        : rawType;
    const minutes = row.minutes && row.minutes > 0 ? Math.min(row.minutes, MAX_MINUTES_PER_DAY) : 480;
    const profileHolidays = await this.holidaysForTalent(organizationId, profile.id, start, end);
    const holidaySet = new Set(profileHolidays.map((h) => h.date.toISOString().slice(0, 10)));
    let importedDays = 0;

    for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
      const dow = d.getUTCDay();
      if (dow === 0 || dow === 6) continue;
      const iso = d.toISOString().slice(0, 10);
      if (holidaySet.has(iso)) continue;

      const workDate = new Date(`${iso}T00:00:00.000Z`);
      const periodStart = this.startOfWeek(workDate);
      const periodEnd = new Date(periodStart);
      periodEnd.setUTCDate(periodEnd.getUTCDate() + 6);

      let sheet = await this.prisma.timesheet.findFirst({
        where: { organizationId, talentProfileId: profile.id, periodStart },
        select: { id: true, status: true },
      });
      if (!sheet) {
        sheet = await this.prisma.timesheet.create({
          data: {
            id: newId(),
            organizationId,
            talentProfileId: profile.id,
            periodStart,
            periodEnd,
            createdBy: actorUserId,
            updatedBy: actorUserId,
          },
          select: { id: true, status: true },
        });
      }
      if (sheet.status === 'APPROVED') {
        skipped.push({ email, reason: `Week ${periodStart.toISOString().slice(0, 10)} is already APPROVED.` });
        continue;
      }

      const existingEntry = await this.prisma.timesheetEntry.findFirst({
        where: { timesheetId: sheet.id, workDate, projectId: null, description: label },
        select: { id: true },
      });
      if (existingEntry) continue;

      await this.prisma.timesheetEntry.create({
        data: {
          id: newId(),
          timesheetId: sheet.id,
          workDate,
          projectId: null,
          minutes,
          description: label,
          billable: false,
        },
      });
      importedDays += 1;
      timesheetIds.push(sheet.id);
    }

    return { importedDays, timesheetIds, skipped };
  }

  async list(
    context: RequestContext,
    query: Record<string, string | undefined>,
  ) {
    const list = parseListQuery(query);
    let scopedTalentId = query.talentProfileId;
    if (this.isEmployeeOnlyRead(context)) {
      const ownId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, false);
      if (!ownId) {
        return { data: [], pagination: paginationMeta(list.page, list.pageSize, 0) };
      }
      scopedTalentId = ownId;
    }
    const q = query.q?.trim();
    const extras = columnClauses(list.columns, {
      person: (value) => ({
        OR: [
          { talent: { firstName: insensitiveContains(value) } },
          { talent: { lastName: insensitiveContains(value) } },
        ],
      }),
      status: (value) =>
        STATUSES.includes(value as (typeof STATUSES)[number]) ? { status: value } : null,
    });
    const where = {
      organizationId: context.organizationId,
      ...(query.status ? { status: this.requireEnum(query.status, STATUSES, 'status') } : {}),
      ...(scopedTalentId ? { talentProfileId: scopedTalentId } : {}),
      ...(q
        ? {
            OR: [
              { talent: { firstName: { contains: q, mode: 'insensitive' as const } } },
              { talent: { lastName: { contains: q, mode: 'insensitive' as const } } },
              { talent: { email: { contains: q, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
      ...(extras.length > 0 ? { AND: extras } : {}),
    };
    const orderBy =
      list.sort === 'person' && list.order
        ? { talent: { lastName: list.order } }
        : list.sort === 'period' && list.order
          ? { periodStart: list.order }
          : orderByField(list.sort, list.order, ['status', 'periodStart', 'updatedAt'], { periodStart: 'desc' });
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.timesheet.count({ where }),
      this.prisma.timesheet.findMany({
        where,
        select: {
          id: true,
          talentProfileId: true,
          periodStart: true,
          periodEnd: true,
          status: true,
          updatedAt: true,
          talent: { select: { firstName: true, lastName: true } },
        },
        orderBy,
        skip: list.skip,
        take: list.pageSize,
      }),
    ]);
    const sums =
      rows.length === 0
        ? []
        : await this.prisma.timesheetEntry.groupBy({
            by: ['timesheetId'],
            where: { timesheetId: { in: rows.map((row) => row.id) } },
            _sum: { minutes: true },
          });
    const minutesBySheet = new Map(sums.map((row) => [row.timesheetId, row._sum?.minutes ?? 0]));
    return {
      data: rows.map((row) => this.toList(row, minutesBySheet.get(row.id) ?? 0)),
      pagination: paginationMeta(list.page, list.pageSize, total),
    };
  }

  async create(context: RequestContext, body: Record<string, unknown>) {
    if (!context.modules.includes(MODULE_KEYS.TALENT)) {
      throw validationError('Timesheets require the Talent module.');
    }
    const talentProfileId = this.requiredString(body.talentProfileId, 'talentProfileId');
    if (this.isEmployeeOnlyWrite(context)) {
      const ownId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, true);
      if (!ownId || ownId !== talentProfileId) {
        throw forbidden('You can only create timesheets for yourself.');
      }
    }
    const talent = await this.prisma.talentProfile.findFirst({
      where: { id: talentProfileId, organizationId: context.organizationId, deletedAt: null },
    });
    if (!talent) {
      throw notFound('Talent profile not found.');
    }
    const periodStart = this.startOfWeek(this.requireDate(body.periodStart, 'periodStart'));
    const periodEnd = new Date(periodStart);
    periodEnd.setUTCDate(periodEnd.getUTCDate() + 6);
    try {
      const row = await this.prisma.timesheet.create({
        data: {
          id: newId(),
          organizationId: context.organizationId,
          talentProfileId,
          periodStart,
          periodEnd,
          createdBy: context.userId,
          updatedBy: context.userId,
        },
        select: { id: true },
      });
      return this.get(context, row.id);
    } catch {
      throw conflict('A timesheet already exists for this person and week.');
    }
  }

  async get(context: RequestContext, id: string, options?: { populateHolidays?: boolean }) {
    const row = await this.prisma.timesheet.findFirst({
      where: { id, organizationId: context.organizationId },
      include: this.include(),
    });
    if (!row) {
      throw notFound('Timesheet not found.');
    }
    if (this.isEmployeeOnlyRead(context)) {
      const ownId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, false);
      if (!ownId || row.talentProfileId !== ownId) {
        throw forbidden('You can only view your own timesheets.');
      }
    }
    const canWrite =
      context.permissions.includes(PERMISSIONS.TIMESHEETS_WRITE) ||
      context.permissions.includes(PERMISSIONS.TIMESHEETS_EMPLOYEE_LOADER);
    if (options?.populateHolidays !== false && row.status === 'DRAFT' && canWrite) {
      const added = await this.autoPopulateHolidays(
        context.organizationId,
        row.id,
        row.talentProfileId,
        row.periodStart,
        row.periodEnd,
      );
      if (added > 0) {
        const refreshed = await this.prisma.timesheet.findFirst({
          where: { id, organizationId: context.organizationId },
          include: this.include(),
        });
        if (refreshed) {
          return this.toRecord(refreshed);
        }
      }
    }
    return this.toRecord(row);
  }

  async addEntry(context: RequestContext, id: string, body: Record<string, unknown>) {
    const sheet = await this.requireEditable(context, id);
    if (this.isEmployeeOnlyWrite(context)) {
      const ownId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, false);
      if (!ownId || sheet.talentProfileId !== ownId) {
        throw forbidden('You can only edit your own timesheets.');
      }
    }
    const minutes = this.requireMinutes(body.minutes);
    const workDate = this.requireDate(body.workDate, 'workDate');
    if (workDate < sheet.periodStart || workDate > sheet.periodEnd) {
      throw validationError('workDate must fall in the timesheet period.');
    }
    const description = this.optionalString(body.description);
    if (!description) {
      throw validationError('description is required.');
    }
    const projectId = await this.resolveProject(context.organizationId, body.projectId, context.modules);
    if (projectId && !this.canAdminEdit(context)) {
      const available = await this.isProjectAvailableOnDate(
        context.organizationId,
        sheet.talentProfileId,
        projectId,
        workDate,
      );
      if (!available) {
        throw forbidden('You do not have an active allocation to this project for that date.');
      }
    }
    const existing = await this.prisma.timesheetEntry.aggregate({
      where: { timesheetId: id, workDate },
      _sum: { minutes: true },
    });
    if ((existing._sum?.minutes ?? 0) + minutes > MAX_MINUTES_PER_DAY) {
      throw validationError('Maximum 12 hours per day.');
    }
    await this.prisma.timesheetEntry.create({
      data: {
        id: newId(),
        timesheetId: id,
        workDate,
        projectId,
        minutes,
        description,
        billable: body.billable === undefined ? true : Boolean(body.billable),
      },
    });
    await this.prisma.timesheet.update({ where: { id }, data: { updatedBy: context.userId } });
    if (sheet.status === 'SUBMITTED' || sheet.status === 'APPROVED') {
      await this.prisma.timesheetDecision.create({
        data: {
          id: newId(),
          timesheetId: id,
          action: 'ADMIN_EDITED',
          note: `Admin added ${minutes}m on ${workDate.toISOString().slice(0, 10)}`,
          actorUserId: context.userId,
        },
      });
    }
    return this.get(context, id, { populateHolidays: false });
  }

  async replaceHours(context: RequestContext, id: string, body: Record<string, unknown>) {
    const sheet = await this.requireEditable(context, id);
    if (this.isEmployeeOnlyWrite(context)) {
      const ownId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, false);
      if (!ownId || sheet.talentProfileId !== ownId) {
        throw forbidden('You can only edit your own timesheets.');
      }
    }
    const workDate = this.requireDate(body.workDate, 'workDate');
    if (workDate < sheet.periodStart || workDate > sheet.periodEnd) {
      throw validationError('workDate must fall in the timesheet period.');
    }
    const parsedMinutes = Number(body.minutes);
    if (!Number.isFinite(parsedMinutes) || parsedMinutes < 0 || parsedMinutes > MAX_MINUTES_PER_DAY) {
      throw validationError('minutes must be between 0 and 720.');
    }
    const minutes = Math.round(parsedMinutes);
    const description = minutes > 0 ? this.requiredString(body.description, 'description') : (this.optionalString(body.description) ?? null);
    const projectId = await this.resolveProject(context.organizationId, body.projectId, context.modules);
    if (projectId && minutes > 0 && !this.canAdminEdit(context)) {
      const available = await this.isProjectAvailableOnDate(
        context.organizationId,
        sheet.talentProfileId,
        projectId,
        workDate,
      );
      if (!available) {
        throw forbidden('You do not have an active allocation to this project for that date.');
      }
    }
    const requestedIds = Array.isArray(body.entryIds)
      ? body.entryIds.filter((value): value is string => typeof value === 'string' && value.length > 0)
      : [];
    const workIso = isoDateUtc(workDate);
    const matching = sheet.entries.filter((entry) => {
      if (entry.locked) {
        return false;
      }
      if (requestedIds.length > 0) {
        return requestedIds.includes(entry.id) && isoDateUtc(entry.workDate) === workIso;
      }
      return matchesHoursCell(entry, workIso, projectId, description);
    });
    const matchingIds = matching.map((entry) => entry.id);
    const dayUsed = sheet.entries
      .filter((entry) => isoDateUtc(entry.workDate) === workIso && !matchingIds.includes(entry.id))
      .reduce((sum, entry) => sum + entry.minutes, 0);
    if (dayUsed + minutes > MAX_MINUTES_PER_DAY) {
      throw validationError('Maximum 12 hours per day.');
    }
    if (matchingIds.length > 0) {
      await this.prisma.timesheetEntry.deleteMany({
        where: { timesheetId: id, id: { in: matchingIds }, locked: false },
      });
    }
    if (minutes > 0 && description) {
      await this.prisma.timesheetEntry.create({
        data: {
          id: newId(),
          timesheetId: id,
          workDate,
          projectId,
          minutes,
          description,
          billable: body.billable === undefined ? true : Boolean(body.billable),
        },
      });
    }
    await this.prisma.timesheet.update({ where: { id }, data: { updatedBy: context.userId } });
    if (sheet.status === 'SUBMITTED' || sheet.status === 'APPROVED') {
      await this.prisma.timesheetDecision.create({
        data: {
          id: newId(),
          timesheetId: id,
          action: 'ADMIN_EDITED',
          note: `Admin set ${minutes}m on ${workIso}`,
          actorUserId: context.userId,
        },
      });
    }
    return this.get(context, id, { populateHolidays: false });
  }

  async removeEntries(context: RequestContext, id: string, entryIds: string[]) {
    const uniqueIds = [...new Set(entryIds.filter((value) => value.trim()))];
    if (uniqueIds.length === 0) {
      return this.get(context, id, { populateHolidays: false });
    }
    const sheet = await this.requireEditable(context, id);
    if (this.isEmployeeOnlyWrite(context)) {
      const ownId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, false);
      if (!ownId || sheet.talentProfileId !== ownId) {
        throw forbidden('You can only edit your own timesheets.');
      }
    }
    const removable = sheet.entries.filter((entry) => uniqueIds.includes(entry.id) && !entry.locked);
    if (removable.some((entry) => entry.locked)) {
      throw validationError('Holiday hours are locked and cannot be changed.');
    }
    if (removable.length > 0) {
      await this.prisma.timesheetEntry.deleteMany({
        where: { timesheetId: id, id: { in: removable.map((entry) => entry.id) }, locked: false },
      });
    }
    if (sheet.status === 'SUBMITTED' || sheet.status === 'APPROVED') {
      await this.prisma.timesheetDecision.create({
        data: {
          id: newId(),
          timesheetId: id,
          action: 'ADMIN_EDITED',
          note: `Admin removed ${removable.length} timesheet ${removable.length === 1 ? 'entry' : 'entries'}`,
          actorUserId: context.userId,
        },
      });
    }
    return this.get(context, id, { populateHolidays: false });
  }

  async removeEntry(context: RequestContext, id: string, entryId: string) {
    const sheet = await this.requireEditable(context, id);
    if (this.isEmployeeOnlyWrite(context)) {
      const ownId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, false);
      if (!ownId || sheet.talentProfileId !== ownId) {
        throw forbidden('You can only edit your own timesheets.');
      }
    }
    const entry = await this.prisma.timesheetEntry.findFirst({ where: { id: entryId, timesheetId: id } });
    if (!entry) {
      throw notFound('Entry not found.');
    }
    if (entry.locked) {
      throw validationError('Holiday hours are locked and cannot be changed.');
    }
    await this.prisma.timesheetEntry.delete({ where: { id: entryId } });
    if (sheet.status === 'SUBMITTED' || sheet.status === 'APPROVED') {
      await this.prisma.timesheetDecision.create({
        data: {
          id: newId(),
          timesheetId: id,
          action: 'ADMIN_EDITED',
          note: `Admin removed ${entry.minutes}m on ${entry.workDate.toISOString().slice(0, 10)}`,
          actorUserId: context.userId,
        },
      });
    }
    return this.get(context, id, { populateHolidays: false });
  }

  async submit(context: RequestContext, id: string, mode: 'partial' | 'total' = 'total') {
    const sheet = await this.requireEditable(context, id);
    if (this.isEmployeeOnlyWrite(context)) {
      const ownId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, false);
      if (!ownId || sheet.talentProfileId !== ownId) {
        throw forbidden('You can only submit your own timesheets.');
      }
    }
    const through = utcTodayIso();
    if (mode === 'partial') {
      const keep = sheet.entries.filter((entry) =>
        keepOnPartialSubmit(entry.locked, isoDateUtc(entry.workDate), through),
      );
      if (keep.length === 0) {
        throw validationError('Add at least one entry through today before a partial submit.');
      }
      const dropIds = sheet.entries
        .filter((entry) => !keepOnPartialSubmit(entry.locked, isoDateUtc(entry.workDate), through))
        .map((entry) => entry.id);
      if (dropIds.length > 0) {
        await this.prisma.timesheetEntry.deleteMany({ where: { id: { in: dropIds } } });
      }
    } else if (sheet.entries.length === 0) {
      throw validationError('Add at least one entry before submitting.');
    }
    await this.transition(
      context.organizationId,
      context.userId,
      id,
      'SUBMITTED',
      'SUBMITTED',
      mode === 'partial' ? `Partial submit through ${through}` : null,
    );
    await this.events.emit({
      organizationId: context.organizationId,
      actorUserId: context.userId,
      name: 'TimesheetSubmitted',
      resourceType: 'timesheet',
      resourceId: id,
    });
    return this.get(context, id, { populateHolidays: false });
  }

  async unsubmit(context: RequestContext, id: string) {
    const sheet = await this.prisma.timesheet.findFirst({
      where: { id, organizationId: context.organizationId },
      select: { id: true, talentProfileId: true, status: true },
    });
    if (!sheet) {
      throw notFound('Timesheet not found.');
    }
    if (this.isEmployeeOnlyWrite(context)) {
      const ownId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, false);
      if (!ownId || sheet.talentProfileId !== ownId) {
        throw forbidden('You can only unsubmit your own timesheets.');
      }
    }
    if (sheet.status === 'APPROVED') {
      throw forbidden('Approved timesheets cannot be unsubmitted.');
    }
    if (sheet.status !== 'SUBMITTED') {
      throw validationError('Only submitted timesheets can be unsubmitted.');
    }
    await this.prisma.$transaction([
      this.prisma.timesheet.update({
        where: { id },
        data: { status: 'DRAFT', updatedBy: context.userId },
      }),
      this.prisma.timesheetDecision.create({
        data: {
          id: newId(),
          timesheetId: id,
          action: 'UNSUBMITTED',
          note: null,
          actorUserId: context.userId,
        },
      }),
    ]);
    return this.get(context, id, { populateHolidays: false });
  }

  async quickWeek(context: RequestContext, id: string): Promise<TimesheetQuickWeekResult> {
    const sheet = await this.requireEditable(context, id);
    if (this.isEmployeeOnlyWrite(context)) {
      const ownId = await this.resolveOwnTalentProfileId(context.organizationId, context.userId, false);
      if (!ownId || sheet.talentProfileId !== ownId) {
        throw forbidden('You can only edit your own timesheets.');
      }
    }

    const prevPeriodStart = new Date(sheet.periodStart);
    prevPeriodStart.setUTCDate(prevPeriodStart.getUTCDate() - 7);

    const prevSheet = await this.prisma.timesheet.findFirst({
      where: {
        organizationId: context.organizationId,
        talentProfileId: sheet.talentProfileId,
        periodStart: prevPeriodStart,
      },
      include: { entries: { include: { project: { select: { name: true } } } } },
    });

    if (!prevSheet || prevSheet.entries.length === 0) {
      throw validationError('No entries found in the previous week to copy.');
    }

    const projectIds = [
      ...new Set(
        prevSheet.entries
          .map((entry) => entry.projectId)
          .filter((projectId): projectId is string => Boolean(projectId)),
      ),
    ];
    const [basicItems, allocations, members] = await Promise.all([
      this.getBasicItems(context.organizationId),
      projectIds.length === 0
        ? Promise.resolve([])
        : this.prisma.allocation.findMany({
            where: {
              organizationId: context.organizationId,
              talentProfileId: sheet.talentProfileId,
              status: 'ACTIVE',
              projectId: { in: projectIds },
              startDate: { lte: sheet.periodEnd },
              OR: [{ endDate: null }, { endDate: { gte: sheet.periodStart } }],
            },
            select: { projectId: true, startDate: true, endDate: true },
          }),
      projectIds.length === 0
        ? Promise.resolve([])
        : this.prisma.deliveryProjectMember.findMany({
            where: { talentProfileId: sheet.talentProfileId, projectId: { in: projectIds } },
            select: { projectId: true },
          }),
    ]);
    const memberProjects = new Set(members.map((row) => row.projectId));
    const availableOnDate = (projectId: string, workDate: Date) => {
      if (memberProjects.has(projectId)) {
        return true;
      }
      return allocations.some(
        (row) =>
          row.projectId === projectId &&
          row.startDate <= workDate &&
          (row.endDate == null || row.endDate >= workDate),
      );
    };
    const basicSet = new Set(basicItems);
    const skipped: TimesheetQuickWeekResult['skipped'] = [];
    const toCreate: Array<{
      id: string;
      timesheetId: string;
      workDate: Date;
      projectId: string | null;
      minutes: number;
      description: string | null;
      billable: boolean;
    }> = [];

    const currentDayMinutes = new Map<string, number>();
    const existingKeys = new Set<string>();
    for (const e of sheet.entries) {
      const iso = e.workDate.toISOString().slice(0, 10);
      currentDayMinutes.set(iso, (currentDayMinutes.get(iso) ?? 0) + e.minutes);
      existingKeys.add(`${iso}|${e.projectId ?? ''}|${e.description ?? ''}`);
    }

    for (const prevEntry of prevSheet.entries) {
      if (prevEntry.locked) {
        continue;
      }
      const targetDate = new Date(prevEntry.workDate);
      targetDate.setUTCDate(targetDate.getUTCDate() + 7);
      const targetIso = targetDate.toISOString().slice(0, 10);
      const label = prevEntry.project?.name ?? prevEntry.description ?? 'Entry';

      if (targetDate < sheet.periodStart || targetDate > sheet.periodEnd) {
        continue;
      }

      if (prevEntry.projectId) {
        if (!availableOnDate(prevEntry.projectId, targetDate)) {
          skipped.push({
            workDate: targetIso,
            label,
            reason: 'Project allocation is no longer active for this week.',
          });
          continue;
        }
      } else if (prevEntry.description && !basicSet.has(prevEntry.description)) {
        skipped.push({
          workDate: targetIso,
          label,
          reason: 'Basic item is no longer enabled in organization settings.',
        });
        continue;
      }

      const dupKey = `${targetIso}|${prevEntry.projectId ?? ''}|${prevEntry.description ?? ''}`;
      if (existingKeys.has(dupKey)) {
        continue;
      }

      const dayUsed = currentDayMinutes.get(targetIso) ?? 0;
      if (dayUsed + prevEntry.minutes > MAX_MINUTES_PER_DAY) {
        skipped.push({
          workDate: targetIso,
          label,
          reason: 'Would exceed 12 hours/day limit.',
        });
        continue;
      }

      toCreate.push({
        id: newId(),
        timesheetId: id,
        workDate: targetDate,
        projectId: prevEntry.projectId,
        minutes: prevEntry.minutes,
        description: prevEntry.description,
        billable: prevEntry.billable,
      });
      currentDayMinutes.set(targetIso, dayUsed + prevEntry.minutes);
      existingKeys.add(dupKey);
    }

    if (toCreate.length > 0) {
      await this.prisma.timesheetEntry.createMany({ data: toCreate });
      await this.prisma.timesheet.update({ where: { id }, data: { updatedBy: context.userId } });
    }
    const copiedCount = toCreate.length;

    return {
      timesheet: await this.get(context, id, { populateHolidays: false }),
      copiedCount,
      skipped,
    };
  }

  async decide(
    organizationId: string,
    actorUserId: string,
    id: string,
    action: 'APPROVED' | 'REJECTED',
    note: unknown,
    features: string[],
  ) {
    if (!features.includes(FEATURE_KEYS.TIMESHEETS_APPROVAL)) {
      throw featureNotEnabled(FEATURE_KEYS.TIMESHEETS_APPROVAL);
    }
    const sheet = await this.prisma.timesheet.findFirst({ where: { id, organizationId } });
    if (!sheet) {
      throw notFound('Timesheet not found.');
    }
    if (sheet.status !== 'SUBMITTED') {
      throw forbidden('Only submitted timesheets can be decided.');
    }
    await this.transition(organizationId, actorUserId, id, action, action, this.optionalString(note) ?? null);
    await this.events.emit({
      organizationId,
      actorUserId,
      name: action === 'APPROVED' ? 'TimesheetApproved' : 'TimesheetRejected',
      resourceType: 'timesheet',
      resourceId: id,
    });
    const updated = await this.prisma.timesheet.findFirst({
      where: { id, organizationId },
      include: this.include(),
    });
    if (!updated) {
      throw notFound('Timesheet not found.');
    }
    return this.toRecord(updated);
  }

  private async transition(
    organizationId: string,
    actorUserId: string,
    id: string,
    status: 'SUBMITTED' | 'APPROVED' | 'REJECTED',
    action: 'SUBMITTED' | 'APPROVED' | 'REJECTED',
    note: string | null,
  ) {
    await this.prisma.$transaction([
      this.prisma.timesheet.update({
        where: { id },
        data: { status, updatedBy: actorUserId },
      }),
      this.prisma.timesheetDecision.create({
        data: { id: newId(), timesheetId: id, action, note, actorUserId },
      }),
    ]);
    void organizationId;
  }

  private async requireEditable(context: RequestContext, id: string) {
    const row = await this.prisma.timesheet.findFirst({
      where: { id, organizationId: context.organizationId },
      include: this.sheetInclude(),
    });
    if (!row) {
      throw notFound('Timesheet not found.');
    }
    if (row.status !== 'DRAFT' && row.status !== 'REJECTED') {
      if (!this.canAdminEdit(context)) {
        throw forbidden('Only draft or rejected timesheets can be edited.');
      }
      return row;
    }
    if (row.status === 'REJECTED') {
      await this.prisma.timesheet.update({ where: { id }, data: { status: 'DRAFT' } });
    }
    return row;
  }

  private async resolveProject(organizationId: string, value: unknown, modules: string[]) {
    const projectId = this.optionalString(value);
    if (!projectId) {
      return null;
    }
    if (!modules.includes(MODULE_KEYS.DELIVERY)) {
      throw validationError('Project entries require the Delivery module.');
    }
    const project = await this.prisma.deliveryProject.findFirst({
      where: { id: projectId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!project) {
      throw notFound('Delivery project not found.');
    }
    return project.id;
  }

  private sheetInclude() {
    return {
      talent: { select: { firstName: true, lastName: true } },
      entries: {
        orderBy: { workDate: 'asc' as const },
        select: {
          id: true,
          workDate: true,
          projectId: true,
          minutes: true,
          description: true,
          billable: true,
          locked: true,
          project: { select: { name: true, account: { select: { id: true, name: true } } } },
        },
      },
    };
  }

  private include() {
    return {
      ...this.sheetInclude(),
      history: {
        orderBy: { createdAt: 'asc' as const },
        select: { id: true, action: true, note: true, actorUserId: true, createdAt: true },
      },
    };
  }

  private toList(
    row: {
      id: string;
      talentProfileId: string;
      periodStart: Date;
      periodEnd: Date;
      status: string;
      updatedAt: Date;
      talent: { firstName: string; lastName: string };
    },
    totalMinutes: number,
  ): TimesheetListItem {
    return {
      id: row.id,
      talentProfileId: row.talentProfileId,
      talentName: `${row.talent.firstName} ${row.talent.lastName}`,
      periodStart: this.isoDate(row.periodStart) ?? '',
      periodEnd: this.isoDate(row.periodEnd) ?? '',
      status: row.status,
      totalMinutes,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toRecord(row: {
    id: string;
    talentProfileId: string;
    periodStart: Date;
    periodEnd: Date;
    status: string;
    updatedAt: Date;
    talent: { firstName: string; lastName: string };
    entries: Array<{
      id: string;
      workDate: Date;
      projectId: string | null;
      minutes: number;
      description: string | null;
      billable: boolean;
      locked: boolean;
      project: { name: string; account: { id: string; name: string } | null } | null;
    }>;
    history: Array<{ id: string; action: string; note: string | null; actorUserId: string | null; createdAt: Date }>;
  }): TimesheetRecord {
    return {
      ...this.toList(
        row,
        row.entries.reduce((sum, item) => sum + item.minutes, 0),
      ),
      entries: row.entries.map((item): TimesheetEntryRecord => ({
        id: item.id,
        workDate: this.isoDate(item.workDate) ?? '',
        projectId: item.projectId,
        projectName: item.project?.name ?? null,
        accountId: item.project?.account?.id ?? null,
        accountName: item.project?.account?.name ?? null,
        minutes: item.minutes,
        description: item.description,
        billable: item.billable,
        locked: item.locked,
      })),
      history: row.history.map((item) => ({
        id: item.id,
        action: item.action,
        note: item.note,
        actorUserId: item.actorUserId,
        createdAt: item.createdAt.toISOString(),
      })),
    };
  }

  private requireMinutes(value: unknown) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > MAX_MINUTES_PER_DAY) {
      throw validationError('minutes must be between 1 and 720.');
    }
    return Math.round(parsed);
  }

  private requireEnum<T extends readonly string[]>(value: unknown, allowed: T, field: string): T[number] {
    if (typeof value !== 'string' || !allowed.includes(value)) {
      throw validationError(`Invalid ${field}.`);
    }
    return value as T[number];
  }

  private requiredString(value: unknown, field: string) {
    const text = this.optionalString(value);
    if (!text) {
      throw validationError(`${field} is required.`);
    }
    return text;
  }

  private optionalString(value: unknown) {
    if (value === undefined || value === null) {
      return undefined;
    }
    const text = String(value).trim();
    return text.length ? text : null;
  }

  private requireDate(value: unknown, field: string) {
    const text = this.optionalString(value);
    if (!text) {
      throw validationError(`${field} is required.`);
    }
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) {
      throw validationError('Invalid date.');
    }
    return parsed;
  }

  private startOfWeek(date: Date) {
    const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const day = next.getUTCDay() || 7;
    next.setUTCDate(next.getUTCDate() - day + 1);
    return next;
  }

  private isoDate(value: Date | null) {
    return value ? value.toISOString().slice(0, 10) : null;
  }
}
