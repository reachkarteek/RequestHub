import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, signFor, TEST_PASSWORD, type TestUser } from '../support/auth';
import { expectContract } from '../support/openapi-validator';

describe('Administration endpoints (US7, FR-031)', () => {
  let t: TestApp;
  let admin: TestUser;
  let lead: TestUser;
  let teamId: string;

  beforeAll(async () => {
    t = await createTestApp();
    const { team } = await resetDb(t.prisma);
    teamId = team.id;
    admin = await createUser(t.prisma, 'ADMIN');
    lead = await createUser(t.prisma, 'TEAM_LEAD');
  });
  afterAll(() => t.close());

  const newUser = (body: Record<string, unknown>) =>
    t.http().post('/api/v1/admin/users').set(admin.auth).send({ displayName: 'New Person', temporaryPassword: 'Temporary123', ...body });

  describe('/admin/users', () => {
    it('creates an analyst with a temporary password that must be changed', async () => {
      const res = await newUser({ email: 'new.analyst@example.com', role: 'ANALYST', teamId });
      expect(res.status).toBe(201);
      expectContract('POST', '/admin/users', res);
      expect(res.body).toMatchObject({ role: 'ANALYST', status: 'ACTIVE', mustChangePassword: true });

      const login = await t.http().post('/api/v1/auth/login').send({ email: 'new.analyst@example.com', password: 'Temporary123' });
      expect(login.status).toBe(200);
      expect(login.body.user.mustChangePassword).toBe(true);
      const blocked = await t.http().get('/api/v1/tickets').set('Authorization', `Bearer ${login.body.accessToken}`);
      expect(blocked.status).toBe(403);
    });

    it('returns 409 for a duplicate email', async () => {
      const res = await newUser({ email: 'new.analyst@example.com', role: 'ANALYST', teamId });
      expect(res.status).toBe(409);
      expectContract('POST', '/admin/users', res);
    });

    it('requires a team for analysts and team leads', async () => {
      const res = await newUser({ email: 'noteam@example.com', role: 'TEAM_LEAD' });
      expect(res.status).toBe(400);
      expect(res.body.errors[0].field).toBe('teamId');
    });

    it('lists and filters users', async () => {
      const res = await t.http().get('/api/v1/admin/users').query({ role: 'ANALYST', q: 'new.analyst' }).set(admin.auth);
      expect(res.status).toBe(200);
      expectContract('GET', '/admin/users', res);
      expect(res.body.items.map((u: { email: string }) => u.email)).toEqual(['new.analyst@example.com']);
    });

    it('deactivation revokes sessions immediately', async () => {
      const victim = await createUser(t.prisma, 'ANALYST');
      expect((await t.http().get('/api/v1/me').set(victim.auth)).status).toBe(200);
      const res = await t.http().patch(`/api/v1/admin/users/${victim.user.id}`).set(admin.auth).send({ status: 'DEACTIVATED' });
      expect(res.status).toBe(200);
      expectContract('PATCH', '/admin/users/{userId}', res);
      expect((await t.http().get('/api/v1/me').set(victim.auth)).status).toBe(401);
      const login = await t.http().post('/api/v1/auth/login').send({ email: victim.user.email, password: TEST_PASSWORD });
      expect(login.status).toBe(401);
      const back = await t.http().patch(`/api/v1/admin/users/${victim.user.id}`).set(admin.auth).send({ status: 'ACTIVE' });
      expect(back.body.status).toBe('ACTIVE');
    });

    it('admins cannot deactivate themselves', async () => {
      const res = await t.http().patch(`/api/v1/admin/users/${admin.user.id}`).set(admin.auth).send({ status: 'DEACTIVATED' });
      expect(res.status).toBe(422);
    });

    it('reset-password forces a change and revokes sessions', async () => {
      const u = await createUser(t.prisma, 'REQUESTER');
      const res = await t.http().post(`/api/v1/admin/users/${u.user.id}/reset-password`).set(admin.auth).send({ temporaryPassword: 'ResetTemp123' });
      expect(res.status).toBe(204);
      expect((await t.http().get('/api/v1/me').set(u.auth)).status).toBe(401);
      const fresh = await t.prisma.user.findUniqueOrThrow({ where: { id: u.user.id } });
      expect(fresh.mustChangePassword).toBe(true);
      const me = await t.http().get('/api/v1/me').set('Authorization', `Bearer ${signFor(fresh)}`);
      expect(me.body.mustChangePassword).toBe(true);
    });
  });

  describe('/admin/teams and /admin/categories', () => {
    let netId: string;
    it('creates and updates teams (unique names)', async () => {
      const res = await t.http().post('/api/v1/admin/teams').set(admin.auth).send({ name: 'Network Ops', description: 'Networks' });
      expect(res.status).toBe(201);
      expectContract('POST', '/admin/teams', res);
      netId = res.body.id;
      expect((await t.http().post('/api/v1/admin/teams').set(admin.auth).send({ name: 'Network Ops' })).status).toBe(409);
      const upd = await t.http().patch(`/api/v1/admin/teams/${netId}`).set(admin.auth).send({ name: 'Network Operations' });
      expect(upd.status).toBe(200);
      expectContract('PATCH', '/admin/teams/{teamId}', upd);
      expectContract('GET', '/admin/teams', await t.http().get('/api/v1/admin/teams').set(admin.auth));
    });

    it('refuses to deactivate the default team', async () => {
      const res = await t.http().patch(`/api/v1/admin/teams/${teamId}`).set(admin.auth).send({ name: 'Service Desk', active: false });
      expect(res.status).toBe(422);
    });

    it('creates categories (unique per team) and hides inactive ones from lookups', async () => {
      const res = await t.http().post('/api/v1/admin/categories').set(admin.auth).send({ name: 'VPN', teamId: netId });
      expect(res.status).toBe(201);
      expectContract('POST', '/admin/categories', res);
      expect((await t.http().post('/api/v1/admin/categories').set(admin.auth).send({ name: 'VPN', teamId: netId })).status).toBe(409);
      const off = await t.http().patch(`/api/v1/admin/categories/${res.body.id}`).set(admin.auth).send({ name: 'VPN', teamId: netId, active: false });
      expect(off.status).toBe(200);
      expectContract('PATCH', '/admin/categories/{categoryId}', off);
      const lookups = await t.http().get('/api/v1/lookups').set(admin.auth);
      expect(lookups.body.categories.some((c: { id: string }) => c.id === res.body.id)).toBe(false);
      expectContract('GET', '/admin/categories', await t.http().get('/api/v1/admin/categories').set(admin.auth));
    });
  });

  describe('/admin/settings', () => {
    it('reads and updates settings with validation', async () => {
      const get = await t.http().get('/api/v1/admin/settings').set(admin.auth);
      expect(get.status).toBe(200);
      expectContract('GET', '/admin/settings', get);
      expect(get.body).toMatchObject({ defaultTeamId: teamId, autoCloseBusinessDays: 5, slaAtRiskThreshold: 0.2 });

      const ok = await t.http().patch('/api/v1/admin/settings').set(admin.auth).send({ slaAtRiskThreshold: 0.25, aiEnabled: false });
      expect(ok.status).toBe(200);
      expectContract('PATCH', '/admin/settings', ok);
      expect(ok.body).toMatchObject({ slaAtRiskThreshold: 0.25, aiEnabled: false });

      for (const bad of [{ slaAtRiskThreshold: 0.95 }, { autoCloseBusinessDays: 0 }, { defaultTeamId: '0190a000-0000-7000-8000-000000000000' }]) {
        expect((await t.http().patch('/api/v1/admin/settings').set(admin.auth).send(bad)).status).toBe(400);
      }
    });
  });

  it.each([
    ['GET', '/api/v1/admin/users'],
    ['GET', '/api/v1/admin/teams'],
    ['GET', '/api/v1/admin/settings'],
  ])('%s %s denies non-admins and audits the denial', async (_m, path) => {
    const res = await t.http().get(path).set(lead.auth);
    expect(res.status).toBe(403);
    const audit = await t.prisma.auditEntry.findFirst({ where: { action: 'access.denied', actorId: lead.user.id }, orderBy: { id: 'desc' } });
    expect(audit?.entityId).toContain(path.replace('/api/v1', ''));
  });
});
