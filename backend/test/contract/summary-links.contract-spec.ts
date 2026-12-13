import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { expectContract } from '../support/openapi-validator';

/** Home tiles link to GET /tickets with these filters; each count must equal the list total. */
describe('Personal summary counts match the ticket lists they link to', () => {
  let t: TestApp;
  let anl: TestUser;
  const OPEN = ['NEW', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_USER'];

  beforeAll(async () => {
    t = await createTestApp();
    const { team } = await resetDb(t.prisma);
    anl = await createUser(t.prisma, 'ANALYST');
    const req = await createUser(t.prisma, 'REQUESTER');
    const now = Date.now();
    const h = (n: number) => new Date(now + n * 3_600_000);
    let i = 0;
    const mk = (over: Record<string, unknown>) =>
      t.prisma.ticket.create({
        data: {
          reference: `SR-7${String(++i).padStart(5, '0')}`,
          title: `T${i}`,
          description: 'x',
          priorityId: 3,
          teamId: team.id,
          requesterId: req.user.id,
          assigneeId: anl.user.id,
          status: 'IN_PROGRESS',
          createdAt: h(-10),
          firstRespondedAt: h(-9),
          responseDueAt: h(-8),
          ...over,
        },
      });
    await mk({ resolutionDueAt: h(20) }); // on track
    await mk({ resolutionDueAt: h(1) }); // at risk (1h of 11h left)
    await mk({ resolutionDueAt: h(-1) }); // breached
    await mk({ status: 'RESOLVED', resolutionDueAt: h(5), resolvedAt: h(-2) }); // resolved on time
    await mk({ status: 'CLOSED', resolutionDueAt: h(-5), resolvedAt: h(-3) }); // resolved late
    await mk({ status: 'CLOSED', resolutionDueAt: h(-900), resolvedAt: new Date(now - 40 * 86_400_000), firstRespondedAt: new Date(now - 41 * 86_400_000) }); // > 30 days ago
    await mk({ status: 'PENDING_USER', resolutionDueAt: h(30), slaPausedAt: h(-1), firstRespondedAt: h(-7) }); // on hold, responded late
    await mk({ status: 'NEW', assigneeId: null, resolutionDueAt: h(30), firstRespondedAt: null }); // unassigned in team
    await mk({ status: 'NEW', assigneeId: null, resolutionDueAt: h(30), firstRespondedAt: null }); // unassigned in team
    const otherTeam = await t.prisma.team.create({ data: { name: 'Elsewhere' } });
    await mk({ status: 'NEW', assigneeId: null, teamId: otherTeam.id, resolutionDueAt: h(30), firstRespondedAt: null }); // not visible
  });
  afterAll(() => t.close());

  const total = async (query: Record<string, unknown>) =>
    (await t.http().get('/api/v1/tickets').query({ ...query, pageSize: 1 }).set(anl.auth)).body.total;

  it('every tile count equals its list total', async () => {
    const res = await t.http().get('/api/v1/me/summary').set(anl.auth);
    expect(res.status).toBe(200);
    expectContract('GET', '/me/summary', res);
    const s = res.body;
    expect(s).toMatchObject({
      openAssigned: 4,
      onHold: 1,
      unassigned: 2,
      atRisk: 1,
      breached: 2, // resolution overdue + the on-hold ticket whose first response was late
      resolvedLast30Days: 2,
      resolutionCompliancePct: 50,
      slaCompliancePct: 50,
      respondedLast30Days: 6,
    });
    expect(s.responseCompliancePct).toBeCloseTo((5 / 6) * 100, 1);

    expect(await total({ assigneeId: 'me', status: OPEN })).toBe(s.openAssigned);
    expect(await total({ assigneeId: 'me', status: OPEN, slaState: 'AT_RISK' })).toBe(s.atRisk);
    expect(await total({ assigneeId: 'me', status: OPEN, slaState: 'BREACHED' })).toBe(s.breached);
    expect(await total({ assigneeId: 'me', resolvedFrom: s.resolvedSince })).toBe(s.resolvedLast30Days);
    expect(await total({ assigneeId: 'me', status: ['PENDING_USER'] })).toBe(s.onHold);
    expect(await total({ assigneeId: 'unassigned', status: ['NEW'] })).toBe(s.unassigned);
    expect(await total({ assigneeId: 'me', respondedFrom: s.resolvedSince })).toBe(s.respondedLast30Days);
  });

  it('assigneeId=assigned returns only tickets with an assignee (Team Queue)', async () => {
    const res = await t.http().get('/api/v1/tickets').query({ assigneeId: 'assigned', status: OPEN, pageSize: 100 }).set(anl.auth);
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(res.body.items.every((i: { assignee: unknown }) => i.assignee !== null)).toBe(true);
    const all = await total({ status: OPEN });
    const unassigned = await total({ assigneeId: 'unassigned', status: OPEN });
    expect(res.body.total).toBe(all - unassigned);
  });

  it('validates resolvedFrom', async () => {
    const res = await t.http().get('/api/v1/tickets').query({ resolvedFrom: 'yesterday' }).set(anl.auth);
    expect(res.status).toBe(400);
  });
});
