import type { Readable } from 'node:stream';
import { STORAGE_PROVIDERS, type StorageProviderKey } from '@qrew/types';
import { AzureBlobObjectStorage } from './adapters/azure-blob-adapter.js';
import { GoogleDriveObjectStorage } from './adapters/google-drive-adapter.js';
import { S3ObjectStorage } from './adapters/s3-adapter.js';

/**
 * Provider-neutral object storage. `put` returns a provider reference (the full
 * S3 key, blob name, or Drive file id) that must be stored and used for later
 * reads and deletes. Callers never build provider-specific paths themselves.
 */
export interface ObjectStorageAdapter {
  put(key: string, body: Buffer, contentType: string): Promise<string>;
  open(reference: string): Promise<Readable>;
  remove(reference: string): Promise<void>;
}

export type ObjectStorageFactory = (
  provider: StorageProviderKey,
  settings: Record<string, string>,
  credentials: Record<string, string>,
) => ObjectStorageAdapter;

/**
 * Tenant-namespaced object key: `org/<organizationId>/<parts...>`. Every stored
 * object goes through this helper so tenant isolation does not depend on callers.
 */
export function tenantObjectKey(organizationId: string, ...parts: string[]) {
  const safeParts = parts.map((part) => {
    if (!part || part.includes('/') || part.includes('\\') || part === '.' || part === '..') {
      throw new Error('Object key parts must be single, non-empty path segments.');
    }
    return part;
  });
  return ['org', organizationId, ...safeParts].join('/');
}

export const createObjectStorageAdapter: ObjectStorageFactory = (provider, settings, credentials) => {
  switch (provider) {
    case STORAGE_PROVIDERS.S3:
      return new S3ObjectStorage({
        bucket: settings.bucket ?? '',
        region: settings.region ?? '',
        endpoint: settings.endpoint,
        prefix: settings.prefix,
        accessKeyId: credentials.accessKeyId ?? '',
        secretAccessKey: credentials.secretAccessKey ?? '',
        sessionToken: credentials.sessionToken,
      });
    case STORAGE_PROVIDERS.AZURE_BLOB:
      return new AzureBlobObjectStorage({
        accountName: settings.accountName ?? '',
        containerName: settings.containerName ?? '',
        prefix: settings.prefix,
        accountKey: credentials.accountKey ?? '',
      });
    case STORAGE_PROVIDERS.GOOGLE_DRIVE: {
      const account = JSON.parse(credentials.serviceAccountJson ?? '{}') as {
        client_email?: string;
        private_key?: string;
      };
      return new GoogleDriveObjectStorage({
        folderId: settings.folderId ?? '',
        clientEmail: account.client_email ?? '',
        privateKey: account.private_key ?? '',
      });
    }
  }
};
