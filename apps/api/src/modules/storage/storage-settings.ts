import { STORAGE_PROVIDERS, type StorageConfigInput, type StorageProviderKey } from '@qrew/types';
import { validationError } from '../../common/app.exception.js';

/** Non-secret location fields per provider. Anything else in the input is ignored. */
const SETTING_FIELDS = {
  [STORAGE_PROVIDERS.S3]: ['bucket', 'region', 'endpoint', 'prefix'],
  [STORAGE_PROVIDERS.AZURE_BLOB]: ['accountName', 'containerName', 'prefix'],
  [STORAGE_PROVIDERS.GOOGLE_DRIVE]: ['folderId'],
} as const satisfies Record<StorageProviderKey, readonly string[]>;

const REQUIRED_SETTINGS = {
  [STORAGE_PROVIDERS.S3]: ['bucket', 'region'],
  [STORAGE_PROVIDERS.AZURE_BLOB]: ['accountName', 'containerName'],
  [STORAGE_PROVIDERS.GOOGLE_DRIVE]: ['folderId'],
} as const satisfies Record<StorageProviderKey, readonly string[]>;

const REQUIRED_CREDENTIALS = {
  [STORAGE_PROVIDERS.S3]: ['accessKeyId', 'secretAccessKey'],
  [STORAGE_PROVIDERS.AZURE_BLOB]: ['accountKey'],
  [STORAGE_PROVIDERS.GOOGLE_DRIVE]: ['serviceAccountJson'],
} as const satisfies Record<StorageProviderKey, readonly string[]>;

const PATTERNS = {
  bucket: /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/,
  region: /^[a-z0-9-]{2,32}$/,
  accountName: /^[a-z0-9]{3,24}$/,
  containerName: /^[a-z0-9-]{3,63}$/,
  folderId: /^[A-Za-z0-9_-]{10,128}$/,
  accountKey: /^[A-Za-z0-9+/=]{20,200}$/,
  accessKeyId: /^[A-Za-z0-9]{8,128}$/,
} as const;

export interface ValidatedStorageConfig {
  provider: StorageProviderKey;
  settings: Record<string, string>;
  /** Null means "keep the credentials already stored" (same provider, no new secrets). */
  credentials: Record<string, string> | null;
}

export interface ExistingStorageConfig {
  provider: StorageProviderKey;
  settings: Record<string, string>;
}

const MAX_VALUE_LENGTH = 2048;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isStorageProvider(value: unknown): value is StorageProviderKey {
  return typeof value === 'string' && Object.values(STORAGE_PROVIDERS).includes(value as StorageProviderKey);
}

/**
 * Validates an input and produces the canonical settings and credentials.
 * Credentials are required on first save and when the provider changes.
 */
export function validateStorageInput(
  input: StorageConfigInput,
  existing: ExistingStorageConfig | null,
): ValidatedStorageConfig {
  if (!isStorageProvider(input.provider)) {
    throw validationError('provider must be S3, AZURE_BLOB, or GOOGLE_DRIVE.');
  }
  if (!isPlainObject(input.settings ?? {}) || (input.credentials !== undefined && !isPlainObject(input.credentials))) {
    throw validationError('settings and credentials must be objects.');
  }
  const provider = input.provider;
  const settings = validateSettings(provider, input.settings ?? {});
  const providerChanged = !existing || existing.provider !== provider;
  const credentialsSupplied = Object.values(input.credentials ?? {}).some((value) => value && value.trim());

  if (!credentialsSupplied) {
    if (providerChanged) {
      throw validationError('Credentials are required when setting up a storage provider.');
    }
    return { provider, settings, credentials: null };
  }
  return { provider, settings, credentials: validateCredentials(provider, input.credentials ?? {}) };
}

function validateSettings(provider: StorageProviderKey, raw: Record<string, string | undefined>) {
  const settings: Record<string, string> = {};
  for (const field of SETTING_FIELDS[provider]) {
    const value = (raw[field] ?? '').trim();
    if (value.length > MAX_VALUE_LENGTH) {
      throw validationError(`${field} is too long.`);
    }
    if (value) {
      settings[field] = value;
    }
  }
  for (const field of REQUIRED_SETTINGS[provider]) {
    if (!settings[field]) {
      throw validationError(`${field} is required.`);
    }
  }

  switch (provider) {
    case STORAGE_PROVIDERS.S3:
      assertPattern(settings.bucket, PATTERNS.bucket, 'bucket must be a valid S3 bucket name.');
      assertPattern(settings.region, PATTERNS.region, 'region must be a valid AWS region, for example us-east-1.');
      if (settings.endpoint) {
        settings.endpoint = validateEndpoint(settings.endpoint);
      }
      break;
    case STORAGE_PROVIDERS.AZURE_BLOB:
      assertPattern(settings.accountName, PATTERNS.accountName, 'accountName must be 3-24 lowercase letters or digits.');
      assertPattern(settings.containerName, PATTERNS.containerName, 'containerName must be 3-63 lowercase letters, digits, or hyphens.');
      break;
    case STORAGE_PROVIDERS.GOOGLE_DRIVE:
      assertPattern(settings.folderId, PATTERNS.folderId, 'folderId must be the Google Drive folder ID.');
      break;
  }

  if (settings.prefix !== undefined) {
    settings.prefix = normalizePrefix(settings.prefix);
  }
  return settings;
}

function validateCredentials(provider: StorageProviderKey, raw: Record<string, string | undefined>) {
  const credentials: Record<string, string> = {};
  for (const field of REQUIRED_CREDENTIALS[provider]) {
    const value = (raw[field] ?? '').trim();
    if (!value) {
      throw validationError(`${field} is required.`);
    }
    if (value.length > MAX_VALUE_LENGTH) {
      throw validationError(`${field} is too long.`);
    }
    credentials[field] = value;
  }

  switch (provider) {
    case STORAGE_PROVIDERS.S3:
      assertPattern(credentials.accessKeyId, PATTERNS.accessKeyId, 'accessKeyId is not valid.');
      break;
    case STORAGE_PROVIDERS.AZURE_BLOB:
      assertPattern(credentials.accountKey, PATTERNS.accountKey, 'accountKey is not valid base64.');
      break;
    case STORAGE_PROVIDERS.GOOGLE_DRIVE:
      credentials.serviceAccountJson = canonicalServiceAccount(credentials.serviceAccountJson ?? '');
      break;
  }
  return credentials;
}

/** Keeps only the fields the Drive client needs, so the sealed blob holds no extra data. */
function canonicalServiceAccount(raw: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw validationError('serviceAccountJson must be the service account key JSON.');
  }
  const record = parsed as Record<string, unknown>;
  if (
    !record ||
    typeof record !== 'object' ||
    typeof record.client_email !== 'string' ||
    typeof record.private_key !== 'string' ||
    !record.client_email.includes('@')
  ) {
    throw validationError('serviceAccountJson must include client_email and private_key.');
  }
  return JSON.stringify({ client_email: record.client_email, private_key: record.private_key });
}

function validateEndpoint(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw validationError('endpoint must be a valid URL.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw validationError('endpoint must use http or https.');
  }
  if (url.username || url.password) {
    throw validationError('endpoint must not contain credentials.');
  }
  return url.origin;
}

function normalizePrefix(value: string) {
  const trimmed = value.replace(/^\/+|\/+$/g, '');
  if (!trimmed) {
    return '';
  }
  if (!/^[A-Za-z0-9._/-]+$/.test(trimmed) || trimmed.split('/').some((part) => part === '..' || part === '.')) {
    throw validationError('prefix may contain letters, digits, dots, hyphens, underscores, and slashes only.');
  }
  return trimmed;
}

function assertPattern(value: string | undefined, pattern: RegExp, message: string) {
  if (!value || !pattern.test(value)) {
    throw validationError(message);
  }
}

/**
 * Identity of the storage location. Changing it while files exist would strand
 * those files, so the service refuses such changes once files are stored.
 */
export function locationFingerprint(provider: StorageProviderKey, settings: Record<string, string>) {
  return JSON.stringify([provider, ...SETTING_FIELDS[provider].map((field) => settings[field] ?? '')]);
}

/** Removes secret values from a provider error before it is stored or returned. */
export function redactMessage(message: string, secrets: string[]) {
  let safe = message;
  for (const secret of secrets) {
    if (secret.length >= 4) {
      safe = safe.split(secret).join('[redacted]');
    }
  }
  return safe.length > 300 ? `${safe.slice(0, 300)}...` : safe;
}

export function secretValues(credentials: Record<string, string>) {
  return Object.values(credentials).filter((value) => value.length > 0);
}
