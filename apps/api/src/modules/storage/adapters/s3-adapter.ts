import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import type { ObjectStorageAdapter } from '../object-storage.js';

export interface S3ObjectStorageOptions {
  bucket: string;
  region: string;
  /** Optional S3-compatible endpoint (MinIO, Cloudflare R2, etc.). Enables path-style addressing. */
  endpoint?: string;
  prefix?: string;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

/** The subset of the SDK client this adapter uses. Injected in tests. */
export interface S3Transport {
  send(command: unknown): Promise<unknown>;
}

export class S3ObjectStorage implements ObjectStorageAdapter {
  private readonly client: S3Transport;

  constructor(
    private readonly options: S3ObjectStorageOptions,
    client?: S3Transport,
  ) {
    this.client =
      client ??
      (new S3Client({
        region: options.region,
        endpoint: options.endpoint,
        forcePathStyle: Boolean(options.endpoint),
        credentials: {
          accessKeyId: options.accessKeyId,
          secretAccessKey: options.secretAccessKey,
          sessionToken: options.sessionToken,
        },
      }) as unknown as S3Transport);
  }

  async put(key: string, body: Buffer, contentType: string) {
    const objectKey = this.fullKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.options.bucket,
        Key: objectKey,
        Body: body,
        ContentType: contentType,
      }),
    );
    return objectKey;
  }

  async open(reference: string) {
    const response = (await this.client.send(
      new GetObjectCommand({ Bucket: this.options.bucket, Key: reference }),
    )) as { Body?: unknown };
    if (!(response.Body instanceof Readable)) {
      throw new Error('S3 returned no readable body for the object.');
    }
    return response.Body;
  }

  async remove(reference: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.options.bucket, Key: reference }));
  }

  private fullKey(key: string) {
    const prefix = this.options.prefix?.replace(/\/+$/, '');
    return prefix ? `${prefix}/${key}` : key;
  }
}
