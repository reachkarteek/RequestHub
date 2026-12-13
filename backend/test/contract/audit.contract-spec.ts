import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { expectContract } from '../support/openapi-validator';

describe('GET /audit (US7, FR-033)', () => {
  let t: TestApp;
  let admin: TestUser;
  let req: TestUser;
  let ticketId: string;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDb(t.prisma);
    admin = await createUser(t.prisma, 'ADMIN');
    req = await createUser(t.prisma, 'REQUESTER');
    const res = await t.http().post('/api/v1/tickets').set(req.auth).field('title', 'Audit me').field('description', 'x').field('priorityCode', 'P3');
    ticketId = res.body.id;
    await t.http().patch(`/api/v1/tickets/${ticketId}`).set(req.auth).send({ version: res.body.version, title: 'Audit me (edited)' });
  });
  afterAll(() => t.close());

  it('filters by entity and shows actor, before/after values', async () => {
    const res = await t.http().get('/api/v1/audit').query({ entityType: 'ticket', entityId: ticketId }).set(admin.auth);
    expect(res.status).toBe(200);
    expectContract('GET', '/audit', res);
    const actions = res.body.items.map((e: { action: string }) => e.action);
    expect(actions).toEqual(['ticket.updated', 'ticket.created']);
    const upd = res.body.items[0];
    expect(upd).toMatchObject({
      actor: { id: req.user.id },
      actorRole: 'REQUESTER',
      before: { title: 'Audit me' },
      after: { title: 'Audit me (edited)' },
      source: 'PORTAL',
    });
    expect(upd.requestId).toBeTruthy();
  });

  it('filters by actor, action prefix and date range, with pagination', async () => {
    const byActor = await t.http().get('/api/v1/audit').query({ actorId: req.user.id, action: 'ticket.', pageSize: 1 }).set(admin.auth);
    expect(byActor.body).toMatchObject({ page: 1, pageSize: 1, total: 2 });
    const future = await t.http().get('/api/v1/audit').query({ from: '2099-01-01T00:00:00Z' }).set(admin.auth);
    expect(future.body.total).toBe(0);
  });

  it('is admin-only', async () => {
    const res = await t.http().get('/api/v1/audit').set(req.auth);
    expect(res.status).toBe(403);
    expectContract('GET', '/audit', res);
  });

  it('exposes no endpoint that modifies audit entries', async () => {
    for (const method of ['put', 'patch', 'delete'] as const) {
      const res = await t.http()[method]('/api/v1/audit/1').set(admin.auth);
      expect(res.status).toBe(404);
    }
  });
});
