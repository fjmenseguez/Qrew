import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import type { StorageConfigInput, StorageConfigRecord, StorageProviderKey, StorageTestResult } from '@qrew/types';
import { AppException, conflict, notFound } from '../../common/app.exception.js';
import { newId } from '../../common/ids.js';
import { PrismaService } from '../../infrastructure/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { SecretBox } from './secret-box.js';
import { tenantObjectKey, type ObjectStorageAdapter, type ObjectStorageFactory } from './object-storage.js';
import {
  locationFingerprint,
  redactMessage,
  secretValues,
  validateStorageInput,
} from './storage-settings.js';

export const OBJECT_STORAGE_FACTORY = 'OBJECT_STORAGE_FACTORY';

const CONNECTION_TEST_BODY = 'qrew storage connection test';

interface ResolvedStorage {
  provider: StorageProviderKey;
  adapter: ObjectStorageAdapter;
}

type StoredConfig = {
  id: string;
  provider: StorageProviderKey;
  settings: unknown;
  encryptedSecrets: string;
  lastTestedAt: Date | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
  updatedAt: Date;
};

/**
 * Per-organization file storage: configuration (credentials sealed at rest),
 * connection tests, and resolution of the adapter used for resume files.
 */
@Injectable()
export class StorageService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(SecretBox) private readonly secrets: SecretBox,
    @Optional() @Inject(OBJECT_STORAGE_FACTORY) private readonly adapterFor?: ObjectStorageFactory,
  ) {}

  private async storageAdapter(
    provider: StorageConfigRecord['provider'],
    settings: Record<string, string>,
    credentials: Record<string, string>,
  ): Promise<ObjectStorageAdapter> {
    if (this.adapterFor) {
      return this.adapterFor(provider, settings, credentials);
    }
    const { createObjectStorageAdapter } = await import('./object-storage-factory.js');
    return createObjectStorageAdapter(provider, settings, credentials);
  }

  async getConfig(organizationId: string): Promise<StorageConfigRecord | null> {
    const row = await this.prisma.organizationStorageConfig.findUnique({ where: { organizationId } });
    return row ? this.toRecord(row) : null;
  }

  async saveConfig(organizationId: string, actorUserId: string, input: StorageConfigInput): Promise<StorageConfigRecord> {
    const existing = await this.prisma.organizationStorageConfig.findUnique({ where: { organizationId } });
    const validated = validateStorageInput(
      input,
      existing ? { provider: existing.provider, settings: this.settingsOf(existing.settings) } : null,
    );

    const locationChanged =
      existing !== null &&
      locationFingerprint(existing.provider, this.settingsOf(existing.settings)) !==
        locationFingerprint(validated.provider, validated.settings);
    if (existing && (existing.provider !== validated.provider || locationChanged)) {
      await this.assertNoStoredFiles(organizationId, 'The storage provider or location cannot change while files are stored. Remove files first or keep the current location.');
    }

    // Sealed credentials are only replaced when new ones are supplied.
    const encryptedSecrets = validated.credentials
      ? this.secrets.seal(JSON.stringify(validated.credentials))
      : existing?.encryptedSecrets;
    if (!encryptedSecrets) {
      throw conflict('Credentials are required to save this storage configuration.');
    }

    const saved = await this.prisma.organizationStorageConfig.upsert({
      where: { organizationId },
      create: {
        id: newId(),
        organizationId,
        provider: validated.provider,
        settings: validated.settings,
        encryptedSecrets,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      },
      update: {
        provider: validated.provider,
        settings: validated.settings,
        encryptedSecrets,
        // Any change invalidates the previous connection test result.
        lastTestedAt: null,
        lastTestOk: null,
        lastTestError: null,
        updatedBy: actorUserId,
      },
    });

    await this.audit.record({
      organizationId,
      actorUserId,
      action: existing ? 'StorageConfigUpdated' : 'StorageConfigCreated',
      resourceType: 'storage_config',
      resourceId: saved.id,
      metadata: { provider: saved.provider, credentialsRotated: Boolean(validated.credentials) },
    });
    return this.toRecord(saved);
  }

  async removeConfig(organizationId: string, actorUserId: string): Promise<void> {
    const existing = await this.prisma.organizationStorageConfig.findUnique({ where: { organizationId } });
    if (!existing) {
      throw notFound('No file storage is configured.');
    }
    await this.assertNoStoredFiles(organizationId, 'File storage cannot be removed while files are stored in it.');
    await this.prisma.organizationStorageConfig.delete({ where: { organizationId } });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'StorageConfigRemoved',
      resourceType: 'storage_config',
      resourceId: existing.id,
      metadata: { provider: existing.provider },
    });
  }

  /**
   * Round-trips a small object (write, read, delete) and records the outcome.
   * Provider errors are returned as a failed result, with secrets redacted.
   */
  async testConfig(organizationId: string, actorUserId: string): Promise<StorageTestResult> {
    const config = await this.prisma.organizationStorageConfig.findUnique({ where: { organizationId } });
    if (!config) {
      throw notFound('No file storage is configured.');
    }
    const credentials = this.openCredentials(config.encryptedSecrets);
    const testedAt = new Date();
    let result: StorageTestResult;
    try {
      const adapter = await this.storageAdapter(config.provider, this.settingsOf(config.settings), credentials);
      const key = tenantObjectKey(organizationId, 'connection-tests', `${newId()}.txt`);
      const reference = await adapter.put(key, Buffer.from(CONNECTION_TEST_BODY), 'text/plain');
      const stream = await adapter.open(reference);
      const readBack = await readAll(stream);
      await adapter.remove(reference);
      if (readBack !== CONNECTION_TEST_BODY) {
        throw new Error('The object read back did not match what was written.');
      }
      result = { ok: true, testedAt: testedAt.toISOString(), message: 'Connection succeeded. Test object written, read, and deleted.' };
    } catch (error) {
      const message = redactMessage(
        error instanceof Error ? error.message : 'Unknown storage error.',
        secretValues(credentials),
      );
      result = { ok: false, testedAt: testedAt.toISOString(), message };
    }

    await this.prisma.organizationStorageConfig.update({
      where: { organizationId },
      data: {
        lastTestedAt: testedAt,
        lastTestOk: result.ok,
        lastTestError: result.ok ? null : result.message,
        updatedBy: actorUserId,
      },
    });
    await this.audit.record({
      organizationId,
      actorUserId,
      action: 'StorageConfigTested',
      resourceType: 'storage_config',
      resourceId: config.id,
      metadata: { provider: config.provider, ok: result.ok },
    });
    return result;
  }

  /** Adapter for the organization's current storage. Used for new uploads. */
  async resolveActive(organizationId: string): Promise<ResolvedStorage> {
    const config = await this.prisma.organizationStorageConfig.findUnique({ where: { organizationId } });
    if (!config) {
      throw new AppException(
        'STORAGE_NOT_CONFIGURED',
        'File storage is not configured. Set it up in Settings.',
        HttpStatus.CONFLICT,
      );
    }
    return {
      provider: config.provider,
      adapter: await this.storageAdapter(
        config.provider,
        this.settingsOf(config.settings),
        this.openCredentials(config.encryptedSecrets),
      ),
    };
  }

  /**
   * Adapter for a file that was stored under `provider`. Fails closed if the
   * organization's current storage is a different provider.
   */
  async resolveForProvider(organizationId: string, provider: StorageProviderKey): Promise<ObjectStorageAdapter> {
    const resolved = await this.resolveActive(organizationId);
    if (resolved.provider !== provider) {
      throw new AppException(
        'STORAGE_MISMATCH',
        'This file is stored in a provider that is no longer configured for the organization.',
        HttpStatus.CONFLICT,
      );
    }
    return resolved.adapter;
  }

  private async assertNoStoredFiles(organizationId: string, message: string) {
    const count = await this.prisma.candidateResume.count({
      where: { storageKey: { not: null }, candidate: { organizationId } },
    });
    if (count > 0) {
      throw new AppException('STORAGE_IN_USE', message, HttpStatus.CONFLICT);
    }
  }

  private openCredentials(sealed: string): Record<string, string> {
    return JSON.parse(this.secrets.open(sealed)) as Record<string, string>;
  }

  private settingsOf(value: unknown): Record<string, string> {
    return value && typeof value === 'object' ? (value as Record<string, string>) : {};
  }

  private toRecord(row: StoredConfig): StorageConfigRecord {
    return {
      provider: row.provider,
      settings: this.settingsOf(row.settings),
      hasCredentials: true,
      lastTestedAt: row.lastTestedAt?.toISOString() ?? null,
      lastTestOk: row.lastTestOk,
      lastTestError: row.lastTestError,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

async function readAll(stream: NodeJS.ReadableStream) {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
  }
  return Buffer.concat(chunks).toString('utf8');
}
