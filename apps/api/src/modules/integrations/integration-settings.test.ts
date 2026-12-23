import { describe, expect, it } from 'vitest';
import { asStringMap, isFormSettingKey, keepCount } from './integration-settings.js';
import { buildHumandProgress } from './humand-progress.js';

describe('asStringMap', () => {
  it('keeps Humand totals when jsonb stored them as numbers', () => {
    const settings = asStringMap({
      humandTotalEmployees: 288,
      humandCycleEmployees: 40,
      humandEmployeesRunning: true,
      humandTimeOffRunning: false,
      lastSyncMessage: 'Migrating employees 40 of 288',
    });
    const progress = buildHumandProgress('org-1', settings);
    expect(progress.usersUpserted).toBe(40);
    expect(progress.steps[0]).toMatchObject({
      key: 'employees',
      total: 288,
      upserted: 40,
      status: 'running',
    });
    expect(progress.steps[1]?.status).toBe('pending');
    expect(progress.timedOut).toBe(false);
  });
});

describe('isFormSettingKey', () => {
  it('does not let Save overwrite live job counters', () => {
    expect(isFormSettingKey('baseUrl')).toBe(true);
    expect(isFormSettingKey('humandCycleEmployees')).toBe(false);
    expect(isFormSettingKey('trRunningAccounts')).toBe(false);
  });
});

describe('keepCount', () => {
  it('does not blank a stored total when this pass has not counted yet', () => {
    expect(keepCount('', '288')).toBe('288');
    expect(keepCount('300', '288')).toBe('300');
  });
});
