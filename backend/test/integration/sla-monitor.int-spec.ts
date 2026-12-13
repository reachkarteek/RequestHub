import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { SlaMonitorJob } from '../../src/sla/sla-monitor.job';
import { NotificationsService, type NotifyInput } from '../../src/email/notifications/notifications.service';
import { TicketLifecycleService } from '../../src/tickets/ticket-lifecycle.service';
import { AssignmentService } from '../../src/tickets/assignment.service';

describe('SLA monitor & pause (FR-019, FR-020)', () => {
  let t: TestApp;
  let req: TestUser;
  let anl: TestUser;
  let lead: TestUser;
  const sent: NotifyInput[] = [];

  beforeAll(async () => {
    t = await createTestApp();
    await resetDb(t.prisma);
    jest.spyOn(t.app.get(NotificationsService), 'notify').mockImplementation(async (i) => {
      sent.push(i);
      return 'x';
    });
    req = await createUser(t.prisma, 'REQUESTER');
    anl = await createUser(t.prisma, 'ANALYST');
    lead = await createUser(t.prisma, 'TEAM_LEAD');
  });
  afterAll(() => t.close());

  async function p1Ticket() {
    const res = await t
      .http()
      .post('/api/v1/tickets')
      .set(req.auth)
      .field('title', 'Server down')
      .field('description', 'Production outage')
      .field('priorityCode', 'P1');
    await t.app.get(AssignmentService).assign(lead.user as never, res.body.id, anl.user.id, res.body.version);
    return { id: res.body.id as string, created: new Date(res.body.createdAt) };
  }

  it('emits one AT_RISK and one BREACHED notification per target to assignee and team lead', async () => {
    const { id, created } = await p1Ticket(); // P1: response 60 / resolution 240 calendar minutes
    await t.prisma.ticket.update({ where: { id }, data: { firstRespondedAt: created } });
    const job = t.app.get(SlaMonitorJob);
    sent.length = 0;

    const atRisk = new Date(created.getTime() + 200 * 60_000); // 40 of 240 min left (< 20%)
    expect(await job.run(atRisk)).toBeGreaterThanOrEqual(1);
    await job.run(new Date(atRisk.getTime() + 60_000)); // repeated run: no duplicates
    const risk = sent.filter((s) => s.event === 'sla.at_risk' && s.ticketId === id);
    expect(risk.map((s) => s.recipientId).sort()).toEqual([anl.user.id, lead.user.id].sort());

    const breach = new Date(created.getTime() + 241 * 60_000);
    await job.run(breach);
    await job.run(new Date(breach.getTime() + 60_000));
    const br = sent.filter((s) => s.event === 'sla.breached' && s.ticketId === id);
    expect(br).toHaveLength(2);
    const events = await t.prisma.slaEvent.findMany({ where: { ticketId: id } });
    expect(events.map((e) => `${e.type}:${e.target}`).sort()).toEqual(['AT_RISK:RESOLUTION', 'BREACHED:RESOLUTION']);
  });

  it('time spent in PENDING_USER extends due times', async () => {
    const { id } = await p1Ticket();
    const lifecycle = t.app.get(TicketLifecycleService);
    const anlAuth = { ...anl.user, mustChangePassword: false } as never;
    let tk = await lifecycle.apply(anlAuth, id, 'start', (await t.prisma.ticket.findUniqueOrThrow({ where: { id } })).version);
    tk = await lifecycle.apply(anlAuth, id, 'request_info', tk.version, { comment: 'Need details' });
    expect(tk.slaPausedAt).not.toBeNull();
    const dueBefore = tk.resolutionDueAt!.getTime();
    // Simulate 2 hours paused.
    await t.prisma.ticket.update({ where: { id }, data: { slaPausedAt: new Date(Date.now() - 2 * 3_600_000) } });
    tk = await lifecycle.apply(null, id, 'resume', tk.version);
    expect(tk.slaPausedAt).toBeNull();
    const shift = (tk.resolutionDueAt!.getTime() - dueBefore) / 60_000;
    expect(shift).toBeGreaterThanOrEqual(119);
    expect(shift).toBeLessThanOrEqual(121);
    expect(tk.slaPausedSeconds).toBeGreaterThanOrEqual(7190);
  });

  it('a policy change does not alter open tickets', async () => {
    const { id } = await p1Ticket();
    const before = await t.prisma.ticket.findUniqueOrThrow({ where: { id } });
    const newPolicy = await t.prisma.slaPolicy.create({
      data: { name: 'New', timeZone: 'UTC', isActive: false, targets: { create: [{ priorityId: 1, responseMinutes: 5, resolutionMinutes: 10, calendarHours: true }] } },
    });
    await t.prisma.slaPolicy.updateMany({ where: { isActive: true }, data: { isActive: false } });
    await t.prisma.slaPolicy.update({ where: { id: newPolicy.id }, data: { isActive: true } });
    const after = await t.prisma.ticket.findUniqueOrThrow({ where: { id } });
    expect(after.resolutionDueAt).toEqual(before.resolutionDueAt);
    expect(after.slaPolicyId).toBe(before.slaPolicyId);
  });
});
