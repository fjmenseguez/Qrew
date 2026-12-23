import type {
  TargetRecruitAccountDraft,
  TargetRecruitAllocationDraft,
  TargetRecruitCandidateDraft,
  TargetRecruitDeliveryJobDraft,
  TargetRecruitHourDraft,
  TargetRecruitJobDraft,
} from './target-recruit-map.js';

export const TR_IMPORT_CONCURRENCY = 12;

export type TrImportAction = 'create' | 'update' | 'skip';

export function trEqual(left: unknown, right: unknown): boolean {
  if (left == null && right == null) {
    return true;
  }
  if (left == null || right == null) {
    return false;
  }
  if (left instanceof Date || right instanceof Date) {
    return day(left) === day(right);
  }
  if (isNumeric(left) || isNumeric(right)) {
    return money(left) === money(right);
  }
  return String(left).trim() === String(right).trim();
}

export function trMatches(existing: Record<string, unknown>, expected: Record<string, unknown>): boolean {
  return Object.entries(expected).every(([key, value]) => trEqual(existing[key], value));
}

export function classifyTrRecord<T>(
  existing: T | undefined,
  needsUpdate: (row: T) => boolean,
): TrImportAction {
  if (!existing) {
    return 'create';
  }
  return needsUpdate(existing) ? 'update' : 'skip';
}

export function indexByExternalId<T extends { externalId: string | null }>(
  rows: T[],
): Map<string, T> {
  const index = new Map<string, T>();
  for (const row of rows) {
    if (row.externalId) {
      index.set(row.externalId, row);
    }
  }
  return index;
}

/** Advance the Salesforce cursor only through a completed prefix so parallel writes cannot skip rows. */
export function lastCompletedSalesforceId(
  orderedIds: string[],
  completed: Set<string>,
  fallback: string,
): { lastId: string; incomplete: boolean } {
  let lastId = fallback;
  for (const id of orderedIds) {
    if (!completed.has(id)) {
      return { lastId, incomplete: true };
    }
    lastId = id;
  }
  return { lastId, incomplete: false };
}

export function trAccountExpected(draft: TargetRecruitAccountDraft): Record<string, unknown> {
  return {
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
    deletedAt: null,
  };
}

export function trJobExpected(
  draft: TargetRecruitJobDraft,
  accountId: string | null,
): Record<string, unknown> {
  return {
    title: draft.title,
    description: draft.description,
    status: draft.status,
    employmentType: draft.employmentType,
    openings: draft.openings,
    location: draft.location,
    compensationMin: draft.compensationMin,
    compensationMax: draft.compensationMax,
    accountId,
    deletedAt: null,
  };
}

export function trDeliveryExpected(
  draft: TargetRecruitDeliveryJobDraft,
  accountId: string | null,
): Record<string, unknown> {
  return {
    name: draft.name,
    description: draft.description,
    accountId,
    status: draft.status,
    startDate: draft.startDate ? new Date(`${draft.startDate}T00:00:00.000Z`) : null,
    endDate: draft.endDate ? new Date(`${draft.endDate}T00:00:00.000Z`) : null,
    billRate: draft.billRate,
    deletedAt: null,
  };
}

export function trCandidateExpected(draft: TargetRecruitCandidateDraft): Record<string, unknown> {
  return {
    firstName: draft.firstName,
    lastName: draft.lastName,
    email: draft.email.trim().toLowerCase(),
    phone: draft.phone,
    location: draft.location,
    currentTitle: draft.currentTitle,
    linkedinUrl: draft.linkedinUrl,
    source: draft.source,
    externalId: draft.externalId,
    deletedAt: null,
  };
}

export function trAllocationExpected(
  draft: TargetRecruitAllocationDraft,
  talentProfileId: string,
  projectId: string | null,
): Record<string, unknown> {
  return {
    talentProfileId,
    projectId,
    startDate: new Date(`${draft.startDate}T00:00:00.000Z`),
    endDate: draft.endDate ? new Date(`${draft.endDate}T00:00:00.000Z`) : null,
    percent: draft.percent,
    billingRate: draft.billingRate,
    costRate: draft.costRate,
    status: draft.status,
  };
}

export function trHourExpected(
  draft: TargetRecruitHourDraft,
  projectId: string | null,
): Record<string, unknown> {
  return {
    workDate: new Date(`${draft.workDate}T00:00:00.000Z`),
    projectId,
    minutes: draft.minutes,
    description: draft.description,
    billable: true,
    externalId: draft.externalId,
  };
}

function day(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'string' && value.length >= 10) {
    return value.slice(0, 10);
  }
  return String(value ?? '');
}

function isNumeric(value: unknown): boolean {
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (value && typeof value === 'object' && 'toString' in value) {
    return Number.isFinite(Number(String(value)));
  }
  if (typeof value === 'string' && value.trim() !== '') {
    return Number.isFinite(Number(value));
  }
  return false;
}

function money(value: unknown): string {
  if (value == null || value === '') {
    return '';
  }
  const numeric = typeof value === 'number' ? value : Number(String(value));
  return Number.isFinite(numeric) ? numeric.toFixed(2) : String(value);
}
