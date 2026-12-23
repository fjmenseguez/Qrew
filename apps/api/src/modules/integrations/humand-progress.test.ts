import { describe, expect, it } from 'vitest';
import { buildHumandSteps } from './humand-progress.js';

describe('buildHumandSteps', () => {
  it('marks employees running and time-off pending mid-import', () => {
    const steps = buildHumandSteps(
      {
        humandCursorStep: 'employees',
        humandEmployeesRunning: 'true',
        humandCycleEmployees: '40',
        humandTotalEmployees: '288',
        humandCycleTimeOff: '0',
      },
      true,
    );
    expect(steps).toEqual([
      {
        key: 'employees',
        label: 'Humand Import Employees',
        total: 288,
        upserted: 40,
        included: true,
        status: 'running',
      },
      {
        key: 'timeoff',
        label: 'Humand Approved Time off',
        total: null,
        upserted: 0,
        included: true,
        status: 'pending',
      },
    ]);
  });

  it('marks both steps done when the cycle finished', () => {
    const steps = buildHumandSteps(
      {
        humandCursorStep: 'employees',
        humandCycleCompletedAt: '2026-12-22T12:00:00.000Z',
        humandCycleEmployees: '288',
        humandTotalEmployees: '288',
        humandCycleTimeOff: '12',
        humandTotalTimeOff: '12',
      },
      false,
    );
    expect(steps.map((step) => step.status)).toEqual(['done', 'done']);
  });
});
