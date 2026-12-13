import { createReadStream } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import { Injectable } from '@nestjs/common';
import { AppConfig } from '../common/config/app-config';
import { StorageProvider } from './storage.provider';

/** Writes attachments under ATTACHMENTS_DIR (a named Docker volume locally). */
@Injectable()
export class LocalVolumeStorage extends StorageProvider {
  private readonly root: string;

  constructor(config: AppConfig) {
    super();
    this.root = resolve(config.get('ATTACHMENTS_DIR'));
  }

  private path(key: string): string {
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root + sep)) throw new Error('Invalid storage key');
    return p;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, data, { flag: 'wx' });
  }

  async get(key: string): Promise<Readable> {
    return createReadStream(this.path(key));
  }

  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}
