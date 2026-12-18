import { countWorkingDays, monthlyHoursCapacity } from './timesheet-capacity.js';

export type DecimalLike = { toNumber(): number } | number | null | undefined;

export function moneyNumber(value: DecimalLike): number | null {
  if (value == null) {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const next = value.toNumber();
  return Number.isFinite(next) ? next : null;
}

export function hourlyBillRate(input: {
  taskBillRate?: DecimalLike;
  projectBillRate?: DecimalLike;
  projectBillRatePeriod?: string | null;
  talentBillRate?: DecimalLike;
  allocationBillingRate?: number | null;
  hoursPerWorkday?: number | null;
  workingDays: number;
}): number | null {
  const capacity = monthlyHoursCapacity(input.workingDays, input.hoursPerWorkday);
  const task = moneyNumber(input.taskBillRate);
  if (task != null && task > 0) {
    return input.projectBillRatePeriod === 'MONTHLY' ? task / capacity : task;
  }
  const project = moneyNumber(input.projectBillRate);
  if (project != null && project > 0) {
    return input.projectBillRatePeriod === 'MONTHLY' ? project / capacity : project;
  }
  const talent = moneyNumber(input.talentBillRate);
  if (talent != null && talent > 0) {
    return talent;
  }
  if (input.allocationBillingRate != null && input.allocationBillingRate > 0) {
    return input.allocationBillingRate > 10_000
      ? input.allocationBillingRate / 100
      : input.allocationBillingRate;
  }
  return null;
}

export function monthBounds(month: string): { start: Date; end: Date } {
  const match = /^(\d{4})-(\d{2})$/.exec(month.trim());
  if (!match) {
    throw new Error('month must use YYYY-MM format.');
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) {
    throw new Error('month must use YYYY-MM format.');
  }
  const start = new Date(Date.UTC(year, monthIndex, 1));
  const end = new Date(Date.UTC(year, monthIndex + 1, 0));
  return { start, end };
}

type MinutesBucket = { minutes: number; billableMinutes: number; amount: number };

export type HoursReportPersonInput = {
  id: string;
  firstName: string;
  lastName: string;
  clientBillRate: DecimalLike;
  hoursPerWorkday: number | null;
};

export type HoursReportAllocationInput = {
  talentProfileId: string;
  billingRate: number | null;
  projectId: string | null;
  project: {
    id: string;
    accountId: string | null;
    account: { id: string; name: string } | null;
  } | null;
};

export const HOLIDAY_ITEM = 'Holiday';

export type HoursReportEntryInput = {
  minutes: number;
  billable: boolean;
  locked?: boolean;
  description: string | null;
  projectId: string | null;
  timesheet: { talentProfileId: string };
  project: {
    id: string;
    name: string;
    accountId: string | null;
    billRate: DecimalLike;
    billRatePeriod: string | null;
    account: { id: string; name: string } | null;
    tasks: { name: string; billRate: DecimalLike; billable: boolean }[];
  } | null;
};

function emptyBucket(): MinutesBucket {
  return { minutes: 0, billableMinutes: 0, amount: 0 };
}

function bump(bucket: MinutesBucket, minutes: number, billable: boolean, amount: number) {
  bucket.minutes += minutes;
  if (billable) {
    bucket.billableMinutes += minutes;
    bucket.amount += amount;
  }
}

function hoursFrom(minutes: number) {
  return Math.round((minutes / 60) * 100) / 100;
}

function moneyFrom(includeAmounts: boolean, value: number) {
  return includeAmounts ? Math.round(value * 100) / 100 : null;
}

export function groupProjectTasks(
  tasks: Array<{ projectId: string; name: string; billRate: DecimalLike; billable: boolean }>,
) {
  const byProject = new Map<string, { name: string; billRate: DecimalLike; billable: boolean }[]>();
  for (const task of tasks) {
    const list = byProject.get(task.projectId) ?? [];
    list.push({ name: task.name, billRate: task.billRate, billable: task.billable });
    byProject.set(task.projectId, list);
  }
  return byProject;
}

export function hoursReportItemName(entry: {
  locked?: boolean;
  description: string | null;
  project?: { name?: string } | null;
  projectId?: string | null;
}): string {
  if (entry.locked) {
    return HOLIDAY_ITEM;
  }
  const description = entry.description?.trim();
  if (description) {
    return description;
  }
  return entry.project || entry.projectId ? '1.Regular' : 'Unspecified';
}

function personName(person: HoursReportPersonInput | undefined, talentId: string) {
  if (!person) {
    return talentId;
  }
  return `${person.firstName} ${person.lastName}`.trim();
}

function sortByHoursThenName<T extends { hours: number }>(
  rows: T[],
  name: (row: T) => string,
) {
  return rows.sort((a, b) => b.hours - a.hours || name(a).localeCompare(name(b)));
}

export function buildHoursReport(input: {
  month: string;
  includeAmounts: boolean;
  people: HoursReportPersonInput[];
  allocations: HoursReportAllocationInput[];
  entries: HoursReportEntryInput[];
}) {
  const bounds = monthBounds(input.month);
  const workingDays = countWorkingDays(bounds.start, bounds.end);
  const personById = new Map(input.people.map((row) => [row.id, row]));
  const allocRateByTalentProject = new Map<string, number | null>();
  const allocatedAccounts = new Map<string, Set<string>>();
  const accountNames = new Map<string, string>();

  for (const alloc of input.allocations) {
    if (!alloc.projectId || !alloc.project) {
      continue;
    }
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

  type PersonLeaf = MinutesBucket & { talentProfileId: string; name: string };
  type ItemUnderAccount = MinutesBucket & { item: string; people: Map<string, PersonLeaf> };
  type AccountNode = MinutesBucket & {
    accountId: string | null;
    accountName: string;
    items: Map<string, ItemUnderAccount>;
  };
  type AccountUnderItem = MinutesBucket & {
    accountId: string | null;
    accountName: string;
    people: Map<string, PersonLeaf>;
  };
  type ItemNode = MinutesBucket & { item: string; accounts: Map<string, AccountUnderItem> };
  type ItemUnderPerson = MinutesBucket & { item: string };
  type AccountUnderPerson = MinutesBucket & {
    accountId: string | null;
    accountName: string;
    items: Map<string, ItemUnderPerson>;
  };
  type PersonNode = MinutesBucket & {
    talentProfileId: string;
    minutesByAccount: Map<string, number>;
    accounts: Map<string, AccountUnderPerson>;
  };

  const accounts = new Map<string, AccountNode>();
  const items = new Map<string, ItemNode>();
  const personHours = new Map<string, PersonNode>();

  const ensurePersonLeaf = (map: Map<string, PersonLeaf>, talentId: string) => {
    let leaf = map.get(talentId);
    if (!leaf) {
      leaf = {
        ...emptyBucket(),
        talentProfileId: talentId,
        name: personName(personById.get(talentId), talentId),
      };
      map.set(talentId, leaf);
    }
    return leaf;
  };

  for (const entry of input.entries) {
    const talentId = entry.timesheet.talentProfileId;
    const talent = personById.get(talentId);
    const accountId = entry.project?.accountId ?? null;
    const accountName =
      entry.project?.account?.name ?? (entry.projectId ? (entry.project?.name ?? 'Project') : 'No account');
    const accountKey = accountId ?? `none:${entry.projectId ?? 'internal'}`;
    const itemName = hoursReportItemName(entry);
    const task = entry.project?.tasks.find((row) => row.name === itemName);
    const rate = hourlyBillRate({
      taskBillRate: task?.billRate,
      projectBillRate: entry.project?.billRate,
      projectBillRatePeriod: entry.project?.billRatePeriod,
      talentBillRate: talent?.clientBillRate,
      allocationBillingRate: entry.projectId
        ? (allocRateByTalentProject.get(`${talentId}:${entry.projectId}`) ?? null)
        : null,
      hoursPerWorkday: talent?.hoursPerWorkday,
      workingDays,
    });
    const hours = entry.minutes / 60;
    const amount = entry.billable && rate != null ? hours * rate : 0;

    let account = accounts.get(accountKey);
    if (!account) {
      account = { accountId, accountName, ...emptyBucket(), items: new Map() };
      accounts.set(accountKey, account);
    }
    bump(account, entry.minutes, entry.billable, amount);
    let accountItem = account.items.get(itemName);
    if (!accountItem) {
      accountItem = { item: itemName, ...emptyBucket(), people: new Map() };
      account.items.set(itemName, accountItem);
    }
    bump(accountItem, entry.minutes, entry.billable, amount);
    bump(ensurePersonLeaf(accountItem.people, talentId), entry.minutes, entry.billable, amount);

    let item = items.get(itemName);
    if (!item) {
      item = { item: itemName, ...emptyBucket(), accounts: new Map() };
      items.set(itemName, item);
    }
    bump(item, entry.minutes, entry.billable, amount);
    let itemAccount = item.accounts.get(accountKey);
    if (!itemAccount) {
      itemAccount = { accountId, accountName, ...emptyBucket(), people: new Map() };
      item.accounts.set(accountKey, itemAccount);
    }
    bump(itemAccount, entry.minutes, entry.billable, amount);
    bump(ensurePersonLeaf(itemAccount.people, talentId), entry.minutes, entry.billable, amount);

    let person = personHours.get(talentId);
    if (!person) {
      person = {
        talentProfileId: talentId,
        ...emptyBucket(),
        minutesByAccount: new Map(),
        accounts: new Map(),
      };
      personHours.set(talentId, person);
    }
    bump(person, entry.minutes, entry.billable, amount);
    if (accountId) {
      person.minutesByAccount.set(accountId, (person.minutesByAccount.get(accountId) ?? 0) + entry.minutes);
    }
    let personAccount = person.accounts.get(accountKey);
    if (!personAccount) {
      personAccount = { accountId, accountName, ...emptyBucket(), items: new Map() };
      person.accounts.set(accountKey, personAccount);
    }
    bump(personAccount, entry.minutes, entry.billable, amount);
    let personItem = personAccount.items.get(itemName);
    if (!personItem) {
      personItem = { item: itemName, ...emptyBucket() };
      personAccount.items.set(itemName, personItem);
    }
    bump(personItem, entry.minutes, entry.billable, amount);
  }

  const money = (value: number) => moneyFrom(input.includeAmounts, value);
  const slice = (bucket: MinutesBucket) => ({
    hours: hoursFrom(bucket.minutes),
    billableHours: hoursFrom(bucket.billableMinutes),
    billAmount: money(bucket.amount),
  });
  const peopleLeaves = (map: Map<string, PersonLeaf>) =>
    sortByHoursThenName(
      [...map.values()].map((row) => ({
        talentProfileId: row.talentProfileId,
        name: row.name,
        ...slice(row),
      })),
      (row) => row.name,
    );

  const peopleRows = input.people
    .map((person) => {
      const logged = personHours.get(person.id);
      const allocated = [...(allocatedAccounts.get(person.id) ?? [])];
      const allocatedGaps = allocated
        .filter((accountId) => (logged?.minutesByAccount.get(accountId) ?? 0) === 0)
        .map((accountId) => ({
          accountId,
          accountName: accountNames.get(accountId) ?? accountId,
        }));
      const loggedMinutes = logged?.minutes ?? 0;
      return {
        talentProfileId: person.id,
        name: personName(person, person.id),
        ...slice(logged ?? emptyBucket()),
        logged: loggedMinutes > 0,
        allocatedWithoutHours: allocatedGaps.map((row) => row.accountName),
        allocatedGaps,
        accounts: sortByHoursThenName(
          [...(logged?.accounts.values() ?? [])].map((account) => ({
            accountId: account.accountId,
            accountName: account.accountName,
            ...slice(account),
            items: sortByHoursThenName(
              [...account.items.values()].map((item) => ({
                item: item.item,
                ...slice(item),
              })),
              (row) => row.item,
            ),
          })),
          (row) => row.accountName,
        ),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const totals = {
    hours: hoursFrom([...accounts.values()].reduce((sum, row) => sum + row.minutes, 0)),
    billableHours: hoursFrom([...accounts.values()].reduce((sum, row) => sum + row.billableMinutes, 0)),
    billAmount: money([...accounts.values()].reduce((sum, row) => sum + row.amount, 0)),
    peopleLogged: peopleRows.filter((row) => row.logged).length,
    peopleMissing: peopleRows.filter((row) => !row.logged).length,
    allocatedWithoutHours: peopleRows.filter((row) => row.allocatedWithoutHours.length > 0).length,
  };

  return {
    month: input.month,
    includeAmounts: input.includeAmounts,
    totals,
    accounts: sortByHoursThenName(
      [...accounts.values()].map((row) => ({
        accountId: row.accountId,
        accountName: row.accountName,
        ...slice(row),
        items: sortByHoursThenName(
          [...row.items.values()].map((item) => ({
            item: item.item,
            ...slice(item),
            people: peopleLeaves(item.people),
          })),
          (row) => row.item,
        ),
      })),
      (row) => row.accountName,
    ),
    items: sortByHoursThenName(
      [...items.values()].map((row) => ({
        item: row.item,
        ...slice(row),
        accounts: sortByHoursThenName(
          [...row.accounts.values()].map((account) => ({
            accountId: account.accountId,
            accountName: account.accountName,
            ...slice(account),
            people: peopleLeaves(account.people),
          })),
          (row) => row.accountName,
        ),
      })),
      (row) => row.item,
    ),
    people: peopleRows,
  };
}
