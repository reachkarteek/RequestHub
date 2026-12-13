import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { AutoCloseJob } from '../../src/jobs/auto-close.job';
import { NotificationsService } from '../../src/email/notifications/notifications.service';

describe('Lifecycle automation (FR-013, FR-016)', () => {
  let t: TestApp;
  let req: TestUser;
  let anl: TestUser;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDb(t.prisma);
    jest.spyOn(t.app.get(NotificationsService), 'notify').mockResolvedValue(null);
    req = await createUser(t.prisma, 'REQUESTER');
    anl = await createUser(t.prisma, 'ANALYST');
  });
  afterAll(() => t.close());

  async function ticketIn(status: 'PENDING_USER' | 'RESOLVED', resolvedAt?: Date) {
    const team = await t.prisma.team.findFirstOrThrow({ where: { name: 'Service Desk' } });
    const n = Math.floor(Math.random() * 1e6);
    return t.prisma.ticket.create({
      data: {
        reference: `SR-9${String(n).padStart(5, '0')}`,
        title: 'Auto',
        description: 'Auto',
        priorityId: 3,
        teamId: team.id,
        requesterId: req.user.id,
        assigneeId: anl.user.id,
        status,
        resolvedAt: resolvedAt ?? null,
      },
    });
  }

  it("a requester's public comment moves PENDING_USER back to IN_PROGRESS", async () => {
    const tk = await ticketIn('PENDING_USER');
    const res = await t.http().post(`/api/v1/tickets/${tk.id}/comments`).set(req.auth).field('body', 'Here are the logs');
    expect(res.status).toBe(201);
    const after = await t.prisma.ticket.findUniqueOrThrow({ where: { id: tk.id } });
    expect(after.status).toBe('IN_PROGRESS');
    const audit = await t.prisma.auditEntry.findFirst({
      where: { entityId: tk.id, action: 'ticket.status_changed' },
      orderBy: { id: 'desc' },
    });
    expect(audit).toMatchObject({ source: 'SYSTEM', actorId: null });
  });

  it('a staff comment does not resume a PENDING_USER ticket', async () => {
    const tk = await ticketIn('PENDING_USER');
    await t.http().post(`/api/v1/tickets/${tk.id}/comments`).set(anl.auth).field('body', 'Still waiting');
    expect((await t.prisma.ticket.findUniqueOrThrow({ where: { id: tk.id } })).status).toBe('PENDING_USER');
  });

  it('auto-closes RESOLVED tickets after 5 business days, audited as SYSTEM', async () => {
    const now = new Date('2026-12-14T12:00:00Z'); // Monday
    const old = await ticketIn('RESOLVED', new Date('2026-12-04T12:00:00Z')); // previous Friday-week
    const recent = await ticketIn('RESOLVED', new Date('2026-12-10T12:00:00Z')); // Thursday
    const closed = await t.app.get(AutoCloseJob).run(now);
    expect(closed).toBeGreaterThanOrEqual(1);
    const o = await t.prisma.ticket.findUniqueOrThrow({ where: { id: old.id } });
    const r = await t.prisma.ticket.findUniqueOrThrow({ where: { id: recent.id } });
    expect(o.status).toBe('CLOSED');
    expect(o.closedAt).not.toBeNull();
    expect(r.status).toBe('RESOLVED');
    const audit = await t.prisma.auditEntry.findFirst({
      where: { entityId: old.id, action: 'ticket.status_changed' },
      orderBy: { id: 'desc' },
    });
    expect(audit).toMatchObject({ source: 'SYSTEM', actorId: null });
  });
});
