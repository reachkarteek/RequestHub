import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DomainEvents } from '../../common/events/domain-events';
import { NotificationsService } from './notifications.service';

const STATUS_LABELS: Record<string, string> = {
  NEW: 'New',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In Progress',
  PENDING_USER: 'Pending User',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};

/**
 * Ticket event notifications (FR-023). Subjects carry [SR-xxxxxx] so replies thread back to
 * the ticket; recipients' opt-outs are honoured by NotificationsService.
 */
@Injectable()
export class TicketEventsListener implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: DomainEvents,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.events.on('ticket.created', async ({ ticketId }) => {
      const t = await this.ticket(ticketId);
      await this.notifications.notify({
        recipientId: t.requesterId,
        event: 'ticket.created',
        ticketId,
        subject: `[${t.reference}] We received your request: ${t.title}`,
        template: 'ticket-created',
        data: this.data(t),
      });
    });

    this.events.on('ticket.assigned', async ({ ticketId, assigneeId, actor }) => {
      if (actor?.id === assigneeId) return;
      const t = await this.ticket(ticketId);
      await this.notifications.notify({
        recipientId: assigneeId,
        event: 'ticket.assigned',
        ticketId,
        subject: `[${t.reference}] Assigned to you: ${t.title}`,
        template: 'ticket-assigned',
        data: { ...this.data(t), priority: t.priority.code },
      });
    });

    this.events.on('ticket.status_changed', async ({ ticketId, to, action, actor }) => {
      // request_info already notifies the requester with the question itself.
      if (action === 'request_info') return;
      const t = await this.ticket(ticketId);
      if (actor?.id === t.requesterId) return;
      await this.notifications.notify({
        recipientId: t.requesterId,
        event: 'ticket.status_changed',
        ticketId,
        subject: `[${t.reference}] Status: ${STATUS_LABELS[to] ?? to}`,
        template: 'ticket-status-changed',
        data: { ...this.data(t), status: STATUS_LABELS[to] ?? to },
      });
    });

    this.events.on('comment.added', async (e) => {
      if (e.visibility !== 'PUBLIC') return;
      const t = await this.ticket(e.ticketId);
      const comment = await this.prisma.comment.findUnique({
        where: { id: e.commentId },
        include: { author: { select: { displayName: true } } },
      });
      const recipient = e.authorId === t.requesterId ? t.assigneeId : t.requesterId;
      if (!recipient || recipient === e.authorId) return;
      await this.notifications.notify({
        recipientId: recipient,
        event: 'comment.public_added',
        ticketId: t.id,
        subject: `[${t.reference}] New comment: ${t.title}`,
        template: 'comment-added',
        data: { ...this.data(t), author: comment?.author?.displayName ?? 'Someone', body: comment?.body ?? '' },
      });
    });
  }

  private ticket(id: string) {
    return this.prisma.ticket.findUniqueOrThrow({ where: { id }, include: { priority: true } });
  }

  private data(t: { reference: string; title: string }) {
    return { reference: t.reference, title: t.title, link: `/tickets/${t.reference}` };
  }
}
