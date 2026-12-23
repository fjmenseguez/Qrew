import { describe, expect, it } from 'vitest';
import {
  classifyHumandEmployee,
  findExistingHumandTalent,
  indexHumandTalent,
  runPool,
  type HumandExistingTalent,
} from './humand-import.js';
import type { HumandTalentDraft } from './humand-map.js';

const draft: HumandTalentDraft = {
  email: 'ada@distillery.com',
  personalEmail: 'ada@gmail.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  hireDate: '2020-01-15',
  country: 'AR',
  location: 'BA',
  timezone: 'America/Argentina/Buenos_Aires',
  department: 'Engineering',
  employmentType: 'FULL_TIME',
  status: 'ACTIVE',
  holidayCalendarHint: 'AR',
  jobTitle: 'Engineer',
  seniority: 'Senior',
  isManager: false,
  managerInternalId: null,
  humandUserId: 1,
  employeeInternalId: '1',
  salaryAmount: 1000,
  salaryPeriod: 'MONTHLY',
  currency: 'USD',
};

function existing(overrides: Partial<HumandExistingTalent> = {}): HumandExistingTalent {
  return {
    id: 't1',
    userId: 'u1',
    email: 'ada@distillery.com',
    personalEmail: 'ada@gmail.com',
    firstName: 'Ada',
    lastName: 'Lovelace',
    country: 'AR',
    location: 'BA',
    timezone: 'America/Argentina/Buenos_Aires',
    department: 'Engineering',
    jobTitle: 'Engineer',
    seniority: 'Senior',
    employmentType: 'FULL_TIME',
    status: 'ACTIVE',
    hireDate: new Date('2020-01-15T00:00:00.000Z'),
    holidayCalendarId: 'cal-1',
    salaryAmount: '1000.00',
    salaryPeriod: 'MONTHLY',
    currency: 'USD',
    deletedAt: null,
    ...overrides,
  };
}

describe('classifyHumandEmployee', () => {
  it('creates when there is no talent row', () => {
    expect(classifyHumandEmployee(undefined, draft, 'cal-1')).toBe('create');
  });

  it('skips when Humand data already matches the talent profile', () => {
    expect(classifyHumandEmployee(existing(), draft, 'cal-1')).toBe('skip');
  });

  it('updates when a mapped field changed', () => {
    expect(classifyHumandEmployee(existing({ jobTitle: 'Lead' }), draft, 'cal-1')).toBe('update');
    expect(classifyHumandEmployee(existing({ deletedAt: new Date() }), draft, 'cal-1')).toBe('update');
  });

  it('indexes work and personal email so a later page can find the same person', () => {
    const index = indexHumandTalent([existing()]);
    expect(findExistingHumandTalent(index, draft)?.id).toBe('t1');
    expect(findExistingHumandTalent(index, { ...draft, email: 'ada@gmail.com' })?.id).toBe('t1');
  });
});

describe('runPool', () => {
  it('runs work with a concurrency cap', async () => {
    let live = 0;
    let peak = 0;
    const seen: number[] = [];
    await runPool([1, 2, 3, 4, 5], 2, async (item) => {
      live += 1;
      peak = Math.max(peak, live);
      seen.push(item);
      await Promise.resolve();
      live -= 1;
    });
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5]);
    expect(peak).toBeLessThanOrEqual(2);
  });
});
