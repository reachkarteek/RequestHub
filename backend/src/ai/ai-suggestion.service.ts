import { Injectable, Logger } from '@nestjs/common';
import { AiSuggestionOutcome, AiSuggestionType, Prisma, type AiSuggestion } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService, SETTING_KEYS } from '../settings/settings.service';
import { NotFoundError, ServiceUnavailableError, UnprocessableError } from '../common/errors/domain-errors';
import type { AuthUser } from '../common/auth-user';
import { TicketsService } from '../tickets/tickets.service';
import { AiProvider, type TicketText } from './ai-provider';
import { promptVersion } from './prompts';

export const SUMMARY_MIN_WORDS = 500;

export const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/** A category suggestion is only valid if it names a currently active category. */
export const isValidCategory = (categoryId: string | null | undefined, activeIds: Set<string>) =>
  !!categoryId && activeIds.has(categoryId);

export function toSuggestionDto(s: AiSuggestion) {
  return {
    id: s.id,
    type: s.type,
    content: s.content as Record<string, unknown>,
    outcome: s.outcome,
    createdAt: s.createdAt.toISOString(),
  };
}

/**
 * Stores advisory AI output and applies it only on explicit staff review (FR-027–FR-029).
 * Accepted changes are audited with source AI_SUGGESTED (Principle V).
 */
@Injectable()
export class AiSuggestionService {
  private readonly logger = new Logger(AiSuggestionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly tickets: TicketsService,
    private readonly provider: AiProvider,
  ) {}

  /** Provider configured AND enabled by an administrator (FR-030). */
  async available(): Promise<boolean> {
    return this.provider.available() && (await this.settings.get<boolean>(SETTING_KEYS.aiEnabled, true)) !== false;
  }

  private async ticketText(ticketId: string): Promise<TicketText> {
    const t = await this.prisma.ticket.findUniqueOrThrow({
      where: { id: ticketId },
      include: { comments: { where: { visibility: 'PUBLIC' }, orderBy: { createdAt: 'asc' }, take: 30 } },
    });
    return {
      title: t.title,
      description: t.description,
      publicComments: t.comments.map((c) => ({
        author: c.authorId === t.requesterId ? ('requester' as const) : ('support' as const),
        body: c.body,
      })),
    };
  }

  private store(ticketId: string, type: AiSuggestionType, content: object, version: string, outcome: AiSuggestionOutcome = 'PENDING') {
    return this.prisma.aiSuggestion.create({
      data: { ticketId, type, content: content as Prisma.InputJsonValue, model: this.provider.model, promptVersion: version, outcome },
    });
  }

  /**
   * Background enrichment after ticket creation: category, summary (> 500 words), sentiment,
   * embedding. Each step fails independently and never affects the ticket (FR-030).
   */
  async enrich(ticketId: string): Promise<void> {
    if (!(await this.available())) return;
    const text = await this.ticketText(ticketId);
    const step = async (name: string, fn: () => Promise<void>) => {
      try {
        await fn();
      } catch (err) {
        this.logger.warn({ ticketId, step: name, err: (err as Error).message }, 'AI enrichment step failed');
      }
    };
    await step('classify', async () => {
      const categories = await this.prisma.category.findMany({ where: { active: true, team: { active: true } }, select: { id: true, name: true } });
      const out = await this.provider.classify(text, categories);
      const valid = isValidCategory(out.categoryId, new Set(categories.map((c) => c.id)));
      await this.store(ticketId, 'CATEGORY', out, promptVersion('classify'), valid ? 'PENDING' : 'DISCARDED');
    });
    if (wordCount(text.description) > SUMMARY_MIN_WORDS) {
      await step('summarize', async () => {
        await this.store(ticketId, 'SUMMARY', await this.provider.summarize(text), promptVersion('summarize'));
      });
    }
    await step('sentiment', async () => {
      const out = await this.provider.sentiment(text);
      await this.store(ticketId, 'SENTIMENT', out, promptVersion('sentiment'));
      // Informational label shown to staff; not an action on the ticket.
      await this.prisma.ticket.update({ where: { id: ticketId }, data: { sentiment: out.label } });
    });
    await step('embed', async () => {
      const vec = await this.provider.embed(`${text.title}\n${text.description}`);
      await this.prisma.$executeRaw`UPDATE tickets SET embedding = ${`[${vec.join(',')}]`}::vector WHERE id = ${ticketId}::uuid`;
    });
  }

  /** Current suggestions for staff; stale category suggestions are discarded on read. */
  async list(user: AuthUser, ticketIdOrRef: string) {
    const ticket = await this.tickets.getForUser(user, ticketIdOrRef);
    const aiAvailable = await this.available();
    const rows = await this.prisma.aiSuggestion.findMany({
      where: { ticketId: ticket.id, type: { not: 'REPLY_DRAFT' }, outcome: { not: 'DISCARDED' } },
      orderBy: { createdAt: 'desc' },
    });
    const active = new Set((await this.prisma.category.findMany({ where: { active: true }, select: { id: true } })).map((c) => c.id));
    const latest = new Map<AiSuggestionType, AiSuggestion>();
    for (const s of rows) {
      if (latest.has(s.type)) continue;
      if (s.type === 'CATEGORY' && s.outcome === 'PENDING' && !isValidCategory((s.content as { categoryId?: string }).categoryId, active)) {
        await this.prisma.aiSuggestion.update({ where: { id: s.id }, data: { outcome: 'DISCARDED' } });
        continue;
      }
      latest.set(s.type, s);
    }
    return { aiAvailable, suggestions: [...latest.values()].map(toSuggestionDto) };
  }

  /** Generates a reply draft. It is only ever sent by a person (FR-029). */
  async replyDraft(user: AuthUser, ticketIdOrRef: string) {
    const ticket = await this.tickets.getForUser(user, ticketIdOrRef);
    if (!(await this.available())) throw new ServiceUnavailableError('AI suggestions are unavailable right now.');
    try {
      const out = await this.provider.draftReply(await this.ticketText(ticket.id));
      return toSuggestionDto(await this.store(ticket.id, 'REPLY_DRAFT', out, promptVersion('replyDraft')));
    } catch (err) {
      if (err instanceof ServiceUnavailableError) throw err;
      this.logger.warn({ err: (err as Error).message }, 'reply draft failed');
      throw new ServiceUnavailableError('AI suggestions are unavailable right now.');
    }
  }

  /**
   * Accept / edit / ignore. An accepted or edited CATEGORY is applied through the normal ticket
   * update (version-checked) and audited as AI_SUGGESTED when accepted unchanged.
   */
  async review(user: AuthUser, suggestionId: string, outcome: 'ACCEPTED' | 'EDITED' | 'IGNORED', editedValue?: string | null) {
    const s = await this.prisma.aiSuggestion.findUnique({ where: { id: suggestionId } });
    if (!s) throw new NotFoundError('Suggestion not found.');
    const ticket = await this.tickets.getForUser(user, s.ticketId);
    if (s.outcome !== 'PENDING') throw new UnprocessableError('This suggestion has already been reviewed.');

    if (s.type === 'CATEGORY' && outcome !== 'IGNORED') {
      const categoryId = outcome === 'ACCEPTED' ? (s.content as { categoryId?: string }).categoryId : editedValue;
      if (!categoryId) throw new UnprocessableError('A category is required.');
      await this.tickets.update(user, ticket.id, { version: ticket.version, categoryId }, {
        auditSource: outcome === 'ACCEPTED' ? 'AI_SUGGESTED' : 'PORTAL',
      });
    }
    const updated = await this.prisma.aiSuggestion.update({
      where: { id: s.id },
      data: { outcome, reviewedBy: user.id, reviewedAt: new Date() },
    });
    await this.audit.record({
      action: 'ai.suggestion_reviewed',
      entityType: 'ticket',
      entityId: ticket.id,
      after: { suggestionId: s.id, type: s.type, outcome, promptVersion: s.promptVersion },
      source: outcome === 'ACCEPTED' ? 'AI_SUGGESTED' : 'PORTAL',
    });
    return toSuggestionDto(updated);
  }

  /** A staff comment sent from a draft records whether the draft was used as-is or edited. */
  async markDraftUsed(suggestionId: string, commentBody: string, reviewerId: string | null): Promise<void> {
    const s = await this.prisma.aiSuggestion.findUnique({ where: { id: suggestionId } });
    if (!s || s.type !== 'REPLY_DRAFT' || s.outcome !== 'PENDING') return;
    const draft = String((s.content as { draft?: string }).draft ?? '').trim();
    await this.prisma.aiSuggestion.update({
      where: { id: s.id },
      data: { outcome: draft === commentBody.trim() ? 'ACCEPTED' : 'EDITED', reviewedBy: reviewerId, reviewedAt: new Date() },
    });
  }
}
