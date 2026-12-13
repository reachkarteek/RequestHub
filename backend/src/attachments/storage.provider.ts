import type { Readable } from 'node:stream';

/**
 * Storage abstraction so attachments are not coupled to the host filesystem (Principle VI).
 * LocalVolumeStorage is used locally; an Azure Blob adapter can replace it for AKS.
 */
export abstract class StorageProvider {
  abstract put(key: string, data: Buffer): Promise<void>;
  abstract get(key: string): Promise<Readable>;
  abstract delete(key: string): Promise<void>;
}
