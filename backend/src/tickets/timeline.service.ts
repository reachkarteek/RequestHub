import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import type { AuthUser } from '../common/auth-user';
import { TicketAccessPolicy } from './ticket-access.policy';
import { TicketsService } from './tickets.service';

/** Actions requesters never see on their timeline. */
const STAFF_ONLY_ACTIONS = new Set(['access.denied', 'ticket.needs_reassignment']);

/** Ticket history from the audit log, filtered by caller visibility (US2 timeline). */
@Injectable()
export class TimelineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tickets: TicketsService,
    private readonly access: TicketAccessPolicy,
  ) {}

  async forTicket(user: AuthUser, idOrRef: string) {
    const ticket = await this.tickets.getForUser(user, idOrRef);
    const internal = this.access.canSeeInternal(user);
    const entries = await this.prisma.auditEntry.findMany({
      where: { entityType: 'ticket', entityId: ticket.id },
      orderBy: { id: 'asc' },
      take: 1000,
    });
    const visible = entries.filter((e) => {
      if (internal) return true;
      if (STAFF_ONLY_ACTIONS.has(e.action) || e.action.startsWith('ai.')) return false;
      const after = (e.after ?? {}) as Record<string, unknown>;
      return after.visibility !== 'INTERNAL';
    });
    const actorIds = [...new Set(visible.map((e) => e.actorId).filter((x): x is string => !!x))];
    const actors = new Map(
      (await this.prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, displayName: true } })).map(
        (u) => [u.id, u],
      ),
    );
    return visible.map((e) => {
      const details: Record<string, unknown> = {};
      if (e.before) details.before = e.before;
      if (e.after) details.after = e.after;
      return {
        at: e.occurredAt.toISOString(),
        actor: e.actorId && actors.has(e.actorId) ? actors.get(e.actorId)! : null,
        action: e.action,
        source: e.source,
        details,
      };
    });
  }
}
