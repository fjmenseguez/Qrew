import { useEffect, useState } from 'react';
import { ApiClientError } from '@qrew/api-client';
import { PERMISSIONS, STORAGE_PROVIDERS, type StorageConfigRecord, type StorageProviderKey, type StorageTestResult } from '@qrew/types';
import { Button } from '@qrew/ui';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.js';

interface FieldSpec {
  name: string;
  label: string;
  secret?: boolean;
  optional?: boolean;
  multiline?: boolean;
  placeholder?: string;
}

const PROVIDER_LABELS: Record<StorageProviderKey, string> = {
  [STORAGE_PROVIDERS.S3]: 'Amazon S3 or S3-compatible',
  [STORAGE_PROVIDERS.AZURE_BLOB]: 'Azure Blob Storage',
  [STORAGE_PROVIDERS.GOOGLE_DRIVE]: 'Google Drive',
};

const FIELDS: Record<StorageProviderKey, { settings: FieldSpec[]; credentials: FieldSpec[] }> = {
  [STORAGE_PROVIDERS.S3]: {
    settings: [
      { name: 'bucket', label: 'Bucket' },
      { name: 'region', label: 'Region', placeholder: 'us-east-1' },
      { name: 'endpoint', label: 'Endpoint (optional)', optional: true, placeholder: 'https://minio.example.com' },
      { name: 'prefix', label: 'Key prefix (optional)', optional: true, placeholder: 'qrew' },
    ],
    credentials: [
      { name: 'accessKeyId', label: 'Access key ID', secret: true },
      { name: 'secretAccessKey', label: 'Secret access key', secret: true },
    ],
  },
  [STORAGE_PROVIDERS.AZURE_BLOB]: {
    settings: [
      { name: 'accountName', label: 'Storage account name' },
      { name: 'containerName', label: 'Container' },
      { name: 'prefix', label: 'Blob prefix (optional)', optional: true, placeholder: 'qrew' },
    ],
    credentials: [{ name: 'accountKey', label: 'Account key', secret: true }],
  },
  [STORAGE_PROVIDERS.GOOGLE_DRIVE]: {
    settings: [
      {
        name: 'folderId',
        label: 'Folder ID',
        placeholder: 'Shared folder ID from the Drive URL',
      },
    ],
    credentials: [
      {
        name: 'serviceAccountJson',
        label: 'Service account key (JSON)',
        secret: true,
        multiline: true,
        placeholder: 'Paste the key file contents. Share the folder with the service account email.',
      },
    ],
  },
};

const INPUT_CLASS = 'h-9 w-full rounded-[10px] border border-border bg-surface px-3 text-[13px] text-fg disabled:opacity-60';
const TEXTAREA_CLASS = 'min-h-24 w-full rounded-[10px] border border-border bg-surface px-3 py-2 text-[13px] text-fg disabled:opacity-60';

/**
 * Per-organization file storage. Secrets are write-only: they are never loaded
 * back into the form, and leaving them blank keeps the stored credentials.
 */
export function StorageSettingsCard() {
  const { session } = useSession();
  const canManage = session?.permissions.includes(PERMISSIONS.SETTINGS_STORAGE_MANAGE) ?? false;

  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<StorageConfigRecord | null>(null);
  const [provider, setProvider] = useState<StorageProviderKey>(STORAGE_PROVIDERS.S3);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [credentials, setCredentials] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<'save' | 'test' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<StorageTestResult | null>(null);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.organization.id]);

  async function load() {
    setLoading(true);
    try {
      applyConfig(await api.getStorageConfig());
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to load file storage settings.');
    } finally {
      setLoading(false);
    }
  }

  function applyConfig(next: StorageConfigRecord | null) {
    setConfig(next);
    setProvider(next?.provider ?? STORAGE_PROVIDERS.S3);
    setSettings(next?.settings ?? {});
    setCredentials({});
    setEditing(false);
  }

  function changeProvider(next: StorageProviderKey) {
    setProvider(next);
    setSettings({});
    setCredentials({});
  }

  async function save() {
    setBusy('save');
    setError(null);
    setNotice(null);
    const definition = FIELDS[provider];
    const settingsPayload = Object.fromEntries(
      definition.settings.map((field) => [field.name, (settings[field.name] ?? '').trim()]).filter(([, value]) => value),
    );
    const credentialsPayload = Object.fromEntries(
      definition.credentials
        .map((field): [string, string] => [field.name, credentials[field.name] ?? ''])
        .filter(([, value]) => value.trim()),
    );
    try {
      const saved = await api.saveStorageConfig({
        provider,
        settings: settingsPayload,
        ...(Object.keys(credentialsPayload).length > 0 ? { credentials: credentialsPayload } : {}),
      });
      applyConfig(saved);
      setTestResult(null);
      setNotice('Saved. Run a connection test before uploading files.');
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to save file storage.');
    } finally {
      setBusy(null);
    }
  }

  async function runTest() {
    setBusy('test');
    setError(null);
    setNotice(null);
    try {
      const result = await api.testStorageConfig();
      setTestResult(result);
      setConfig(await api.getStorageConfig());
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Connection test failed to run.');
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!window.confirm('Remove file storage for this organization?')) {
      return;
    }
    setBusy('remove');
    setError(null);
    setNotice(null);
    try {
      await api.removeStorageConfig();
      applyConfig(null);
      setTestResult(null);
    } catch (cause) {
      setError(cause instanceof ApiClientError ? cause.message : 'Unable to remove file storage.');
    } finally {
      setBusy(null);
    }
  }

  const definition = FIELDS[provider];
  const testedOk = config?.lastTestOk === true;

  return (
    <article className="mt-4 rounded-[16px] border border-border bg-surface px-5 py-4" aria-labelledby="storage-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="storage-heading" className="text-[14px] font-semibold text-fg">
            File storage
          </h2>
          <p className="mt-1 text-[13px] text-fg-secondary">
            Where original candidate resumes are stored. Credentials are encrypted and never shown again.
          </p>
        </div>
        {config && !loading ? (
          <span
            className={`rounded-full border px-2.5 py-1 text-[12px] ${
              testedOk ? 'border-border text-success' : 'border-border text-fg-secondary'
            }`}
          >
            {testedOk ? 'Connected' : config.lastTestOk === false ? 'Test failed' : 'Not tested'}
          </span>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      ) : null}
      {notice ? <p className="mt-3 text-[13px] text-fg-secondary">{notice}</p> : null}

      {loading ? (
        <div className="mt-4 space-y-2" aria-busy="true" aria-label="Loading file storage">
          <div className="h-9 w-full animate-pulse rounded-[10px] bg-muted" />
          <div className="h-9 w-full animate-pulse rounded-[10px] bg-muted" />
        </div>
      ) : null}

      {!loading && !config && !editing ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-dashed border-border px-4 py-4">
          <p className="text-[13px] text-fg-secondary">
            No file storage is configured. Resume uploads stay disabled until you connect a provider.
          </p>
          {canManage ? (
            <Button type="button" onClick={() => setEditing(true)}>
              Connect storage
            </Button>
          ) : null}
        </div>
      ) : null}

      {!loading && config && !editing ? (
        <>
          <dl className="mt-4 grid gap-3 text-[13px] sm:grid-cols-2">
            <div>
              <dt className="text-fg-muted">Provider</dt>
              <dd className="text-fg">{PROVIDER_LABELS[config.provider]}</dd>
            </div>
            {Object.entries(config.settings).map(([key, value]) => (
              <div key={key}>
                <dt className="text-fg-muted">{key}</dt>
                <dd className="break-all text-fg">{value}</dd>
              </div>
            ))}
            <div>
              <dt className="text-fg-muted">Last test</dt>
              <dd className="text-fg">
                {config.lastTestedAt
                  ? `${new Date(config.lastTestedAt).toLocaleString()} · ${config.lastTestOk ? 'passed' : 'failed'}`
                  : 'Not tested yet'}
              </dd>
            </div>
          </dl>

          {testResult ? (
            <p className={`mt-3 text-[13px] ${testResult.ok ? 'text-success' : 'text-danger'}`}>{testResult.message}</p>
          ) : config.lastTestOk === false && config.lastTestError ? (
            <p className="mt-3 text-[13px] text-danger">{config.lastTestError}</p>
          ) : null}

          {canManage ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button type="button" variant="secondary" disabled={busy !== null} onClick={() => void runTest()}>
                {busy === 'test' ? 'Testing…' : 'Test connection'}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setEditing(true)}>
                Edit
              </Button>
              <Button type="button" variant="danger" disabled={busy !== null} onClick={() => void remove()}>
                Remove storage
              </Button>
            </div>
          ) : null}
        </>
      ) : null}

      {!loading && editing && canManage ? (
        <form
          className="mt-4 grid gap-3 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label className="grid gap-1 text-[12px] text-fg-secondary sm:col-span-2">
            Provider
            <select
              className={INPUT_CLASS}
              value={provider}
              onChange={(event) => changeProvider(event.target.value as StorageProviderKey)}
            >
              {(Object.keys(PROVIDER_LABELS) as StorageProviderKey[]).map((key) => (
                <option key={key} value={key}>
                  {PROVIDER_LABELS[key]}
                </option>
              ))}
            </select>
          </label>

          {definition.settings.map((field) => (
            <label key={field.name} className="grid gap-1 text-[12px] text-fg-secondary">
              {field.label}
              <input
                className={INPUT_CLASS}
                required={!field.optional}
                placeholder={field.placeholder}
                value={settings[field.name] ?? ''}
                onChange={(event) => setSettings({ ...settings, [field.name]: event.target.value })}
              />
            </label>
          ))}

          {definition.credentials.map((field) => (
            <label
              key={field.name}
              className={`grid gap-1 text-[12px] text-fg-secondary ${field.multiline ? 'sm:col-span-2' : ''}`}
            >
              {field.label}
              {field.multiline ? (
                <textarea
                  className={TEXTAREA_CLASS}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={config ? 'Leave blank to keep the stored key' : field.placeholder}
                  value={credentials[field.name] ?? ''}
                  onChange={(event) => setCredentials({ ...credentials, [field.name]: event.target.value })}
                />
              ) : (
                <input
                  type="password"
                  className={INPUT_CLASS}
                  autoComplete="off"
                  placeholder={config ? 'Leave blank to keep the stored value' : field.placeholder}
                  value={credentials[field.name] ?? ''}
                  onChange={(event) => setCredentials({ ...credentials, [field.name]: event.target.value })}
                />
              )}
            </label>
          ))}

          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" disabled={busy !== null}>
              {busy === 'save' ? 'Saving…' : 'Save storage'}
            </Button>
            {config ? (
              <Button type="button" variant="ghost" onClick={() => applyConfig(config)}>
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}

      {!canManage && !config && !loading ? (
        <p className="mt-3 text-[12px] text-fg-muted">Ask an administrator to configure file storage.</p>
      ) : null}
    </article>
  );
}
