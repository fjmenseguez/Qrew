import { describe, expect, it } from 'vitest';
import { STORAGE_PROVIDERS } from '@qrew/types';
import { locationFingerprint, redactMessage, validateStorageInput } from './storage-settings.js';

const S3_SETTINGS = { bucket: 'qrew-resumes', region: 'us-east-1' };
const S3_CREDENTIALS = { accessKeyId: 'AKIAEXAMPLE12345', secretAccessKey: 'super-secret-value' };
const DRIVE_JSON = JSON.stringify({
  type: 'service_account',
  client_email: 'qrew@project.iam.gserviceaccount.com',
  private_key: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n',
  project_id: 'extra-field-to-drop',
});

function messageOf(fn: () => unknown) {
  try {
    fn();
  } catch (error) {
    return (error as { getResponse?: () => { error: { message: string } } }).getResponse?.().error.message;
  }
  return null;
}

describe('validateStorageInput', () => {
  it('requires credentials on first setup and returns canonical settings', () => {
    expect(() =>
      validateStorageInput({ provider: STORAGE_PROVIDERS.S3, settings: S3_SETTINGS }, null),
    ).toThrow();

    const result = validateStorageInput(
      { provider: STORAGE_PROVIDERS.S3, settings: { ...S3_SETTINGS, unknownField: 'ignored' }, credentials: S3_CREDENTIALS },
      null,
    );
    expect(result.settings).toEqual(S3_SETTINGS);
    expect(result.credentials).toEqual(S3_CREDENTIALS);
  });

  it('keeps stored credentials when the same provider is saved without secrets', () => {
    const result = validateStorageInput(
      { provider: STORAGE_PROVIDERS.S3, settings: { ...S3_SETTINGS, bucket: 'qrew-other' } },
      { provider: STORAGE_PROVIDERS.S3, settings: S3_SETTINGS },
    );
    expect(result.credentials).toBeNull();
    expect(result.settings.bucket).toBe('qrew-other');
  });

  it('requires credentials when the provider changes', () => {
    expect(() =>
      validateStorageInput(
        { provider: STORAGE_PROVIDERS.AZURE_BLOB, settings: { accountName: 'qrewstore', containerName: 'resumes' } },
        { provider: STORAGE_PROVIDERS.S3, settings: S3_SETTINGS },
      ),
    ).toThrow();
  });

  it('rejects unknown providers and invalid names', () => {
    expect(messageOf(() => validateStorageInput({ provider: 'FTP' as never, settings: {} }, null))).toBe(
      'provider must be S3, AZURE_BLOB, or GOOGLE_DRIVE.',
    );
    expect(
      messageOf(() =>
        validateStorageInput({ provider: STORAGE_PROVIDERS.S3, settings: { ...S3_SETTINGS, bucket: 'Bad_Bucket' }, credentials: S3_CREDENTIALS }, null),
      ),
    ).toBe('bucket must be a valid S3 bucket name.');
  });

  it('rejects endpoints that embed credentials or use other schemes', () => {
    const withUser = { ...S3_SETTINGS, endpoint: 'https://user:pass@minio.example.test' };
    expect(
      messageOf(() => validateStorageInput({ provider: STORAGE_PROVIDERS.S3, settings: withUser, credentials: S3_CREDENTIALS }, null)),
    ).toBe('endpoint must not contain credentials.');
    expect(
      messageOf(() =>
        validateStorageInput({ provider: STORAGE_PROVIDERS.S3, settings: { ...S3_SETTINGS, endpoint: 'ftp://x.test' }, credentials: S3_CREDENTIALS }, null),
      ),
    ).toBe('endpoint must use http or https.');
  });

  it('rejects path traversal in prefixes', () => {
    expect(
      messageOf(() =>
        validateStorageInput({ provider: STORAGE_PROVIDERS.S3, settings: { ...S3_SETTINGS, prefix: 'a/../b' }, credentials: S3_CREDENTIALS }, null),
      ),
    ).toMatch(/prefix may contain/);
  });

  it('keeps only the service account fields the Drive client needs', () => {
    const result = validateStorageInput(
      { provider: STORAGE_PROVIDERS.GOOGLE_DRIVE, settings: { folderId: '1AbCdEfGhIjKlMnOp' }, credentials: { serviceAccountJson: DRIVE_JSON } },
      null,
    );
    expect(JSON.parse(result.credentials?.serviceAccountJson ?? '{}')).toEqual({
      client_email: 'qrew@project.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n',
    });
  });

  it('rejects malformed Drive credentials', () => {
    expect(
      messageOf(() =>
        validateStorageInput(
          { provider: STORAGE_PROVIDERS.GOOGLE_DRIVE, settings: { folderId: '1AbCdEfGhIjKlMnOp' }, credentials: { serviceAccountJson: '{not json' } },
          null,
        ),
      ),
    ).toBe('serviceAccountJson must be the service account key JSON.');
  });
});

describe('locationFingerprint', () => {
  it('ignores credentials and changes only when the location changes', () => {
    const base = locationFingerprint(STORAGE_PROVIDERS.S3, { ...S3_SETTINGS, prefix: 'resumes' });
    expect(locationFingerprint(STORAGE_PROVIDERS.S3, { ...S3_SETTINGS, prefix: 'resumes' })).toBe(base);
    expect(locationFingerprint(STORAGE_PROVIDERS.S3, { ...S3_SETTINGS, bucket: 'other' })).not.toBe(base);
    expect(locationFingerprint(STORAGE_PROVIDERS.S3, { ...S3_SETTINGS, prefix: 'other' })).not.toBe(base);
  });
});

describe('redactMessage', () => {
  it('removes secret values from provider errors', () => {
    const message = redactMessage('SignatureDoesNotMatch for key super-secret-value', ['super-secret-value']);
    expect(message).toBe('SignatureDoesNotMatch for key [redacted]');
  });

  it('bounds message length', () => {
    expect(redactMessage('x'.repeat(500), []).length).toBe(303);
  });
});
