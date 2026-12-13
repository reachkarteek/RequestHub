import { Logger } from '@nestjs/common';
import { ImapFlow } from 'imapflow';
import { InboundMailSource, type RawMessage } from './inbound-mail-source';

export interface ImapOptions {
  host: string;
  port: number;
  user: string;
  password: string;
}

/**
 * Hosted inbound source (selected with INBOUND_SOURCE=imap): reads unseen messages from INBOX
 * and marks them seen once processed.
 */
export class ImapSource extends InboundMailSource {
  private readonly logger = new Logger(ImapSource.name);

  constructor(private readonly opts: ImapOptions) {
    super();
  }

  private client() {
    return new ImapFlow({
      host: this.opts.host,
      port: this.opts.port,
      secure: this.opts.port === 993,
      auth: { user: this.opts.user, pass: this.opts.password },
      logger: false,
    });
  }

  async fetchNew(): Promise<RawMessage[]> {
    const client = this.client();
    const out: RawMessage[] = [];
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      for await (const msg of client.fetch({ seen: false }, { source: true, uid: true })) {
        if (msg.source) out.push({ sourceId: String(msg.uid), raw: msg.source });
        if (out.length >= 50) break;
      }
    } catch (err) {
      this.logger.warn({ err: (err as Error).message }, 'IMAP fetch failed');
    } finally {
      lock.release();
      await client.logout();
    }
    return out;
  }

  async ack(sourceId: string): Promise<void> {
    const client = this.client();
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      await client.messageFlagsAdd(sourceId, ['\\Seen'], { uid: true });
    } finally {
      lock.release();
      await client.logout();
    }
  }
}
