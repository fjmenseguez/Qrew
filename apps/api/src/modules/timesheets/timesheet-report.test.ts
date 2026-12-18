import { describe, expect, it } from 'vitest';
import { buildHoursReport, hourlyBillRate, monthBounds } from './timesheet-report.js';

describe('hourlyBillRate', () => {
  it('prefers task rate, then project, then talent, then allocation', () => {
    expect(
      hourlyBillRate({
        taskBillRate: 120,
        projectBillRate: 90,
        talentBillRate: 80,
        allocationBillingRate: 70,
        workingDays: 23,
      }),
    ).toBe(120);
    expect(hourlyBillRate({ projectBillRate: 90, talentBillRate: 80, workingDays: 23 })).toBe(90);
    expect(hourlyBillRate({ talentBillRate: 80, workingDays: 23 })).toBe(80);
    expect(hourlyBillRate({ allocationBillingRate: 70, workingDays: 23 })).toBe(70);
  });

  it('converts monthly project rates using capacity', () => {
    expect(
      hourlyBillRate({
        projectBillRate: 16000,
        projectBillRatePeriod: 'MONTHLY',
        hoursPerWorkday: 8,
        workingDays: 20,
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

describe('buildHoursReport', () => {
  it('nests account → item → people and redacts amounts without finance access', () => {
    const report = buildHoursReport({
      month: '2026-12',
      includeAmounts: true,
      people: [
        { id: 'maya', firstName: 'Maya', lastName: 'Chen', clientBillRate: 100, hoursPerWorkday: 8 },
        { id: 'leo', firstName: 'Leo', lastName: 'Diaz', clientBillRate: 80, hoursPerWorkday: 8 },
      ],
      allocations: [
        {
          talentProfileId: 'leo',
          billingRate: null,
          projectId: 'p1',
          project: { id: 'p1', accountId: 'acme', account: { id: 'acme', name: 'Acme' } },
        },
      ],
      entries: [
        {
          minutes: 120,
          billable: true,
          description: '1.Regular',
          projectId: 'p1',
          timesheet: { talentProfileId: 'maya' },
          project: {
            id: 'p1',
            name: 'Core',
            accountId: 'acme',
            billRate: 90,
            billRatePeriod: 'HOURLY',
            account: { id: 'acme', name: 'Acme' },
            tasks: [{ name: '1.Regular', billRate: 120, billable: true }],
          },
        },
        {
          minutes: 60,
          billable: true,
          description: '2.Overtime',
          projectId: 'p1',
          timesheet: { talentProfileId: 'maya' },
          project: {
            id: 'p1',
            name: 'Core',
            accountId: 'acme',
            billRate: 90,
            billRatePeriod: 'HOURLY',
            account: { id: 'acme', name: 'Acme' },
            tasks: [],
          },
        },
      ],
    });

    expect(report.accounts[0]?.accountName).toBe('Acme');
    expect(report.accounts[0]?.items.map((row) => row.item)).toEqual(['1.Regular', '2.Overtime']);
    expect(report.accounts[0]?.items[0]?.people).toEqual([
      expect.objectContaining({ name: 'Maya Chen', hours: 2, billAmount: 240 }),
    ]);
    expect(report.items.find((row) => row.item === '1.Regular')?.accounts[0]?.people[0]?.name).toBe('Maya Chen');
    expect(report.people.find((row) => row.name === 'Leo Diaz')?.logged).toBe(false);
    expect(report.people.find((row) => row.name === 'Leo Diaz')?.allocatedGaps[0]?.accountName).toBe('Acme');
    expect(report.people.find((row) => row.name === 'Maya Chen')?.accounts[0]?.items[0]?.item).toBe('1.Regular');

    const redacted = buildHoursReport({
      month: '2026-12',
      includeAmounts: false,
      people: [{ id: 'maya', firstName: 'Maya', lastName: 'Chen', clientBillRate: 100, hoursPerWorkday: 8 }],
      allocations: [],
      entries: [
        {
          minutes: 60,
          billable: true,
          description: '1.Regular',
          projectId: null,
          timesheet: { talentProfileId: 'maya' },
          project: null,
        },
      ],
    });
    expect(redacted.totals.billAmount).toBeNull();
    expect(redacted.accounts[0]?.billAmount).toBeNull();
    expect(redacted.accounts[0]?.items[0]?.people[0]?.billAmount).toBeNull();
  });
});
