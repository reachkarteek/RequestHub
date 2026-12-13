import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';

export const SETTING_KEYS = {
  aiEnabled: 'ai.enabled',
  supportAddress: 'email.support_address',
  defaultTeamId: 'tickets.default_team_id',
  autoCloseBusinessDays: 'tickets.auto_close_business_days',
  slaAtRiskThreshold: 'sla.at_risk_threshold',
} as const;

const DEFAULTS: Record<string, unknown> = {
  [SETTING_KEYS.aiEnabled]: true,
  [SETTING_KEYS.autoCloseBusinessDays]: 5,
  [SETTING_KEYS.slaAtRiskThreshold]: 0.2,
};

const TTL_MS = 15_000;

/** Key/value system settings with a short in-process cache. */
@Injectable()
export class SettingsService {
  private cache = new Map<string, { value: unknown; at: number }>();

  constructor(private readonly prisma: PrismaService) {}

  async get<T>(key: string, fallback?: T): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
    const row = await this.prisma.systemSetting.findUnique({ where: { key } });
    const value = (row?.value ?? fallback ?? DEFAULTS[key]) as T;
    this.cache.set(key, { value, at: Date.now() });
    return value;
  }

  async set(key: string, value: unknown): Promise<void> {
    await this.prisma.systemSetting.upsert({
      where: { key },
      create: { key, value: value as Prisma.InputJsonValue },
      update: { value: value as Prisma.InputJsonValue },
    });
    this.cache.delete(key);
  }

  invalidate(): void {
    this.cache.clear();
  }
}
