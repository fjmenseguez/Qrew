import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyEnvFiles } from '@qrew/config';
import { MODULE_KEYS, STORAGE_PROVIDERS } from '@qrew/types';
import argon2 from 'argon2';
import { newId } from '../../common/ids.js';
import { PrismaClient } from '../../infrastructure/prisma-client.js';
import { AuditService } from '../audit/audit.service.js';
import { RecruitingService } from '../recruiting/recruiting.service.js';
import { ResumeFileService } from '../recruiting/resume-file.service.js';
import { provisionOrganization } from '../tenancy/provision-organization.js';
import type { ObjectStorageFactory } from './object-storage.js';
import { SecretBox } from './secret-box.js';
import { StorageService } from './storage.service.js';

applyEnvFiles();
const prisma = new PrismaClient();
const KEY = randomBytes(32).toString('base64');

async function databaseAvailable() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

const PDF_BYTES = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from('maya chen resume body')]);
const S3_ACME = { bucket: 'acme-resumes', region: 'us-east-1' };
const S3_ACME_CREDENTIALS = { accessKeyId: 'AKIAACMEEXAMPLE1', secretAccessKey: 'acme-secret-value-XYZ' };

function errorBody(error: unknown) {
  return (error as { getResponse?: () => { error: { code: string; message: string } } }).getResponse?.().error;
}

async function captureError(fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (error) {
    return errorBody(error);
  }
  return null;
}

describe.skipIf(!(await databaseAvailable()))('file storage tenant isolation', () => {
  // Shared in-memory object store. Keys are checked for tenant namespacing below.
  const objects = new Map<string, Buffer>();
  const memory: ObjectStorageFactory = () => ({
    async put(key, body) {
      objects.set(key, body);
      return key;
    },
    async open(reference) {
      const body = objects.get(reference);
      if (!body) {
        throw new Error('object not found');
      }
      return Readable.from([body]);
    },
    async remove(reference) {
      objects.delete(reference);
    },
  });

  let acmeId = '';
  let northstarId = '';
  let aliceId = '';
  let bobId = '';
  let acmeCandidateId = '';
  let northstarCandidateId = '';
  let acmeResumeId = '';
  let storage: StorageService;
  let resumes: ResumeFileService;
  let recruiting: RecruitingService;

  beforeAll(async () => {
    const audit = new AuditService(prisma as never);
    const box = new SecretBox(() => KEY);
    storage = new StorageService(prisma as never, audit, box, memory);
    resumes = new ResumeFileService(prisma as never, storage, audit);
    recruiting = new RecruitingService(prisma as never, audit);

    const passwordHash = await argon2.hash('QrewAdmin123!');
    const alice = await prisma.user.create({
      data: { id: newId(), email: `alice-storage-${Date.now()}@acme.test`, name: 'Alice', passwordHash, status: 'ACTIVE', emailVerifiedAt: new Date() },
    });
    const bob = await prisma.user.create({
      data: { id: newId(), email: `bob-storage-${Date.now()}@northstar.test`, name: 'Bob', passwordHash, status: 'ACTIVE', emailVerifiedAt: new Date() },
    });
    aliceId = alice.id;
    bobId = bob.id;
    acmeId = await provisionOrganization(prisma, {
      name: 'Acme Storage',
      slug: `acme-storage-${Date.now()}`,
      createdBy: alice.id,
      enabledModules: [MODULE_KEYS.RECRUITING],
    });
    northstarId = await provisionOrganization(prisma, {
      name: 'Northstar Storage',
      slug: `northstar-storage-${Date.now()}`,
      createdBy: bob.id,
      enabledModules: [MODULE_KEYS.RECRUITING],
    });
    acmeCandidateId = (await recruiting.createCandidate(acmeId, aliceId, {
      firstName: 'Maya',
      lastName: 'Chen',
      email: `maya-${Date.now()}@example.test`,
    })).id;
    northstarCandidateId = (await recruiting.createCandidate(northstarId, bobId, {
      firstName: 'Omar',
      lastName: 'Diaz',
      email: `omar-${Date.now()}@example.test`,
    })).id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('stores configuration per organization and never returns credentials', async () => {
    const record = await storage.saveConfig(acmeId, aliceId, {
      provider: STORAGE_PROVIDERS.S3,
      settings: S3_ACME,
      credentials: S3_ACME_CREDENTIALS,
    });

    expect(record).toMatchObject({ provider: 'S3', hasCredentials: true, settings: S3_ACME });
    expect(JSON.stringify(record)).not.toContain('acme-secret-value-XYZ');

    const sealed = await prisma.organizationStorageConfig.findUnique({ where: { organizationId: acmeId } });
    expect(sealed?.encryptedSecrets).not.toContain('acme-secret-value-XYZ');

    // Northstar sees its own (empty) configuration, never Acme's.
    expect(await storage.getConfig(northstarId)).toBeNull();
  });

  it('stores an uploaded resume under the organization namespace and returns it to that organization only', async () => {
    const uploaded = await resumes.upload(acmeId, aliceId, acmeCandidateId, { originalName: 'Maya CV.pdf', buffer: PDF_BYTES }, { isPrimary: false });
    acmeResumeId = uploaded.id;

    const keys = [...objects.keys()];
    expect(keys.length).toBe(1);
    expect(keys[0]).toMatch(new RegExp(`^org/${acmeId}/candidates/${acmeCandidateId}/resumes/${acmeResumeId}/`));

    const candidate = await recruiting.getCandidate(acmeId, acmeCandidateId);
    expect(candidate.resumes[0]).toMatchObject({ id: acmeResumeId, hasFile: true, sizeBytes: PDF_BYTES.length, isPrimary: true });

    const file = await resumes.download(acmeId, aliceId, acmeCandidateId, acmeResumeId);
    const chunks: Buffer[] = [];
    for await (const chunk of file.stream) {
      chunks.push(Buffer.from(chunk as Buffer));
    }
    expect(Buffer.concat(chunks).equals(PDF_BYTES)).toBe(true);
  });

  it('blocks Northstar from uploading to or downloading Acme resumes even with known ids', async () => {
    // Bob is a valid Northstar user, but the Acme candidate and resume ids are not his organization's.
    expect(await captureError(() => resumes.upload(northstarId, bobId, acmeCandidateId, { originalName: 'x.pdf', buffer: PDF_BYTES }, { isPrimary: false }))).toMatchObject({ code: 'NOT_FOUND' });
    expect(await captureError(() => resumes.download(northstarId, bobId, acmeCandidateId, acmeResumeId))).toMatchObject({ code: 'NOT_FOUND' });
    expect(await captureError(() => resumes.download(northstarId, bobId, northstarCandidateId, acmeResumeId))).toMatchObject({ code: 'NOT_FOUND' });
    expect([...objects.keys()].every((key) => key.startsWith(`org/${acmeId}/`))).toBe(true);
  });

  it('refuses to change provider or location while files are stored', async () => {
    expect(
      await captureError(() =>
        storage.saveConfig(acmeId, aliceId, {
          provider: STORAGE_PROVIDERS.AZURE_BLOB,
          settings: { accountName: 'acmestore', containerName: 'resumes' },
          credentials: { accountKey: 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo=' },
        }),
      ),
    ).toMatchObject({ code: 'STORAGE_IN_USE' });

    expect(await captureError(() => storage.saveConfig(acmeId, aliceId, { provider: STORAGE_PROVIDERS.S3, settings: { ...S3_ACME, bucket: 'other-bucket' } }))).toMatchObject({ code: 'STORAGE_IN_USE' });
    expect(await captureError(() => storage.removeConfig(acmeId, aliceId))).toMatchObject({ code: 'STORAGE_IN_USE' });

    // Credential rotation with the same location is allowed.
    const rotated = await storage.saveConfig(acmeId, aliceId, {
      provider: STORAGE_PROVIDERS.S3,
      settings: S3_ACME,
      credentials: { accessKeyId: 'AKIAACMEROTATED2', secretAccessKey: 'acme-rotated-secret-ABC' },
    });
    expect(rotated.lastTestOk).toBeNull();
  });

  it('requires storage before uploads and rejects non-resume content before touching storage', async () => {
    expect(
      await captureError(() => resumes.upload(northstarId, bobId, northstarCandidateId, { originalName: 'omar.pdf', buffer: PDF_BYTES }, { isPrimary: false })),
    ).toMatchObject({ code: 'STORAGE_NOT_CONFIGURED' });

    await storage.saveConfig(northstarId, bobId, {
      provider: STORAGE_PROVIDERS.S3,
      settings: { bucket: 'northstar-resumes', region: 'eu-west-1' },
      credentials: { accessKeyId: 'AKIANORTHSTAR12', secretAccessKey: 'northstar-secret-value' },
    });

    const before = objects.size;
    expect(
      await captureError(() => resumes.upload(northstarId, bobId, northstarCandidateId, { originalName: 'omar.pdf', buffer: Buffer.from('plain text') }, { isPrimary: false })),
    ).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(objects.size).toBe(before);

    await resumes.upload(northstarId, bobId, northstarCandidateId, { originalName: 'omar.pdf', buffer: PDF_BYTES }, { isPrimary: false });
    expect([...objects.keys()].some((key) => key.startsWith(`org/${northstarId}/`))).toBe(true);
  });

  it('reports a failed connection test without leaking the secret', async () => {
    const delta = await provisionOrganization(prisma, {
      name: 'Delta Storage',
      slug: `delta-storage-${Date.now()}`,
      createdBy: aliceId,
      enabledModules: [MODULE_KEYS.RECRUITING],
    });
    const audit = new AuditService(prisma as never);
    const failing = new StorageService(prisma as never, audit, new SecretBox(() => KEY), () => ({
      async put() {
        throw new Error('AccessDenied: signature mismatch for delta-secret-999');
      },
      async open() {
        throw new Error('unreachable');
      },
      async remove() {
        return undefined;
      },
    }));
    await failing.saveConfig(delta, aliceId, {
      provider: STORAGE_PROVIDERS.S3,
      settings: { bucket: 'delta-resumes', region: 'us-east-1' },
      credentials: { accessKeyId: 'AKIADELTA1234567', secretAccessKey: 'delta-secret-999' },
    });

    const result = await failing.testConfig(delta, aliceId);
    expect(result.ok).toBe(false);
    expect(result.message).toContain('AccessDenied');
    expect(result.message).not.toContain('delta-secret-999');

    const stored = await failing.getConfig(delta);
    expect(stored?.lastTestOk).toBe(false);
    expect(stored?.lastTestError).not.toContain('delta-secret-999');
  });

  it('records audit entries for configuration, uploads, and downloads with the tenant id', async () => {
    const entries = await prisma.auditLog.findMany({
      where: { organizationId: acmeId, action: { in: ['CandidateResumeUploaded', 'CandidateResumeDownloaded', 'StorageConfigCreated', 'StorageConfigUpdated'] } },
    });
    const actions = entries.map((entry) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(['CandidateResumeUploaded', 'CandidateResumeDownloaded', 'StorageConfigCreated', 'StorageConfigUpdated']));
    expect(entries.every((entry) => entry.organizationId === acmeId)).toBe(true);
  });
});
