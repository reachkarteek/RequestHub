import { Logger } from '@nestjs/common';
import { InboundMailSource, type RawMessage } from './inbound-mail-source';

interface MailhogItem {
  ID: string;
  Raw: { Data: string };
}

/**
 * Local inbound source: Mailhog captures SMTP but has no IMAP, so messages addressed to the
 * support mailbox are read from its HTTP API and deleted once processed.
 */
export class MailhogApiSource extends InboundMailSource {
  private readonly logger = new Logger(MailhogApiSource.name);

  constructor(
    private readonly baseUrl: string,
    private readonly supportAddress: string,
  ) {
    super();
  }

  async fetchNew(): Promise<RawMessage[]> {
    const url = `${this.baseUrl}/api/v2/search?kind=to&query=${encodeURIComponent(this.supportAddress)}&limit=50`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      this.logger.warn({ status: res.status }, 'Mailhog search failed');
      return [];
    }
    const body = (await res.json()) as { items?: MailhogItem[] };
    return (body.items ?? []).map((m) => ({ sourceId: m.ID, raw: m.Raw.Data }));
  }

  async ack(sourceId: string): Promise<void> {
    await fetch(`${this.baseUrl}/api/v1/messages/${encodeURIComponent(sourceId)}`, {
      method: 'DELETE',
      signal: AbortSignal.timeout(10_000),
    });
  }
}
