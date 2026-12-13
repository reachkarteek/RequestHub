import { Injectable, OnModuleInit } from '@nestjs/common';
import { Prisma, TicketStatus, type SlaPolicy, type SlaTarget } from '@prisma/client';
import { PrismaService, type Tx } from '../common/prisma/prisma.service';
import { SettingsService, SETTING_KEYS } from '../settings/settings.service';
import { TicketEnrichment } from '../tickets/ticket-enrichment';
import type { SlaInfo, TicketWithRefs } from '../tickets/tickets.mapper';
import {
  computeDueTimes, computeState, extendDue, slaSecondsBetween, type SlaCalendar, type SlaTargetSpec,
} from './sla-calculator';

export interface LoadedPolicy {
  policy: SlaPolicy;
  calendar: SlaCalendar;
  targets: Map<number, SlaTargetSpec>;
}

export const toCalendar = (p: SlaPolicy): SlaCalendar => ({
  timeZone: p.timeZone,
  businessDays: p.businessDays,
  businessStart: p.businessStart,
  businessEnd: p.businessEnd,
  holidays: p.holidays,
});

const toTarget = (t: SlaTarget): SlaTargetSpec => ({
  responseMinutes: t.responseMinutes,
  resolutionMinutes: t.resolutionMinutes,
  calendarHours: t.calendarHours,
});

/**
 * SLA integration (FR-018–FR-020): snapshots the active policy at creation, pauses the clock in
 * PENDING_USER, and derives state for API responses and list filters.
 */
@Injectable()
export class SlaService implements OnModuleInit {
  private readonly cache = new Map<string, LoadedPolicy>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly enrich: TicketEnrichment,
  ) {}

  onModuleInit(): void {
    this.enrich.slaProvider = {
      initialSla: (tx, priorityId) => this.initialSla(tx, priorityId),
      info: (t) => this.info(t),
      stateWhere: (s) => this.stateWhere(s),
      transitionPatch: (tx, t, from, to, now) => this.transitionPatch(tx, t, from, to, now),
    };
  }

  invalidate(): void {
    this.cache.clear();
  }

  async policy(id: string, db: Tx | PrismaService = this.prisma): Promise<LoadedPolicy | null> {
    const hit = this.cache.get(id);
    if (hit) return hit;
    const p = await db.slaPolicy.findUnique({ where: { id }, include: { targets: true } });
    if (!p) return null;
    const loaded = { policy: p, calendar: toCalendar(p), targets: new Map(p.targets.map((t) => [t.priorityId, toTarget(t)])) };
    this.cache.set(id, loaded);
    return loaded;
  }

  threshold(): Promise<number> {
    return this.settings.get<number>(SETTING_KEYS.slaAtRiskThreshold, 0.2);
  }

  async initialSla(tx: Tx, priorityId: number, now = new Date()) {
    const active = await tx.slaPolicy.findFirst({ where: { isActive: true }, select: { id: true } });
    if (!active) return {};
    const loaded = await this.policy(active.id, tx);
    const target = loaded?.targets.get(priorityId);
    if (!loaded || !target) return { slaPolicyId: active.id };
    return { slaPolicyId: active.id, ...computeDueTimes(now, target, loaded.calendar) };
  }

  async compute(t: TicketWithRefs | (Prisma.TicketGetPayload<object>), now = new Date()) {
    if (!t.slaPolicyId) return null;
    const loaded = await this.policy(t.slaPolicyId);
    const target = loaded?.targets.get(t.priorityId);
    if (!loaded || !target) return null;
    const result = computeState(t, target, loaded.calendar, now, await this.threshold());
    return result ? { result, target, loaded } : null;
  }

  async info(t: TicketWithRefs): Promise<SlaInfo | undefined> {
    const c = await this.compute(t);
    if (!c || !t.responseDueAt || !t.resolutionDueAt) return undefined;
    return {
      state: c.result.state,
      responseDueAt: t.responseDueAt.toISOString(),
      resolutionDueAt: t.resolutionDueAt.toISOString(),
      firstRespondedAt: t.firstRespondedAt ? t.firstRespondedAt.toISOString() : null,
      remainingSeconds: c.result.remainingSeconds,
    };
  }

  /** Pause on entry to PENDING_USER; on exit extend due times by the paused SLA time (FR-019). */
  async transitionPatch(
    _tx: Tx,
    t: TicketWithRefs,
    from: TicketStatus,
    to: TicketStatus,
    now: Date,
  ): Promise<Partial<Prisma.TicketUncheckedUpdateManyInput>> {
    if (to === 'PENDING_USER' && !t.slaPausedAt) return { slaPausedAt: now };
    if (from !== 'PENDING_USER' || !t.slaPausedAt) return {};
    const loaded = t.slaPolicyId ? await this.policy(t.slaPolicyId) : null;
    const target = loaded?.targets.get(t.priorityId);
    const patch: Partial<Prisma.TicketUncheckedUpdateManyInput> = { slaPausedAt: null };
    if (!loaded || !target) return patch;
    const paused = Math.max(0, slaSecondsBetween(t.slaPausedAt, now, target.calendarHours, loaded.calendar));
    patch.slaPausedSeconds = t.slaPausedSeconds + paused;
    if (t.resolutionDueAt) patch.resolutionDueAt = extendDue(t.resolutionDueAt, paused, target.calendarHours, loaded.calendar);
    if (t.responseDueAt && !t.firstRespondedAt) {
      patch.responseDueAt = extendDue(t.responseDueAt, paused, target.calendarHours, loaded.calendar);
    }
    return patch;
  }

  /**
   * List filter by SLA state. Uses an SQL approximation of the calculator (wall-clock share of
   * the target window) so filtering stays index-friendly; badges use the exact calculator.
   */
  async stateWhere(state: string): Promise<Prisma.TicketWhereInput> {
    const threshold = await this.threshold();
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM (
        SELECT id, CASE
          WHEN response_due_at IS NULL OR resolution_due_at IS NULL THEN NULL
          WHEN status IN ('RESOLVED','CLOSED') THEN
            CASE WHEN resolved_at > resolution_due_at OR first_responded_at > response_due_at
                 THEN 'BREACHED' ELSE 'MET' END
          WHEN resolution_due_at < COALESCE(sla_paused_at, now())
            OR first_responded_at > response_due_at
            OR (first_responded_at IS NULL AND sla_paused_at IS NULL AND response_due_at < now()) THEN 'BREACHED'
          WHEN sla_paused_at IS NOT NULL THEN 'PAUSED'
          WHEN (resolution_due_at - now()) < (resolution_due_at - created_at) * ${threshold}::float8
            OR (first_responded_at IS NULL
                AND (response_due_at - now()) < (response_due_at - created_at) * ${threshold}::float8) THEN 'AT_RISK'
          ELSE 'ON_TRACK' END AS s
        FROM tickets
      ) x WHERE s = ${state}
      LIMIT 20000`;
    return { id: { in: rows.map((r) => r.id) } };
  }
}
