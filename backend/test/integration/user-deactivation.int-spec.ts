import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { NotificationsService, type NotifyInput } from '../../src/email/notifications/notifications.service';

describe('Deactivating an analyst with open tickets (US7 edge case)', () => {
  let t: TestApp;
  let admin: TestUser;
  let lead: TestUser;
  let anl: TestUser;
  let anl2: TestUser;
  const sent: NotifyInput[] = [];

  beforeAll(async () => {
    t = await createTestApp();
    await resetDb(t.prisma);
    jest.spyOn(t.app.get(NotificationsService), 'notify').mockImplementation(async (i) => {
      sent.push(i);
      return 'x';
    });
    admin = await createUser(t.prisma, 'ADMIN');
    lead = await createUser(t.prisma, 'TEAM_LEAD');
    anl = await createUser(t.prisma, 'ANALYST');
    anl2 = await createUser(t.prisma, 'ANALYST');
  });
  afterAll(() => t.close());

  it('keeps status and assignee, flags tickets, notifies team leads once, and blocks sign-in', async () => {
    const req = await createUser(t.prisma, 'REQUESTER');
    const ids: string[] = [];
    for (const title of ['One', 'Two']) {
      const r = await t.http().post('/api/v1/tickets').set(req.auth).field('title', title).field('description', 'x').field('priorityCode', 'P3');
      const a = await t.http().put(`/api/v1/tickets/${r.body.id}/assignment`).set(lead.auth).send({ assigneeId: anl.user.id, version: r.body.version });
      ids.push(a.body.id);
    }
    await t.http().post(`/api/v1/tickets/${ids[1]}/transitions`).set(anl.auth).send({ action: 'start', version: 2 });

    sent.length = 0;
    const res = await t.http().patch(`/api/v1/admin/users/${anl.user.id}`).set(admin.auth).send({ status: 'DEACTIVATED' });
    expect(res.status).toBe(200);

    const tickets = await t.prisma.ticket.findMany({ where: { id: { in: ids } }, orderBy: { reference: 'asc' } });
    expect(tickets.map((x) => [x.status, x.assigneeId, x.needsReassignment])).toEqual([
      ['ASSIGNED', anl.user.id, true],
      ['IN_PROGRESS', anl.user.id, true],
    ]);
    const notices = sent.filter((s) => s.event === 'ticket.needs_reassignment');
    expect(notices).toHaveLength(1);
    expect(notices[0].recipientId).toBe(lead.user.id);
    expect(notices[0].data).toMatchObject({ count: 2 });

    expect((await t.http().get('/api/v1/me').set(anl.auth)).status).toBe(401);

    // Team lead sees them in the reassignment queue; reassigning clears the flag, status unchanged.
    const queue = await t.http().get('/api/v1/tickets').query({ needsReassignment: true }).set(lead.auth);
    expect(queue.body.total).toBe(2);
    const t1 = tickets[1];
    const re = await t.http().put(`/api/v1/tickets/${t1.id}/assignment`).set(lead.auth).send({ assigneeId: anl2.user.id, version: t1.version });
    expect(re.body).toMatchObject({ status: 'IN_PROGRESS', needsReassignment: false, assignee: { id: anl2.user.id } });

    const audit = await t.prisma.auditEntry.count({ where: { action: 'ticket.needs_reassignment', entityId: { in: ids } } });
    expect(audit).toBe(2);
  });
});
