import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { expectContract } from '../support/openapi-validator';

const REPORTS = ['open-tickets', 'sla-compliance', 'trends', 'team-performance', 'category-analysis'];

describe('Reports & personal summary (US5, FR-024–FR-026)', () => {
  let t: TestApp;
  let admin: TestUser;
  let lead: TestUser;
  let anl: TestUser;
  let req: TestUser;
  let otherTeamId: string;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDb(t.prisma);
    admin = await createUser(t.prisma, 'ADMIN');
    lead = await createUser(t.prisma, 'TEAM_LEAD');
    anl = await createUser(t.prisma, 'ANALYST');
    req = await createUser(t.prisma, 'REQUESTER');
    const other = await t.prisma.team.create({ data: { name: 'Other team' } });
    otherTeamId = other.id;
    const cat = await t.prisma.category.create({ data: { name: 'Other cat', teamId: other.id } });
    for (const [title, categoryId] of [['Mine 1', undefined], ['Mine 2', undefined], ['Theirs', cat.id]] as const) {
      const r = t.http().post('/api/v1/tickets').set(req.auth).field('title', title).field('description', 'x').field('priorityCode', 'P3');
      if (categoryId) r.field('categoryId', categoryId);
      await r;
    }
  });
  afterAll(() => t.close());

  it.each(REPORTS)('GET /reports/%s returns a ReportResult for admins', async (report) => {
    const res = await t.http().get(`/api/v1/reports/${report}`).query({ granularity: 'week' }).set(admin.auth);
    expect(res.status).toBe(200);
    expectContract('GET', '/reports/{report}', res);
    expect(res.body.report).toBe(report);
  });

  it('scopes team leads to their own team even if another teamId is requested', async () => {
    const res = await t.http().get('/api/v1/reports/open-tickets').query({ teamId: otherTeamId }).set(lead.auth);
    expect(res.status).toBe(200);
    expect(res.body.filters.teamId).toBe(lead.user.teamId);
    expect(res.body.totals.open).toBe(2);
    const all = await t.http().get('/api/v1/reports/open-tickets').set(admin.auth);
    expect(all.body.totals.open).toBe(3);
  });

  it.each([
    ['analyst', () => anl],
    ['requester', () => req],
  ])('denies %s with 403', async (_n, who) => {
    const res = await t.http().get('/api/v1/reports/open-tickets').set(who().auth);
    expect(res.status).toBe(403);
    expectContract('GET', '/reports/{report}', res);
  });

  it('validates filters', async () => {
    expect((await t.http().get('/api/v1/reports/open-tickets').query({ priority: 'P9' }).set(admin.auth)).status).toBe(400);
    expect((await t.http().get('/api/v1/reports/unknown').set(admin.auth)).status).toBe(400);
  });

  it('exports CSV with the same rows as the open ticket list', async () => {
    const res = await t.http().get('/api/v1/reports/open-tickets/export').set(admin.auth);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    const lines = res.text.trim().split('\r\n');
    expect(lines[0]).toContain('reference');
    expect(lines).toHaveLength(1 + 3);
  });

  it('GET /me/summary for analysts and team leads', async () => {
    const res = await t.http().get('/api/v1/me/summary').set(anl.auth);
    expect(res.status).toBe(200);
    expectContract('GET', '/me/summary', res);
    expect(res.body).toMatchObject({ openAssigned: 0, resolvedLast30Days: 0 });
    expect((await t.http().get('/api/v1/me/summary').set(req.auth)).status).toBe(403);
  });
});
