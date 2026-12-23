import type { HumandSyncResult, HumandSyncStepKey, HumandSyncStepProgress } from '@qrew/types';
import { readJobLog } from './job-log.js';
import { numberSetting } from './target-recruit-sync.js';

function jobOn(settings: Record<string, string>, key: string): boolean {
  const value = (settings[key] ?? 'true').toLowerCase();
  return value !== 'false' && value !== '0' && value !== 'off';
}

function optionalCount(settings: Record<string, string>, key: string): number | null {
  const raw = settings[key]?.trim();
  if (!raw) {
    return null;
  }
  return numberSetting(settings, key);
}

function stepStatus(args: {
  completed: boolean;
  running: boolean;
  current: HumandSyncStepKey;
  key: HumandSyncStepKey;
  settings: Record<string, string>;
}): HumandSyncStepProgress['status'] {
  const runningKey = args.key === 'employees' ? 'humandEmployeesRunning' : 'humandTimeOffRunning';
  if ((args.settings[runningKey] ?? '').toLowerCase() === 'true') {
    return 'running';
  }
  if (args.completed) {
    return 'done';
  }
  if (args.key === 'employees' && args.current === 'timeoff') {
    return 'done';
  }
  return 'pending';
}

export function buildHumandSteps(
  settings: Record<string, string>,
  running: boolean,
): HumandSyncStepProgress[] {
  const current: HumandSyncStepKey = settings.humandCursorStep === 'timeoff' ? 'timeoff' : 'employees';
  const completed = Boolean(settings.humandCycleCompletedAt) && !running;
  return [
    {
      key: 'employees',
      label: 'Humand Import Employees',
      total: optionalCount(settings, 'humandTotalEmployees'),
      upserted: numberSetting(settings, 'humandCycleEmployees'),
      included: jobOn(settings, 'jobEmployeesEnabled'),
      status: stepStatus({ completed, running, current, key: 'employees', settings }),
    },
    {
      key: 'timeoff',
      label: 'Humand Approved Time off',
      total: optionalCount(settings, 'humandTotalTimeOff'),
      upserted: numberSetting(settings, 'humandCycleTimeOff'),
      included: jobOn(settings, 'jobTimeOffEnabled'),
      status: stepStatus({ completed, running, current, key: 'timeoff', settings }),
    },
  ];
}

export function buildHumandProgress(
  organizationId: string,
  settings: Record<string, string>,
  extras: Partial<HumandSyncResult> = {},
): HumandSyncResult {
  const running =
    extras.running ??
    (settings.humandEmployeesRunning === 'true' ||
      settings.humandTimeOffRunning === 'true' ||
      settings.humandSyncRunning === 'true');
  const currentStep: HumandSyncStepKey =
    extras.currentStep ?? (settings.humandCursorStep === 'timeoff' ? 'timeoff' : 'employees');
  return {
    ok: extras.ok ?? true,
    organizationId,
    usersFetched: extras.usersFetched ?? 0,
    usersUpserted: extras.usersUpserted ?? numberSetting(settings, 'humandCycleEmployees'),
    timeOffFetched: extras.timeOffFetched ?? numberSetting(settings, 'humandCycleTimeOff'),
    leaveDaysImported: extras.leaveDaysImported ?? numberSetting(settings, 'humandCycleLeaveDays'),
    affectedTimesheets: extras.affectedTimesheets ?? 0,
    skipped: extras.skipped ?? [],
    skipCount: extras.skipCount ?? numberSetting(settings, 'humandSkipCount'),
    timedOut: extras.timedOut ?? false,
    running,
    cycleDone: extras.cycleDone ?? (Boolean(settings.humandCycleCompletedAt) && !running),
    currentStep,
    steps: extras.steps ?? buildHumandSteps(settings, running),
    message:
      extras.message ??
      settings.lastSyncMessage ??
      (running ? 'Humand sync is running in the background.' : ''),
    log: extras.log ?? readJobLog(settings),
  };
}
