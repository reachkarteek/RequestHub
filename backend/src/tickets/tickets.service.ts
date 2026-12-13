import { Injectable } from '@nestjs/common';
import { AuditSource, Prisma, TicketSource } from '@prisma/client';
import { PrismaService, type Db } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DomainEvents } from '../common/events/domain-events';
import { SettingsService, SETTING_KEYS } from '../settings/settings.service';
import {
  ConflictError, ForbiddenError, NotFoundError, UnprocessableError, ValidationError,
} from '../common/errors/domain-errors';
import { skipTake, toPage } from '../common/pagination/pagination';
import type { AuthUser } from '../common/auth-user';
import { AttachmentsService, type ValidatedFile } from '../attachments/attachments.service';
import { TicketAccessPolicy } from './ticket-access.policy';
import { TicketEnrichment } from './ticket-enrichment';
import {
  TICKET_INCLUDE,
  toTicketDetail,
  toTicketSummary,
  type TicketWithRefs,
} from './tickets.mapper';
import type { ListTicketsQuery } from './dto/ticket.dto';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REF_RE = /^SR-\d{1,10}$/i;

export interface CreateTicketInput {
  title: string;
  description: string;
  categoryId?: string | null;
  priorityCode: string;
}

@Injectable()
export class TicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: DomainEvents,
    private readonly settings: SettingsService,
    private readonly attachments: AttachmentsService,
    private readonly access: TicketAccessPolicy,
    private readonly enrich: TicketEnrichment,
  ) {}

  static formatReference(n: bigint | number): string {
    return `SR-${String(n).padStart(6, '0')}`;
  }

  /** Category's team, else the configured default team (FR-009). */
  async resolveTeam(db: Db, categoryId?: string | null): Promise<{ teamId: string; categoryId: string | null }> {
    if (categoryId) {
      const category = await db.category.findUnique({ where: { id: categoryId }, include: { team: true } });
      if (!category || !category.active || !category.team.active) {
        throw new ValidationError('Category is not available.', [{ field: 'categoryId', message: 'inactive or unknown' }]);
      }
      return { teamId: category.teamId, categoryId: category.id };
    }
    const teamId = await this.settings.get<string | undefined>(SETTING_KEYS.defaultTeamId);
    const team = teamId ? await db.team.findUnique({ where: { id: teamId } }) : null;
    if (!team) throw new ValidationError('No default team is configured for uncategorized tickets.');
    return { teamId: team.id, categoryId: null };
  }

  /** Creates a ticket (FR-011, FR-012) with attachments in one transaction. */
  async create(
    actor: AuthUser,
    input: CreateTicketInput,
    files: ValidatedFile[] = [],
    opts: { source?: TicketSource; auditSource?: AuditSource } = {},
  ): Promise<TicketWithRefs> {
    const priority = await this.prisma.priority.findUnique({ where: { code: input.priorityCode } });
    if (!priority) throw new ValidationError('Unknown priority.', [{ field: 'priorityCode', message: 'unknown' }]);
    const source = opts.source ?? 'PORTAL';

    const ticket = await this.prisma.tx(async (tx) => {
      const { teamId, categoryId } = await this.resolveTeam(tx, input.categoryId);
      const [{ nextval }] = await tx.$queryRaw<{ nextval: bigint }[]>`SELECT nextval('ticket_reference_seq')`;
      const created = await tx.ticket.create({
        data: {
          reference: TicketsService.formatReference(nextval),
          title: input.title,
          description: input.description,
          priorityId: priority.id,
          categoryId,
          teamId,
          requesterId: actor.id,
          source,
          ...(await this.enrich.initialSla(tx, priority.id)),
        },
        include: TICKET_INCLUDE,
      });
      if (files.length) await this.attachments.store(tx, files, { ticketId: created.id, uploaderId: actor.id });
      await this.audit.record(
        {
          action: 'ticket.created',
          entityType: 'ticket',
          entityId: created.id,
          after: {
            reference: created.reference,
            title: created.title,
            status: created.status,
            priority: priority.code,
            categoryId,
            teamId,
            source,
            attachments: files.length,
          },
          source: opts.auditSource ?? (source === 'EMAIL' ? 'EMAIL' : 'PORTAL'),
          actor,
        },
        tx,
      );
      return created;
    });
    await this.events.emit('ticket.created', { ticketId: ticket.id, actor });
    return ticket;
  }

  /**
   * Field updates with optimistic locking. Requesters may edit title/description of their own
   * ticket only while NEW; staff may also change category (re-deriving the team) and priority.
   */
  async update(
    actor: AuthUser,
    idOrRef: string,
    dto: { version: number; title?: string; description?: string; categoryId?: string; priorityCode?: string },
    opts: { auditSource?: AuditSource } = {},
  ): Promise<TicketWithRefs> {
    const ticket = await this.getForUser(actor, idOrRef);
    const staff = actor.role !== 'REQUESTER';
    if (!staff) {
      if (dto.categoryId !== undefined || dto.priorityCode !== undefined) {
        await this.audit.accessDenied(actor, 'ticket', ticket.id);
        throw new ForbiddenError('Requesters can only edit the title and description.');
      }
      if (ticket.status !== 'NEW') throw new ForbiddenError('A request can only be edited while it is New.');
    }
    if (ticket.status === 'CLOSED') throw new UnprocessableError('Closed tickets cannot be edited.');
    if (ticket.version !== dto.version) {
      throw new ConflictError('This ticket was changed by someone else. Reload and try again.', {
        version: ticket.version,
      });
    }

    return this.prisma.tx(async (tx) => {
      const data: Prisma.TicketUncheckedUpdateManyInput = { version: { increment: 1 } };
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      if (dto.title !== undefined && dto.title !== ticket.title) {
        data.title = dto.title;
        before.title = ticket.title;
        after.title = dto.title;
      }
      if (dto.description !== undefined && dto.description !== ticket.description) {
        data.description = dto.description;
        before.description = ticket.description.slice(0, 500);
        after.description = dto.description.slice(0, 500);
      }
      if (dto.categoryId !== undefined && dto.categoryId !== ticket.categoryId) {
        const { teamId, categoryId } = await this.resolveTeam(tx, dto.categoryId);
        data.categoryId = categoryId;
        before.categoryId = ticket.categoryId;
        after.categoryId = categoryId;
        if (teamId !== ticket.teamId) {
          data.teamId = teamId;
          before.teamId = ticket.teamId;
          after.teamId = teamId;
          // The current assignee belongs to the old team; flag for reassignment.
          if (ticket.assigneeId) data.needsReassignment = true;
        }
      }
      if (dto.priorityCode !== undefined && dto.priorityCode !== ticket.priority.code) {
        const p = await tx.priority.findUnique({ where: { code: dto.priorityCode } });
        if (!p) throw new ValidationError('Unknown priority.', [{ field: 'priorityCode', message: 'unknown' }]);
        data.priorityId = p.id;
        before.priority = ticket.priority.code;
        after.priority = p.code;
      }
      const res = await tx.ticket.updateMany({ where: { id: ticket.id, version: dto.version }, data });
      if (res.count === 0) throw new ConflictError('This ticket was changed by someone else. Reload and try again.');
      if (Object.keys(after).length) {
        await this.audit.record(
          { action: 'ticket.updated', entityType: 'ticket', entityId: ticket.id, before, after, actor, source: opts.auditSource },
          tx,
        );
      }
      return tx.ticket.findUniqueOrThrow({ where: { id: ticket.id }, include: TICKET_INCLUDE });
    });
  }

  async findRaw(idOrRef: string, db: Db = this.prisma): Promise<TicketWithRefs> {
    const where = UUID_RE.test(idOrRef)
      ? { id: idOrRef }
      : REF_RE.test(idOrRef)
        ? { reference: idOrRef.toUpperCase() }
        : null;
    const ticket = where ? await db.ticket.findUnique({ where, include: TICKET_INCLUDE }) : null;
    if (!ticket) throw new NotFoundError('Ticket not found.');
    return ticket;
  }

  /** Loads a ticket and enforces view access (audits denials). */
  async getForUser(user: AuthUser, idOrRef: string): Promise<TicketWithRefs> {
    const ticket = await this.findRaw(idOrRef);
    await this.access.assertCanView(user, ticket);
    return ticket;
  }

  async detail(user: AuthUser, idOrRef: string) {
    const ticket = await this.getForUser(user, idOrRef);
    return this.toDetail(user, ticket);
  }

  async toDetail(user: AuthUser, ticket: TicketWithRefs) {
    const internal = this.access.canSeeInternal(user);
    const [comments, attachments] = await Promise.all([
      this.prisma.comment.findMany({
        where: { ticketId: ticket.id, ...(internal ? {} : { visibility: 'PUBLIC' }) },
        include: { author: { select: { id: true, displayName: true } }, attachments: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.attachment.findMany({ where: { ticketId: ticket.id, commentId: null }, orderBy: { createdAt: 'asc' } }),
    ]);
    return toTicketDetail(ticket, {
      comments,
      attachments,
      allowedActions: await this.enrich.allowedActions(ticket, user),
      sla: await this.enrich.sla(ticket),
    });
  }

  async summary(ticket: TicketWithRefs) {
    return toTicketSummary(ticket, await this.enrich.sla(ticket));
  }

  /** Search & filter within the caller's scope (FR-017). */
  async list(user: AuthUser, q: ListTicketsQuery) {
    const and: Prisma.TicketWhereInput[] = [this.access.scopeWhere(user)];
    if (q.q) {
      const term = q.q.trim();
      if (REF_RE.test(term)) and.push({ reference: { contains: term.toUpperCase() } });
      else {
        const ids = await this.prisma.$queryRaw<{ id: string }[]>`
          SELECT id FROM tickets
          WHERE search_vector @@ websearch_to_tsquery('english', ${term})
             OR title ILIKE ${'%' + term.replace(/[%_\\]/g, '\\$&') + '%'}
          LIMIT 5000`;
        and.push({ id: { in: ids.map((r) => r.id) } });
      }
    }
    if (q.status?.length) and.push({ status: { in: q.status } });
    if (q.priority?.length) and.push({ priority: { code: { in: q.priority } } });
    if (q.categoryId) and.push({ categoryId: q.categoryId });
    if (q.teamId) and.push({ teamId: q.teamId });
    if (q.assigneeId === 'me') and.push({ assigneeId: user.id });
    else if (q.assigneeId === 'unassigned') and.push({ assigneeId: null });
    else if (q.assigneeId === 'assigned') and.push({ assigneeId: { not: null } });
    else if (q.assigneeId) and.push({ assigneeId: q.assigneeId });
    if (q.requesterId) and.push({ requesterId: q.requesterId });
    if (q.needsReassignment !== undefined) and.push({ needsReassignment: q.needsReassignment });
    if (q.createdFrom) and.push({ createdAt: { gte: new Date(q.createdFrom) } });
    if (q.createdTo) and.push({ createdAt: { lt: new Date(new Date(q.createdTo).getTime() + 86_400_000) } });
    if (q.resolvedFrom) and.push({ resolvedAt: { gte: new Date(q.resolvedFrom) } });
    if (q.respondedFrom) and.push({ firstRespondedAt: { gte: new Date(q.respondedFrom) } });
    if (q.slaState) and.push(await this.enrich.slaStateWhere(q.slaState));

    const orderBy: Prisma.TicketOrderByWithRelationInput[] = (() => {
      switch (q.sort) {
        case 'createdAt':
          return [{ createdAt: 'asc' }];
        case 'priority':
          return [{ priorityId: 'asc' }, { createdAt: 'asc' }];
        case 'resolutionDueAt':
          return [{ resolutionDueAt: { sort: 'asc', nulls: 'last' } }];
        case 'updatedAt':
          return [{ updatedAt: 'desc' }];
        default:
          return [{ createdAt: 'desc' }];
      }
    })();

    const where: Prisma.TicketWhereInput = { AND: and };
    const [rows, total] = await Promise.all([
      this.prisma.ticket.findMany({ where, include: TICKET_INCLUDE, orderBy, ...skipTake(q) }),
      this.prisma.ticket.count({ where }),
    ]);
    const items = await Promise.all(rows.map((t) => this.summary(t)));
    return toPage(items, total, q);
  }
}
