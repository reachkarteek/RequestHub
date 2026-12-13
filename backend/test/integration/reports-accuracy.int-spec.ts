import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { NotificationsService } from '../../src/email/notifications/notifications.service';

/** SC-005: dashboard totals equal the filtered ticket list; SLA % matches a hand-computed fixture. */
describe('Report accuracy', () => {
  let t: TestApp;
  let admin: TestUser;
  let req: TestUser;
  let teamId: string;

  beforeAll(async () => {
    t = await createTestApp();
    const { team } = await resetDb(t.prisma);
    teamId = team.id;
    jest.spyOn(t.app.get(NotificationsService), 'notify').mockResolvedValue(null);
    admin = await createUser(t.prisma, 'ADMIN');
    req = await createUser(t.prisma, 'REQUESTER');
    const cats = await t.prisma.category.findMany({ where: { teamId } });
    const base = new Date('2026-11-02T09:00:00Z');
    let n = 0;
    const mk = async (over: Record<string, unknown>) =>
      t.prisma.ticket.create({
        data: {
          reference: `SR-${String(800000 + ++n)}`,
          title: `Fixture ${n}`,
          description: 'x',
          priorityId: 3,
          teamId,
          requesterId: req.user.id,
          createdAt: base,
          responseDueAt: new Date(base.getTime() + 3_600_000),
          resolutionDueAt: new Date(base.getTime() + 10 * 3_600_000),
          ...over,
        },
      });
    // 4 resolved: 3 on time, 1 late → resolution compliance 75%.
    for (let i = 0; i < 3; i++) {
      await mk({ status: 'CLOSED', categoryId: cats[0].id, firstRespondedAt: new Date(base.getTime() + 1_800_000), resolvedAt: new Date(base.getTime() + 5 * 3_600_000) });
    }
    await mk({ status: 'RESOLVED', categoryId: cats[1].id, firstRespondedAt: new Date(base.getTime() + 7_200_000), resolvedAt: new Date(base.getTime() + 12 * 3_600_000) });
    // 3 open (P2 and P3), one unassigned.
    await mk({ status: 'NEW', priorityId: 2 });
    await mk({ status: 'IN_PROGRESS', categoryId: cats[0].id, firstRespondedAt: new Date(base.getTime() + 600_000) });
    await mk({ status: 'PENDING_USER', priorityId: 2, categoryId: cats[1].id, firstRespondedAt: new Date(base.getTime() + 600_000) });
  });
  afterAll(() => t.close());

  const OPEN = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_USER'];

  it.each([
    [{}, {}],
    [{ priority: 'P2' }, { priority: 'P2' }],
    [{ from: '2026-11-01', to: '2026-11-30' }, { createdFrom: '2026-11-01', createdTo: '2026-11-30' }],
    [{ from: '2026-12-01' }, { createdFrom: '2026-12-01' }],
  ])('open-tickets total equals GET /tickets for %j', async (reportQ, listQ) => {
    const report = await t.http().get('/api/v1/reports/open-tickets').query(reportQ).set(admin.auth);
    const list = await t
      .http()
      .get('/api/v1/tickets')
      .query({ ...listQ, status: OPEN, pageSize: 1 })
      .set(admin.auth);
    expect(report.body.totals.open).toBe(list.body.total);
    const byStatus = report.body.series.find((s: { key: string }) => s.key === 'byStatus').points;
    expect(byStatus.reduce((a: number, p: { y: number }) => a + p.y, 0)).toBe(list.body.total);
  });

  it('category filter reconciles too', async () => {
    const cat = (await t.prisma.category.findMany({ where: { teamId } }))[0];
    const report = await t.http().get('/api/v1/reports/open-tickets').query({ categoryId: cat.id }).set(admin.auth);
    const list = await t.http().get('/api/v1/tickets').query({ categoryId: cat.id, status: OPEN }).set(admin.auth);
    expect(report.body.totals.open).toBe(list.body.total);
  });

  it('SLA compliance matches the hand-computed fixture (resolution 3/7, response 5/7)', async () => {
    const res = await t
      .http()
      .get('/api/v1/reports/sla-compliance')
      .query({ from: '2026-11-01', to: '2026-11-30' })
      .set(admin.auth);
    // Resolution: 3 met of 4 resolved + 0 open-overdue? Open tickets' due (Nov 2) is past → counted as missed.
    expect(res.body.totals.resolutionMet).toBe(3);
    expect(res.body.totals.resolutionTotal).toBe(4 + 3);
    // Response: met when first_responded_at <= due: 3 closed + 2 open = 5; late: 1 resolved; NEW overdue: 1.
    expect(res.body.totals.responseMet).toBe(5);
    expect(res.body.totals.responseTotal).toBe(7);
    expect(res.body.totals.responseCompliancePct).toBeCloseTo(71.4, 1);
  });

  it('category analysis counts every ticket once', async () => {
    const res = await t.http().get('/api/v1/reports/category-analysis').set(admin.auth);
    expect(res.body.totals.tickets).toBe(7);
  });
});
