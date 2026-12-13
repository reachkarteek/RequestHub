import { Controller, Get, Param, ParseUUIDPipe, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/auth-user';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { ForbiddenError, NotFoundError } from '../common/errors/domain-errors';
import { TicketAccessPolicy } from '../tickets/ticket-access.policy';
import { AttachmentsService } from './attachments.service';

/** Authorized download stream — attachments are never served statically. */
@Controller('attachments')
export class AttachmentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly attachments: AttachmentsService,
    private readonly access: TicketAccessPolicy,
    private readonly audit: AuditService,
  ) {}

  @Get(':attachmentId')
  async download(
    @CurrentUser() user: AuthUser,
    @Param('attachmentId', new ParseUUIDPipe()) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const a = await this.prisma.attachment.findUnique({ where: { id }, include: { ticket: true, comment: true } });
    if (!a) throw new NotFoundError('Attachment not found.');
    await this.access.assertCanView(user, a.ticket);
    if (a.comment?.visibility === 'INTERNAL' && !this.access.canSeeInternal(user)) {
      await this.audit.accessDenied(user, 'attachment', a.id);
      throw new ForbiddenError('You do not have access to this attachment.');
    }
    res.setHeader('Content-Type', a.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(a.fileName)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(await this.attachments.open(a.storageKey));
  }
}
