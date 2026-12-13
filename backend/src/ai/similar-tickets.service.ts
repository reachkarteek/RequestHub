import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import type { AuthUser } from '../common/auth-user';
import { TicketsService } from '../tickets/tickets.service';
import { TicketAccessPolicy } from '../tickets/ticket-access.policy';
import { TICKET_INCLUDE } from '../tickets/tickets.mapper';

const LIMIT = 5;

/**
 * Up to 5 similar resolved tickets visible to the caller (FR-028): pgvector cosine search when
 * the ticket has an embedding, otherwise PostgreSQL full-text ranking as a fallback.
 */
@Injectable()
export class SimilarTicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tickets: TicketsService,
  ) {}

  async similar(user: AuthUser, ticketIdOrRef: string) {
    const ticket = await this.tickets.getForUser(user, ticketIdOrRef);
    const [{ has }] = await this.prisma.$queryRaw<{ has: boolean }[]>`
      SELECT embedding IS NOT NULL AS has FROM tickets WHERE id = ${ticket.id}::uuid`;
    const candidates = has
      ? await this.prisma.$queryRaw<{ id: string }[]>`
          SELECT t.id FROM tickets t
          WHERE t.status IN ('RESOLVED','CLOSED') AND t.id <> ${ticket.id}::uuid AND t.embedding IS NOT NULL
          ORDER BY t.embedding <=> (SELECT embedding FROM tickets WHERE id = ${ticket.id}::uuid)
          LIMIT 50`
      : await this.prisma.$queryRaw<{ id: string }[]>`
          SELECT t.id FROM tickets t,
               websearch_to_tsquery('english', ${`${ticket.title}`}) q_title,
               plainto_tsquery('english', ${ticket.description.slice(0, 500)}) q_desc
          WHERE t.status IN ('RESOLVED','CLOSED') AND t.id <> ${ticket.id}::uuid
            AND (t.search_vector @@ q_title OR t.search_vector @@ q_desc)
          ORDER BY ts_rank(t.search_vector, q_title) * 2 + ts_rank(t.search_vector, q_desc) DESC
          LIMIT 50`;
    if (!candidates.length) return [];
    const rows = await this.prisma.ticket.findMany({
      where: { id: { in: candidates.map((c) => c.id) }, AND: [TicketAccessPolicy.scopeWhere(user)] },
      include: TICKET_INCLUDE,
    });
    const order = new Map(candidates.map((c, i) => [c.id, i]));
    rows.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    return Promise.all(rows.slice(0, LIMIT).map((t) => this.tickets.summary(t)));
  }
}
