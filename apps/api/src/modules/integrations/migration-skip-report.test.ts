import { describe, expect, it } from 'vitest';
import { csvCell, migrationSkipCsv } from './migration-skip-report.js';

describe('migrationSkipCsv', () => {
  it('includes the reason and identifiers for each skipped record', () => {
    const csv = migrationSkipCsv('HUMAND', [
      {
        createdAt: '2026-12-22T12:00:00.000Z',
        section: 'migration.humand.employees',
        message: 'Could not map Humand user (missing work email).',
        payload: { email: '', externalId: '7113446' },
      },
      {
        createdAt: '2026-12-22T12:01:00.000Z',
        section: 'migration.humand.timeoff',
        message: 'Employee email not found in Talent.',
        payload: { email: 'temp@example.test' },
      },
    ]);
    expect(csv).toContain('what_happened');
    expect(csv).toContain('7113446');
    expect(csv).toContain('Employee email not found in Talent.');
    expect(csv).toContain('temp@example.test');
  });

  it('quotes commas in the reason', () => {
    expect(csvCell('a, b')).toBe('"a, b"');
  });
});
