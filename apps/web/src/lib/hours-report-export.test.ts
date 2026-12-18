import { describe, expect, it } from 'vitest';
import { flattenAccounts, flattenPeople, tableToCsv, tableToPdf, tableToSpreadsheetMl } from './hours-report-export.js';
import type { TimesheetHoursAccountRow, TimesheetHoursPersonRow } from '@qrew/types';

const accounts: TimesheetHoursAccountRow[] = [
  {
    accountId: 'a1',
    accountName: 'Acme',
    hours: 3,
    billableHours: 3,
    billAmount: 330,
    items: [
      {
        item: '1.Regular',
        hours: 2,
        billableHours: 2,
        billAmount: 240,
        people: [{ talentProfileId: 'maya', name: 'Maya Chen', hours: 2, billableHours: 2, billAmount: 240 }],
      },
    ],
  },
];

const people: TimesheetHoursPersonRow[] = [
  {
    talentProfileId: 'leo',
    name: 'Leo Diaz',
    hours: 0,
    billableHours: 0,
    billAmount: 0,
    logged: false,
    allocatedWithoutHours: ['Acme'],
    allocatedGaps: [{ accountId: 'a1', accountName: 'Acme' }],
    accounts: [],
  },
];

describe('hours report export', () => {
  it('flattens nested account rows for spreadsheet export', () => {
    const table = flattenAccounts(accounts);
    expect(table.rows[0]).toEqual(['Acme', '1.Regular', 'Maya Chen', 2, 2, 240]);
    expect(tableToCsv(table)).toContain('Maya Chen');
    expect(tableToSpreadsheetMl(table)).toContain('ss:Type="Number"');
    expect(tableToPdf(table).startsWith('%PDF-1.4')).toBe(true);
  });

  it('flattens allocated gaps', () => {
    const table = flattenPeople(people, 'Allocated without hours', 'allocated');
    expect(table.rows[0]?.[1]).toBe('Acme');
    expect(table.rows[0]?.[2]).toBe('No hours');
  });
});
