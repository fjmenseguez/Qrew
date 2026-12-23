import { describe, expect, it } from 'vitest';
import {
  INTEGRATION_JOBS,
  isQueueHead,
  jobShouldTick,
  parseIntegrationJobKey,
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

  it('runs only the first queued job for a provider', () => {
    const employees = parseIntegrationJobKey('humand-employees')!;
    const timeoff = parseIntegrationJobKey('humand-timeoff')!;
    const settings = { humandEmployeesRunning: 'true', humandTimeOffRunning: 'true' };
    expect(isQueueHead(settings, employees)).toBe(true);
    expect(isQueueHead(settings, timeoff)).toBe(false);
  });

  it('stop patch clears running and sets cancel so a live worker can halt', () => {
    const hours = parseIntegrationJobKey('tr-hours')!;
    expect(stopJobPatch(hours)).toMatchObject({
      trRunningHours: 'false',
      trCancelHours: 'true',
    });
  });
});
