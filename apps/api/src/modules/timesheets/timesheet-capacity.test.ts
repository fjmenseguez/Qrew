import { describe, expect, it } from 'vitest';
import {
  accountTargetMinutes,
  countWorkingDays,
  isFridayUtc,
  keepOnPartialSubmit,
  monthlyHoursCapacity,
  monthlyTargetMinutes,
} from './timesheet-capacity.js';

describe('countWorkingDays', () => {
  it('counts December 2026 weekdays as 23', () => {
    const start = new Date(Date.UTC(2026, 11, 1));
    const end = new Date(Date.UTC(2026, 11, 31));
    expect(countWorkingDays(start, end)).toBe(23);
  });

  it('excludes weekday holidays already on the calendar', () => {
    const start = new Date(Date.UTC(2026, 11, 1));
    const end = new Date(Date.UTC(2026, 11, 31));
    expect(countWorkingDays(start, end, ['2026-12-25'])).toBe(22);
  });

  it('does not subtract weekend holiday dates', () => {
    const start = new Date(Date.UTC(2026, 11, 1));
    const end = new Date(Date.UTC(2026, 11, 31));
    expect(countWorkingDays(start, end, ['2026-12-26'])).toBe(23);
  });
});

describe('monthlyTargetMinutes', () => {
  it('uses working days times hours per workday', () => {
    expect(monthlyTargetMinutes(23, 8)).toBe(23 * 8 * 60);
    expect(monthlyHoursCapacity(23, 8)).toBe(184);
  });
});

describe('keepOnPartialSubmit', () => {
  it('keeps locked holidays after today and drops later unlocked hours', () => {
    expect(keepOnPartialSubmit(false, '2026-12-16', '2026-12-16')).toBe(true);
    expect(keepOnPartialSubmit(false, '2026-12-18', '2026-12-16')).toBe(false);
    expect(keepOnPartialSubmit(true, '2026-12-18', '2026-12-16')).toBe(true);
  });
});

describe('accountTargetMinutes', () => {
  it('splits period target by allocation percent', () => {
    expect(accountTargetMinutes(184 * 60, 50)).toBe(92 * 60);
    expect(accountTargetMinutes(184 * 60, 100)).toBe(184 * 60);
  });
});

describe('isFridayUtc', () => {
  it('detects Friday UTC', () => {
    expect(isFridayUtc(new Date(Date.UTC(2026, 11, 18)))).toBe(true);
    expect(isFridayUtc(new Date(Date.UTC(2026, 11, 17)))).toBe(false);
  });
});
