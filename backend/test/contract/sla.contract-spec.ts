import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { expectContract } from '../support/openapi-validator';

const policy = (overrides: Record<string, unknown> = {}) => ({
  name: 'Fast test policy',
  timeZone: 'UTC',
  businessDays: [1, 2, 3, 4, 5, 6, 7],
  businessStart: '00:00',
  businessEnd: '23:59',
  holidays: [],
  targets: [
    { priorityCode: 'P1', responseMinutes: 30, resolutionMinutes: 120, calendarHours: true },
    { priorityCode: 'P2', responseMinutes: 2, resolutionMinutes: 5, calendarHours: true },
    { priorityCode: 'P3', responseMinutes: 60, resolutionMinutes: 240 },
    { priorityCode: 'P4', responseMinutes: 120, resolutionMinutes: 480 },
  ],
  ...overrides,
});

describe('SLA policies & ticket SLA (US3, FR-018, FR-019)', () => {
  let t: TestApp;
  let admin: TestUser;
  let anl: TestUser;
  let req: TestUser;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDb(t.prisma);
    admin = await createUser(t.prisma, 'ADMIN');
    anl = await createUser(t.prisma, 'ANALYST');
    req = await createUser(t.prisma, 'REQUESTER');
  });
  afterAll(() => t.close());

  it('GET /admin/sla-policies lists the seeded active policy (ADM only)', async () => {
    const res = await t.http().get('/api/v1/admin/sla-policies').set(admin.auth);
    expect(res.status).toBe(200);
    expectContract('GET', '/admin/sla-policies', res);
    expect(res.body.filter((p: { isActive: boolean }) => p.isActive)).toHaveLength(1);
    expect((await t.http().get('/api/v1/admin/sla-policies').set(anl.auth)).status).toBe(403);
  });

  it('POST validates time zone, hours, one target per priority, resolution ≥ response', async () => {
    const bad = await t
      .http()
      .post('/api/v1/admin/sla-policies')
      .set(admin.auth)
      .send(policy({ timeZone: 'Mars/Base', businessStart: '18:00', businessEnd: '09:00' }));
    expect(bad.status).toBe(400);
    const fields = bad.body.errors.map((e: { field: string }) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['timeZone', 'businessEnd']));

    const t2 = policy();
    (t2.targets as { resolutionMinutes: number }[])[2].resolutionMinutes = 10;
    expect((await t.http().post('/api/v1/admin/sla-policies').set(admin.auth).send(t2)).status).toBe(400);
  });

  it('activating a policy affects new tickets only and keeps exactly one active', async () => {
    const before = await t
      .http()
      .post('/api/v1/tickets')
      .set(req.auth)
      .field('title', 'Before')
      .field('description', 'x')
      .field('priorityCode', 'P2');
    const created = await t.http().post('/api/v1/admin/sla-policies').set(admin.auth).send(policy());
    expect(created.status).toBe(201);
    expectContract('POST', '/admin/sla-policies', created);
    expect(created.body.isActive).toBe(false);

    const act = await t.http().post(`/api/v1/admin/sla-policies/${created.body.id}/activate`).set(admin.auth);
    expect(act.status).toBe(204);
    const all = await t.http().get('/api/v1/admin/sla-policies').set(admin.auth);
    expect(all.body.filter((p: { isActive: boolean }) => p.isActive).map((p: { id: string }) => p.id)).toEqual([
      created.body.id,
    ]);

    const after = await t
      .http()
      .post('/api/v1/tickets')
      .set(req.auth)
      .field('title', 'After')
      .field('description', 'x')
      .field('priorityCode', 'P2');
    const dueAfter = new Date(after.body.sla.resolutionDueAt).getTime() - new Date(after.body.createdAt).getTime();
    expect(Math.round(dueAfter / 60000)).toBe(5);

    const reloaded = await t.http().get(`/api/v1/tickets/${before.body.id}`).set(req.auth);
    expect(reloaded.body.sla.resolutionDueAt).toBe(before.body.sla.resolutionDueAt);
  });

  it('ticket responses carry an sla block and the list filters by slaState', async () => {
    const created = await t
      .http()
      .post('/api/v1/tickets')
      .set(req.auth)
      .field('title', 'Will breach')
      .field('description', 'x')
      .field('priorityCode', 'P2');
    expect(created.body.sla).toMatchObject({ state: 'ON_TRACK' });
    await t.prisma.ticket.update({
      where: { id: created.body.id },
      data: { resolutionDueAt: new Date(Date.now() - 60_000), responseDueAt: new Date(Date.now() - 120_000) },
    });
    const res = await t.http().get('/api/v1/tickets').query({ slaState: 'BREACHED' }).set(admin.auth);
    expect(res.status).toBe(200);
    expectContract('GET', '/tickets', res);
    expect(res.body.items.map((i: { id: string }) => i.id)).toContain(created.body.id);
    expect(res.body.items.every((i: { sla: { state: string } }) => i.sla.state === 'BREACHED')).toBe(true);
  });
});
