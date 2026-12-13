import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser } from '../support/auth';
import { expectContract } from '../support/openapi-validator';

describe('GET /admin/inbound-emails (US4)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
    await resetDb(t.prisma);
    await t.prisma.inboundEmail.createMany({
      data: [
        { messageId: '<a@x>', fromAddress: 'a@x.com', subject: 'Hi', result: 'REJECTED_UNKNOWN_SENDER' },
        { messageId: '<a@x>', fromAddress: 'a@x.com', subject: 'Hi', result: 'DUPLICATE' },
      ],
    });
  });
  afterAll(() => t.close());

  it('lists the intake log for admins (paginated)', async () => {
    const { auth } = await createUser(t.prisma, 'ADMIN');
    const res = await t.http().get('/api/v1/admin/inbound-emails').query({ pageSize: 1 }).set(auth);
    expect(res.status).toBe(200);
    expectContract('GET', '/admin/inbound-emails', res);
    expect(res.body).toMatchObject({ page: 1, pageSize: 1, total: 2 });
    expect(res.body.items).toHaveLength(1);
  });

  it('denies non-admins', async () => {
    const { auth } = await createUser(t.prisma, 'TEAM_LEAD');
    const res = await t.http().get('/api/v1/admin/inbound-emails').set(auth);
    expect(res.status).toBe(403);
    expectContract('GET', '/admin/inbound-emails', res);
  });
});
