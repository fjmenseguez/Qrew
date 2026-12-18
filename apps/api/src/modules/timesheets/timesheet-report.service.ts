import { Inject, Injectable } from '@nestjs/common';
import { canViewTalentCompensation, MODULE_KEYS, PERMISSIONS, type TimesheetHoursReport } from '@qrew/types';
import { forbidden, validationError } from '../../common/app.exception.js';
import type { RequestContext } from '../../common/request-context.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { hourlyBillRate, monthBounds } from './timesheet-report.js';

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
          monthlyHoursCapacity: true,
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

    const personById = new Map(people.map((row) => [row.id, row]));
    const allocRateByTalentProject = new Map<string, number | null>();
    const allocatedAccounts = new Map<string, Set<string>>();
    const accountNames = new Map<string, string>();

    for (const alloc of allocations) {
      if (!alloc.projectId || !alloc.project) continue;
      allocRateByTalentProject.set(`${alloc.talentProfileId}:${alloc.projectId}`, alloc.billingRate);
      const accountId = alloc.project.accountId ?? '';
      const accountName = alloc.project.account?.name ?? 'Unassigned account';
      if (accountId) {
        accountNames.set(accountId, accountName);
        const set = allocatedAccounts.get(alloc.talentProfileId) ?? new Set<string>();
        set.add(accountId);
        allocatedAccounts.set(alloc.talentProfileId, set);
      }
    }

    type Bucket = { minutes: number; billableMinutes: number; amount: number };
    const accounts = new Map<string, Bucket & { accountId: string | null; accountName: string }>();
    const items = new Map<string, Bucket & { item: string }>();
    const personHours = new Map<
      string,
      Bucket & { talentProfileId: string; minutesByAccount: Map<string, number> }
    >();

    const bump = (bucket: Bucket, minutes: number, billable: boolean, amount: number) => {
      bucket.minutes += minutes;
      if (billable) {
        bucket.billableMinutes += minutes;
        bucket.amount += amount;
      }
    };

    for (const entry of entries) {
      const talentId = entry.timesheet.talentProfileId;
      const talent = personById.get(talentId);
      const accountId = entry.project?.accountId ?? null;
      const accountName = entry.project?.account?.name ?? (entry.projectId ? entry.project?.name ?? 'Project' : 'No account');
      const accountKey = accountId ?? `none:${entry.projectId ?? 'internal'}`;
      const itemName = entry.description?.trim() || (entry.project ? '1.Regular' : 'Unspecified');
      const task = entry.project?.tasks.find((row) => row.name === itemName);
      const rate = hourlyBillRate({
        taskBillRate: task?.billRate,
        projectBillRate: entry.project?.billRate,
        projectBillRatePeriod: entry.project?.billRatePeriod,
        talentBillRate: talent?.clientBillRate,
        allocationBillingRate: entry.projectId
          ? (allocRateByTalentProject.get(`${talentId}:${entry.projectId}`) ?? null)
          : null,
        monthlyHoursCapacity: talent?.monthlyHoursCapacity,
      });
      const hours = entry.minutes / 60;
      const amount = entry.billable && rate != null ? hours * rate : 0;

      let account = accounts.get(accountKey);
      if (!account) {
        account = { accountId, accountName, minutes: 0, billableMinutes: 0, amount: 0 };
        accounts.set(accountKey, account);
      }
      bump(account, entry.minutes, entry.billable, amount);

      let item = items.get(itemName);
      if (!item) {
        item = { item: itemName, minutes: 0, billableMinutes: 0, amount: 0 };
        items.set(itemName, item);
      }
      bump(item, entry.minutes, entry.billable, amount);

      let person = personHours.get(talentId);
      if (!person) {
        person = {
          talentProfileId: talentId,
          minutes: 0,
          billableMinutes: 0,
          amount: 0,
          minutesByAccount: new Map(),
        };
        personHours.set(talentId, person);
      }
      bump(person, entry.minutes, entry.billable, amount);
      if (accountId) {
        person.minutesByAccount.set(accountId, (person.minutesByAccount.get(accountId) ?? 0) + entry.minutes);
      }
    }

    const money = (value: number) => (includeAmounts ? Math.round(value * 100) / 100 : null);
    const hours = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

    const peopleRows = people
      .map((person) => {
        const logged = personHours.get(person.id);
        const allocated = [...(allocatedAccounts.get(person.id) ?? [])];
        const missingAllocatedAccounts = allocated
          .filter((accountId) => (logged?.minutesByAccount.get(accountId) ?? 0) === 0)
          .map((accountId) => accountNames.get(accountId) ?? accountId);
        const loggedMinutes = logged?.minutes ?? 0;
        return {
          talentProfileId: person.id,
          name: `${person.firstName} ${person.lastName}`.trim(),
          hours: hours(loggedMinutes),
          billableHours: hours(logged?.billableMinutes ?? 0),
          billAmount: money(logged?.amount ?? 0),
          logged: loggedMinutes > 0,
          allocatedWithoutHours: missingAllocatedAccounts,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const totals = {
      hours: hours([...accounts.values()].reduce((sum, row) => sum + row.minutes, 0)),
      billableHours: hours([...accounts.values()].reduce((sum, row) => sum + row.billableMinutes, 0)),
      billAmount: money([...accounts.values()].reduce((sum, row) => sum + row.amount, 0)),
      peopleLogged: peopleRows.filter((row) => row.logged).length,
      peopleMissing: peopleRows.filter((row) => !row.logged).length,
      allocatedWithoutHours: peopleRows.filter((row) => row.allocatedWithoutHours.length > 0).length,
    };

    return {
      month,
      includeAmounts,
      totals,
      accounts: [...accounts.values()]
        .map((row) => ({
          accountId: row.accountId,
          accountName: row.accountName,
          hours: hours(row.minutes),
          billableHours: hours(row.billableMinutes),
          billAmount: money(row.amount),
        }))
        .sort((a, b) => b.hours - a.hours || a.accountName.localeCompare(b.accountName)),
      items: [...items.values()]
        .map((row) => ({
          item: row.item,
          hours: hours(row.minutes),
          billableHours: hours(row.billableMinutes),
          billAmount: money(row.amount),
        }))
        .sort((a, b) => b.hours - a.hours || a.item.localeCompare(b.item)),
      people: peopleRows,
    };
  }
}
