import { FormEvent, useEffect, useState } from 'react';
import { ModuleSkeleton } from '../components/page-skeleton.js';
import {
  INTEGRATION_PROVIDERS,
  PERMISSIONS,
  type HumandSyncResult,
  type HumandSyncStepProgress,
  type TargetRecruitSyncResult,
  type TargetRecruitSyncStepProgress,
  type IntegrationProviderKey,
  type IntegrationRecord,
  type IntegrationTestResult,
} from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';
import { SettingsSection } from './settings-section.js';

const INPUT = 'h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg disabled:opacity-60';

function vercelSyncCutShort(cause: unknown) {
  return (
    cause instanceof ApiClientError &&
    (cause.status === 504 ||
      cause.status === 502 ||
      cause.code === 'FUNCTION_INVOCATION_TIMEOUT' ||
      /timeout|504/i.test(cause.message))
  );
}

const TR_STEP_META: Array<{
  key: TargetRecruitSyncStepProgress['key'];
  label: string;
  totalKey: string;
  doneKey: string;
  sobjectKey: string;
}> = [
  {
    key: 'accounts',
    label: 'TR Account',
    totalKey: 'trTotalAccounts',
    doneKey: 'trDoneAccounts',
    sobjectKey: 'trSobjectAccounts',
  },
  {
    key: 'jobs',
    label: 'TR Jobs',
    totalKey: 'trTotalJobs',
    doneKey: 'trDoneJobs',
    sobjectKey: 'trSobjectJobs',
  },
  {
    key: 'applicants',
    label: 'TR Applicants',
    totalKey: 'trTotalApplicants',
    doneKey: 'trDoneApplicants',
    sobjectKey: 'trSobjectApplicants',
  },
  {
    key: 'allocations',
    label: 'TR Placements',
    totalKey: 'trTotalAllocations',
    doneKey: 'trDoneAllocations',
    sobjectKey: 'trSobjectAllocations',
  },
  {
    key: 'hours',
    label: 'TR Timesheets hours',
    totalKey: 'trTotalHours',
    doneKey: 'trDoneHours',
    sobjectKey: 'trSobjectHours',
  },
];

const ALL_TR_STEPS = TR_STEP_META.map((step) => step.key);

function parseCount(value: string | undefined): number | null {
  if (value == null || value === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
}

function JobLog({ lines }: { lines: string[] | undefined }) {
  const shown = (lines ?? []).slice(-40);
  return (
    <div className="mt-3">
      <p className="text-[12px] font-medium text-fg-secondary">Job log</p>
      <pre className="mt-1 max-h-48 overflow-auto rounded-[10px] border border-border bg-muted p-3 text-[11px] leading-5 text-fg">
        {shown.length ? shown.join('\n') : 'No job activity yet.'}
      </pre>
    </div>
  );
}

function formatCount(value: number | null): string {
  if (value == null) {
    return '…';
  }
  return value.toLocaleString();
}

const TR_RUNNING_KEYS: Record<TargetRecruitSyncStepProgress['key'], string> = {
  accounts: 'trRunningAccounts',
  jobs: 'trRunningJobs',
  applicants: 'trRunningApplicants',
  allocations: 'trRunningAllocations',
  hours: 'trRunningHours',
};

function stepsFromSettings(settings: Record<string, string>): TargetRecruitSyncStepProgress[] {
  return TR_STEP_META.map((meta) => {
    const running = (settings[TR_RUNNING_KEYS[meta.key]] ?? '').toLowerCase() === 'true';
    return {
      key: meta.key,
      label: meta.label,
      sobject: settings[meta.sobjectKey]?.trim() || null,
      total: parseCount(settings[meta.totalKey]),
      fetched: parseCount(settings[meta.doneKey]) ?? 0,
      upserted: parseCount(settings[meta.doneKey]) ?? 0,
      status: running ? 'running' : 'pending',
    };
  });
}

function anyProgressRunning(
  humand: HumandSyncResult | null,
  tr: TargetRecruitSyncResult | null,
  settingsRows: IntegrationRecord[],
): boolean {
  if (humand?.running || tr?.running) {
    return true;
  }
  return settingsRows.some((row) =>
    Object.entries(row.settings).some(
      ([key, value]) =>
        (key.endsWith('Running') || key.includes('Running')) && value.toLowerCase() === 'true',
    ),
  );
}

function HumandProgress({
  steps,
  canManage,
  onStart,
  onStop,
}: {
  steps: HumandSyncStepProgress[];
  canManage: boolean;
  onStart: (job: HumandSyncStepProgress['key']) => void;
  onStop: (job: HumandSyncStepProgress['key']) => void;
}) {
  if (steps.length === 0) {
    return null;
  }
  return (
    <div className="mt-3 space-y-2 rounded-[16px] border border-border bg-surface p-3">
      {steps.map((step) => {
        const total = step.total == null ? null : Math.max(step.total, step.upserted);
        const percent =
          total && total > 0 ? Math.min(100, Math.round((step.upserted / total) * 100)) : 0;
        const running = step.status === 'running';
        const statusClass = running
          ? 'text-brand'
          : step.status === 'done'
            ? 'text-success'
            : 'text-fg-muted';
        return (
          <div key={step.key}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="text-fg">{step.label}</span>
              <span className={`tabular-nums ${statusClass}`}>
                {formatCount(step.upserted)} / {formatCount(total)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-brand"
                style={{ width: `${total == null && running ? 8 : percent}%` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className={`text-[12px] ${statusClass}`}>
                {running
                  ? `Migrating ${formatCount(step.upserted)} of ${formatCount(total)}`
                  : step.status === 'done'
                    ? `Migrated ${formatCount(step.upserted)} of ${formatCount(total)}`
                    : total == null
                      ? 'Idle job — run when you want an import'
                      : `${formatCount(total)} records to migrate`}
              </p>
              {canManage ? (
                running ? (
                  <button
                    type="button"
                    className="text-[12px] text-danger"
                    onClick={() => onStop(step.key)}
                  >
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    className="text-[12px] text-brand"
                    onClick={() => onStart(step.key)}
                  >
                    Run
                  </button>
                )
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TargetRecruitProgress({
  steps,
  canManage,
  onStart,
  onStop,
}: {
  steps: TargetRecruitSyncStepProgress[];
  canManage: boolean;
  onStart: (job: TargetRecruitSyncStepProgress['key']) => void;
  onStop: (job: TargetRecruitSyncStepProgress['key']) => void;
}) {
  return (
    <div className="mt-3 space-y-2 rounded-[16px] border border-border bg-surface p-3">
      {steps.map((step) => {
        const total = step.total == null ? null : Math.max(step.total, step.upserted);
        const percent =
          total && total > 0 ? Math.min(100, Math.round((step.upserted / total) * 100)) : 0;
        const running = step.status === 'running';
        const statusClass =
          step.status === 'error'
            ? 'text-danger'
            : running
              ? 'text-brand'
              : step.status === 'done'
                ? 'text-success'
                : 'text-fg-muted';
        return (
          <div key={step.key}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="text-fg">
                {step.label}
                {step.sobject && !step.label.toLowerCase().includes(step.sobject.toLowerCase()) ? (
                  <span className="ml-2 text-[12px] text-fg-muted">{step.sobject}</span>
                ) : null}
              </span>
              <span className={`tabular-nums ${statusClass}`}>
                {formatCount(step.upserted)} / {formatCount(total)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${step.status === 'error' ? 'bg-danger' : 'bg-brand'}`}
                style={{ width: `${total == null && running ? 8 : percent}%` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className={`text-[12px] ${statusClass}`}>
                {running
                  ? `Migrating ${formatCount(step.upserted)} of ${formatCount(total)} records`
                  : step.status === 'done'
                    ? `Migrated ${formatCount(step.upserted)} of ${formatCount(total)}`
                    : step.status === 'error'
                      ? (step.error ?? 'This endpoint failed.')
                      : total == null
                        ? 'Idle job — run when you want an import'
                        : `${formatCount(total)} records to migrate`}
              </p>
              {canManage ? (
                running ? (
                  <button type="button" className="text-[12px] text-danger" onClick={() => onStop(step.key)}>
                    Stop
                  </button>
                ) : (
                  <button type="button" className="text-[12px] text-brand" onClick={() => onStart(step.key)}>
                    Run
                  </button>
                )
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const CATALOG: Array<{
  provider: IntegrationProviderKey;
  title: string;
  help: string;
  settings: Array<{ name: string; label: string; placeholder?: string }>;
  secrets: Array<{ name: string; label: string }>;
}> = [
  {
    provider: INTEGRATION_PROVIDERS.HUMAND,
    title: 'Humand',
    help: 'Independent jobs: Import Employees and Approved Time off. Run starts a background job; Stop cancels it. Daily checkboxes still let the minute cron pick up a stale tenant.',
    settings: [
      {
        name: 'baseUrl',
        label: 'API base URL',
        placeholder: 'https://api-prod.humand.co/public/api/v1',
      },
    ],
    secrets: [{ name: 'apiKey', label: 'API key (Authorization: Basic …)' }],
  },
  {
    provider: INTEGRATION_PROVIDERS.TARGET_RECRUIT,
    title: 'Salesforce recruiting (Avature / TargetRecruit)',
    help: 'Independent jobs: Account, Jobs, Applicants, Placements, Timesheet hours. Run queues that object only. Stop cancels the running job without blocking Settings.',
    settings: [
      {
        name: 'instanceUrl',
        label: 'Salesforce instance URL',
        placeholder: 'https://xxx.my.salesforce.com',
      },
    ],
    secrets: [
      { name: 'apiKey', label: 'API key (consumer key)' },
      { name: 'apiSecret', label: 'API secret (consumer secret)' },
    ],
  },
  {
    provider: INTEGRATION_PROVIDERS.GOOGLE_SSO,
    title: 'Google SSO',
    help: 'OAuth client for Continue with Google. Redirect URI must be WEB_ORIGIN/api/v1/auth/oauth/google/callback.',
    settings: [{ name: 'clientId', label: 'Client ID' }],
    secrets: [{ name: 'clientSecret', label: 'Client secret' }],
  },
  {
    provider: INTEGRATION_PROVIDERS.DISTIBOT,
    title: 'DistiBot',
    help: 'Webhook used to send timesheet reminders (for example Friday copy-last-week prompts).',
    settings: [{ name: 'webhookUrl', label: 'Webhook URL', placeholder: 'https://…' }],
    secrets: [{ name: 'apiKey', label: 'Bearer token (optional)' }],
  },
];

export function IntegrationsSettingsCard() {
  const { session } = useSession();
  const canManage = session?.permissions.includes(PERMISSIONS.SETTINGS_API_KEYS) ?? false;
  const [rows, setRows] = useState<IntegrationRecord[] | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { settings: Record<string, string>; secrets: Record<string, string>; enabled: boolean }>>(
    {},
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [tests, setTests] = useState<Partial<Record<IntegrationProviderKey, IntegrationTestResult>>>({});
  const [humandSync, setHumandSync] = useState<HumandSyncResult | null>(null);
  const [targetRecruitSync, setTargetRecruitSync] = useState<TargetRecruitSyncResult | null>(null);
  const [employeeSearch, setEmployeeSearch] = useState('');

  useEffect(() => {
    void api
      .listIntegrations()
      .then((list) => {
        setRows(list);
        const next: typeof drafts = {};
        for (const row of list) {
          next[row.provider] = { settings: { ...row.settings }, secrets: {}, enabled: row.enabled };
        }
        setDrafts(next);
      })
      .catch((cause) => {
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to load integrations.');
      });
  }, []);

  useEffect(() => {
    if (!canManage || rows === null) {
      return;
    }
    let cancelled = false;
    const poll = async () => {
      try {
        const [humand, tr] = await Promise.all([
          api.humandProgress().catch(() => null),
          api.targetRecruitProgress().catch(() => null),
        ]);
        if (cancelled) {
          return;
        }
        if (humand) {
          setHumandSync(humand);
        }
        if (tr) {
          setTargetRecruitSync(tr);
        }
      } catch {
        // Keep last progress if a poll fails; jobs still run.
      }
    };
    void poll();
    const delay = anyProgressRunning(humandSync, targetRecruitSync, rows) ? 4000 : 20000;
    const timer = window.setInterval(() => void poll(), delay);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [canManage, rows, humandSync?.running, targetRecruitSync?.running]);

  async function onSave(event: FormEvent, provider: IntegrationProviderKey) {
    event.preventDefault();
    if (!canManage) {
      return;
    }
    const draft = drafts[provider];
    if (!draft) {
      return;
    }
    setSaving(provider);
    setError(null);
    try {
      const saved = await api.saveIntegration({
        provider,
        enabled: draft.enabled,
        settings: draft.settings,
        secrets: draft.secrets,
      });
      setRows((current) => (current ?? []).map((row) => (row.provider === provider ? saved : row)));
      setDrafts((current) => ({
        ...current,
        [provider]: { ...draft, secrets: {} },
      }));
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save integration.');
    } finally {
      setSaving(null);
    }
  }

  async function onTest(provider: IntegrationProviderKey) {
    if (!canManage) {
      return;
    }
    setTesting(provider);
    setError(null);
    try {
      const result = await api.testIntegration(provider);
      setTests((current) => ({ ...current, [provider]: result }));
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to test integration.');
    } finally {
      setTesting(null);
    }
  }

  async function onSyncOneEmployee() {
    if (!canManage) {
      return;
    }
    const query = employeeSearch.trim();
    if (!query) {
      return;
    }
    setSyncing(INTEGRATION_PROVIDERS.HUMAND);
    setError(null);
    try {
      const result = await api.syncHumand({ search: query });
      setHumandSync(result);
    } catch (cause) {
      if (vercelSyncCutShort(cause)) {
        const last = await api.humandProgress().catch(() => null);
        if (last) {
          setHumandSync(last);
        }
      } else {
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to sync Humand.');
      }
    } finally {
      setSyncing(null);
    }
  }

  async function onStartJob(provider: 'HUMAND' | 'TARGET_RECRUIT', job: string) {
    if (!canManage) {
      return;
    }
    setError(null);
    try {
      const last = await api.startIntegrationJob(provider, job);
      if (provider === 'HUMAND') {
        setHumandSync(last as HumandSyncResult);
      } else {
        setTargetRecruitSync(last as TargetRecruitSyncResult);
      }
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to start job.');
    }
  }

  async function onStopJob(provider: 'HUMAND' | 'TARGET_RECRUIT', job: string) {
    if (!canManage) {
      return;
    }
    setError(null);
    try {
      const last = await api.stopIntegrationJob(provider, job);
      if (provider === 'HUMAND') {
        setHumandSync(last as HumandSyncResult);
      } else {
        setTargetRecruitSync(last as TargetRecruitSyncResult);
      }
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to stop job.');
    }
  }

  async function onDownloadSkipReport(provider: 'HUMAND' | 'TARGET_RECRUIT') {
    if (!canManage) {
      return;
    }
    setError(null);
    try {
      const file = await api.downloadMigrationSkipReport(provider);
      const blob = new Blob([file.csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to download skipped records.');
    }
  }

  async function onStopAll(provider: 'HUMAND' | 'TARGET_RECRUIT') {
    const jobs =
      provider === 'HUMAND' ? ['employees', 'timeoff'] : ALL_TR_STEPS;
    await Promise.all(jobs.map((job) => onStopJob(provider, job)));
  }

  function jobOn(settings: Record<string, string>, key: string) {
    const value = (settings[key] ?? 'true').toLowerCase();
    return value !== 'false' && value !== '0' && value !== 'off';
  }

  if (!session?.permissions.includes(PERMISSIONS.SETTINGS_READ)) {
    return null;
  }

  return (
    <SettingsSection
      title="Tenant integrations"
      helper="Keys are stored per organization and visible only to admins. Secrets are write-only."
    >
      {error ? <p className="text-[13px] text-danger">{error}</p> : null}
      {rows === null ? (
        <ModuleSkeleton className="h-24 rounded-[10px]" />
      ) : (
        <div className="space-y-4">
          {CATALOG.map((item) => {
            const row = rows.find((entry) => entry.provider === item.provider);
            const draft = drafts[item.provider] ?? { settings: {}, secrets: {}, enabled: false };
            return (
              <form
                key={item.provider}
                onSubmit={(event) => void onSave(event, item.provider)}
                className="rounded-[12px] border border-border px-4 py-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[13px] font-semibold text-fg">{item.title}</h3>
                    <p className="mt-1 text-[12px] text-fg-muted">{item.help}</p>
                  </div>
                  <label className="flex items-center gap-2 text-[12px] text-fg-secondary">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={draft.enabled}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [item.provider]: { ...draft, enabled: event.target.checked },
                        }))
                      }
                    />
                    Enabled
                  </label>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  {item.settings.map((field) => (
                    <label key={field.name} className="block text-[12px] text-fg-secondary">
                      {field.label}
                      <input
                        disabled={!canManage}
                        placeholder={field.placeholder}
                        value={draft.settings[field.name] ?? ''}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [item.provider]: {
                              ...draft,
                              settings: { ...draft.settings, [field.name]: event.target.value },
                            },
                          }))
                        }
                        className={`${INPUT} mt-1`}
                      />
                    </label>
                  ))}
                  {item.secrets.map((field) => (
                    <label key={field.name} className="block text-[12px] text-fg-secondary">
                      {field.label}
                      {row?.configuredSecrets[field.name] ? (
                        <span className="ml-2 text-[11px] text-fg-muted">saved</span>
                      ) : null}
                      <input
                        type="password"
                        disabled={!canManage}
                        autoComplete="new-password"
                        placeholder={row?.configuredSecrets[field.name] ? 'Leave blank to keep' : ''}
                        value={draft.secrets[field.name] ?? ''}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [item.provider]: {
                              ...draft,
                              secrets: { ...draft.secrets, [field.name]: event.target.value },
                            },
                          }))
                        }
                        className={`${INPUT} mt-1`}
                      />
                    </label>
                  ))}
                </div>
                {item.provider === INTEGRATION_PROVIDERS.HUMAND ? (
                  <div className="mt-3 space-y-3">
                    <div className="flex flex-wrap gap-4 text-[12px] text-fg-secondary">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={!canManage}
                          checked={jobOn(draft.settings, 'jobEmployeesEnabled')}
                          onChange={(event) =>
                            setDrafts((current) => ({
                              ...current,
                              [item.provider]: {
                                ...draft,
                                settings: {
                                  ...draft.settings,
                                  jobEmployeesEnabled: event.target.checked ? 'true' : 'false',
                                },
                              },
                            }))
                          }
                        />
                        Daily employee job
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          disabled={!canManage}
                          checked={jobOn(draft.settings, 'jobTimeOffEnabled')}
                          onChange={(event) =>
                            setDrafts((current) => ({
                              ...current,
                              [item.provider]: {
                                ...draft,
                                settings: {
                                  ...draft.settings,
                                  jobTimeOffEnabled: event.target.checked ? 'true' : 'false',
                                },
                              },
                            }))
                          }
                        />
                        Daily time-off job
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        disabled={!canManage}
                        placeholder="Sync one person (search=federico or email)"
                        value={employeeSearch}
                        onChange={(event) => setEmployeeSearch(event.target.value)}
                        className={`${INPUT} max-w-md`}
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={!canManage || Boolean(syncing) || !employeeSearch.trim()}
                        onClick={() => void onSyncOneEmployee()}
                      >
                        {syncing ? 'Syncing…' : 'Sync this employee'}
                      </Button>
                    </div>
                  </div>
                ) : null}
                {item.provider === INTEGRATION_PROVIDERS.HUMAND ? (
                  <>
                    <HumandProgress
                      canManage={canManage}
                      onStart={(job) => void onStartJob('HUMAND', job)}
                      onStop={(job) => void onStopJob('HUMAND', job)}
                      steps={humandSync?.steps ?? []}
                    />
                    {row?.settings.lastSyncAt || humandSync ? (
                      <p className="mt-3 text-[13px] text-fg-secondary">
                        {humandSync?.message ?? row?.settings.lastSyncMessage ?? 'Last Humand sync'}{' '}
                        {row?.settings.lastSyncAt ? (
                          <span className="text-fg-muted">({row.settings.lastSyncAt})</span>
                        ) : null}
                      </p>
                    ) : null}
                    <JobLog lines={humandSync?.log ?? (row?.settings.jobLog ? row.settings.jobLog.split('\n') : [])} />
                  </>
                ) : null}
                {item.provider === INTEGRATION_PROVIDERS.TARGET_RECRUIT ? (
                  <>
                    <TargetRecruitProgress
                      canManage={canManage}
                      onStart={(job) => void onStartJob('TARGET_RECRUIT', job)}
                      onStop={(job) => void onStopJob('TARGET_RECRUIT', job)}
                      steps={
                        targetRecruitSync?.steps?.length
                          ? targetRecruitSync.steps
                          : stepsFromSettings(row?.settings ?? {})
                      }
                    />
                    {row?.settings.lastSyncAt || row?.settings.oasFetchedAt || targetRecruitSync ? (
                      <p className="mt-3 text-[13px] text-fg-secondary">
                        {targetRecruitSync?.message ??
                          row?.settings.lastSyncMessage ??
                          (row?.settings.oasFetchedAt
                            ? 'OAS summary saved on last test.'
                            : 'Last TargetRecruit sync')}{' '}
                        {row?.settings.lastSyncAt ? (
                          <span className="text-fg-muted">({row.settings.lastSyncAt})</span>
                        ) : null}
                      </p>
                    ) : null}
                    <JobLog
                      lines={
                        targetRecruitSync?.log ??
                        (row?.settings.jobLog ? row.settings.jobLog.split('\n') : [])
                      }
                    />
                  </>
                ) : null}
                {tests[item.provider] ? (
                  <p
                    className={`mt-3 text-[13px] ${tests[item.provider]?.ok ? 'text-success' : 'text-danger'}`}
                  >
                    {tests[item.provider]?.message}
                  </p>
                ) : null}
                {canManage ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="submit"
                      variant={
                        item.provider === INTEGRATION_PROVIDERS.TARGET_RECRUIT ? 'secondary' : 'primary'
                      }
                      disabled={saving === item.provider || testing === item.provider}
                    >
                      {saving === item.provider ? 'Saving…' : 'Save'}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={saving === item.provider || testing === item.provider}
                      onClick={() => void onTest(item.provider)}
                    >
                      {testing === item.provider ? 'Testing…' : 'Test connection'}
                    </Button>
                    {item.provider === INTEGRATION_PROVIDERS.HUMAND ? (
                      <>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={!humandSync?.running}
                          onClick={() => void onStopAll('HUMAND')}
                        >
                          Stop running jobs
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={
                            saving === item.provider ||
                            testing === item.provider ||
                            (humandSync?.skipCount ?? 0) === 0 &&
                              Number.parseInt(row?.settings.humandSkipCount ?? '0', 10) === 0
                          }
                          onClick={() => void onDownloadSkipReport(INTEGRATION_PROVIDERS.HUMAND)}
                        >
                          Download skipped
                          {(humandSync?.skipCount ?? Number.parseInt(row?.settings.humandSkipCount ?? '0', 10)) > 0
                            ? ` (${humandSync?.skipCount ?? row?.settings.humandSkipCount})`
                            : ''}
                        </Button>
                      </>
                    ) : null}
                    {item.provider === INTEGRATION_PROVIDERS.TARGET_RECRUIT ? (
                      <>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={!targetRecruitSync?.running}
                          onClick={() => void onStopAll('TARGET_RECRUIT')}
                        >
                          Stop running jobs
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={
                            saving === item.provider ||
                            testing === item.provider ||
                            (targetRecruitSync?.skipCount ?? 0) === 0 &&
                              Number.parseInt(row?.settings.trSkipCount ?? '0', 10) === 0
                          }
                          onClick={() => void onDownloadSkipReport(INTEGRATION_PROVIDERS.TARGET_RECRUIT)}
                        >
                          Download skipped
                          {(targetRecruitSync?.skipCount ??
                            Number.parseInt(row?.settings.trSkipCount ?? '0', 10)) > 0
                            ? ` (${targetRecruitSync?.skipCount ?? row?.settings.trSkipCount})`
                            : ''}
                        </Button>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </form>
            );
          })}
        </div>
      )}
    </SettingsSection>
  );
}
