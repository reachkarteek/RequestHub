import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, TEST_PASSWORD } from '../support/auth';
import { expectContract } from '../support/openapi-validator';
import { cookieFrom } from '../support/capture';

describe('/me endpoints (US1, FR-006, FR-023)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
    await resetDb(t.prisma);
  });
  afterAll(() => t.close());

  it('GET /me returns the current user', async () => {
    const { auth, user } = await createUser(t.prisma, 'REQUESTER');
    const res = await t.http().get('/api/v1/me').set(auth);
    expect(res.status).toBe(200);
    expectContract('GET', '/me', res);
    expect(res.body.id).toBe(user.id);
  });

  it('GET /me without a token → 401', async () => {
    const res = await t.http().get('/api/v1/me');
    expect(res.status).toBe(401);
  });

  it('PATCH /me updates display name and optional notification prefs', async () => {
    const { auth } = await createUser(t.prisma, 'REQUESTER');
    const res = await t
      .http()
      .patch('/api/v1/me')
      .set(auth)
      .send({ displayName: 'Renamed', notificationPrefs: { 'comment.public_added': false } });
    expect(res.status).toBe(200);
    expectContract('PATCH', '/me', res);
    expect(res.body).toMatchObject({ displayName: 'Renamed', notificationPrefs: { 'comment.public_added': false } });
  });

  it('PATCH /me rejects opting out of essential notifications', async () => {
    const { auth } = await createUser(t.prisma, 'REQUESTER');
    const res = await t.http().patch('/api/v1/me').set(auth).send({ notificationPrefs: { 'sla.breached': false } });
    expect(res.status).toBe(400);
  });

  it('POST /me/password with the wrong current password → 400', async () => {
    const { auth } = await createUser(t.prisma, 'REQUESTER');
    const res = await t
      .http()
      .post('/api/v1/me/password')
      .set(auth)
      .send({ currentPassword: 'NotMyPassword1', newPassword: 'Another12345' });
    expect(res.status).toBe(400);
    expectContract('POST', '/me/password', res);
  });

  it('POST /me/password revokes other sessions and issues a fresh session cookie', async () => {
    const { auth } = await createUser(t.prisma, 'REQUESTER');
    const res = await t
      .http()
      .post('/api/v1/me/password')
      .set(auth)
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'Another12345' });
    expect(res.status).toBe(204);
    expect((await t.http().get('/api/v1/me').set(auth)).status).toBe(401);
    const cookie = cookieFrom(res, 'srmp_rt');
    const refreshed = await t
      .http()
      .post('/api/v1/auth/refresh')
      .set('X-Requested-With', 'XMLHttpRequest')
      .set('Cookie', `srmp_rt=${cookie}`);
    expect(refreshed.status).toBe(200);
  });

  describe('forced password change (FR-006)', () => {
    it('blocks everything except /me, /me/password and logout until changed', async () => {
      const { auth } = await createUser(t.prisma, 'ANALYST', { mustChangePassword: true });
      const blocked = await t.http().get('/api/v1/tickets').set(auth);
      expect(blocked.status).toBe(403);
      expect(blocked.body.type).toMatch(/password-change-required$/);
      expect((await t.http().patch('/api/v1/me').set(auth).send({ displayName: 'x' })).status).toBe(403);
      expect((await t.http().get('/api/v1/me').set(auth)).body.mustChangePassword).toBe(true);

      const changed = await t
        .http()
        .post('/api/v1/me/password')
        .set(auth)
        .send({ currentPassword: TEST_PASSWORD, newPassword: 'Changed12345' });
      expect(changed.status).toBe(204);
      const refreshed = await t
        .http()
        .post('/api/v1/auth/refresh')
        .set('X-Requested-With', 'XMLHttpRequest')
        .set('Cookie', `srmp_rt=${cookieFrom(changed, 'srmp_rt')}`);
      expect(refreshed.body.user.mustChangePassword).toBe(false);
      const ok = await t.http().get('/api/v1/tickets').set('Authorization', `Bearer ${refreshed.body.accessToken}`);
      expect(ok.status).toBe(200);
    });
  });
});
