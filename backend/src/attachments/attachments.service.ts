import { createHash, randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { Injectable } from '@nestjs/common';
import FileType from 'file-type';
import type { Attachment } from '@prisma/client';
import type { Db } from '../common/prisma/prisma.service';
import { PayloadTooLargeError, ValidationError } from '../common/errors/domain-errors';
import { StorageProvider } from './storage.provider';

export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 10_485_760;

/** Allow-list (research R12). Binary types are verified by magic bytes. */
const BINARY_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/gif',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
]);
const TEXT_EXT: Record<string, string> = { '.txt': 'text/plain', '.csv': 'text/csv', '.log': 'text/plain' };

export interface IncomingFile {
  originalname: string;
  buffer: Buffer;
  size: number;
  mimetype?: string;
}

export interface ValidatedFile {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  size: number;
  sha256: string;
}

const safeName = (n: string) =>
  (n.replace(/[\\/:*?"<>|\r\n\t]+/g, '_').trim() || 'file').slice(-255);

@Injectable()
export class AttachmentsService {
  constructor(private readonly storage: StorageProvider) {}

  /** Enforces count, size, and type rules before anything is stored. */
  async validate(files: IncomingFile[] | undefined): Promise<ValidatedFile[]> {
    if (!files?.length) return [];
    if (files.length > MAX_FILES) {
      throw new ValidationError(`At most ${MAX_FILES} files may be attached.`, [
        { field: 'files', message: `maximum ${MAX_FILES} files` },
      ]);
    }
    const out: ValidatedFile[] = [];
    for (const f of files) {
      if (f.size > MAX_FILE_BYTES) throw new PayloadTooLargeError(`${f.originalname} exceeds 10 MB.`);
      const detected = await FileType.fromBuffer(f.buffer);
      let mimeType: string | undefined;
      if (detected && BINARY_MIME.has(detected.mime)) {
        mimeType = detected.mime;
      } else if (!detected) {
        const ext = extname(f.originalname).toLowerCase();
        if (TEXT_EXT[ext] && !f.buffer.includes(0)) mimeType = TEXT_EXT[ext];
      }
      if (!mimeType) {
        throw new ValidationError(`File type not allowed: ${f.originalname}`, [
          { field: 'files', message: 'allowed: pdf, png, jpeg, gif, txt, csv, docx, xlsx, zip' },
        ]);
      }
      out.push({
        fileName: safeName(f.originalname),
        mimeType,
        buffer: f.buffer,
        size: f.size,
        sha256: createHash('sha256').update(f.buffer).digest('hex'),
      });
    }
    return out;
  }

  /** Writes files to storage, then records them inside the caller's transaction. */
  async store(
    db: Db,
    files: ValidatedFile[],
    ref: { ticketId: string; commentId?: string | null; uploaderId: string },
  ): Promise<Attachment[]> {
    const rows: Attachment[] = [];
    for (const f of files) {
      const storageKey = `${ref.ticketId}/${randomUUID()}`;
      await this.storage.put(storageKey, f.buffer);
      rows.push(
        await db.attachment.create({
          data: {
            ticketId: ref.ticketId,
            commentId: ref.commentId ?? null,
            uploaderId: ref.uploaderId,
            fileName: f.fileName,
            mimeType: f.mimeType,
            sizeBytes: f.size,
            storageKey,
            sha256: f.sha256,
          },
        }),
      );
    }
    return rows;
  }

  open(storageKey: string) {
    return this.storage.get(storageKey);
  }
}
