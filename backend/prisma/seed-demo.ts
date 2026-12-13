/**
 * Demo data for dashboards and manual testing (quickstart): 3 teams, 2 team leads, 8 analysts,
 * 30 requesters and ~200 tickets over the last 90 days with realistic SLA outcomes. Idempotent.
 *
 *   docker compose exec backend npm run seed:demo        (or: npm run seed:demo -w backend)
 */
import { PrismaClient, type TicketStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { seedBaseline } from './seed';
import { computeDueTimes, type SlaCalendar } from '../src/sla/sla-calculator';

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'DemoPassword123';
const TICKETS = Number(process.env.SEED_DEMO_TICKETS ?? 200);

const TEAMS: Record<string, string[]> = {
  'Service Desk': ['Hardware', 'Software', 'Access', 'Network', 'Other'],
  'Network Ops': ['VPN', 'Wi-Fi', 'Firewall'],
  Applications: ['ERP', 'CRM', 'Email'],
};
const TITLES = [
  'Laptop will not boot', 'Cannot connect to VPN', 'Password reset needed', 'Outlook keeps crashing',
  'Printer jammed on floor 3', 'Request access to finance share', 'Wi-Fi drops in meeting room',
  'ERP report is slow', 'CRM login error', 'New starter laptop setup', 'Monitor flickering',
  'Teams calls dropping', 'Shared mailbox access', 'Software licence request', 'Firewall rule change',
];

// Deterministic PRNG so repeated runs on a fresh DB give the same data.
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

async function main() {
  const prisma = new PrismaClient();
  try {
    if (await prisma.systemSetting.findUnique({ where: { key: 'demo.seeded' } })) {
      console.log('[demo] already seeded — nothing to do');
      return;
    }
    await seedBaseline(prisma, { log: (m) => console.log(`[demo] ${m}`) });
    const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

    const teams = [];
    for (const [name, cats] of Object.entries(TEAMS)) {
      const team = await prisma.team.upsert({ where: { name }, create: { name }, update: {} });
      for (const c of cats) {
        await prisma.category.upsert({ where: { teamId_name: { teamId: team.id, name: c } }, create: { name: c, teamId: team.id }, update: {} });
      }
      teams.push(team);
    }
    const user = (email: string, displayName: string, role: 'REQUESTER' | 'ANALYST' | 'TEAM_LEAD', teamId: string | null) =>
      prisma.user.upsert({
        where: { email },
        create: { email, displayName, role, teamId, status: 'ACTIVE', passwordHash: hash },
        update: {},
      });

    const leads = [await user('lead.desk@demo.local', 'Dana Lead', 'TEAM_LEAD', teams[0].id), await user('lead.net@demo.local', 'Nick Lead', 'TEAM_LEAD', teams[1].id)];
    const analysts = [];
    for (let i = 1; i <= 8; i++) {
      analysts.push(await user(`analyst${i}@demo.local`, `Analyst ${i}`, 'ANALYST', teams[i % 3].id));
    }
    const requesters = [];
    for (let i = 1; i <= 30; i++) requesters.push(await user(`requester${i}@demo.local`, `Requester ${i}`, 'REQUESTER', null));

    const policy = await prisma.slaPolicy.findFirstOrThrow({ where: { isActive: true }, include: { targets: true } });
    const cal: SlaCalendar = {
      timeZone: policy.timeZone, businessDays: policy.businessDays, businessStart: policy.businessStart,
      businessEnd: policy.businessEnd, holidays: policy.holidays,
    };
    const categories = await prisma.category.findMany({ where: { active: true } });
    const now = Date.now();
    const statusPool: TicketStatus[] = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_USER', 'RESOLVED', 'CLOSED', 'CLOSED', 'CLOSED', 'RESOLVED', 'IN_PROGRESS'];

    for (let i = 0; i < TICKETS; i++) {
      const createdAt = new Date(now - Math.floor(rand() * 90 * 86_400_000));
      const priorityId = 1 + Math.floor(rand() * 4);
      const category = pick(categories);
      const target = policy.targets.find((t) => t.priorityId === priorityId)!;
      const due = computeDueTimes(createdAt, target, cal);
      let status = pick(statusPool);
      const ageH = (now - createdAt.getTime()) / 3_600_000;
      if (ageH < 2) status = 'NEW';
      const teamAnalysts = analysts.filter((a) => a.teamId === category.teamId);
      const assignee = status === 'NEW' ? null : pick(teamAnalysts.length ? teamAnalysts : analysts);
      const late = rand() < 0.2; // ~80% SLA compliance
      const span = due.resolutionDueAt.getTime() - createdAt.getTime();
      const resolvedAt = ['RESOLVED', 'CLOSED'].includes(status)
        ? new Date(Math.min(now, createdAt.getTime() + span * (late ? 1.3 : 0.3 + rand() * 0.6)))
        : null;
      const firstRespondedAt = status === 'NEW' ? null : new Date(createdAt.getTime() + (due.responseDueAt.getTime() - createdAt.getTime()) * (late ? 1.2 : 0.5));
      const [{ nextval }] = await prisma.$queryRaw<{ nextval: bigint }[]>`SELECT nextval('ticket_reference_seq')`;
      await prisma.ticket.create({
        data: {
          reference: `SR-${String(nextval).padStart(6, '0')}`,
          title: pick(TITLES),
          description: 'Demo ticket generated by seed-demo.ts',
          status,
          priorityId,
          categoryId: category.id,
          teamId: category.teamId,
          requesterId: pick(requesters).id,
          assigneeId: assignee?.id ?? null,
          source: rand() < 0.3 ? 'EMAIL' : 'PORTAL',
          slaPolicyId: policy.id,
          ...due,
          firstRespondedAt: firstRespondedAt && firstRespondedAt.getTime() < now ? firstRespondedAt : null,
          slaPausedAt: status === 'PENDING_USER' ? new Date(now - 3_600_000) : null,
          resolvedAt,
          closedAt: status === 'CLOSED' && resolvedAt ? new Date(Math.min(now, resolvedAt.getTime() + 86_400_000)) : null,
          createdAt,
        },
      });
    }
    await prisma.systemSetting.create({ data: { key: 'demo.seeded', value: true } });
    console.log(`[demo] created ${TICKETS} tickets`);
    console.log(`[demo] password for all demo users: ${DEMO_PASSWORD}`);
    console.log(`[demo] team leads: ${leads.map((l) => l.email).join(', ')}`);
    console.log(`[demo] analysts: analyst1..8@demo.local · requesters: requester1..30@demo.local`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
