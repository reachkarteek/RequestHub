import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PaginationQuery, skipTake, toPage } from '../../common/pagination/pagination';

/** Email intake log for administrators. */
@Controller('admin/inbound-emails')
@Roles('ADMIN')
export class InboundEmailsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Query() q: PaginationQuery) {
    const [rows, total] = await Promise.all([
      this.prisma.inboundEmail.findMany({
        orderBy: { receivedAt: 'desc' },
        include: { ticket: { select: { reference: true } } },
        ...skipTake(q),
      }),
      this.prisma.inboundEmail.count(),
    ]);
    return toPage(
      rows.map((r) => ({
        id: r.id,
        messageId: r.messageId,
        fromAddress: r.fromAddress,
        subject: r.subject,
        receivedAt: r.receivedAt.toISOString(),
        result: r.result,
        ticketReference: r.ticket?.reference ?? null,
        error: r.error,
      })),
      total,
      q,
    );
  }
}
