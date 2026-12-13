import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DomainEvents } from '../common/events/domain-events';
import { ConflictError, ForbiddenError, UnprocessableError } from '../common/errors/domain-errors';
import type { AuthUser } from '../common/auth-user';
import { TicketsService } from './tickets.service';
import { TICKET_INCLUDE, type TicketWithRefs } from './tickets.mapper';

const REASSIGNABLE = new Set(['ASSIGNED', 'IN_PROGRESS', 'PENDING_USER']);

/**
 * Assignment (FR-014). First assignment moves NEW → ASSIGNED; reassignment changes only the
 * assignee (status unchanged) and clears needs_reassignment.
 */
@Injectable()
export class AssignmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: DomainEvents,
    private readonly tickets: TicketsService,
  ) {}

  async assign(actor: AuthUser, ticketIdOrRef: string, assigneeId: string, version: number): Promise<TicketWithRefs> {
    const ticket = await this.tickets.getForUser(actor, ticketIdOrRef);
    const targetId = assigneeId === 'me' ? actor.id : assigneeId;
    const isNew = ticket.status === 'NEW';

    if (!isNew && !REASSIGNABLE.has(ticket.status)) {
      throw new UnprocessableError(`A ${ticket.status} ticket cannot be assigned.`);
    }
    const lead = actor.role === 'TEAM_LEAD' && actor.teamId === ticket.teamId;
    const admin = actor.role === 'ADMIN';
    const selfAssign =
      actor.role === 'ANALYST' && targetId === actor.id && isNew && !ticket.assigneeId && actor.teamId === ticket.teamId;
    if (!(lead || admin || selfAssign)) {
      await this.audit.accessDenied(actor, 'ticket', ticket.id);
      throw new ForbiddenError(
        actor.role === 'ANALYST'
          ? 'Analysts can only assign unassigned tickets in their team queue to themselves.'
          : 'You cannot assign this ticket.',
      );
    }

    const assignee = await this.prisma.user.findUnique({ where: { id: targetId } });
    if (
      !assignee ||
      assignee.status !== 'ACTIVE' ||
      !['ANALYST', 'TEAM_LEAD'].includes(assignee.role) ||
      assignee.teamId !== ticket.teamId
    ) {
      throw new UnprocessableError('Assignee must be an active analyst or team lead in the ticket’s team.');
    }
    if (ticket.version !== version) {
      throw new ConflictError('This ticket was changed by someone else. Reload and try again.', {
        version: ticket.version,
      });
    }

    const updated = await this.prisma.tx(async (tx) => {
      const res = await tx.ticket.updateMany({
        where: { id: ticket.id, version },
        data: {
          assigneeId: assignee.id,
          needsReassignment: false,
          version: { increment: 1 },
          ...(isNew ? { status: 'ASSIGNED' as const } : {}),
        },
      });
      if (res.count === 0) throw new ConflictError('This ticket was changed by someone else. Reload and try again.');
      await this.audit.record(
        {
          action: 'ticket.assigned',
          entityType: 'ticket',
          entityId: ticket.id,
          before: { assigneeId: ticket.assigneeId, assignee: ticket.assignee?.displayName ?? null, status: ticket.status },
          after: { assigneeId: assignee.id, assignee: assignee.displayName, status: isNew ? 'ASSIGNED' : ticket.status },
          actor,
        },
        tx,
      );
      return tx.ticket.findUniqueOrThrow({ where: { id: ticket.id }, include: TICKET_INCLUDE });
    });

    await this.events.emit('ticket.assigned', {
      ticketId: ticket.id,
      assigneeId: assignee.id,
      previousAssigneeId: ticket.assigneeId,
      actor,
    });
    if (isNew) {
      await this.events.emit('ticket.status_changed', {
        ticketId: ticket.id,
        from: 'NEW',
        to: 'ASSIGNED',
        action: 'assign',
        actor,
      });
    }
    return updated;
  }
}
