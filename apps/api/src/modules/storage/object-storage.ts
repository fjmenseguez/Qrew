import type { Readable } from 'node:stream';
import type { StorageProviderKey } from '@qrew/types';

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
