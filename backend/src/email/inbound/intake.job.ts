import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { JobsService } from '../../jobs/jobs.service';
import { InboundMailSource } from './inbound-mail-source';
import { IntakeProcessor, type IntakeOutcome } from './intake.processor';

export const EMAIL_INTAKE_JOB = 'email.intake';
const POLL_INTERVAL_SECONDS = 30;
const FETCH_TIMEOUT_MS = 15_000;
const MESSAGE_TIMEOUT_MS = 30_000;
const POLL_TIMEOUT_MS = 50_000;

export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms} ms`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Polls the support mailbox every 30 s (one runner per interval across replicas), well inside
 * SC-004's 2-minute target. Each poll and message has a hard timeout so nothing blocks intake.
 */
@Injectable()
export class EmailIntakeJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(EmailIntakeJob.name);

  constructor(
    private readonly jobs: JobsService,
    private readonly source: InboundMailSource,
    private readonly processor: IntakeProcessor,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.jobs.work(EMAIL_INTAKE_JOB, () => this.safePoll(), { retryLimit: 0, expireInSeconds: 120 });
    await this.jobs.every(EMAIL_INTAKE_JOB, POLL_INTERVAL_SECONDS);
  }

  /** A stuck mailbox or message must never block intake for the next run. */
  private async safePoll(): Promise<void> {
    try {
      await withTimeout(this.poll(), POLL_TIMEOUT_MS, 'mailbox poll');
    } catch (err) {
      this.logger.warn({ err: (err as Error).message }, 'email intake poll aborted');
    }
  }

  /** Processes everything currently in the mailbox; returns per-message outcomes. */
  async poll(): Promise<IntakeOutcome[]> {
    const started = Date.now();
    const messages = await withTimeout(this.source.fetchNew(), FETCH_TIMEOUT_MS, 'mailbox fetch').catch((err) => {
      this.logger.warn({ err: (err as Error).message }, 'mailbox fetch failed');
      return [];
    });
    const outcomes: IntakeOutcome[] = [];
    for (const m of messages) {
      try {
        outcomes.push(await withTimeout(this.processor.process(m.raw), MESSAGE_TIMEOUT_MS, 'message processing'));
      } catch (err) {
        // Leave the message in the mailbox so the next poll retries it.
        this.logger.warn({ err: (err as Error).message, sourceId: m.sourceId }, 'email skipped; will retry');
        continue;
      }
      await withTimeout(this.source.ack(m.sourceId), FETCH_TIMEOUT_MS, 'mailbox ack').catch(() => undefined);
    }
    if (outcomes.length) {
      this.logger.log({ processed: outcomes.length, ms: Date.now() - started }, 'email intake processed');
    }
    return outcomes;
  }
}
