import { Injectable, OnModuleInit } from '@nestjs/common';
import { AuditSource, CommentSource, Prisma, TicketStatus } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DomainEvents } from '../common/events/domain-events';
import {
  ConflictError, ForbiddenError, InvalidTransitionError, ValidationError,
} from '../common/errors/domain-errors';
import { isStaff, type AuthUser } from '../common/auth-user';
import { NotificationsService } from '../email/notifications/notifications.service';
import { TicketsService } from './tickets.service';
import { TicketEnrichment } from './ticket-enrichment';
import { allowedActions, evaluate, type TransitionAction } from './lifecycle-rules';
import { TICKET_INCLUDE, type TicketWithRefs } from './tickets.mapper';

export interface ApplyOptions {
  comment?: string;
  /** Where the trigger came from (e.g. EMAIL for an email reply resuming a ticket). */
  source?: AuditSource;
}

/** Applies lifecycle transitions with optimistic locking and auditing (FR-013, Principle I). */
@Injectable()
export class TicketLifecycleService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: DomainEvents,
    private readonly tickets: TicketsService,
    private readonly enrich: TicketEnrichment,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.enrich.actionsProvider = (t, user) => allowedActions(user, t);
    // A requester's public reply resumes a ticket waiting on them (US2 scenario 4).
    this.events.on('comment.added', async (e) => {
      if (e.visibility !== 'PUBLIC') return;
      const t = await this.prisma.ticket.findUnique({ where: { id: e.ticketId } });
      if (!t || t.status !== 'PENDING_USER' || e.authorId !== t.requesterId) return;
      await this.apply(null, t.id, 'resume', t.version, {
        source: e.source === 'EMAIL' ? 'EMAIL' : 'SYSTEM',
      });
    });
  }

  allowed(user: AuthUser, t: TicketWithRefs): TransitionAction[] {
    return allowedActions(user, t);
  }

  /**
   * Performs `action`. `actor = null` means the system (automation). Version mismatch → 409,
   * invalid from current state → 422, actor not permitted → 403 (audited).
   */
  async apply(
    actor: AuthUser | null,
    ticketIdOrRef: string,
    action: TransitionAction,
    version: number,
    opts: ApplyOptions = {},
  ): Promise<TicketWithRefs> {
    const ticket = actor ? await this.tickets.getForUser(actor, ticketIdOrRef) : await this.tickets.findRaw(ticketIdOrRef);
    const verdict = evaluate(actor, ticket, action);
    if (!verdict.ok) {
      if (verdict.reason === 'invalid') throw new InvalidTransitionError(verdict.message);
      await this.audit.accessDenied(actor ?? undefined, 'ticket', ticket.id);
      throw new ForbiddenError(verdict.message);
    }
    const comment = opts.comment?.trim();
    if (verdict.rule.requiresComment && !comment) {
      throw new ValidationError(`A comment is required to ${action.replace('_', ' ')}.`, [
        { field: 'comment', message: 'required' },
      ]);
    }
    if (ticket.version !== version) {
      throw new ConflictError('This ticket was changed by someone else. Reload and try again.', {
        version: ticket.version,
        status: ticket.status,
      });
    }

    const now = new Date();
    const from = ticket.status;
    const to: TicketStatus = verdict.rule.to;
    const source: AuditSource = opts.source ?? (actor ? 'PORTAL' : 'SYSTEM');

    const updated = await this.prisma.tx(async (tx) => {
      const data: Prisma.TicketUncheckedUpdateManyInput = {
        status: to,
        version: { increment: 1 },
        ...(await this.enrich.transitionPatch(tx, ticket, from, to, now)),
      };
      if (action === 'start' && !ticket.firstRespondedAt) data.firstRespondedAt = now;
      if (to === 'RESOLVED') data.resolvedAt = now;
      if (action === 'reopen') data.resolvedAt = null;
      if (to === 'CLOSED') data.closedAt = now;

      const res = await tx.ticket.updateMany({ where: { id: ticket.id, version }, data });
      if (res.count === 0) throw new ConflictError('This ticket was changed by someone else. Reload and try again.');

      if (comment && actor) {
        await tx.comment.create({
          data: {
            ticketId: ticket.id,
            authorId: actor.id,
            body: comment,
            visibility: 'PUBLIC',
            source: (source === 'EMAIL' ? 'EMAIL' : 'PORTAL') as CommentSource,
          },
        });
        if (isStaff(actor) && !ticket.firstRespondedAt && !data.firstRespondedAt) {
          await tx.ticket.update({ where: { id: ticket.id }, data: { firstRespondedAt: now } });
        }
      }
      await this.audit.record(
        {
          action: 'ticket.status_changed',
          entityType: 'ticket',
          entityId: ticket.id,
          before: { status: from },
          after: { status: to, transition: action, ...(comment ? { comment: comment.slice(0, 500) } : {}) },
          source,
          actor,
        },
        tx,
      );
      return tx.ticket.findUniqueOrThrow({ where: { id: ticket.id }, include: TICKET_INCLUDE });
    });

    if (action === 'request_info') {
      await this.notifications.notify({
        recipientId: ticket.requesterId,
        event: 'ticket.status_changed',
        ticketId: ticket.id,
        subject: `[${ticket.reference}] We need more information`,
        template: 'ticket-status-changed',
        data: {
          reference: ticket.reference,
          title: ticket.title,
          status: 'Pending User',
          comment,
          link: `/tickets/${ticket.reference}`,
        },
      });
    }
    await this.events.emit('ticket.status_changed', { ticketId: ticket.id, from, to, action, actor });
    return updated;
  }
}
