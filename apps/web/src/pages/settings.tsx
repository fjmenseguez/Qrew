import { useEffect, useState } from 'react';
import type { ApiKeyCreatedRecord, ApiKeyRecord, FeatureEntitlement, ModuleEntitlement, OrganizationProfile } from '@qrew/types';
import { MODULE_KEYS, PERMISSIONS, ROLE_KEYS } from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { HolidayCalendarsCard } from './holiday-calendars-card.js';
import { IntegrationsSettingsCard } from './integrations-settings-card.js';
import { StorageSettingsCard } from './storage-settings-card.js';
import { TimesheetBasicItemsCard } from './timesheet-basic-items-card.js';
import { TimesheetHolidaysCard } from './timesheet-holidays-card.js';
import { useSession } from '../lib/session.js';

export function SettingsPage() {
  const { session, refresh } = useSession();
  const [organization, setOrganization] = useState<OrganizationProfile | null>(null);
  const [modules, setModules] = useState<ModuleEntitlement[] | null>(null);
  const [features, setFeatures] = useState<FeatureEntitlement[] | null>(null);
  const [keys, setKeys] = useState<ApiKeyRecord[] | null>(null);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [keyName, setKeyName] = useState('CI integration');
  const [keyRole, setKeyRole] = useState<string>(ROLE_KEYS.RECRUITER);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const [org, list, featureList, keyList] = await Promise.all([
        api.organization(),
        api.modules(),
        api.features(),
        session?.permissions.includes(PERMISSIONS.SETTINGS_API_KEYS)
          ? api.listApiKeys()
          : Promise.resolve([] as ApiKeyRecord[]),
      ]);
      setOrganization(org);
      setModules(list);
      setFeatures(featureList);
      setKeys(keyList);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load settings.');
    }
  }

  const canManage = session?.permissions.includes(PERMISSIONS.SETTINGS_MODULES_MANAGE);
  const canKeys = session?.permissions.includes(PERMISSIONS.SETTINGS_API_KEYS);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.organization.id, canKeys]);

  async function toggle(module: ModuleEntitlement) {
    if (module.alwaysOn) {
      return;
    }
    try {
      setModules(await api.setModule(module.key, !module.enabled));
      setFeatures(await api.features());
      await refresh();
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to update module.');
    }
  }

  return (
    <section>
      <h1 className="text-[22px] font-semibold text-fg">Settings</h1>
      <p className="mt-1 text-[13px] text-fg-secondary">
        System-wide controls for {organization?.name ?? session?.organization.name}.
      </p>

      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}

      <article className="mt-4 rounded-[16px] border border-border bg-surface px-5 py-4">
        <h2 className="text-[14px] font-semibold text-fg">Organization</h2>
        <p className="mt-1 text-[13px] text-fg-secondary">
          {organization?.name} · {organization?.slug} · {organization?.timezone} ·{' '}
          {organization?.currency}
        </p>
      </article>

      <article className="mt-4 rounded-[16px] border border-border bg-surface px-5 py-4">
        <h2 className="text-[14px] font-semibold text-fg">Modules</h2>
        <p className="mt-1 text-[13px] text-fg-secondary">
          CORE is always on. Optional modules are entitlements, not plan names.
        </p>
        <ul className="mt-4 divide-y divide-border">
          {(modules ?? []).map((module) => (
            <li key={module.key} className="flex items-center justify-between py-3">
              <div>
                <p className="text-[13px] font-medium text-fg">{module.name}</p>
                <p className="text-[12px] text-fg-muted">{module.key}</p>
              </div>
              <button
                type="button"
                disabled={!canManage || module.alwaysOn || module.key === MODULE_KEYS.CORE}
                onClick={() => void toggle(module)}
                className={`h-6 w-11 rounded-full transition-colors duration-150 ${
                  module.enabled ? 'bg-brand' : 'bg-muted'
                } disabled:opacity-40`}
                aria-pressed={module.enabled}
              >
                <span
                  className={`block h-5 w-5 translate-x-0.5 rounded-full bg-surface transition-transform duration-150 ${
                    module.enabled ? 'translate-x-[22px]' : ''
                  }`}
                />
              </button>
            </li>
          ))}
        </ul>
      </article>

      <article className="mt-4 rounded-[16px] border border-border bg-surface px-5 py-4">
        <h2 className="text-[14px] font-semibold text-fg">Features</h2>
        <p className="mt-1 text-[13px] text-fg-secondary">
          Optional capabilities inside enabled modules. Business code checks feature keys, not plan names.
        </p>
        {(features ?? []).length === 0 ? (
          <p className="mt-4 text-[13px] text-fg-secondary">Enable an optional module to configure its features.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border">
            {(features ?? []).map((feature) => (
              <li key={feature.key} className="flex items-center justify-between py-3">
                <div>
                  <p className="text-[13px] font-medium text-fg">{feature.name}</p>
                  <p className="text-[12px] text-fg-muted">{feature.key}</p>
                </div>
                <button
                  type="button"
                  disabled={!canManage}
                  onClick={() =>
                    void api
                      .setFeature(feature.key, !feature.enabled)
                      .then(async (list) => {
                        setFeatures(list);
                        await refresh();
                      })
                      .catch((cause) => {
                        setError(cause instanceof ApiClientError ? cause.message : 'Unable to update feature.');
                      })
                  }
                  className={`h-6 w-11 rounded-full transition-colors duration-150 ${
                    feature.enabled ? 'bg-brand' : 'bg-muted'
                  } disabled:opacity-40`}
                  aria-pressed={feature.enabled}
                >
                  <span
                    className={`block h-5 w-5 translate-x-0.5 rounded-full bg-surface transition-transform duration-150 ${
                      feature.enabled ? 'translate-x-[22px]' : ''
                    }`}
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>

      <IntegrationsSettingsCard />
      <StorageSettingsCard />
      <TimesheetBasicItemsCard />
      <HolidayCalendarsCard />
      <TimesheetHolidaysCard />

      {canKeys ? (
        <article className="mt-4 rounded-[16px] border border-border bg-surface px-5 py-4">
          <h2 className="text-[14px] font-semibold text-fg">API keys</h2>
          <p className="mt-1 text-[13px] text-fg-secondary">
            For external apps. Send <code className="text-[12px]">Authorization: Bearer</code> or{' '}
            <code className="text-[12px]">X-Api-Key</code>. The secret is shown once. OpenAPI lives at{' '}
            <a className="text-brand" href="http://localhost:3001/api/docs" target="_blank" rel="noreferrer">
              /api/docs
            </a>
            .
          </p>
          {createdToken ? (
            <p className="mt-3 break-all rounded-[10px] border border-border bg-muted px-3 py-2 text-[12px] text-fg">
              {createdToken}
            </p>
          ) : null}
          <form
            className="mt-4 flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void api
                .createApiKey({ name: keyName, roleKey: keyRole })
                .then((row: ApiKeyCreatedRecord) => {
                  setCreatedToken(row.token);
                  setKeys((current) => [row, ...(current ?? []).filter((item) => item.id !== row.id)]);
                })
                .catch((cause) => {
                  setError(cause instanceof ApiClientError ? cause.message : 'Unable to create API key.');
                });
            }}
          >
            <input
              required
              value={keyName}
              onChange={(event) => setKeyName(event.target.value)}
              className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
            />
            <select
              value={keyRole}
              onChange={(event) => setKeyRole(event.target.value)}
              className="h-10 rounded-[10px] border border-border px-3 text-[14px]"
            >
              <option value={ROLE_KEYS.ADMIN}>admin</option>
              <option value={ROLE_KEYS.RECRUITER}>recruiter</option>
              <option value={ROLE_KEYS.SALES}>sales</option>
              <option value={ROLE_KEYS.MANAGER}>manager</option>
            </select>
            <Button type="submit">Create key</Button>
          </form>
          <ul className="mt-4 divide-y divide-border">
            {(keys ?? []).map((row) => (
              <li key={row.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="text-[13px] font-medium text-fg">{row.name}</p>
                  <p className="text-[12px] text-fg-muted">
                    {row.prefix}… · {row.roleKey}
                    {row.revokedAt ? ' · revoked' : ''}
                  </p>
                </div>
                {!row.revokedAt ? (
                  <button
                    type="button"
                    className="text-[13px] text-danger"
                    onClick={() =>
                      void api.revokeApiKey(row.id).then((next) => {
                        setKeys((current) => (current ?? []).map((item) => (item.id === next.id ? next : item)));
                      })
                    }
                  >
                    Revoke
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </article>
      ) : null}
    </section>
  );
}
