import type { HumandTalentDraft } from './humand-map.js';

export const HUMAND_IMPORT_CONCURRENCY = 12;

export type HumandExistingTalent = {
  id: string;
  userId: string | null;
  email: string;
  personalEmail: string | null;
  firstName: string;
  lastName: string;
  country: string | null;
  location: string | null;
  timezone: string | null;
  department: string | null;
  jobTitle: string | null;
  seniority: string | null;
  employmentType: string;
  status: string;
  hireDate: Date | null;
  holidayCalendarId: string | null;
  salaryAmount: unknown;
  salaryPeriod: string | null;
  currency: string;
  deletedAt: Date | null;
};

export type HumandEmployeeAction = 'create' | 'update' | 'skip';

export function indexHumandTalent(
  rows: HumandExistingTalent[],
): Map<string, HumandExistingTalent> {
  const index = new Map<string, HumandExistingTalent>();
  for (const row of rows) {
    index.set(row.email.toLowerCase(), row);
    const personal = row.personalEmail?.trim().toLowerCase();
    if (personal?.includes('@') && !index.has(personal)) {
      index.set(personal, row);
    }
  }
  return index;
}

export function findExistingHumandTalent(
  index: Map<string, HumandExistingTalent>,
  draft: HumandTalentDraft,
): HumandExistingTalent | undefined {
  return (
    index.get(draft.email) ??
    (draft.personalEmail ? index.get(draft.personalEmail) : undefined)
  );
}

export function classifyHumandEmployee(
  existing: HumandExistingTalent | undefined,
  draft: HumandTalentDraft,
  holidayCalendarId: string | null,
): HumandEmployeeAction {
  if (!existing) {
    return 'create';
  }
  return humandTalentNeedsUpdate(existing, draft, holidayCalendarId) ? 'update' : 'skip';
}

export function humandTalentNeedsUpdate(
  existing: HumandExistingTalent,
  draft: HumandTalentDraft,
  holidayCalendarId: string | null,
): boolean {
  if (existing.deletedAt && draft.status === 'ACTIVE') {
    return true;
  }
  if (norm(existing.firstName) !== norm(draft.firstName)) {
    return true;
  }
  if (norm(existing.lastName) !== norm(draft.lastName)) {
    return true;
  }
  if (norm(existing.personalEmail) !== norm(draft.personalEmail)) {
    return true;
  }
  if (norm(existing.country) !== norm(draft.country)) {
    return true;
  }
  if (norm(existing.location) !== norm(draft.location)) {
    return true;
  }
  if (norm(existing.timezone) !== norm(draft.timezone)) {
    return true;
  }
  if (norm(existing.department) !== norm(draft.department)) {
    return true;
  }
  if (draft.jobTitle && norm(existing.jobTitle) !== norm(draft.jobTitle)) {
    return true;
  }
  if (draft.seniority && norm(existing.seniority) !== norm(draft.seniority)) {
    return true;
  }
  if (existing.employmentType !== draft.employmentType) {
    return true;
  }
  if (existing.status !== draft.status) {
    return true;
  }
  if (draft.hireDate && day(existing.hireDate) !== draft.hireDate) {
    return true;
  }
  if (holidayCalendarId && existing.holidayCalendarId !== holidayCalendarId) {
    return true;
  }
  if (draft.salaryAmount !== null && money(existing.salaryAmount) !== money(draft.salaryAmount)) {
    return true;
  }
  if (
    draft.currency &&
    existing.currency.trim().toUpperCase() !== draft.currency.trim().toUpperCase()
  ) {
    return true;
  }
  return false;
}

export async function runPool<T>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) {
    return;
  }
  let next = 0;
  const limit = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) {
        const current = next;
        next += 1;
        const item = items[current];
        if (item !== undefined) {
          await worker(item);
        }
      }
    }),
  );
}

function norm(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

function day(value: Date | null): string {
  if (!value) {
    return '';
  }
  return value.toISOString().slice(0, 10);
}

function money(value: unknown): string {
  if (value == null || value === '') {
    return '';
  }
  const numeric = typeof value === 'number' ? value : Number(String(value));
  return Number.isFinite(numeric) ? numeric.toFixed(2) : String(value);
}
