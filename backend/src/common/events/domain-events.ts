import { Injectable, Logger } from '@nestjs/common';
import type { CommentSource, CommentVisibility, TicketStatus } from '@prisma/client';
import type { AuthUser } from '../auth-user';

/** In-process domain events that decouple stories (SLA, notifications, AI) from ticket core. */
export interface DomainEventMap {
  'ticket.created': { ticketId: string; actor: AuthUser | null };
  'ticket.assigned': {
    ticketId: string;
    assigneeId: string;
    previousAssigneeId: string | null;
    actor: AuthUser | null;
  };
  'ticket.status_changed': {
    ticketId: string;
    from: TicketStatus;
    to: TicketStatus;
    action: string;
    actor: AuthUser | null;
  };
  'comment.added': {
    ticketId: string;
    commentId: string;
    visibility: CommentVisibility;
    source: CommentSource;
    authorId: string | null;
    authorIsStaff: boolean;
  };
}

type Handler<K extends keyof DomainEventMap> = (payload: DomainEventMap[K]) => Promise<void> | void;

@Injectable()
export class DomainEvents {
  private readonly logger = new Logger(DomainEvents.name);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly handlers = new Map<string, Handler<any>[]>();

  on<K extends keyof DomainEventMap>(event: K, handler: Handler<K>): void {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
  }

  /** Runs listeners sequentially; a failing listener is logged and never breaks the caller. */
  async emit<K extends keyof DomainEventMap>(event: K, payload: DomainEventMap[K]): Promise<void> {
    for (const h of this.handlers.get(event) ?? []) {
      try {
        await h(payload);
      } catch (err) {
        this.logger.error({ err: (err as Error).message, event }, 'domain event listener failed');
      }
    }
  }
}
