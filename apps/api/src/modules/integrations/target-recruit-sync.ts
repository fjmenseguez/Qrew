import { newId } from '../../common/ids.js';
import {
  applicantSobjects,
  mapTargetRecruitAccount,
  mapTargetRecruitAllocation,
  mapTargetRecruitCandidate,
  mapTargetRecruitDeliveryJob,
  mapTargetRecruitHour,
  mapTargetRecruitJob,
  soqlFieldsForAccount,
  soqlFieldsForApplicant,
  soqlFieldsForClosingReport,
  soqlFieldsForContact,
  soqlFieldsForJob,
  soqlFieldsForTimesheetHours,
  stripInvalidSoqlField,
  filterSoqlFieldsForDescribedObject,
  expandRelatedPersonEmailFields,
  timesheetHourSobjects,
  jobSobjects,
  closingReportSobjects,
  type TargetRecruitAccountDraft,
  type TargetRecruitAllocationDraft,
  type TargetRecruitApplicantDraft,
  type TargetRecruitCandidateDraft,
  type TargetRecruitDeliveryJobDraft,
  type TargetRecruitHourDraft,
  type TargetRecruitJobDraft,
  type TargetRecruitOasSummary,
} from './target-recruit-map.js';
import type { TargetRecruitClient } from './target-recruit-client.js';
import type { TargetRecruitSyncStepProgress } from '@qrew/types';

export type TargetRecruitDb = {
  job: {
    findFirst: (args: {
      where: { organizationId: string; externalId: string; deletedAt?: null };
      select: { id: true };
    }) => Promise<{ id: string } | null>;
    create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }>;
    update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>;
  };
  candidate: {
    findFirst: (args: {
      where: Record<string, unknown>;
      select: { id: true };
    }) => Promise<{ id: string } | null>;
    create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }>;
    update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>;
  };
  talentProfile: {
    findFirst: (args: {
      where: Record<string, unknown>;
      select: { id: true };
    }) => Promise<{ id: string } | null>;
  };
};

export type TargetRecruitSkip = { email?: string; externalId: string; reason: string };

export async function upsertTargetRecruitJob(
  db: TargetRecruitDb,
  organizationId: string,
  actorUserId: string | null,
  draft: TargetRecruitJobDraft,
  accountId: string | null = null,
): Promise<{ id: string; created: boolean }> {
  const data = {
    title: draft.title,
    description: draft.description,
    status: draft.status,
    employmentType: draft.employmentType,
    openings: draft.openings,
    location: draft.location,
    compensationMin: draft.compensationMin,
    compensationMax: draft.compensationMax,
    accountId,
    updatedBy: actorUserId,
    deletedAt: null,
  };
  const result = await updateOrCreateByExternalId(
    () =>
      db.job.findFirst({
        where: { organizationId, externalId: draft.externalId },
        select: { id: true },
      }),
    () =>
      db.job.create({
        data: {
          id: newId(),
          organizationId,
          externalId: draft.externalId,
          createdBy: actorUserId,
          ...data,
        },
      }),
    (id) => db.job.update({ where: { id }, data }),
  );
  return result;
}

export async function upsertTargetRecruitCandidate(
  db: TargetRecruitDb,
  organizationId: string,
  actorUserId: string | null,
  draft: TargetRecruitCandidateDraft,
): Promise<'created' | 'updated' | 'skipped-employee'> {
  const email = draft.email.trim().toLowerCase();
  const employee = await db.talentProfile.findFirst({
    where: {
      organizationId,
      OR: [{ email }, { personalEmail: email }],
    },
    select: { id: true },
  });
  if (employee) {
    return 'skipped-employee';
  }
  const findCandidate = async () => {
    const byExternal = await db.candidate.findFirst({
      where: { organizationId, externalId: draft.externalId },
      select: { id: true },
    });
    if (byExternal) {
      return byExternal;
    }
    return db.candidate.findFirst({
      where: { organizationId, email },
      select: { id: true },
    });
  };
  const data = {
    firstName: draft.firstName,
    lastName: draft.lastName,
    email,
    phone: draft.phone,
    location: draft.location,
    currentTitle: draft.currentTitle,
    linkedinUrl: draft.linkedinUrl,
    source: draft.source,
    externalId: draft.externalId,
    updatedBy: actorUserId,
    deletedAt: null,
  };
  const result = await updateOrCreateByExternalId(
    findCandidate,
    () =>
      db.candidate.create({
        data: {
          id: newId(),
          organizationId,
          createdBy: actorUserId,
          ...data,
        },
      }),
    (id) => db.candidate.update({ where: { id }, data }),
  );
  return result.created ? 'created' : 'updated';
}

export const TR_SYNC_PAGE_SIZE = 400;

export const TARGET_RECRUIT_SYNC_STEPS = [
  'accounts',
  'jobs',
  'applicants',
  'allocations',
  'hours',
] as const;
export type TargetRecruitSyncStep = (typeof TARGET_RECRUIT_SYNC_STEPS)[number];

export const TR_SYNC_STEP_META: Record<
  TargetRecruitSyncStep,
  { label: string; totalKey: string; doneKey: string; sobjectKey: string; completedKey: string }
> = {
  accounts: {
    label: 'TR Account',
    totalKey: 'trTotalAccounts',
    doneKey: 'trDoneAccounts',
    sobjectKey: 'trSobjectAccounts',
    completedKey: 'trCompletedAtAccounts',
  },
  jobs: {
    label: 'TR Jobs',
    totalKey: 'trTotalJobs',
    doneKey: 'trDoneJobs',
    sobjectKey: 'trSobjectJobs',
    completedKey: 'trCompletedAtJobs',
  },
  applicants: {
    label: 'TR Applicants',
    totalKey: 'trTotalApplicants',
    doneKey: 'trDoneApplicants',
    sobjectKey: 'trSobjectApplicants',
    completedKey: 'trCompletedAtApplicants',
  },
  allocations: {
    label: 'TR Placements',
    totalKey: 'trTotalAllocations',
    doneKey: 'trDoneAllocations',
    sobjectKey: 'trSobjectAllocations',
    completedKey: 'trCompletedAtAllocations',
  },
  hours: {
    label: 'TR Timesheets hours',
    totalKey: 'trTotalHours',
    doneKey: 'trDoneHours',
    sobjectKey: 'trSobjectHours',
    completedKey: 'trCompletedAtHours',
  },
};

export function numberSetting(settings: Record<string, string>, key: string): number {
  const value = Number(settings[key]);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

export function addDoneCount(
  settings: Record<string, string>,
  meta: { doneKey: string; totalKey: string },
  delta: number,
): void {
  const next = numberSetting(settings, meta.doneKey) + Math.max(0, delta);
  const total = optionalNumberSetting(settings, meta.totalKey);
  settings[meta.doneKey] = String(total != null ? Math.min(next, total) : next);
}

export function markStepCountedComplete(
  settings: Record<string, string>,
  meta: { doneKey: string; totalKey: string },
): void {
  const total = optionalNumberSetting(settings, meta.totalKey);
  if (total != null) {
    settings[meta.doneKey] = String(total);
  }
}

export function optionalNumberSetting(settings: Record<string, string>, key: string): number | null {
  if (settings[key] == null || settings[key] === '') {
    return null;
  }
  const value = Number(settings[key]);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

export function calendarDateArt(value: Date | string = new Date()): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function isSameArtDay(iso: string, now = new Date()): boolean {
  const left = calendarDateArt(iso);
  const right = calendarDateArt(now);
  return Boolean(left && right && left === right);
}

export function toSoqlDateTime(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString().replace('Z', '+0000');
}

export async function countSalesforceRecordsChangedSince(
  client: TargetRecruitClient,
  sobject: string,
  sinceIso: string,
): Promise<number | null> {
  const stamp = toSoqlDateTime(sinceIso);
  if (!sobject || !stamp) {
    return null;
  }
  try {
    const page = await client.query(
      `SELECT COUNT() FROM ${sobject} WHERE LastModifiedDate > ${stamp}`,
    );
    return page.totalSize;
  } catch {
    return null;
  }
}

export async function countSalesforceRecords(
  client: TargetRecruitClient,
  names: string[],
): Promise<{ sobject: string | null; total: number | null }> {
  for (const name of names) {
    if (!name) {
      continue;
    }
    try {
      const page = await client.query(`SELECT COUNT() FROM ${name}`);
      return { sobject: name, total: page.totalSize };
    } catch {
      // Try the next candidate sObject.
    }
  }
  return { sobject: names[0] ?? null, total: null };
}

export function isSalesforceId(value: string | undefined): value is string {
  return Boolean(value && /^[a-zA-Z0-9]{15,18}$/.test(value));
}

export function lastSalesforceId(records: unknown[]): string {
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const row = records[index];
    if (!row || typeof row !== 'object') {
      continue;
    }
    const id = (row as { Id?: unknown }).Id;
    if (typeof id === 'string' && isSalesforceId(id)) {
      return id;
    }
  }
  return '';
}

export function soqlPagedFrom(sobject: string, afterId?: string, limit = TR_SYNC_PAGE_SIZE): string {
  const safeId = isSalesforceId(afterId) ? afterId : '';
  const where = safeId ? ` WHERE Id > '${safeId}'` : '';
  return `FROM ${sobject}${where} ORDER BY Id ASC LIMIT ${limit}`;
}

export function parseTargetRecruitSteps(input: unknown): TargetRecruitSyncStep[] {
  const tokens = Array.isArray(input)
    ? input.map((item) => String(item).trim())
    : typeof input === 'string'
      ? input.split(/[,\s]+/).map((item) => item.trim())
      : [];
  const selected = TARGET_RECRUIT_SYNC_STEPS.filter((step) => tokens.includes(step));
  return selected.length > 0 ? [...selected] : [...TARGET_RECRUIT_SYNC_STEPS];
}

export function nextTargetRecruitCursor(
  step: TargetRecruitSyncStep,
  fetched: number,
  lastId: string,
  pageSize = TR_SYNC_PAGE_SIZE,
  steps: readonly TargetRecruitSyncStep[] = TARGET_RECRUIT_SYNC_STEPS,
): { step: TargetRecruitSyncStep; afterId: string; cycleDone: boolean } {
  const sequence = steps.length > 0 ? steps : TARGET_RECRUIT_SYNC_STEPS;
  if (fetched >= pageSize && lastId) {
    return { step, afterId: lastId, cycleDone: false };
  }
  const index = sequence.indexOf(step);
  if (index >= 0 && index < sequence.length - 1) {
    return { step: sequence[index + 1]!, afterId: '', cycleDone: false };
  }
  return { step: sequence[0] ?? 'accounts', afterId: '', cycleDone: true };
}

export function parseTargetRecruitCursor(settings: Record<string, string>): {
  step: TargetRecruitSyncStep;
  afterId: string;
} {
  const steps = parseTargetRecruitSteps(settings.trSyncSteps);
  const requested = settings.trCursorStep as TargetRecruitSyncStep;
  const step = steps.includes(requested) ? requested : (steps[0] ?? 'accounts');
  const afterId = isSalesforceId(settings.trCursorAfterId) && step === requested ? settings.trCursorAfterId : '';
  return { step, afterId };
}

export function buildTargetRecruitStepProgress(input: {
  settings: Record<string, string>;
  currentStep: TargetRecruitSyncStep;
  cycleDone: boolean;
  skipped: Array<{ reason: string }>;
}): TargetRecruitSyncStepProgress[] {
  const included = parseTargetRecruitSteps(input.settings.trSyncSteps);
  const currentIndex = included.indexOf(input.currentStep);
  return TARGET_RECRUIT_SYNC_STEPS.map((key) => {
    const meta = TR_SYNC_STEP_META[key];
    const includedIndex = included.indexOf(key);
    const runningKey =
      key === 'accounts'
        ? 'trRunningAccounts'
        : key === 'jobs'
          ? 'trRunningJobs'
          : key === 'applicants'
            ? 'trRunningApplicants'
            : key === 'allocations'
              ? 'trRunningAllocations'
              : 'trRunningHours';
    let status: TargetRecruitSyncStepProgress['status'] = 'pending';
    if (input.settings[runningKey] === 'true') {
      status = 'running';
    } else if (includedIndex < 0) {
      status = 'pending';
    } else if (
      input.settings[TR_SYNC_STEP_META[key].completedKey] ||
      input.cycleDone ||
      (currentIndex >= 0 && includedIndex < currentIndex)
    ) {
      status = 'done';
    } else if (key === input.currentStep) {
      status = 'running';
    }
    const stepError = input.skipped.find((item) => item.reason.toLowerCase().includes(key.slice(0, 4)));
    if (status === 'running' && input.skipped.length > 0 && !input.cycleDone) {
      const queryFail = input.skipped.some((item) => /query|sobject|count/i.test(item.reason));
      if (queryFail) {
        status = 'error';
      }
    }
    return {
      key,
      label: meta.label,
      sobject: input.settings[meta.sobjectKey]?.trim() || null,
      total: optionalNumberSetting(input.settings, meta.totalKey),
      fetched: numberSetting(input.settings, meta.doneKey),
      upserted: numberSetting(input.settings, meta.doneKey),
      included: includedIndex >= 0,
      status,
      error: status === 'error' ? (stepError?.reason ?? input.skipped[0]?.reason) : undefined,
    };
  });
}

export async function queryWithOptionalFields(
  client: TargetRecruitClient,
  fields: string[],
  soqlFrom: string,
  deadline: number,
): Promise<{ records: unknown[]; timedOut: boolean; fetched: number }> {
  let current = [...fields];
  for (;;) {
    const soql = `SELECT ${current.join(', ')} ${soqlFrom}`;
    try {
      return await client.queryAll(soql, { deadline });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const next = stripInvalidSoqlField(current, message);
      if (!next || next.length === 0) {
        throw error;
      }
      current = next;
    }
  }
}

async function queryFirstAvailableSobject(
  client: TargetRecruitClient,
  names: string[],
  fieldsFor: (sobject: string) => string[],
  deadline: number,
  afterId: string | undefined,
  missingMessage: string,
) {
  let lastError: Error | null = null;
  for (const sobject of names) {
    try {
      let fields = fieldsFor(sobject);
      try {
        const described = await client.describeSobject(sobject);
        fields = filterSoqlFieldsForDescribedObject(fields, described);
        fields = await expandRelatedPersonEmailFields(client, fields, described);
      } catch {
        // Query retry still strips unknown columns and relationships.
      }
      if (fields.length === 0) {
        continue;
      }
      return await queryWithOptionalFields(
        client,
        fields,
        soqlPagedFrom(sobject, afterId),
        deadline,
      );
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      if (!/sObject type|INVALID_TYPE|does not exist|not supported/i.test(lastError.message)) {
        throw lastError;
      }
    }
  }
  throw lastError ?? new Error(missingMessage);
}

export async function fetchJobs(
  client: TargetRecruitClient,
  summary: TargetRecruitOasSummary | null,
  deadline: number,
  afterId?: string,
  described: string[] = [],
) {
  const names = jobSobjects(summary, described);
  return queryFirstAvailableSobject(
    client,
    names,
    (sobject) => soqlFieldsForJob(summary, sobject),
    deadline,
    afterId,
    names.length === 0
      ? `No queryable Job sObject. Visible custom objects: ${
          described.filter((name) => name.includes('__c')).slice(0, 12).join(', ') || 'none'
        }. Grant the connected Salesforce user access to AVTRRT__Job__c.`
      : `No queryable Job sObject. Tried: ${names.join(', ')}.`,
  );
}

export async function fetchApplicants(
  client: TargetRecruitClient,
  summary: TargetRecruitOasSummary | null,
  deadline: number,
  afterId?: string,
  described: string[] = [],
) {
  const names = applicantSobjects(summary, described);
  return queryFirstAvailableSobject(
    client,
    names,
    (sobject) => soqlFieldsForApplicant(summary, sobject),
    deadline,
    afterId,
    names.length === 0
      ? 'No queryable Job Applicant sObject. Grant the connected user access to AVTRRT__Job_Applicant__c.'
      : `No queryable Job Applicant sObject. Tried: ${names.join(', ')}.`,
  );
}

export async function fetchCandidates(
  client: TargetRecruitClient,
  summary: TargetRecruitOasSummary | null,
  deadline: number,
) {
  return queryWithOptionalFields(
    client,
    soqlFieldsForContact(summary),
    'FROM Contact WHERE Email != null ORDER BY LastModifiedDate DESC',
    deadline,
  );
}

export function mapJobRecords(records: unknown[]): TargetRecruitJobDraft[] {
  return records.map(mapTargetRecruitJob).filter((row): row is TargetRecruitJobDraft => Boolean(row));
}

export function mapCandidateRecords(records: unknown[]): TargetRecruitCandidateDraft[] {
  return records
    .map(mapTargetRecruitCandidate)
    .filter((row): row is TargetRecruitCandidateDraft => Boolean(row));
}

export function mapAccountRecords(records: unknown[]): TargetRecruitAccountDraft[] {
  return records
    .map(mapTargetRecruitAccount)
    .filter((row): row is TargetRecruitAccountDraft => Boolean(row));
}

export function mapDeliveryJobRecords(records: unknown[]): TargetRecruitDeliveryJobDraft[] {
  return records
    .map(mapTargetRecruitDeliveryJob)
    .filter((row): row is TargetRecruitDeliveryJobDraft => Boolean(row));
}

export function mapAllocationRecords(records: unknown[]): TargetRecruitAllocationDraft[] {
  return records
    .map(mapTargetRecruitAllocation)
    .filter((row): row is TargetRecruitAllocationDraft => Boolean(row));
}

export function mapHourRecords(records: unknown[]): TargetRecruitHourDraft[] {
  return records.map(mapTargetRecruitHour).filter((row): row is TargetRecruitHourDraft => Boolean(row));
}

export async function fetchAccounts(
  client: TargetRecruitClient,
  summary: TargetRecruitOasSummary | null,
  deadline: number,
  afterId?: string,
) {
  return queryWithOptionalFields(
    client,
    soqlFieldsForAccount(summary),
    soqlPagedFrom('Account', afterId),
    deadline,
  );
}

export async function fetchClosingReports(
  client: TargetRecruitClient,
  summary: TargetRecruitOasSummary | null,
  deadline: number,
  afterId?: string,
  described: string[] = [],
) {
  const names = closingReportSobjects(summary, described);
  return queryFirstAvailableSobject(
    client,
    names,
    (sobject) => soqlFieldsForClosingReport(summary, sobject),
    deadline,
    afterId,
    names.length === 0
      ? 'No queryable Placement sObject in this Salesforce org. Grant the connected user access to AVTRRT__Placement__c.'
      : `No queryable Placement sObject. Tried: ${names.join(', ')}.`,
  );
}

export async function fetchTimesheetHours(
  client: TargetRecruitClient,
  summary: TargetRecruitOasSummary | null,
  deadline: number,
  afterId?: string,
  described: string[] = [],
) {
  const names = timesheetHourSobjects(summary, described);
  return queryFirstAvailableSobject(
    client,
    names,
    (sobject) => soqlFieldsForTimesheetHours(summary, sobject),
    deadline,
    afterId,
    names.length === 0
      ? 'No queryable Timesheet sObject in this Salesforce org. Grant the connected user access to TMS__Timesheet__c.'
      : `No queryable Timesheet sObject. Tried: ${names.join(', ')}.`,
  );
}

export async function upsertTargetRecruitAccount(
  db: {
    account: {
      findFirst: (args: unknown) => Promise<{ id: string } | null>;
      create: (args: unknown) => Promise<{ id: string }>;
      update: (args: unknown) => Promise<unknown>;
    };
  },
  organizationId: string,
  actorUserId: string | null,
  draft: TargetRecruitAccountDraft,
): Promise<string> {
  const existingFinder = () =>
    db.account.findFirst({
      where: { organizationId, externalId: draft.externalId },
      select: { id: true },
    } as never);
  const data = {
    name: draft.name,
    website: draft.website,
    phone: draft.phone,
    industry: draft.industry,
    country: draft.country,
    accountType: draft.accountType,
    accountCode: draft.accountCode,
    shortName: draft.shortName,
    billingAddress: draft.billingAddress,
    notes: draft.notes,
    employeeCount: draft.employeeCount,
    annualRevenue: draft.annualRevenue,
    size: draft.size,
    clientStatus: draft.clientStatus,
    leadChannel: draft.leadChannel,
    salesRegion: draft.salesRegion,
    source: 'TARGET_RECRUIT',
    externalId: draft.externalId,
    updatedBy: actorUserId,
    deletedAt: null,
  };
  const result = await updateOrCreateByExternalId(
    existingFinder,
    () =>
      db.account.create({
        data: {
          id: newId(),
          organizationId,
          createdBy: actorUserId,
          ...data,
        },
      } as never),
    (id) => db.account.update({ where: { id }, data } as never),
  );
  return result.id;
}

export async function upsertTargetRecruitDeliveryProject(
  db: {
    deliveryProject: {
      findFirst: (args: unknown) => Promise<{ id: string } | null>;
      create: (args: unknown) => Promise<{ id: string }>;
      update: (args: unknown) => Promise<unknown>;
    };
  },
  organizationId: string,
  actorUserId: string | null,
  draft: TargetRecruitDeliveryJobDraft,
  accountId: string | null,
): Promise<string> {
  const existingFinder = () =>
    db.deliveryProject.findFirst({
      where: { organizationId, externalId: draft.externalId },
      select: { id: true },
    } as never);
  const data = {
    name: draft.name,
    description: draft.description,
    accountId,
    status: draft.status,
    startDate: draft.startDate ? new Date(`${draft.startDate}T00:00:00.000Z`) : null,
    endDate: draft.endDate ? new Date(`${draft.endDate}T00:00:00.000Z`) : null,
    billRate: draft.billRate,
    externalId: draft.externalId,
    updatedBy: actorUserId,
    deletedAt: null,
  };
  const result = await updateOrCreateByExternalId(
    existingFinder,
    () =>
      db.deliveryProject.create({
        data: {
          id: newId(),
          organizationId,
          createdBy: actorUserId,
          ...data,
        },
      } as never),
    (id) => db.deliveryProject.update({ where: { id }, data } as never),
  );
  return result.id;
}

export async function upsertTargetRecruitAllocationRow(
  db: {
    allocation: {
      findFirst: (args: unknown) => Promise<{ id: string } | null>;
      create: (args: unknown) => Promise<{ id: string }>;
      update: (args: unknown) => Promise<unknown>;
    };
  },
  organizationId: string,
  actorUserId: string | null,
  draft: TargetRecruitAllocationDraft,
  talentProfileId: string,
  projectId: string | null,
): Promise<string> {
  const existingFinder = () =>
    db.allocation.findFirst({
      where: { organizationId, externalId: draft.externalId },
      select: { id: true },
    } as never);
  const data = {
    talentProfileId,
    projectId,
    startDate: new Date(`${draft.startDate}T00:00:00.000Z`),
    endDate: draft.endDate ? new Date(`${draft.endDate}T00:00:00.000Z`) : null,
    percent: draft.percent,
    billingRate: draft.billingRate,
    costRate: draft.costRate,
    status: draft.status,
    externalId: draft.externalId,
    updatedBy: actorUserId,
  };
  const result = await updateOrCreateByExternalId(
    existingFinder,
    () =>
      db.allocation.create({
        data: {
          id: newId(),
          organizationId,
          createdBy: actorUserId,
          ...data,
        },
      } as never),
    (id) => db.allocation.update({ where: { id }, data } as never),
  );
  return result.id;
}

export function weekBoundsUtc(isoDate: string): { periodStart: Date; periodEnd: Date } {
  const periodStart = new Date(`${isoDate}T00:00:00.000Z`);
  const day = periodStart.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  periodStart.setUTCDate(periodStart.getUTCDate() + diff);
  const periodEnd = new Date(periodStart);
  periodEnd.setUTCDate(periodEnd.getUTCDate() + 6);
  return { periodStart, periodEnd };
}

export async function upsertTargetRecruitHourRow(
  db: {
    timesheet: {
      findFirst: (args: unknown) => Promise<{ id: string } | null>;
      create: (args: unknown) => Promise<{ id: string }>;
    };
    timesheetEntry: {
      findFirst: (args: unknown) => Promise<{ id: string } | null>;
      create: (args: unknown) => Promise<unknown>;
      update: (args: unknown) => Promise<unknown>;
    };
  },
  organizationId: string,
  actorUserId: string | null,
  draft: TargetRecruitHourDraft,
  talentProfileId: string,
  projectId: string | null,
): Promise<'created' | 'updated'> {
  const { periodStart, periodEnd } = weekBoundsUtc(draft.workDate);
  let sheet = await db.timesheet.findFirst({
    where: { organizationId, talentProfileId, periodStart },
    select: { id: true },
  } as never);
  if (!sheet) {
    try {
      sheet = await db.timesheet.create({
        data: {
          id: newId(),
          organizationId,
          talentProfileId,
          periodStart,
          periodEnd,
          status: 'APPROVED',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        },
        select: { id: true },
      } as never);
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }
      sheet = await db.timesheet.findFirst({
        where: { organizationId, talentProfileId, periodStart },
        select: { id: true },
      } as never);
      if (!sheet) {
        throw error;
      }
    }
  }
  const data = {
    workDate: new Date(`${draft.workDate}T00:00:00.000Z`),
    projectId,
    minutes: draft.minutes,
    description: draft.description,
    billable: true,
    externalId: draft.externalId,
  };
  const result = await updateOrCreateByExternalId(
    () =>
      db.timesheetEntry.findFirst({
        where: { externalId: draft.externalId },
        select: { id: true },
      } as never),
    () =>
      db.timesheetEntry.create({
        data: { id: newId(), timesheetId: sheet.id, ...data },
        select: { id: true },
      } as never) as Promise<{ id: string }>,
    (id) => db.timesheetEntry.update({ where: { id }, data } as never),
  );
  return result.created ? 'created' : 'updated';
}

export function isUniqueConstraintError(error: unknown): boolean {
  if (error && typeof error === 'object' && 'code' in error && (error as { code: unknown }).code === 'P2002') {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /unique constraint|duplicate key value/i.test(message);
}

async function updateOrCreateByExternalId(
  find: () => Promise<{ id: string } | null>,
  create: () => Promise<{ id: string }>,
  update: (id: string) => Promise<unknown>,
): Promise<{ id: string; created: boolean }> {
  const existing = await find();
  if (existing) {
    await update(existing.id);
    return { id: existing.id, created: false };
  }
  try {
    const created = await create();
    return { id: created.id, created: true };
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }
    const raced = await find();
    if (!raced) {
      throw error;
    }
    await update(raced.id);
    return { id: raced.id, created: false };
  }
}
