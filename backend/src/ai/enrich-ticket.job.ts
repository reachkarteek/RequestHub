import { Injectable, Logger, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { DomainEvents } from '../common/events/domain-events';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { AiSuggestionService } from './ai-suggestion.service';

export const AI_ENRICH_JOB = 'ai.enrich-ticket';

/**
 * Queues AI enrichment for each new ticket; failures are logged and swallowed so ticket
 * handling never depends on AI (FR-030). Also records how reply drafts were used.
 */
@Injectable()
export class EnrichTicketJob implements OnModuleInit, OnApplicationBootstrap {
  private readonly logger = new Logger(EnrichTicketJob.name);

  constructor(
    private readonly jobs: JobsService,
    private readonly events: DomainEvents,
    private readonly ai: AiSuggestionService,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    this.events.on('ticket.created', async ({ ticketId }) => {
      if (await this.ai.available()) await this.jobs.send(AI_ENRICH_JOB, { ticketId });
    });
    this.events.on('comment.added', async ({ commentId, authorIsStaff, authorId }) => {
      if (!authorIsStaff) return;
      const c = await this.prisma.comment.findUnique({ where: { id: commentId } });
      if (c?.aiSuggestionId) await this.ai.markDraftUsed(c.aiSuggestionId, c.body, authorId);
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.jobs.work<{ ticketId: string }>(AI_ENRICH_JOB, async ({ ticketId }) => {
      try {
        await this.ai.enrich(ticketId);
      } catch (err) {
        this.logger.warn({ ticketId, err: (err as Error).message }, 'AI enrichment failed');
      }
    }, { retryLimit: 1 });
  }
}
