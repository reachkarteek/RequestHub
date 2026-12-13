import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { expectContract } from '../support/openapi-validator';
import { captureNotifications } from '../support/capture';

describe('Ticket lifecycle endpoints (US2, FR-013, FR-014)', () => {
  let t: TestApp;
  let req: TestUser;
  let anl: TestUser;
  let anl2: TestUser;
  let lead: TestUser;
  let outsider: TestUser;
  let mail: ReturnType<typeof captureNotifications>;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDb(t.prisma);
    mail = captureNotifications(t.app);
    req = await createUser(t.prisma, 'REQUESTER');
    anl = await createUser(t.prisma, 'ANALYST');
    anl2 = await createUser(t.prisma, 'ANALYST');
    lead = await createUser(t.prisma, 'TEAM_LEAD');
    const otherTeam = await t.prisma.team.create({ data: { name: 'Network Ops' } });
    outsider = await createUser(t.prisma, 'ANALYST', { teamId: otherTeam.id });
  });
  afterAll(async () => {
    mail.restore();
    await t.close();
  });

  const newTicket = async () =>
    (
      await t
        .http()
        .post('/api/v1/tickets')
        .set(req.auth)
        .field('title', 'VPN drops')
        .field('description', 'Disconnects every 10 minutes')
        .field('priorityCode', 'P2')
    ).body;

  const assign = (u: TestUser, id: string, assigneeId: string, version: number) =>
    t.http().put(`/api/v1/tickets/${id}/assignment`).set(u.auth).send({ assigneeId, version });
  const transition = (u: TestUser, id: string, action: string, version: number, comment?: string) =>
    t.http().post(`/api/v1/tickets/${id}/transitions`).set(u.auth).send({ action, version, comment });

  it('walks a ticket through the full lifecycle with a complete timeline', async () => {
    let tk = await newTicket();
    let res = await assign(lead, tk.id, anl.user.id, tk.version);
    expect(res.status).toBe(200);
    expectContract('PUT', '/tickets/{ticketId}/assignment', res);
    expect(res.body).toMatchObject({ status: 'ASSIGNED', assignee: { id: anl.user.id } });

    const allowed = await t.http().get(`/api/v1/tickets/${tk.id}/transitions`).set(anl.auth);
    expectContract('GET', '/tickets/{ticketId}/transitions', allowed);
    expect(allowed.body).toEqual(['start']);

    res = await transition(anl, tk.id, 'start', res.body.version);
    expect(res.status).toBe(200);
    expectContract('POST', '/tickets/{ticketId}/transitions', res);
    expect(res.body.status).toBe('IN_PROGRESS');

    mail.clear();
    res = await transition(anl, tk.id, 'request_info', res.body.version, 'Which VPN client version?');
    expect(res.body.status).toBe('PENDING_USER');
    expect(mail.calls.some((c) => c.recipientId === req.user.id && c.event === 'ticket.status_changed')).toBe(true);

    // Requester reply resumes the ticket automatically.
    await t.http().post(`/api/v1/tickets/${tk.id}/comments`).set(req.auth).field('body', 'Version 5.2');
    tk = (await t.http().get(`/api/v1/tickets/${tk.id}`).set(anl.auth)).body;
    expect(tk.status).toBe('IN_PROGRESS');

    res = await transition(anl, tk.id, 'resolve', tk.version, 'Upgraded client to 5.3');
    expect(res.body.status).toBe('RESOLVED');

    const reqView = await t.http().get(`/api/v1/tickets/${tk.id}`).set(req.auth);
    expect(reqView.body.allowedActions.sort()).toEqual(['close', 'reopen']);
    res = await transition(req, tk.id, 'close', reqView.body.version);
    expect(res.body.status).toBe('CLOSED');

    const timeline = await t.http().get(`/api/v1/tickets/${tk.id}/timeline`).set(anl.auth);
    expect(timeline.status).toBe(200);
    expectContract('GET', '/tickets/{ticketId}/timeline', timeline);
    const statuses = timeline.body
      .filter((e: { action: string }) => e.action === 'ticket.status_changed')
      .map((e: { details: { after: { status: string } } }) => e.details.after.status);
    expect(statuses).toEqual(['IN_PROGRESS', 'PENDING_USER', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']);
    expect(timeline.body.some((e: { action: string }) => e.action === 'ticket.assigned')).toBe(true);
  });

  it('rejects an illegal transition with 422', async () => {
    const tk = await newTicket();
    const res = await transition(lead, tk.id, 'close', tk.version);
    expect(res.status).toBe(422);
    expectContract('POST', '/tickets/{ticketId}/transitions', res);
    expect(res.body.type).toMatch(/invalid-transition$/);
  });

  it('requires a comment to request info or resolve', async () => {
    const tk = await newTicket();
    const a = await assign(lead, tk.id, anl.user.id, tk.version);
    const s = await transition(anl, tk.id, 'start', a.body.version);
    const res = await transition(anl, tk.id, 'resolve', s.body.version);
    expect(res.status).toBe(400);
  });

  it('returns 409 on a stale version (concurrent edit)', async () => {
    const tk = await newTicket();
    await assign(lead, tk.id, anl.user.id, tk.version);
    const stale = await assign(lead, tk.id, anl2.user.id, tk.version);
    expect(stale.status).toBe(409);
    expectContract('PUT', '/tickets/{ticketId}/assignment', stale);
  });

  describe('assignment rules', () => {
    it('analysts can self-assign unassigned NEW tickets in their team via "me"', async () => {
      const tk = await newTicket();
      const res = await assign(anl, tk.id, 'me', tk.version);
      expect(res.status).toBe(200);
      expect(res.body.assignee.id).toBe(anl.user.id);
    });

    it('analysts cannot assign tickets to others', async () => {
      const tk = await newTicket();
      expect((await assign(anl, tk.id, anl2.user.id, tk.version)).status).toBe(403);
    });

    it('rejects assignees outside the ticket team with 422', async () => {
      const tk = await newTicket();
      const res = await assign(lead, tk.id, outsider.user.id, tk.version);
      expect(res.status).toBe(422);
      expectContract('PUT', '/tickets/{ticketId}/assignment', res);
    });

    it('reassigning IN_PROGRESS / PENDING_USER keeps status and clears needsReassignment', async () => {
      const tk = await newTicket();
      let res = await assign(lead, tk.id, anl.user.id, tk.version);
      res = await transition(anl, tk.id, 'start', res.body.version);
      await t.prisma.ticket.update({ where: { id: tk.id }, data: { needsReassignment: true } });
      res = await assign(lead, tk.id, anl2.user.id, res.body.version);
      expect(res.body).toMatchObject({ status: 'IN_PROGRESS', needsReassignment: false, assignee: { id: anl2.user.id } });

      res = await transition(anl2, tk.id, 'request_info', res.body.version, 'Need logs');
      res = await assign(lead, tk.id, anl.user.id, res.body.version);
      expect(res.body).toMatchObject({ status: 'PENDING_USER', assignee: { id: anl.user.id } });
    });

    it('requesters cannot assign', async () => {
      const tk = await newTicket();
      expect((await assign(req, tk.id, anl.user.id, tk.version)).status).toBe(403);
    });
  });

  describe('PATCH /tickets/{id}', () => {
    it('requires version and lets requesters edit title/description only while NEW', async () => {
      const tk = await newTicket();
      const ok = await t
        .http()
        .patch(`/api/v1/tickets/${tk.id}`)
        .set(req.auth)
        .send({ version: tk.version, title: 'VPN drops every 10 min' });
      expect(ok.status).toBe(200);
      expectContract('PATCH', '/tickets/{ticketId}', ok);
      expect(ok.body.title).toBe('VPN drops every 10 min');

      const prio = await t.http().patch(`/api/v1/tickets/${tk.id}`).set(req.auth).send({ version: ok.body.version, priorityCode: 'P1' });
      expect(prio.status).toBe(403);

      const a = await assign(lead, tk.id, anl.user.id, ok.body.version);
      const late = await t.http().patch(`/api/v1/tickets/${tk.id}`).set(req.auth).send({ version: a.body.version, title: 'x' });
      expect(late.status).toBe(403);
    });

    it('returns 409 for a stale version', async () => {
      const tk = await newTicket();
      await t.http().patch(`/api/v1/tickets/${tk.id}`).set(anl.auth).send({ version: tk.version, priorityCode: 'P1' });
      const res = await t.http().patch(`/api/v1/tickets/${tk.id}`).set(anl.auth).send({ version: tk.version, priorityCode: 'P4' });
      expect(res.status).toBe(409);
      expectContract('PATCH', '/tickets/{ticketId}', res);
    });
  });

  it('timeline hides internal notes from requesters', async () => {
    const tk = await newTicket();
    await t.http().post(`/api/v1/tickets/${tk.id}/comments`).set(anl.auth).field('body', 'secret').field('visibility', 'INTERNAL');
    const reqTl = await t.http().get(`/api/v1/tickets/${tk.id}/timeline`).set(req.auth);
    const staffTl = await t.http().get(`/api/v1/tickets/${tk.id}/timeline`).set(anl.auth);
    const internalCount = (list: { details: { after?: { visibility?: string } } }[]) =>
      list.filter((e) => e.details.after?.visibility === 'INTERNAL').length;
    expect(internalCount(reqTl.body)).toBe(0);
    expect(internalCount(staffTl.body)).toBe(1);
  });
});
