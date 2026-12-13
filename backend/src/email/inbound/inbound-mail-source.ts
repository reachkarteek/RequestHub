/** A raw RFC 5322 message fetched from a mailbox. */
export interface RawMessage {
  /** Source-specific id used to acknowledge (delete/mark seen) the message. */
  sourceId: string;
  raw: Buffer | string;
}

/**
 * Inbound mailbox abstraction (research R6): MailhogApiSource locally, ImapSource when hosted.
 */
export abstract class InboundMailSource {
  abstract fetchNew(): Promise<RawMessage[]>;
  abstract ack(sourceId: string): Promise<void>;
}

/** Used when INBOUND_SOURCE=none (e.g. tests that drive the processor directly). */
export class NoInboundSource extends InboundMailSource {
  async fetchNew(): Promise<RawMessage[]> {
    return [];
  }
  async ack(): Promise<void> {
    /* nothing to acknowledge */
  }
}
