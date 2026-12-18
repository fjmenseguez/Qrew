import { describe, expect, it } from 'vitest';
import { canViewTalentCompensation } from '@qrew/types';
import { isCronAuthorized } from './humand-client.js';
import { mapHumandTimeOff, mapHumandUser, matchHolidayCalendarId, timeOffIsStale } from './humand-map.js';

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
      firstName: 'Federico Jesús',
      lastName: 'Menseguez',
      country: 'AR',
      location: 'Cordoba',
      department: 'Engineering and Applied AI',
      jobTitle: 'Engineering Manager',
      seniority: 'Senior',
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

  it('marks deleted Humand users terminated', () => {
    expect(mapHumandUser({ ...sampleUser, deleted: true })?.status).toBe('TERMINATED');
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
});
