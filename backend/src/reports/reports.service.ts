import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { ForbiddenError } from '../common/errors/domain-errors';
import type { AuthUser } from '../common/auth-user';
import { SlaService } from '../sla/sla.service';
import { TicketAccessPolicy } from '../tickets/ticket-access.policy';

export const REPORTS = ['open-tickets', 'sla-compliance', 'trends', 'team-performance', 'category-analysis'] as const;
export type ReportName = (typeof REPORTS)[number];

export interface ReportFilters {
  from?: string;
  to?: string;
  teamId?: string;
  categoryId?: string;
  priority?: string;
  granularity?: 'day' | 'week' | 'month';
}

export interface ReportResult {
  report: ReportName;
  filters: ReportFilters;
  totals: Record<string, number>;
  series: { key: string; points: { x: string; y: number }[] }[];
  rows: Record<string, unknown>[];
}

const OPEN = Prisma.sql`t.status NOT IN ('RESOLVED','CLOSED')`;
const num = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const pct = (a: number, b: number) => (b === 0 ? 100 : Math.round((a / b) * 1000) / 10);

/**
 * Analytics over tickets and SLA fields (FR-024–FR-026). Team leads are scoped to their own
 * team; administrators see all. Filter semantics match GET /tickets so totals reconcile (SC-005).
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sla: SlaService,
  ) {}

  /** Applies role scoping: TL always restricted to own team. */
  scope(user: AuthUser, f: ReportFilters): ReportFilters {
    if (user.role === 'ADMIN') return f;
    if (user.role === 'TEAM_LEAD') return { ...f, teamId: user.teamId ?? '00000000-0000-0000-0000-000000000000' };
    throw new ForbiddenError('Dashboards are available to team leads and administrators.');
  }

  private where(f: ReportFilters, opts: { dates?: boolean } = { dates: true }): Prisma.Sql {
    const parts: Prisma.Sql[] = [Prisma.sql`TRUE`];
    if (f.teamId) parts.push(Prisma.sql`t.team_id = ${f.teamId}::uuid`);
    if (f.categoryId) parts.push(Prisma.sql`t.category_id = ${f.categoryId}::uuid`);
    if (f.priority) parts.push(Prisma.sql`p.code = ${f.priority}`);
    if (opts.dates && f.from) parts.push(Prisma.sql`t.created_at >= ${new Date(f.from)}`);
    if (opts.dates && f.to) parts.push(Prisma.sql`t.created_at < ${new Date(new Date(f.to).getTime() + 86_400_000)}`);
    return Prisma.join(parts, ' AND ');
  }

  async run(user: AuthUser, name: ReportName, filters: ReportFilters): Promise<ReportResult> {
    const f = this.scope(user, filters);
    switch (name) {
      case 'open-tickets':
        return this.openTickets(f);
      case 'sla-compliance':
        return this.slaCompliance(f);
      case 'trends':
        return this.trends(f);
      case 'team-performance':
        return this.teamPerformance(f);
      case 'category-analysis':
        return this.categoryAnalysis(f);
    }
  }

  private async openTickets(f: ReportFilters): Promise<ReportResult> {
    const w = this.where(f);
    const [byStatus, byPriority, byAssignee, totals] = await Promise.all([
      this.prisma.$queryRaw<{ k: string; n: bigint }[]>`
        SELECT t.status::text AS k, COUNT(*) AS n FROM tickets t JOIN priorities p ON p.id = t.priority_id
        WHERE ${OPEN} AND ${w} GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<{ k: string; n: bigint }[]>`
        SELECT p.code AS k, COUNT(*) AS n FROM tickets t JOIN priorities p ON p.id = t.priority_id
        WHERE ${OPEN} AND ${w} GROUP BY p.code, p.sort_order ORDER BY p.sort_order`,
      this.prisma.$queryRaw<{ id: string | null; name: string | null; n: bigint }[]>`
        SELECT u.id, u.display_name AS name, COUNT(*) AS n FROM tickets t
        JOIN priorities p ON p.id = t.priority_id LEFT JOIN users u ON u.id = t.assignee_id
        WHERE ${OPEN} AND ${w} GROUP BY u.id, u.display_name ORDER BY n DESC`,
      this.prisma.$queryRaw<{ open: bigint; unassigned: bigint; overdue: bigint; reassign: bigint }[]>`
        SELECT COUNT(*) AS open,
               COUNT(*) FILTER (WHERE t.assignee_id IS NULL) AS unassigned,
               COUNT(*) FILTER (WHERE t.resolution_due_at < now() AND t.sla_paused_at IS NULL) AS overdue,
               COUNT(*) FILTER (WHERE t.needs_reassignment) AS reassign
        FROM tickets t JOIN priorities p ON p.id = t.priority_id WHERE ${OPEN} AND ${w}`,
    ]);
    const tt = totals[0];
    return {
      report: 'open-tickets',
      filters: f,
      totals: {
        open: num(tt.open),
        unassigned: num(tt.unassigned),
        overdue: num(tt.overdue),
        needsReassignment: num(tt.reassign),
      },
      series: [
        { key: 'byStatus', points: byStatus.map((r) => ({ x: r.k, y: num(r.n) })) },
        { key: 'byPriority', points: byPriority.map((r) => ({ x: r.k, y: num(r.n) })) },
      ],
      rows: byAssignee.map((r) => ({ assigneeId: r.id, assignee: r.name ?? 'Unassigned', open: num(r.n) })),
    };
  }

  private async slaCompliance(f: ReportFilters): Promise<ReportResult> {
    const w = this.where(f);
    const rows = await this.prisma.$queryRaw<
      { code: string; rm: bigint; rt: bigint; sm: bigint; st: bigint }[]
    >`
      SELECT p.code,
        COUNT(*) FILTER (WHERE t.first_responded_at IS NOT NULL AND t.first_responded_at <= t.response_due_at) AS rm,
        COUNT(*) FILTER (WHERE t.response_due_at IS NOT NULL
                           AND (t.first_responded_at IS NOT NULL OR t.response_due_at < now())) AS rt,
        COUNT(*) FILTER (WHERE t.resolved_at IS NOT NULL AND t.resolved_at <= t.resolution_due_at) AS sm,
        COUNT(*) FILTER (WHERE t.resolution_due_at IS NOT NULL
                           AND (t.resolved_at IS NOT NULL OR (${OPEN} AND t.resolution_due_at < now()))) AS st
      FROM tickets t JOIN priorities p ON p.id = t.priority_id
      WHERE ${w} GROUP BY p.code, p.sort_order ORDER BY p.sort_order`;
    const sum = (k: 'rm' | 'rt' | 'sm' | 'st') => rows.reduce((a, r) => a + num(r[k]), 0);
    const [rm, rt, sm, st] = [sum('rm'), sum('rt'), sum('sm'), sum('st')];
    return {
      report: 'sla-compliance',
      filters: f,
      totals: {
        responseCompliancePct: pct(rm, rt),
        resolutionCompliancePct: pct(sm, st),
        responseMet: rm,
        responseTotal: rt,
        resolutionMet: sm,
        resolutionTotal: st,
      },
      series: [
        { key: 'responsePctByPriority', points: rows.map((r) => ({ x: r.code, y: pct(num(r.rm), num(r.rt)) })) },
        { key: 'resolutionPctByPriority', points: rows.map((r) => ({ x: r.code, y: pct(num(r.sm), num(r.st)) })) },
      ],
      rows: rows.map((r) => ({
        priority: r.code,
        responseMet: num(r.rm),
        responseTotal: num(r.rt),
        resolutionMet: num(r.sm),
        resolutionTotal: num(r.st),
      })),
    };
  }

  private async trends(f: ReportFilters): Promise<ReportResult> {
    const g = f.granularity ?? 'day';
    const unit = Prisma.raw(`'${g}'`);
    const wNoDates = this.where(f, { dates: false });
    const from = f.from ? new Date(f.from) : new Date(Date.now() - 30 * 86_400_000);
    const to = f.to ? new Date(new Date(f.to).getTime() + 86_400_000) : new Date();
    const rows = await this.prisma.$queryRaw<{ bucket: Date; created: bigint; resolved: bigint }[]>`
      WITH c AS (
        SELECT date_trunc(${unit}, t.created_at) AS bucket, COUNT(*) AS n FROM tickets t
        JOIN priorities p ON p.id = t.priority_id
        WHERE ${wNoDates} AND t.created_at >= ${from} AND t.created_at < ${to} GROUP BY 1
      ), r AS (
        SELECT date_trunc(${unit}, t.resolved_at) AS bucket, COUNT(*) AS n FROM tickets t
        JOIN priorities p ON p.id = t.priority_id
        WHERE ${wNoDates} AND t.resolved_at >= ${from} AND t.resolved_at < ${to} GROUP BY 1
      )
      SELECT COALESCE(c.bucket, r.bucket) AS bucket, COALESCE(c.n, 0) AS created, COALESCE(r.n, 0) AS resolved
      FROM c FULL OUTER JOIN r ON c.bucket = r.bucket ORDER BY 1`;
    const x = (d: Date) => d.toISOString().slice(0, 10);
    return {
      report: 'trends',
      filters: { ...f, granularity: g },
      totals: {
        created: rows.reduce((a, r) => a + num(r.created), 0),
        resolved: rows.reduce((a, r) => a + num(r.resolved), 0),
      },
      series: [
        { key: 'created', points: rows.map((r) => ({ x: x(r.bucket), y: num(r.created) })) },
        { key: 'resolved', points: rows.map((r) => ({ x: x(r.bucket), y: num(r.resolved) })) },
      ],
      rows: rows.map((r) => ({ period: x(r.bucket), created: num(r.created), resolved: num(r.resolved) })),
    };
  }

  private async teamPerformance(f: ReportFilters): Promise<ReportResult> {
    const w = this.where(f);
    const rows = await this.prisma.$queryRaw<
      { id: string; name: string; open: bigint; resolved: bigint; avg_h: number | null; met: bigint }[]
    >`
      SELECT u.id, u.display_name AS name,
        COUNT(*) FILTER (WHERE ${OPEN}) AS open,
        COUNT(*) FILTER (WHERE t.resolved_at IS NOT NULL) AS resolved,
        AVG(EXTRACT(EPOCH FROM (t.resolved_at - t.created_at)) / 3600.0) FILTER (WHERE t.resolved_at IS NOT NULL) AS avg_h,
        COUNT(*) FILTER (WHERE t.resolved_at IS NOT NULL AND t.resolved_at <= t.resolution_due_at) AS met
      FROM tickets t JOIN priorities p ON p.id = t.priority_id JOIN users u ON u.id = t.assignee_id
      WHERE ${w} GROUP BY u.id, u.display_name ORDER BY resolved DESC, name`;
    const out = rows.map((r) => ({
      analystId: r.id,
      analyst: r.name,
      open: num(r.open),
      resolved: num(r.resolved),
      avgResolutionHours: r.avg_h === null ? null : Math.round(Number(r.avg_h) * 10) / 10,
      slaPct: pct(num(r.met), num(r.resolved)),
    }));
    return {
      report: 'team-performance',
      filters: f,
      totals: { analysts: out.length, resolved: out.reduce((a, r) => a + r.resolved, 0) },
      series: [{ key: 'resolvedByAnalyst', points: out.map((r) => ({ x: r.analyst, y: r.resolved })) }],
      rows: out,
    };
  }

  private async categoryAnalysis(f: ReportFilters): Promise<ReportResult> {
    const w = this.where(f);
    const rows = await this.prisma.$queryRaw<
      { name: string | null; n: bigint; avg_h: number | null; breached: bigint; due: bigint }[]
    >`
      SELECT c.name, COUNT(*) AS n,
        AVG(EXTRACT(EPOCH FROM (t.resolved_at - t.created_at)) / 3600.0) FILTER (WHERE t.resolved_at IS NOT NULL) AS avg_h,
        COUNT(*) FILTER (WHERE t.resolved_at > t.resolution_due_at
                           OR (${OPEN} AND t.resolution_due_at < now())) AS breached,
        COUNT(*) FILTER (WHERE t.resolution_due_at IS NOT NULL) AS due
      FROM tickets t JOIN priorities p ON p.id = t.priority_id LEFT JOIN categories c ON c.id = t.category_id
      WHERE ${w} GROUP BY c.name ORDER BY n DESC`;
    const out = rows.map((r) => ({
      category: r.name ?? 'Uncategorized',
      tickets: num(r.n),
      avgResolutionHours: r.avg_h === null ? null : Math.round(Number(r.avg_h) * 10) / 10,
      breachRatePct: num(r.due) === 0 ? 0 : Math.round((num(r.breached) / num(r.due)) * 1000) / 10,
    }));
    return {
      report: 'category-analysis',
      filters: f,
      totals: { categories: out.length, tickets: out.reduce((a, r) => a + r.tickets, 0) },
      series: [{ key: 'volume', points: out.map((r) => ({ x: r.category, y: r.tickets })) }],
      rows: out,
    };
  }

  /** Open tickets matching the same filters, for the Open Tickets CSV export. */
  async openTicketRows(user: AuthUser, filters: ReportFilters) {
    const f = this.scope(user, filters);
    const w = this.where(f);
    return this.prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT t.reference, t.title, t.status::text AS status, p.code AS priority, c.name AS category,
             tm.name AS team, u.display_name AS assignee, t.created_at, t.resolution_due_at
      FROM tickets t JOIN priorities p ON p.id = t.priority_id JOIN teams tm ON tm.id = t.team_id
      LEFT JOIN categories c ON c.id = t.category_id LEFT JOIN users u ON u.id = t.assignee_id
      WHERE ${OPEN} AND ${w} ORDER BY t.created_at DESC LIMIT 50000`;
  }

  /** Personal workload and SLA summary for analysts/team leads (FR-025). */
  async personalSummary(user: AuthUser) {
    const now = new Date();
    // Same filters the Home tiles link to (GET /tickets), so each count equals the list it opens.
    const mineOpen: Prisma.TicketWhereInput = { assigneeId: user.id, status: { notIn: ['RESOLVED', 'CLOSED'] } };
    // Unassigned NEW tickets the user can see — same filter as the Queue "Unassigned" tab.
    const unassigned: Prisma.TicketWhereInput = {
      AND: [TicketAccessPolicy.scopeWhere(user), { assigneeId: null, status: 'NEW' }],
    };
    const [openAssigned, onHold, unassignedCount, atRisk, breached] = await Promise.all([
      this.prisma.ticket.count({ where: mineOpen }),
      this.prisma.ticket.count({ where: { assigneeId: user.id, status: 'PENDING_USER' } }),
      this.prisma.ticket.count({ where: unassigned }),
      this.prisma.ticket.count({ where: { AND: [mineOpen, await this.sla.stateWhere('AT_RISK')] } }),
      this.prisma.ticket.count({ where: { AND: [mineOpen, await this.sla.stateWhere('BREACHED')] } }),
    ]);
    const since = new Date(now.getTime() - 30 * 86_400_000);
    const [r] = await this.prisma.$queryRaw<{ resolved: bigint; met: bigint }[]>`
      SELECT COUNT(*) AS resolved, COUNT(*) FILTER (WHERE resolved_at <= resolution_due_at) AS met
      FROM tickets WHERE assignee_id = ${user.id}::uuid AND resolved_at >= ${since}`;
    const [f] = await this.prisma.$queryRaw<{ responded: bigint; met: bigint }[]>`
      SELECT COUNT(*) AS responded, COUNT(*) FILTER (WHERE first_responded_at <= response_due_at) AS met
      FROM tickets WHERE assignee_id = ${user.id}::uuid AND first_responded_at >= ${since}`;
    const resolutionCompliancePct = pct(num(r.met), num(r.resolved));
    return {
      openAssigned,
      onHold,
      unassigned: unassignedCount,
      atRisk,
      breached,
      resolvedSince: since.toISOString(),
      resolvedLast30Days: num(r.resolved),
      respondedLast30Days: num(f.responded),
      responseCompliancePct: pct(num(f.met), num(f.responded)),
      resolutionCompliancePct,
      /** @deprecated use resolutionCompliancePct */
      slaCompliancePct: resolutionCompliancePct,
    };
  }
}
