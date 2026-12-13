import { Injectable } from '@nestjs/common';
import { CommentSource, CommentVisibility } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DomainEvents } from '../common/events/domain-events';
import { UnprocessableError } from '../common/errors/domain-errors';
import { isStaff, type AuthUser } from '../common/auth-user';
import { AttachmentsService, type ValidatedFile } from '../attachments/attachments.service';
import type { CommentWithRefs } from './tickets.mapper';
import { TicketsService } from './tickets.service';

export interface AddCommentInput {
  body: string;
  visibility?: CommentVisibility;
  aiSuggestionId?: string;
}

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: DomainEvents,
    private readonly tickets: TicketsService,
    private readonly attachments: AttachmentsService,
  ) {}

  /**
   * Adds a comment (FR-015). Requesters can only post PUBLIC comments. The first PUBLIC staff
   * comment stops the response clock (sets first_responded_at).
   */
  async add(
    actor: AuthUser,
    ticketIdOrRef: string,
    input: AddCommentInput,
    files: ValidatedFile[] = [],
    source: CommentSource = 'PORTAL',
  ): Promise<CommentWithRefs> {
    const ticket = await this.tickets.getForUser(actor, ticketIdOrRef);
    if (ticket.status === 'CLOSED') throw new UnprocessableError('Closed tickets cannot receive comments.');
    const staff = isStaff(actor);
    const visibility: CommentVisibility = staff ? (input.visibility ?? 'PUBLIC') : 'PUBLIC';

    const comment = await this.prisma.tx(async (tx) => {
      const created = await tx.comment.create({
        data: {
          ticketId: ticket.id,
          authorId: actor.id,
          body: input.body,
          visibility,
          source,
          aiSuggestionId: staff ? (input.aiSuggestionId ?? null) : null,
        },
      });
      if (files.length) {
        await this.attachments.store(tx, files, {
          ticketId: ticket.id,
          commentId: created.id,
          uploaderId: actor.id,
        });
      }
      if (staff && visibility === 'PUBLIC' && !ticket.firstRespondedAt && ticket.requesterId !== actor.id) {
        await tx.ticket.updateMany({
          where: { id: ticket.id, firstRespondedAt: null },
          data: { firstRespondedAt: new Date() },
        });
      }
      await this.audit.record(
        {
          action: 'comment.added',
          entityType: 'ticket',
          entityId: ticket.id,
          after: {
            commentId: created.id,
            visibility,
            attachments: files.length,
            aiDraft: !!created.aiSuggestionId,
          },
          source: source === 'EMAIL' ? 'EMAIL' : 'PORTAL',
          actor,
        },
        tx,
      );
      return tx.comment.findUniqueOrThrow({
        where: { id: created.id },
        include: { author: { select: { id: true, displayName: true } }, attachments: true },
      });
    });

    await this.events.emit('comment.added', {
      ticketId: ticket.id,
      commentId: comment.id,
      visibility,
      source,
      authorId: actor.id,
      authorIsStaff: staff,
    });
    return comment;
  }
}
