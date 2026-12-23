import type { TargetRecruitSyncStep } from './target-recruit-sync.js';

export const HUMAND_JOBS = ['employees', 'timeoff'] as const;
export type HumandJobName = (typeof HUMAND_JOBS)[number];

export const TR_JOBS = ['accounts', 'jobs', 'applicants', 'allocations', 'hours'] as const;
export type TrJobName = (typeof TR_JOBS)[number];

export type IntegrationJobKey = `humand.${HumandJobName}` | `tr.${TrJobName}`;

export type IntegrationJobDef = {
  key: IntegrationJobKey;
  provider: 'HUMAND' | 'TARGET_RECRUIT';
  label: string;
  cronPath: `/api/v1/cron/${string}`;
  runningKey: string;
  cancelKey: string;
  lockKey: string;
  dailyEnabledKey?: string;
  trStep?: TargetRecruitSyncStep;
  humandJob?: HumandJobName;
};

export const INTEGRATION_DISPATCH_CRON = '/api/v1/cron/integrations' as const;

export const INTEGRATION_JOBS: readonly IntegrationJobDef[] = [
  {
    key: 'humand.employees',
    provider: 'HUMAND',
    label: 'Humand Import Employees',
    cronPath: '/api/v1/cron/humand-employees',
    runningKey: 'humandEmployeesRunning',
    cancelKey: 'humandEmployeesCancel',
    lockKey: 'humandEmployeesLockUntil',
    dailyEnabledKey: 'jobEmployeesEnabled',
    humandJob: 'employees',
  },
  {
    key: 'humand.timeoff',
    provider: 'HUMAND',
    label: 'Humand Approved Time off',
    cronPath: '/api/v1/cron/humand-timeoff',
    runningKey: 'humandTimeOffRunning',
    cancelKey: 'humandTimeOffCancel',
    lockKey: 'humandTimeOffLockUntil',
    dailyEnabledKey: 'jobTimeOffEnabled',
    humandJob: 'timeoff',
  },
  {
    key: 'tr.accounts',
    provider: 'TARGET_RECRUIT',
    label: 'TR Account',
    cronPath: '/api/v1/cron/tr-accounts',
    runningKey: 'trRunningAccounts',
    cancelKey: 'trCancelAccounts',
    lockKey: 'trLockAccounts',
    trStep: 'accounts',
  },
  {
    key: 'tr.jobs',
    provider: 'TARGET_RECRUIT',
    label: 'TR Jobs',
    cronPath: '/api/v1/cron/tr-jobs',
    runningKey: 'trRunningJobs',
    cancelKey: 'trCancelJobs',
    lockKey: 'trLockJobs',
    trStep: 'jobs',
  },
  {
    key: 'tr.applicants',
    provider: 'TARGET_RECRUIT',
    label: 'TR Applicants',
    cronPath: '/api/v1/cron/tr-applicants',
    runningKey: 'trRunningApplicants',
    cancelKey: 'trCancelApplicants',
    lockKey: 'trLockApplicants',
    trStep: 'applicants',
  },
  {
    key: 'tr.allocations',
    provider: 'TARGET_RECRUIT',
    label: 'TR Placements',
    cronPath: '/api/v1/cron/tr-allocations',
    runningKey: 'trRunningAllocations',
    cancelKey: 'trCancelAllocations',
    lockKey: 'trLockAllocations',
    trStep: 'allocations',
  },
  {
    key: 'tr.hours',
    provider: 'TARGET_RECRUIT',
    label: 'TR Timesheets hours',
    cronPath: '/api/v1/cron/tr-hours',
    runningKey: 'trRunningHours',
    cancelKey: 'trCancelHours',
    lockKey: 'trLockHours',
    trStep: 'hours',
  },
] as const;

const BY_KEY = new Map(INTEGRATION_JOBS.map((job) => [job.key, job]));
const BY_CRON = new Map(INTEGRATION_JOBS.map((job) => [job.cronPath, job]));

export function parseIntegrationJobKey(raw: string | undefined): IntegrationJobDef | null {
  const token = (raw ?? '').trim();
  if (!token) {
    return null;
  }
  return (
    BY_KEY.get(token as IntegrationJobKey) ??
    BY_CRON.get(`/api/v1/cron/${token}` as IntegrationJobDef['cronPath']) ??
    INTEGRATION_JOBS.find((job) => job.cronPath.endsWith(`/${token}`)) ??
    null
  );
}

export function jobForHumand(name: HumandJobName): IntegrationJobDef {
  return BY_KEY.get(`humand.${name}`)!;
}

export function jobForTrStep(step: TargetRecruitSyncStep): IntegrationJobDef {
  return BY_KEY.get(`tr.${step}`)!;
}

export function jobsForProvider(provider: 'HUMAND' | 'TARGET_RECRUIT'): IntegrationJobDef[] {
  return INTEGRATION_JOBS.filter((job) => job.provider === provider);
}

export function jobFlagOn(settings: Record<string, string>, key: string): boolean {
  return (settings[key] ?? '').trim().toLowerCase() === 'true';
}

export function anyJobRunning(
  settings: Record<string, string>,
  provider: 'HUMAND' | 'TARGET_RECRUIT',
): boolean {
  return jobsForProvider(provider).some((job) => jobFlagOn(settings, job.runningKey));
}

export function jobsDueToTick(
  settings: Record<string, string>,
  provider: 'HUMAND' | 'TARGET_RECRUIT',
  scheduled: boolean,
): IntegrationJobDef[] {
  return jobsForProvider(provider).filter((job) => jobShouldTick(settings, job, scheduled));
}

/** Only the first due job for a provider runs; the rest stay queued. */
export function isQueueHead(
  settings: Record<string, string>,
  job: IntegrationJobDef,
  scheduled = true,
): boolean {
  const due = jobsDueToTick(settings, job.provider, scheduled);
  return due[0]?.key === job.key;
}

export function nextQueuedJob(
  settings: Record<string, string>,
  provider: 'HUMAND' | 'TARGET_RECRUIT',
): IntegrationJobDef | null {
  return jobsDueToTick(settings, provider, true)[0] ?? null;
}

export function jobShouldTick(
  settings: Record<string, string>,
  job: IntegrationJobDef,
  scheduled: boolean,
): boolean {
  if (jobFlagOn(settings, job.cancelKey)) {
    return false;
  }
  if (jobFlagOn(settings, job.runningKey)) {
    return true;
  }
  if (!scheduled || !job.dailyEnabledKey) {
    return false;
  }
  const enabled = (settings[job.dailyEnabledKey] ?? 'true').trim().toLowerCase();
  if (enabled === 'false' || enabled === '0' || enabled === 'off') {
    return false;
  }
  const last = Date.parse(settings.lastSyncAt ?? '');
  return !Number.isFinite(last) || Date.now() - last > 20 * 60 * 60 * 1000;
}

export function stopJobPatch(job: IntegrationJobDef): Record<string, string> {
  return {
    [job.runningKey]: 'false',
    [job.cancelKey]: 'true',
    [job.lockKey]: '',
  };
}

export function startJobPatch(job: IntegrationJobDef): Record<string, string> {
  return {
    [job.runningKey]: 'true',
    [job.cancelKey]: 'false',
    [job.lockKey]: '',
  };
}
