/**
 * Baseline seed (idempotent): initial admin, priorities, default team & categories,
 * default SLA policy, system settings, and optional dev staff (SEED_DEV_USERS=true).
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

export const DEFAULT_TEAM = 'Service Desk';
export const DEFAULT_CATEGORIES = ['Hardware', 'Software', 'Access', 'Network', 'Other'];
export const PRIORITIES = [
  { id: 1, code: 'P1', name: 'Critical', sortOrder: 1 },
  { id: 2, code: 'P2', name: 'High', sortOrder: 2 },
  { id: 3, code: 'P3', name: 'Medium', sortOrder: 3 },
  { id: 4, code: 'P4', name: 'Low', sortOrder: 4 },
];
/** [priorityId, responseMinutes, resolutionMinutes, calendarHours] */
const TARGETS: [number, number, number, boolean][] = [
  [1, 60, 240, true],
  [2, 240, 480, false],
  [3, 480, 1440, false],
  [4, 960, 2400, false],
];

export interface SeedOptions {
  adminEmail?: string;
  adminPassword?: string;
  devUsers?: boolean;
  devPassword?: string;
  timeZone?: string;
  bcryptCost?: number;
  log?: (msg: string) => void;
}

export async function seedBaseline(prisma: PrismaClient, opts: SeedOptions = {}) {
  const log = opts.log ?? (() => undefined);
  const cost = opts.bcryptCost ?? 12;

  for (const p of PRIORITIES) {
    await prisma.priority.upsert({ where: { id: p.id }, create: p, update: { name: p.name, sortOrder: p.sortOrder } });
  }

  const team = await prisma.team.upsert({
    where: { name: DEFAULT_TEAM },
    create: { name: DEFAULT_TEAM, description: 'Default triage team' },
    update: {},
  });
  for (const name of DEFAULT_CATEGORIES) {
    await prisma.category.upsert({
      where: { teamId_name: { teamId: team.id, name } },
      create: { name, teamId: team.id },
      update: {},
    });
  }

  const active = await prisma.slaPolicy.findFirst({ where: { isActive: true } });
  if (!active) {
    await prisma.slaPolicy.create({
      data: {
        name: 'Default SLA',
        timeZone: opts.timeZone ?? 'UTC',
        isActive: true,
        targets: {
          create: TARGETS.map(([priorityId, responseMinutes, resolutionMinutes, calendarHours]) => ({
            priorityId,
            responseMinutes,
            resolutionMinutes,
            calendarHours,
          })),
        },
      },
    });
    log('default SLA policy created');
  }

  const settings: Record<string, unknown> = {
    'ai.enabled': true,
    'tickets.default_team_id': team.id,
    'tickets.auto_close_business_days': 5,
    'sla.at_risk_threshold': 0.2,
  };
  for (const [key, value] of Object.entries(settings)) {
    await prisma.systemSetting.upsert({ where: { key }, create: { key, value: value as never }, update: {} });
  }

  let admin = null;
  if (opts.adminEmail && opts.adminPassword) {
    const email = opts.adminEmail.toLowerCase();
    admin = await prisma.user.findUnique({ where: { email } });
    if (!admin) {
      admin = await prisma.user.create({
        data: {
          email,
          displayName: 'Administrator',
          passwordHash: await bcrypt.hash(opts.adminPassword, cost),
          role: 'ADMIN',
          status: 'ACTIVE',
          teamId: team.id,
        },
      });
      log(`initial administrator created: ${email}`);
    }
  }

  if (opts.devUsers) {
    const pw = opts.devPassword ?? 'DevPassword123';
    const hash = await bcrypt.hash(pw, cost);
    const staff: [string, string, 'TEAM_LEAD' | 'ANALYST'][] = [
      ['lead@srmp.local', 'Team Lead (dev)', 'TEAM_LEAD'],
      ['analyst1@srmp.local', 'Analyst One (dev)', 'ANALYST'],
      ['analyst2@srmp.local', 'Analyst Two (dev)', 'ANALYST'],
    ];
    for (const [email, displayName, role] of staff) {
      await prisma.user.upsert({
        where: { email },
        create: { email, displayName, role, status: 'ACTIVE', teamId: team.id, passwordHash: hash },
        update: {},
      });
    }
    log(`dev staff ready (password: ${pw}): ${staff.map((s) => s[0]).join(', ')}`);
  }

  return { team, admin };
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedBaseline(prisma, {
    adminEmail: process.env.SEED_ADMIN_EMAIL,
    adminPassword: process.env.SEED_ADMIN_PASSWORD,
    devUsers: ['true', '1'].includes((process.env.SEED_DEV_USERS ?? '').toLowerCase()),
    devPassword: process.env.SEED_DEV_PASSWORD,
    timeZone: process.env.SLA_TIME_ZONE,
    log: (m) => console.log(`[seed] ${m}`),
  })
    .then(() => console.log('[seed] complete'))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
