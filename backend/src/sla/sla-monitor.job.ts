import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { SlaEventType, SlaTargetKind } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { JobsService } from '../jobs/jobs.service';
import { NotificationsService } from '../email/notifications/notifications.service';
import { SlaService } from './sla.service';

export const SLA_MONITOR_JOB = 'sla.monitor';
const LOOKAHEAD_MS = 7 * 86_400_000;

/**
 * Every minute: records AT_RISK / BREACHED events per target and notifies the assignee and the
 * team's leads exactly once per (ticket, type, target) (FR-020).
 */
@Injectable()
export class SlaMonitorJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(SlaMonitorJob.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly sla: SlaService,
    private readonly notifications: NotificationsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.jobs.work(SLA_MONITOR_JOB, async () => {
      await this.run();
    }, { retryLimit: 0 });
    await this.jobs.every(SLA_MONITOR_JOB, 60);
  }

  /** Returns the number of new events recorded. */
  async run(now = new Date()): Promise<number> {
    const horizon = new Date(now.getTime() + LOOKAHEAD_MS);
    const candidates = await this.prisma.ticket.findMany({
      where: {
        status: { notIn: ['RESOLVED', 'CLOSED'] },
        slaPausedAt: null,
        slaPolicyId: { not: null },
        OR: [{ resolutionDueAt: { lte: horizon } }, { firstRespondedAt: null, responseDueAt: { lte: horizon } }],
      },
    });
    let recorded = 0;
    for (const t of candidates) {
      const c = await this.sla.compute(t, now);
      if (!c) continue;
      const events: [SlaEventType, SlaTargetKind][] = [];
      for (const [kind, st] of [['RESPONSE', c.result.response], ['RESOLUTION', c.result.resolution]] as const) {
        if (st === 'at_risk') events.push(['AT_RISK', kind]);
        if (st === 'breached') events.push(['BREACHED', kind]);
      }
      for (const [type, target] of events) {
        const res = await this.prisma.slaEvent.createMany({
          data: [{ ticketId: t.id, type, target, occurredAt: now }],
          skipDuplicates: true,
        });
        if (res.count === 0) continue;
        recorded++;
        await this.notify(t, type, target);
      }
    }
    if (recorded) this.logger.log({ recorded }, 'SLA events recorded');
    return recorded;
  }

  private async notify(
    t: { id: string; reference: string; title: string; teamId: string; assigneeId: string | null },
    type: SlaEventType,
    target: SlaTargetKind,
  ): Promise<void> {
    const leads = await this.prisma.user.findMany({
      where: { teamId: t.teamId, role: 'TEAM_LEAD', status: 'ACTIVE' },
      select: { id: true },
    });
    const recipients = new Set([...(t.assigneeId ? [t.assigneeId] : []), ...leads.map((l) => l.id)]);
    const breached = type === 'BREACHED';
    const what = target === 'RESPONSE' ? 'response' : 'resolution';
    for (const recipientId of recipients) {
      await this.notifications.notify({
        recipientId,
        event: breached ? 'sla.breached' : 'sla.at_risk',
        ticketId: t.id,
        subject: `[${t.reference}] SLA ${breached ? 'breached' : 'at risk'}: ${what}`,
        template: breached ? 'sla-breached' : 'sla-at-risk',
        data: { reference: t.reference, title: t.title, target: what, link: `/tickets/${t.reference}` },
      });
    }
  }
}
