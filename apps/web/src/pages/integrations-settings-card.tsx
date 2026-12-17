import { FormEvent, useEffect, useState } from 'react';
import {
  INTEGRATION_PROVIDERS,
  PERMISSIONS,
  type IntegrationProviderKey,
  type IntegrationRecord,
} from '@qrew/types';
import { ApiClientError } from '@qrew/api-client';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

const INPUT = 'h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg disabled:opacity-60';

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
    help: 'API key for employees, salaries, managers, departments, accounts, projects, holidays, and time off. Sync jobs use this tenant key.',
    settings: [{ name: 'baseUrl', label: 'API base URL', placeholder: 'https://api.humand.co' }],
    secrets: [{ name: 'apiKey', label: 'API key' }],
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

  if (!session?.permissions.includes(PERMISSIONS.SETTINGS_READ)) {
    return null;
  }

  return (
    <article className="mt-4 rounded-[16px] border border-border bg-surface px-5 py-4">
      <h2 className="text-[14px] font-semibold text-fg">Tenant integrations</h2>
      <p className="mt-1 text-[13px] text-fg-secondary">
        Keys are stored per organization and visible only to admins. Secrets are write-only.
      </p>
      {error ? <p className="mt-3 text-[13px] text-danger">{error}</p> : null}
      {rows === null ? (
        <div className="mt-4 h-24 animate-pulse rounded-[10px] bg-muted" />
      ) : (
        <div className="mt-4 space-y-4">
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
                {canManage ? (
                  <div className="mt-3">
                    <Button type="submit" disabled={saving === item.provider}>
                      {saving === item.provider ? 'Saving…' : 'Save'}
                    </Button>
                  </div>
                ) : null}
              </form>
            );
          })}
        </div>
      )}
    </article>
  );
}
