import { google } from 'googleapis';
import { Readable } from 'node:stream';
import type { ObjectStorageAdapter } from '../object-storage.js';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

export interface GoogleDriveObjectStorageOptions {
  /** Drive folder shared with the service account (Editor access). */
  folderId: string;
  clientEmail: string;
  privateKey: string;
}

/** The subset of `drive.files` this adapter uses. Injected in tests. */
export interface DriveFilesTransport {
  create(request: unknown): Promise<{ data: { id?: string | null } }>;
  get(request: unknown, options: { responseType: 'stream' }): Promise<{ data: unknown }>;
  delete(request: unknown): Promise<unknown>;
}

/**
 * Google Drive stores each object as a file inside the configured folder. The
 * reference returned by `put` is the Drive file id, which is what gets stored
 * on the resume record. Drive has no signed URLs, so reads are proxied.
 */
export class GoogleDriveObjectStorage implements ObjectStorageAdapter {
  private readonly files: DriveFilesTransport;

  constructor(
    private readonly options: GoogleDriveObjectStorageOptions,
    files?: DriveFilesTransport,
  ) {
    this.files =
      files ??
      (google.drive({
        version: 'v3',
        auth: new google.auth.GoogleAuth({
          credentials: { client_email: options.clientEmail, private_key: options.privateKey },
          scopes: [DRIVE_SCOPE],
        }),
      }).files as unknown as DriveFilesTransport);
  }

  async put(key: string, body: Buffer, contentType: string) {
    const response = await this.files.create({
      requestBody: { name: key, parents: [this.options.folderId] },
      media: { mimeType: contentType, body: Readable.from([body]) },
      fields: 'id',
      supportsAllDrives: true,
    });
    const id = response.data.id;
    if (!id) {
      throw new Error('Google Drive did not return a file id.');
    }
    return id;
  }

  async open(reference: string) {
    const response = await this.files.get(
      { fileId: reference, alt: 'media', supportsAllDrives: true },
      { responseType: 'stream' },
    );
    if (!(response.data instanceof Readable)) {
      throw new Error('Google Drive returned no readable body for the file.');
    }
    return response.data;
  }

  async remove(reference: string) {
    await this.files.delete({ fileId: reference, supportsAllDrives: true });
  }
}
