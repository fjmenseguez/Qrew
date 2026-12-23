import { describe, expect, it } from 'vitest';
import { canViewTalentCompensation } from '@qrew/types';
import { isCronAuthorized } from './humand-client.js';
import {
  humandIsManager,
  mapHumandTimeOff,
  mapHumandUser,
  matchHolidayCalendarId,
  membershipStatusFromHumand,
  mergeHumandMembershipRoles,
  timeOffIsStale,
} from './humand-map.js';

const sampleUser = {
  deleted: false,
  email: 'federico.menseguez@distillery.com',
  employeeInternalId: 'federico.menseguez@distillery.com',
  fields: [
    { name: 'Address (Country)', value: 'ARGENTINA' },
    { name: 'Address (City)', value: 'Cordoba' },
    { name: 'Engagement type', value: ['Contractor '] },
    { name: 'TimeZone', value: ['(GMT-03:00) Argentina Standard Time'] },
    { name: 'Applicable Holidays', value: ['Argentina holidays'] },
    { name: 'Annual Salary (USD)', value: 84000 },
    { name: 'Monthy Salary 1', value: 7000 },
    { name: 'Currency 1', value: ['USD'] },
    { name: 'Job Title', value: ['Engineering Manager'] },
    { name: 'Seniority', value: ['Senior '] },
    { name: 'Management Position', value: ['No'] },
  ],
  firstName: 'Federico Jesús',
  hiringDate: '2020-04-20',
  id: 7113446,
  lastName: 'Menseguez',
  segmentations: [
    { group: 'Department', item: 'Engineering and Applied AI' },
    { group: 'Applicable Holidays', item: 'Argentina holidays' },
    { group: 'Office', item: 'Cordoba Office' },
    { group: 'Location', item: 'Country: Argentina' },
  ],
  status: 'ACTIVE',
};

describe('mapHumandUser', () => {
  it('maps directory fields and ignores compensation', () => {
    const mapped = mapHumandUser(sampleUser);
    expect(mapped).toMatchObject({
      email: 'federico.menseguez@distillery.com',
      personalEmail: null,
      firstName: 'Federico Jesús',
      lastName: 'Menseguez',
      country: 'AR',
      location: 'Cordoba',
      department: 'Engineering and Applied AI',
      jobTitle: 'Engineering Manager',
      seniority: 'Senior',
      isManager: false,
      managerInternalId: null,
      employmentType: 'CONTRACT',
      status: 'ACTIVE',
      hireDate: '2020-04-20',
      holidayCalendarHint: 'Argentina holidays',
      salaryAmount: 7000,
      salaryPeriod: 'MONTHLY',
      currency: 'USD',
    });
    expect(mapped?.salaryAmount).not.toBe(84000);
  });

  it('maps Humand personal email separately from work email', () => {
    const mapped = mapHumandUser({
      ...sampleUser,
      fields: [...sampleUser.fields, { name: 'Personal Email', value: 'fede.home@gmail.com' }],
    });
    expect(mapped?.personalEmail).toBe('fede.home@gmail.com');
  });

  it('maps Distillery Personal Email custom field when value is a string array', () => {
    const mapped = mapHumandUser({
      ...sampleUser,
      fields: [
        ...sampleUser.fields,
        {
          id: 'b988ade8-8bd4-46a6-bd7d-a96d8c916446',
          name: 'Personal Email',
          value: ['federico.menseguez@gmail.com'],
        },
      ],
    });
    expect(mapped?.personalEmail).toBe('federico.menseguez@gmail.com');
  });

  it('maps secondary / Spanish personal email custom fields', () => {
    expect(
      mapHumandUser({
        ...sampleUser,
        fields: [...sampleUser.fields, { name: 'Secondary e-mail', value: 'fede.alt@gmail.com' }],
      })?.personalEmail,
    ).toBe('fede.alt@gmail.com');
    expect(
      mapHumandUser({
        ...sampleUser,
        fields: [...sampleUser.fields, { label: 'Correo personal', value: ['home.fede@gmail.com'] }],
      })?.personalEmail,
    ).toBe('home.fede@gmail.com');
  });

  it('ignores personal email when it matches work email', () => {
    const mapped = mapHumandUser({
      ...sampleUser,
      personalEmail: 'federico.menseguez@distillery.com',
    });
    expect(mapped?.personalEmail).toBeNull();
  });

  it('marks deleted Humand users terminated', () => {
    expect(mapHumandUser({ ...sampleUser, deleted: true })?.status).toBe('TERMINATED');
  });

  it('reads the Humand BOSS relationship as the reporting manager', () => {
    const mapped = mapHumandUser({
      ...sampleUser,
      relationships: [
        { name: 'REVIEWER', employeeInternalId: 'reviewer@distillery.com' },
        { name: 'BOSS', employeeInternalId: 'boss@distillery.com' },
      ],
    });
    expect(mapped?.managerInternalId).toBe('boss@distillery.com');
  });

  it('reads Boss field when relationships are missing', () => {
    const mapped = mapHumandUser({
      ...sampleUser,
      fields: [...sampleUser.fields, { name: 'Boss', value: [{ email: 'jefe@distillery.com' }] }],
    });
    expect(mapped?.managerInternalId).toBe('jefe@distillery.com');
  });

  it('flags managers from Management Position', () => {
    const mapped = mapHumandUser({
      ...sampleUser,
      fields: [
        ...sampleUser.fields.filter((field) => field.name !== 'Management Position'),
        { name: 'Management Position', value: ['Yes'] },
      ],
    });
    expect(mapped?.isManager).toBe(true);
  });

  it('reads job title from nested option objects and Job Position aliases', () => {
    const mapped = mapHumandUser({
      ...sampleUser,
      fields: sampleUser.fields
        .filter((field) => field.name !== 'Job Title')
        .concat([{ name: 'Job Position', value: [{ id: 'pos-1', name: 'Staff Engineer' }] }]),
    });
    expect(mapped?.jobTitle).toBe('Staff Engineer');
  });

  it('reads job title from top-level jobPositions on the user object', () => {
    const mapped = mapHumandUser({
      ...sampleUser,
      fields: sampleUser.fields.filter((field) => field.name !== 'Job Title'),
      jobPositions: [{ id: 9, name: 'Tech Lead' }],
    });
    expect(mapped?.jobTitle).toBe('Tech Lead');
  });

  it('leaves job title empty when Humand has no title-like field (real Distillery payload)', () => {
    const mapped = mapHumandUser({
      ...sampleUser,
      fields: sampleUser.fields.filter((field) => field.name !== 'Job Title'),
    });
    expect(mapped?.jobTitle).toBeNull();
    expect(mapped?.seniority).toBe('Senior');
    expect(mapped?.department).toBe('Engineering and Applied AI');
  });
});

describe('humandIsManager', () => {
  it('treats empty and IC/no values as not a manager', () => {
    expect(humandIsManager(null)).toBe(false);
    expect(humandIsManager('No')).toBe(false);
    expect(humandIsManager('IC')).toBe(false);
    expect(humandIsManager('Individual Contributor')).toBe(false);
  });

  it('treats Yes and people-manager titles as manager', () => {
    expect(humandIsManager('Yes')).toBe(true);
    expect(humandIsManager('People Manager')).toBe(true);
    expect(humandIsManager(['Manager'])).toBe(true);
  });
});

describe('membershipStatusFromHumand', () => {
  it('disables org membership when Humand marks the person terminated', () => {
    expect(membershipStatusFromHumand('TERMINATED')).toBe('DISABLED');
    expect(membershipStatusFromHumand('ACTIVE')).toBe('ACTIVE');
  });
});

describe('mergeHumandMembershipRoles', () => {
  it('always adds employee and manager when Humand says manager', () => {
    expect(mergeHumandMembershipRoles([], false).sort()).toEqual(['employee']);
    expect(mergeHumandMembershipRoles([], true).sort()).toEqual(['employee', 'manager']);
  });

  it('keeps admin and other roles already on the membership', () => {
    expect(mergeHumandMembershipRoles(['admin', 'recruiter'], false).sort()).toEqual([
      'admin',
      'employee',
      'recruiter',
    ]);
    expect(mergeHumandMembershipRoles(['admin'], true).sort()).toEqual(['admin', 'employee', 'manager']);
  });
});

describe('mapHumandTimeOff', () => {
  it('uses the creator as the employee on leave', () => {
    const mapped = mapHumandTimeOff({
      state: 'APPROVED',
      id: 1351213,
      creator: { email: 'laura.alfonso@distillery.com' },
      issuer: { email: 'federico.menseguez@distillery.com' },
      from: { consumptionType: 'FULL_DAY', date: '2026-03-16' },
      to: { consumptionType: 'FULL_DAY', date: '2026-03-25' },
      policyType: { name: 'Marriage Leave ', category: 'MARRIAGE' },
    });
    expect(mapped).toEqual({
      email: 'laura.alfonso@distillery.com',
      startDate: '2026-03-16',
      endDate: '2026-03-25',
      type: 'Marriage Leave',
      minutes: 480,
      requestId: 1351213,
    });
  });

  it('maps illness policies to Sick Leave and half days to 4 hours', () => {
    const mapped = mapHumandTimeOff({
      state: 'APPROVED',
      creator: { email: 'federico.menseguez@distillery.com' },
      from: { consumptionType: 'HALF_DAY', date: '2026-09-14' },
      to: { consumptionType: 'HALF_DAY', date: '2026-09-14' },
      policyType: { name: 'Medical Leave ', category: 'ILLNESS' },
    });
    expect(mapped?.type).toBe('Sick Leave');
    expect(mapped?.minutes).toBe(240);
  });

  it('drops non-approved requests', () => {
    expect(mapHumandTimeOff({ state: 'PENDING', creator: { email: 'a@b.com' }, from: { date: '2026-01-01' } })).toBeNull();
  });
});

describe('matchHolidayCalendarId', () => {
  it('matches Argentina holidays to an AR calendar', () => {
    const id = matchHolidayCalendarId('Argentina holidays', 'AR', [
      { id: 'us', name: 'US', countries: ['US'] },
      { id: 'ar', name: 'Argentina', countries: ['AR'] },
    ]);
    expect(id).toBe('ar');
  });
});

describe('timeOffIsStale', () => {
  it('keeps overlapping or future ranges', () => {
    expect(timeOffIsStale({ email: 'a@b.com', startDate: '2026-12-24', endDate: '2027-01-03', type: 'PTO / Vacation', minutes: 480, requestId: 1 }, '2026-09-18')).toBe(false);
    expect(timeOffIsStale({ email: 'a@b.com', startDate: '2026-03-16', endDate: '2026-03-25', type: 'PTO / Vacation', minutes: 480, requestId: 1 }, '2026-09-18')).toBe(true);
  });
});

describe('canViewTalentCompensation', () => {
  it('allows admin, manager, and recruiter only', () => {
    expect(canViewTalentCompensation(['admin'])).toBe(true);
    expect(canViewTalentCompensation(['employee', 'manager'])).toBe(true);
    expect(canViewTalentCompensation(['recruiter'])).toBe(true);
    expect(canViewTalentCompensation(['employee'])).toBe(false);
    expect(canViewTalentCompensation(['sales'])).toBe(false);
  });
});

describe('isCronAuthorized', () => {
  it('accepts Bearer or raw secret and rejects empty config', () => {
    expect(isCronAuthorized('Bearer secret', 'secret')).toBe(true);
    expect(isCronAuthorized('secret', 'secret')).toBe(true);
    expect(isCronAuthorized('Bearer other', 'secret')).toBe(false);
    expect(isCronAuthorized('Bearer secret', '')).toBe(false);
  });

  it('accepts Vercel Cron header so scheduled jobs run even without CRON_SECRET', () => {
    expect(isCronAuthorized(undefined, '', { vercelCron: '1' })).toBe(true);
    expect(isCronAuthorized(undefined, '', { vercelCron: '' })).toBe(false);
  });
});
