import { BlobServiceClient, StorageSharedKeyCredential } from '@azure/storage-blob';
import { Readable } from 'node:stream';
import type { ObjectStorageAdapter } from '../object-storage.js';

export interface AzureBlobObjectStorageOptions {
  accountName: string;
  containerName: string;
  prefix?: string;
  accountKey: string;
}

/** The subset of the container client this adapter uses. Injected in tests. */
export interface AzureContainerTransport {
  getBlockBlobClient(name: string): {
    uploadData(body: Buffer, options?: { blobHTTPHeaders?: { blobContentType?: string } }): Promise<unknown>;
    download(): Promise<{ readableStreamBody?: unknown }>;
    deleteIfExists(): Promise<unknown>;
  };
}

export class AzureBlobObjectStorage implements ObjectStorageAdapter {
  private readonly container: AzureContainerTransport;

  constructor(
    private readonly options: AzureBlobObjectStorageOptions,
    container?: AzureContainerTransport,
  ) {
    this.container =
      container ??
      (new BlobServiceClient(
        `https://${options.accountName}.blob.core.windows.net`,
        new StorageSharedKeyCredential(options.accountName, options.accountKey),
      ).getContainerClient(options.containerName) as unknown as AzureContainerTransport);
  }

  async put(key: string, body: Buffer, contentType: string) {
    const blobName = this.fullName(key);
    await this.container
      .getBlockBlobClient(blobName)
      .uploadData(body, { blobHTTPHeaders: { blobContentType: contentType } });
    return blobName;
  }

  async open(reference: string) {
    const response = await this.container.getBlockBlobClient(reference).download();
    if (!response.readableStreamBody) {
      throw new Error('Azure Blob returned no readable body for the object.');
    }
    const stream = response.readableStreamBody;
    return stream instanceof Readable ? stream : Readable.from(stream as AsyncIterable<Buffer>);
  }

  async remove(reference: string) {
    await this.container.getBlockBlobClient(reference).deleteIfExists();
  }

  private fullName(key: string) {
    const prefix = this.options.prefix?.replace(/\/+$/, '');
    return prefix ? `${prefix}/${key}` : key;
  }
}
