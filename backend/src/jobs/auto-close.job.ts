import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { SettingsService, SETTING_KEYS } from '../settings/settings.service';
import { addBusinessDays } from '../common/time/business-days';
import { TicketLifecycleService } from '../tickets/ticket-lifecycle.service';
import { JobsService } from './jobs.service';

export const AUTO_CLOSE_JOB = 'tickets.auto-close';

/** Hourly: closes RESOLVED tickets after N business days without response (FR-016). */
@Injectable()
export class AutoCloseJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(AutoCloseJob.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly settings: SettingsService,
    private readonly lifecycle: TicketLifecycleService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.jobs.work(AUTO_CLOSE_JOB, async () => {
      await this.run();
    }, { retryLimit: 0 });
    await this.jobs.every(AUTO_CLOSE_JOB, 3600);
  }

  async run(now = new Date()): Promise<number> {
    const days = await this.settings.get<number>(SETTING_KEYS.autoCloseBusinessDays, 5);
    const policy = await this.prisma.slaPolicy.findFirst({ where: { isActive: true } });
    const cal = {
      timeZone: policy?.timeZone ?? 'UTC',
      businessDays: policy?.businessDays ?? [1, 2, 3, 4, 5],
      holidays: policy?.holidays ?? [],
    };
    const candidates = await this.prisma.ticket.findMany({
      where: { status: 'RESOLVED', resolvedAt: { not: null, lte: now } },
      select: { id: true, version: true, resolvedAt: true },
    });
    let closed = 0;
    for (const t of candidates) {
      if (addBusinessDays(t.resolvedAt!, days, cal) > now) continue;
      try {
        await this.lifecycle.apply(null, t.id, 'close', t.version, { source: 'SYSTEM' });
        closed++;
      } catch (err) {
        this.logger.warn({ ticketId: t.id, err: (err as Error).message }, 'auto-close skipped');
      }
    }
    if (closed) this.logger.log({ closed }, 'auto-closed resolved tickets');
    return closed;
  }
}
