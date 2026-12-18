import { describe, expect, it } from 'vitest';
import { matchesHoursCell } from './timesheet-entries.js';

describe('matchesHoursCell', () => {
  const workDate = new Date(Date.UTC(2026, 11, 18));

  it('matches unlocked entries on the same date, project, and description', () => {
    expect(
      matchesHoursCell(
        { workDate, projectId: 'p1', description: '1.Regular', locked: false },
        '2026-12-18',
        'p1',
        '1.Regular',
      ),
    ).toBe(true);
  });

  it('skips locked holiday rows', () => {
    expect(
      matchesHoursCell(
        { workDate, projectId: null, description: 'Christmas Day', locked: true },
        '2026-12-18',
        null,
        'Christmas Day',
      ),
    ).toBe(false);
  });
});
