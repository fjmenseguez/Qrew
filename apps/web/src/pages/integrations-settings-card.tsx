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
    label: 'Accounts',
    totalKey: 'trTotalAccounts',
    doneKey: 'trDoneAccounts',
    sobjectKey: 'trSobjectAccounts',
  },
  {
    key: 'jobs',
    label: 'Jobs / delivery projects',
    totalKey: 'trTotalJobs',
    doneKey: 'trDoneJobs',
    sobjectKey: 'trSobjectJobs',
  },
  {
    key: 'applicants',
    label: 'Applicants / submissions',
    totalKey: 'trTotalApplicants',
    doneKey: 'trDoneApplicants',
    sobjectKey: 'trSobjectApplicants',
  },
  {
    key: 'allocations',
    label: 'Placements / allocations',
    totalKey: 'trTotalAllocations',
    doneKey: 'trDoneAllocations',
    sobjectKey: 'trSobjectAllocations',
  },
  {
    key: 'hours',
    label: 'Timesheet hours',
    totalKey: 'trTotalHours',
    doneKey: 'trDoneHours',
    sobjectKey: 'trSobjectHours',
  },
];

const ALL_TR_STEPS = TR_STEP_META.map((step) => step.key);

function parseSelectedTrSteps(value: string | undefined): TargetRecruitSyncStepProgress['key'][] {
  const tokens = (value ?? '').split(/[,\s]+/).filter(Boolean);
  const selected = ALL_TR_STEPS.filter((key) => tokens.includes(key));
  return selected.length > 0 ? selected : [...ALL_TR_STEPS];
}

function parseCount(value: string | undefined): number | null {
  if (value == null || value === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
}

function formatCount(value: number | null): string {
  if (value == null) {
    return '…';
  }
  return value.toLocaleString();
}

function stepsFromSettings(settings: Record<string, string>): TargetRecruitSyncStepProgress[] {
  const current = settings.trCursorStep ?? 'accounts';
  const currentIndex = TR_STEP_META.findIndex((step) => step.key === current);
  return TR_STEP_META.map((meta, index) => {
    let status: TargetRecruitSyncStepProgress['status'] = 'pending';
    if (currentIndex >= 0 && index < currentIndex) {
      status = 'done';
    } else if (meta.key === current) {
      status = 'running';
    }
    return {
      key: meta.key,
      label: meta.label,
      sobject: settings[meta.sobjectKey]?.trim() || null,
      total: parseCount(settings[meta.totalKey]),
      fetched: parseCount(settings[meta.doneKey]) ?? 0,
      upserted: parseCount(settings[meta.doneKey]) ?? 0,
      status,
    };
  });
}

function HumandProgress({
  steps,
  running,
}: {
  steps: HumandSyncStepProgress[];
  running: boolean;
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
        const statusClass =
          step.status === 'done'
            ? 'text-success'
            : step.status === 'running'
              ? 'text-brand'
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
                style={{ width: `${total == null && running && step.status === 'running' ? 8 : percent}%` }}
              />
            </div>
            <p className={`mt-1 text-[12px] ${statusClass}`}>
              {step.status === 'running' && running
                ? `Migrating ${formatCount(step.upserted)} of ${formatCount(total)}`
                : step.status === 'done'
                  ? `Migrated ${formatCount(step.upserted)} of ${formatCount(total)}`
                  : total == null
                    ? 'Waiting to count records'
                    : `${formatCount(total)} records to migrate`}
            </p>
          </div>
        );
      })}
    </div>
  );
}

function TargetRecruitProgress({
  steps,
  running,
  selected,
  onToggle,
  canSelect,
}: {
  steps: TargetRecruitSyncStepProgress[];
  running: boolean;
  selected: TargetRecruitSyncStepProgress['key'][];
  onToggle: (key: TargetRecruitSyncStepProgress['key']) => void;
  canSelect: boolean;
}) {
  return (
    <div className="mt-3 space-y-2 rounded-[16px] border border-border bg-surface p-3">
      {steps.map((step) => {
        const total = step.total == null ? null : Math.max(step.total, step.upserted);
        const percent =
          total && total > 0 ? Math.min(100, Math.round((step.upserted / total) * 100)) : 0;
        const checked = selected.includes(step.key);
        const statusClass =
          step.status === 'done'
            ? 'text-success'
            : step.status === 'error'
              ? 'text-danger'
              : step.status === 'running'
                ? 'text-brand'
                : 'text-fg-muted';
        return (
          <div key={step.key}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <label className="flex min-w-0 items-center gap-2 text-fg">
                <input
                  type="checkbox"
                  className="size-3.5 shrink-0 accent-[var(--brand)]"
                  checked={checked}
                  disabled={!canSelect || running}
                  onChange={() => onToggle(step.key)}
                />
                <span>
                  {step.label}
                  {step.sobject ? (
                    <span className="ml-2 text-[12px] text-fg-muted">{step.sobject}</span>
                  ) : null}
                </span>
              </label>
              <span className={`tabular-nums ${statusClass}`}>
                {formatCount(step.upserted)} / {formatCount(total)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${step.status === 'error' ? 'bg-danger' : 'bg-brand'}`}
                style={{ width: `${total == null && running && step.status === 'running' ? 8 : percent}%` }}
              />
            </div>
            <p className={`mt-1 text-[12px] ${statusClass}`}>
              {step.status === 'running' && running
                ? `Migrating ${formatCount(step.upserted)} of ${formatCount(total)} records`
                : step.status === 'done'
                  ? `Migrated ${formatCount(step.upserted)} of ${formatCount(total)}`
                  : step.status === 'error'
                    ? (step.error ?? 'This endpoint failed.')
                    : !checked
                    ? 'Not included in this run'
                    : total == null
                      ? 'Waiting to count records'
                      : `${formatCount(total)} records to migrate`}
            </p>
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
    help: 'Daily 08:00 ART cron. Employees (including monthly salary) and approved time-off can be toggled separately. Salary is visible only to Admin, Manager, and Recruiter.',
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
    help: 'Check the Salesforce objects to migrate, then Sync selected. Cron continues if you leave this page. Uncheck accounts/jobs to run only applicants, placements, or timesheet hours. Each pass reads 200 rows. Unchanged objects from today are skipped unless you start a new run.',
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
  const [trSteps, setTrSteps] = useState<TargetRecruitSyncStepProgress['key'][]>([...ALL_TR_STEPS]);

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
        const tr = list.find((row) => row.provider === INTEGRATION_PROVIDERS.TARGET_RECRUIT);
        if (tr?.settings.trSyncSteps) {
          setTrSteps(parseSelectedTrSteps(tr.settings.trSyncSteps));
        }
      })
      .catch((cause) => {
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to load integrations.');
      });
  }, []);

  useEffect(() => {
    if (!canManage || !rows) {
      return;
    }
    const tr = rows.find((row) => row.provider === INTEGRATION_PROVIDERS.TARGET_RECRUIT);
    if (tr?.settings.trSyncRunning !== 'true') {
      return;
    }
    let cancelled = false;
    setSyncing(INTEGRATION_PROVIDERS.TARGET_RECRUIT);
    void (async () => {
      try {
        while (!cancelled) {
          try {
            const last = await api.targetRecruitProgress();
            if (cancelled) {
              return;
            }
            setTargetRecruitSync(last);
            if (!last.running || last.cycleDone) {
              break;
            }
          } catch {
            // Keep polling; a single failed request must not freeze the bar.
          }
          await new Promise((resolve) => setTimeout(resolve, 3000));
        }
      } catch {
        // Keep last progress if the first poll fails; cron still runs.
      } finally {
        if (!cancelled) {
          setSyncing(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [rows, canManage]);

  useEffect(() => {
    if (!canManage || !rows) {
      return;
    }
    const humand = rows.find((row) => row.provider === INTEGRATION_PROVIDERS.HUMAND);
    if (!humand) {
      return;
    }
    let cancelled = false;
    const running = humand.settings.humandSyncRunning === 'true';
    void (async () => {
      try {
        if (running) {
          setSyncing(INTEGRATION_PROVIDERS.HUMAND);
        }
        let last = await api.humandProgress();
        if (cancelled) {
          return;
        }
        setHumandSync(last);
        while (!cancelled && last.running) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          try {
            last = await api.humandProgress();
            if (cancelled) {
              return;
            }
            setHumandSync(last);
          } catch {
            // Keep polling; a single failed request must not freeze the bar.
          }
        }
      } catch {
        // Keep last progress if the first poll fails; cron still runs.
      } finally {
        if (!cancelled && running) {
          setSyncing(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [rows, canManage]);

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

  async function onSyncHumand(search?: string) {
    if (!canManage) {
      return;
    }
    setSyncing(INTEGRATION_PROVIDERS.HUMAND);
    setError(null);
    const query = search?.trim() ?? '';
    setHumandSync({
      ok: true,
      organizationId: '',
      usersFetched: 0,
      usersUpserted: 0,
      timeOffFetched: 0,
      leaveDaysImported: 0,
      affectedTimesheets: 0,
      skipped: [],
      skipCount: 0,
      timedOut: true,
      running: true,
      cycleDone: false,
      currentStep: 'employees',
      steps: [
        {
          key: 'employees',
          label: 'Employees',
          total: null,
          upserted: 0,
          included: true,
          status: 'running',
        },
        {
          key: 'timeoff',
          label: 'Approved time-off',
          total: null,
          upserted: 0,
          included: true,
          status: 'pending',
        },
      ],
      message: query ? `Syncing ${query}…` : 'Queueing Humand sync…',
    });
    try {
      if (query) {
        const result = await api.syncHumand({ search: query });
        setHumandSync(result);
        return;
      }
      let last = await api.syncHumand({ enqueue: true, reset: true });
      setHumandSync(last);
      for (let pass = 0; pass < 800 && last.running; pass += 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        try {
          last = await api.humandProgress();
          setHumandSync(last);
        } catch {
          continue;
        }
        if (!last.running) {
          break;
        }
      }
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

  async function onSyncTargetRecruitAll() {
    if (!canManage || trSteps.length === 0) {
      return;
    }
    setSyncing(INTEGRATION_PROVIDERS.TARGET_RECRUIT);
    setError(null);
    setTargetRecruitSync({
      ok: true,
      organizationId: '',
      jobsFetched: 0,
      jobsUpserted: 0,
      candidatesFetched: 0,
      candidatesUpserted: 0,
      accountsFetched: 0,
      accountsUpserted: 0,
      allocationsFetched: 0,
      allocationsUpserted: 0,
      hoursFetched: 0,
      hoursUpserted: 0,
      skipped: [],
      skipCount: 0,
      timedOut: true,
      cycleDone: false,
      running: true,
      currentStep: trSteps[0] ?? 'accounts',
      steps: TR_STEP_META.map((meta) => ({
        key: meta.key,
        label: meta.label,
        sobject: null,
        total: null,
        fetched: 0,
        upserted: 0,
        included: trSteps.includes(meta.key),
        status: meta.key === trSteps[0] ? 'running' : 'pending',
      })),
      message: 'Queueing selected Salesforce objects…',
    });
    try {
      let last = await api.syncTargetRecruit({ reset: true, enqueue: true, steps: trSteps });
      setTargetRecruitSync(last);
      for (let pass = 0; pass < 800 && !last.cycleDone; pass += 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        try {
          last = await api.targetRecruitProgress();
          setTargetRecruitSync(last);
        } catch {
          continue;
        }
        if (!last.running || last.cycleDone) {
          break;
        }
      }
    } catch (cause) {
      if (vercelSyncCutShort(cause)) {
        const last = await api.targetRecruitProgress().catch(() => null);
        if (last) {
          setTargetRecruitSync(last);
        }
      } else {
        setError(cause instanceof ApiClientError ? cause.message : 'Unable to sync TargetRecruit.');
      }
    } finally {
      setSyncing(null);
    }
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
                        onClick={() => void onSyncHumand(employeeSearch)}
                      >
                        {syncing ? 'Syncing…' : 'Sync this employee'}
                      </Button>
                    </div>
                  </div>
                ) : null}
                {item.provider === INTEGRATION_PROVIDERS.HUMAND ? (
                  <>
                    <HumandProgress
                      running={
                        syncing === INTEGRATION_PROVIDERS.HUMAND || Boolean(humandSync?.running)
                      }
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
                  </>
                ) : null}
                {item.provider === INTEGRATION_PROVIDERS.TARGET_RECRUIT ? (
                  <>
                    <TargetRecruitProgress
                      running={
                        syncing === INTEGRATION_PROVIDERS.TARGET_RECRUIT ||
                        Boolean(targetRecruitSync?.running)
                      }
                      selected={trSteps}
                      canSelect={canManage}
                      onToggle={(key) => {
                        setTrSteps((current) =>
                          current.includes(key)
                            ? current.filter((item) => item !== key)
                            : ALL_TR_STEPS.filter((item) => item === key || current.includes(item)),
                        );
                      }}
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
                      disabled={saving === item.provider || testing === item.provider || Boolean(syncing)}
                    >
                      {saving === item.provider ? 'Saving…' : 'Save'}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={saving === item.provider || testing === item.provider || Boolean(syncing)}
                      onClick={() => void onTest(item.provider)}
                    >
                      {testing === item.provider ? 'Testing…' : 'Test connection'}
                    </Button>
                    {item.provider === INTEGRATION_PROVIDERS.HUMAND ? (
                      <>
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={saving === item.provider || testing === item.provider || Boolean(syncing)}
                          onClick={() => void onSyncHumand()}
                        >
                          {syncing === INTEGRATION_PROVIDERS.HUMAND ? 'Syncing…' : 'Sync now'}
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
                          disabled={
                            saving === item.provider ||
                            testing === item.provider ||
                            Boolean(syncing) ||
                            trSteps.length === 0
                          }
                          onClick={() => void onSyncTargetRecruitAll()}
                        >
                          {syncing === INTEGRATION_PROVIDERS.TARGET_RECRUIT
                            ? 'Syncing…'
                            : trSteps.length === ALL_TR_STEPS.length
                              ? 'Sync all'
                              : 'Sync selected'}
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
