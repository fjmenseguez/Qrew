import { describe, expect, it } from 'vitest';
import {
  INTEGRATION_JOBS,
  jobShouldTick,
  parseIntegrationJobKey,
  siblingLockHeld,
  stopJobPatch,
} from './integration-jobs.js';

describe('integration jobs', () => {
  it('resolves each cron slug to a unique job', () => {
    const keys = INTEGRATION_JOBS.map((job) => parseIntegrationJobKey(job.cronPath.split('/').pop())?.key);
    expect(keys).toEqual(INTEGRATION_JOBS.map((job) => job.key));
  });

  it('ticks a running job and skips a cancelled one', () => {
    const employees = parseIntegrationJobKey('humand-employees')!;
    expect(jobShouldTick({ humandEmployeesRunning: 'true' }, employees, true)).toBe(true);
    expect(
      jobShouldTick({ humandEmployeesRunning: 'true', humandEmployeesCancel: 'true' }, employees, true),
    ).toBe(false);
  });

  it('does not start a sibling job while another lock on the same provider is held', () => {
    const timeoff = parseIntegrationJobKey('humand-timeoff')!;
    expect(siblingLockHeld({}, timeoff, (key) => key === 'humandEmployeesLockUntil')).toBe(true);
    expect(siblingLockHeld({}, timeoff, () => false)).toBe(false);
  });

  it('stop patch clears running and sets cancel so a live worker can halt', () => {
    const hours = parseIntegrationJobKey('tr-hours')!;
    expect(stopJobPatch(hours)).toMatchObject({
      trRunningHours: 'false',
      trCancelHours: 'true',
    });
  });
});
