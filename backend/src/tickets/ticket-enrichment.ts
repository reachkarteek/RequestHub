import { Injectable } from '@nestjs/common';
import type { Prisma, TicketStatus } from '@prisma/client';
import type { Tx } from '../common/prisma/prisma.service';
import type { AuthUser } from '../common/auth-user';
import type { SlaInfo, TicketWithRefs } from './tickets.mapper';

/**
 * Extension points filled in by later stories: SLA (US3) and lifecycle actions (US2).
 * Kept in one place so ticket core does not depend on those modules directly.
 */
@Injectable()
export class TicketEnrichment {
  /** SLA snapshot fields set at creation (overridden by SlaService, US3). */
  async initialSla(_tx: Tx, _priorityId: number): Promise<Partial<Prisma.TicketUncheckedCreateInput>> {
    return this.slaProvider ? this.slaProvider.initialSla(_tx, _priorityId) : {};
  }

  async sla(ticket: TicketWithRefs): Promise<SlaInfo | undefined> {
    return this.slaProvider?.info(ticket);
  }

  async slaStateWhere(state: string): Promise<Prisma.TicketWhereInput> {
    return this.slaProvider ? this.slaProvider.stateWhere(state) : {};
  }

  async allowedActions(ticket: TicketWithRefs, user: AuthUser): Promise<string[]> {
    return this.actionsProvider ? this.actionsProvider(ticket, user) : [];
  }

  /** Extra fields to set on a status transition (SLA pause/resume, US3). */
  async transitionPatch(
    tx: Tx,
    ticket: TicketWithRefs,
    from: TicketStatus,
    to: TicketStatus,
    now: Date,
  ): Promise<Partial<Prisma.TicketUncheckedUpdateManyInput>> {
    return this.slaProvider?.transitionPatch ? this.slaProvider.transitionPatch(tx, ticket, from, to, now) : {};
  }

  // Registration hooks used by SlaModule / lifecycle service at bootstrap.
  slaProvider?: {
    initialSla(tx: Tx, priorityId: number): Promise<Partial<Prisma.TicketUncheckedCreateInput>>;
    info(ticket: TicketWithRefs): Promise<SlaInfo | undefined>;
    stateWhere(state: string): Promise<Prisma.TicketWhereInput>;
    transitionPatch?(
      tx: Tx,
      ticket: TicketWithRefs,
      from: TicketStatus,
      to: TicketStatus,
      now: Date,
    ): Promise<Partial<Prisma.TicketUncheckedUpdateManyInput>>;
  };
  actionsProvider?: (ticket: TicketWithRefs, user: AuthUser) => Promise<string[]> | string[];
}
