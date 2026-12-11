import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { tenantObjectKey } from '../object-storage.js';
import { AzureBlobObjectStorage, type AzureContainerTransport } from './azure-blob-adapter.js';
import { GoogleDriveObjectStorage, type DriveFilesTransport } from './google-drive-adapter.js';
import { S3ObjectStorage, type S3Transport } from './s3-adapter.js';

const ORG = '0195f3a2-7c1e-7b8a-9d2f-1a2b3c4d5e6f';

describe('tenantObjectKey', () => {
  it('namespaces every key under the organization', () => {
    expect(tenantObjectKey(ORG, 'candidates', 'c1', 'resume.pdf')).toBe(`org/${ORG}/candidates/c1/resume.pdf`);
  });

  it('rejects traversal and separators in key parts', () => {
    expect(() => tenantObjectKey(ORG, '..', 'x')).toThrow();
    expect(() => tenantObjectKey(ORG, 'a/b')).toThrow();
    expect(() => tenantObjectKey(ORG, '')).toThrow();
  });
});

describe('S3ObjectStorage', () => {
  it('writes under the configured prefix and reads and deletes by the returned reference', async () => {
    const sent: Array<{ name: string; input: Record<string, unknown> }> = [];
    const transport: S3Transport = {
      async send(command) {
        const cmd = command as { constructor: { name: string }; input: Record<string, unknown> };
        sent.push({ name: cmd.constructor.name, input: cmd.input });
        if (cmd.constructor.name === 'GetObjectCommand') {
          return { Body: Readable.from([Buffer.from('pdf-bytes')]) };
        }
        return {};
      },
    };
    const storage = new S3ObjectStorage(
      { bucket: 'qrew-resumes', region: 'us-east-1', prefix: 'tenant-files/', accessKeyId: 'a', secretAccessKey: 'b' },
      transport,
    );

    const reference = await storage.put(tenantObjectKey(ORG, 'resume.pdf'), Buffer.from('pdf-bytes'), 'application/pdf');
    expect(reference).toBe(`tenant-files/org/${ORG}/resume.pdf`);
    expect(sent[0]).toMatchObject({
      name: 'PutObjectCommand',
      input: { Bucket: 'qrew-resumes', Key: reference, ContentType: 'application/pdf' },
    });

    const stream = await storage.open(reference);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.from(chunk as Buffer));
    }
    expect(Buffer.concat(chunks).toString()).toBe('pdf-bytes');
    expect(sent[1]).toMatchObject({ name: 'GetObjectCommand', input: { Key: reference } });

    await storage.remove(reference);
    expect(sent[2]).toMatchObject({ name: 'DeleteObjectCommand', input: { Key: reference } });
  });
});

describe('AzureBlobObjectStorage', () => {
  it('uploads with the content type and returns the blob name as reference', async () => {
    const calls: string[] = [];
    const container: AzureContainerTransport = {
      getBlockBlobClient(name) {
        calls.push(`client:${name}`);
        return {
          async uploadData(_body, options) {
            calls.push(`upload:${options?.blobHTTPHeaders?.blobContentType}`);
          },
          async download() {
            return { readableStreamBody: Readable.from([Buffer.from('docx-bytes')]) };
          },
          async deleteIfExists() {
            calls.push('delete');
          },
        };
      },
    };
    const storage = new AzureBlobObjectStorage(
      { accountName: 'qrewstore', containerName: 'resumes', prefix: 'qrew', accountKey: 'AAAA' },
      container,
    );

    const reference = await storage.put(tenantObjectKey(ORG, 'resume.docx'), Buffer.from('docx-bytes'), 'application/msword');
    expect(reference).toBe(`qrew/org/${ORG}/resume.docx`);
    expect(calls).toContain(`client:${reference}`);
    expect(calls).toContain('upload:application/msword');

    const stream = await storage.open(reference);
    let text = '';
    for await (const chunk of stream) {
      text += Buffer.from(chunk as Buffer).toString();
    }
    expect(text).toBe('docx-bytes');

    await storage.remove(reference);
    expect(calls).toContain('delete');
  });
});

describe('GoogleDriveObjectStorage', () => {
  it('creates the file in the configured folder and uses the Drive file id as reference', async () => {
    const created: unknown[] = [];
    const files: DriveFilesTransport = {
      async create(request) {
        created.push(request);
        return { data: { id: 'drive-file-123' } };
      },
      async get() {
        return { data: Readable.from([Buffer.from('drive-bytes')]) };
      },
      async delete() {
        return {};
      },
    };
    const storage = new GoogleDriveObjectStorage(
      { folderId: '1AbCdEfGhIjKlMnOp', clientEmail: 'qrew@example.iam', privateKey: 'key' },
      files,
    );

    const reference = await storage.put(tenantObjectKey(ORG, 'resume.pdf'), Buffer.from('drive-bytes'), 'application/pdf');
    expect(reference).toBe('drive-file-123');
    expect(created[0]).toMatchObject({
      requestBody: { name: `org/${ORG}/resume.pdf`, parents: ['1AbCdEfGhIjKlMnOp'] },
      media: { mimeType: 'application/pdf' },
      supportsAllDrives: true,
    });
  });

  it('fails when Drive returns no file id', async () => {
    const files: DriveFilesTransport = {
      async create() {
        return { data: {} };
      },
      async get() {
        return { data: null };
      },
      async delete() {
        return {};
      },
    };
    const storage = new GoogleDriveObjectStorage({ folderId: 'x'.repeat(12), clientEmail: 'a@b', privateKey: 'k' }, files);
    await expect(storage.put('k', Buffer.from('x'), 'application/pdf')).rejects.toThrow(/did not return a file id/);
  });
});
