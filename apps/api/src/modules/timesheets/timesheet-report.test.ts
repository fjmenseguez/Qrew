import { describe, expect, it } from 'vitest';
import { hourlyBillRate, monthBounds } from './timesheet-report.js';

describe('hourlyBillRate', () => {
  it('prefers task rate, then project, then talent, then allocation', () => {
    expect(
      hourlyBillRate({
        taskBillRate: 120,
        projectBillRate: 90,
        talentBillRate: 80,
        allocationBillingRate: 70,
      }),
    ).toBe(120);
    expect(hourlyBillRate({ projectBillRate: 90, talentBillRate: 80 })).toBe(90);
    expect(hourlyBillRate({ talentBillRate: 80 })).toBe(80);
    expect(hourlyBillRate({ allocationBillingRate: 70 })).toBe(70);
  });

  it('converts monthly project rates using capacity', () => {
    expect(
      hourlyBillRate({
        projectBillRate: 16000,
        projectBillRatePeriod: 'MONTHLY',
        monthlyHoursCapacity: 160,
      }),
    ).toBe(100);
  });
});

describe('monthBounds', () => {
  it('uses UTC calendar month inclusive end', () => {
    expect(monthBounds('2026-12')).toEqual({
      start: new Date(Date.UTC(2026, 11, 1)),
      end: new Date(Date.UTC(2026, 11, 31)),
    });
  });
});
