import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { expectContract } from '../support/openapi-validator';
import { captureNotifications, cookieFrom, rawSetCookie } from '../support/capture';

const PW = 'Correct1234horse';
const XRW = { 'X-Requested-With': 'XMLHttpRequest' };

describe('Auth endpoints (US1, FR-001..FR-006)', () => {
  let t: TestApp;
  let mail: ReturnType<typeof captureNotifications>;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDb(t.prisma);
    mail = captureNotifications(t.app);
  });
  afterAll(async () => {
    mail.restore();
    await t.close();
  });

  const register = (email: string, password = PW) =>
    t.http().post('/api/v1/auth/register').send({ email, displayName: 'Rita Requester', password });

  async function registerAndVerify(email: string) {
    await register(email);
    await t.http().post('/api/v1/auth/verify-email').send({ token: mail.lastToken('auth.verify_email') });
  }

  describe('POST /auth/register', () => {
    it('returns 202 and an identical body for new and existing emails', async () => {
      const a = await register('new.user@example.com');
      const b = await register('new.user@example.com');
      expect(a.status).toBe(202);
      expect(b.status).toBe(202);
      expect(b.body).toEqual(a.body);
      expectContract('POST', '/auth/register', a);
      const user = await t.prisma.user.findUniqueOrThrow({ where: { email: 'new.user@example.com' } });
      expect(user).toMatchObject({ role: 'REQUESTER', status: 'PENDING_VERIFICATION' });
    });

    it('rejects weak passwords with 400 problem details', async () => {
      const res = await register('weak@example.com', 'short1');
      expect(res.status).toBe(400);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expectContract('POST', '/auth/register', res);
      expect(res.body.errors[0].field).toBe('password');
    });
  });

  describe('verification', () => {
    it('activates the account with a valid token and rejects reuse', async () => {
      await register('verify.me@example.com');
      const token = mail.lastToken('auth.verify_email');
      const ok = await t.http().post('/api/v1/auth/verify-email').send({ token });
      expect(ok.status).toBe(204);
      const again = await t.http().post('/api/v1/auth/verify-email').send({ token });
      expect(again.status).toBe(400);
      expectContract('POST', '/auth/verify-email', again);
      const user = await t.prisma.user.findUniqueOrThrow({ where: { email: 'verify.me@example.com' } });
      expect(user.status).toBe('ACTIVE');
    });

    it('resend-verification issues a new link and invalidates the previous one', async () => {
      await register('resend@example.com');
      const first = mail.lastToken('auth.verify_email');
      const res = await t.http().post('/api/v1/auth/resend-verification').send({ email: 'resend@example.com' });
      expect(res.status).toBe(202);
      expectContract('POST', '/auth/resend-verification', res);
      const second = mail.lastToken('auth.verify_email');
      expect(second).not.toBe(first);
      expect((await t.http().post('/api/v1/auth/verify-email').send({ token: first })).status).toBe(400);
      expect((await t.http().post('/api/v1/auth/verify-email').send({ token: second })).status).toBe(204);
    });

    it('resend-verification is 202 for unknown emails (no enumeration)', async () => {
      const res = await t.http().post('/api/v1/auth/resend-verification').send({ email: 'nobody@example.com' });
      expect(res.status).toBe(202);
    });
  });

  describe('POST /auth/login', () => {
    it('rejects unverified accounts with 401', async () => {
      await register('pending@example.com');
      const res = await t.http().post('/api/v1/auth/login').send({ email: 'pending@example.com', password: PW });
      expect(res.status).toBe(401);
      expectContract('POST', '/auth/login', res);
    });

    it('signs in and sets an HttpOnly SameSite=Strict refresh cookie scoped to /api/v1/auth', async () => {
      await registerAndVerify('login.ok@example.com');
      const res = await t.http().post('/api/v1/auth/login').send({ email: 'LOGIN.OK@example.com', password: PW });
      expect(res.status).toBe(200);
      expectContract('POST', '/auth/login', res);
      expect(res.body.user).toMatchObject({ email: 'login.ok@example.com', role: 'REQUESTER' });
      const cookie = rawSetCookie(res, 'srmp_rt')!;
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Strict/i);
      expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    });

    it('locks the account after 5 consecutive failures (423) and keeps it locked', async () => {
      await registerAndVerify('lockme@example.com');
      const attempt = (password: string) =>
        t.http().post('/api/v1/auth/login').send({ email: 'lockme@example.com', password });
      for (let i = 0; i < 4; i++) expect((await attempt('Wrong12345678')).status).toBe(401);
      const fifth = await attempt('Wrong12345678');
      expect(fifth.status).toBe(423);
      expectContract('POST', '/auth/login', fifth);
      expect((await attempt(PW)).status).toBe(423);
      const user = await t.prisma.user.findUniqueOrThrow({ where: { email: 'lockme@example.com' } });
      expect(user.lockedUntil!.getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
    });

    it('returns 401 for unknown emails', async () => {
      const res = await t.http().post('/api/v1/auth/login').send({ email: 'ghost@example.com', password: PW });
      expect(res.status).toBe(401);
    });
  });

  describe('POST /auth/refresh', () => {
    let cookie: string;
    beforeAll(async () => {
      await registerAndVerify('refresh@example.com');
      const res = await t.http().post('/api/v1/auth/login').send({ email: 'refresh@example.com', password: PW });
      cookie = cookieFrom(res, 'srmp_rt')!;
    });

    it('requires the X-Requested-With header', async () => {
      const res = await t.http().post('/api/v1/auth/refresh').set('Cookie', `srmp_rt=${cookie}`);
      expect(res.status).toBe(401);
      expectContract('POST', '/auth/refresh', res);
    });

    it('rotates the token; reusing an old token revokes the whole family', async () => {
      const first = await t.http().post('/api/v1/auth/refresh').set(XRW).set('Cookie', `srmp_rt=${cookie}`);
      expect(first.status).toBe(200);
      expectContract('POST', '/auth/refresh', first);
      const rotated = cookieFrom(first, 'srmp_rt')!;
      expect(rotated).not.toBe(cookie);

      const reuse = await t.http().post('/api/v1/auth/refresh').set(XRW).set('Cookie', `srmp_rt=${cookie}`);
      expect(reuse.status).toBe(401);
      const afterReuse = await t.http().post('/api/v1/auth/refresh').set(XRW).set('Cookie', `srmp_rt=${rotated}`);
      expect(afterReuse.status).toBe(401);
    });
  });

  it('POST /auth/logout → 204 and revokes the refresh token', async () => {
    await registerAndVerify('logout@example.com');
    const login = await t.http().post('/api/v1/auth/login').send({ email: 'logout@example.com', password: PW });
    const cookie = cookieFrom(login, 'srmp_rt')!;
    const res = await t
      .http()
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .set('Cookie', `srmp_rt=${cookie}`);
    expect(res.status).toBe(204);
    const refresh = await t.http().post('/api/v1/auth/refresh').set(XRW).set('Cookie', `srmp_rt=${cookie}`);
    expect(refresh.status).toBe(401);
  });

  describe('password reset', () => {
    it('forgot-password is 202 for known and unknown emails', async () => {
      await registerAndVerify('forgot@example.com');
      mail.clear();
      const unknown = await t.http().post('/api/v1/auth/forgot-password').send({ email: 'unknown@example.com' });
      expect(unknown.status).toBe(202);
      expect(mail.calls).toHaveLength(0);
      const known = await t.http().post('/api/v1/auth/forgot-password').send({ email: 'forgot@example.com' });
      expect(known.status).toBe(202);
      expect(known.body).toEqual(unknown.body);
      expectContract('POST', '/auth/forgot-password', known);
    });

    it('reset-password changes the password and revokes sessions', async () => {
      const login = await t.http().post('/api/v1/auth/login').send({ email: 'forgot@example.com', password: PW });
      const oldAccess = login.body.accessToken;
      await t.http().post('/api/v1/auth/forgot-password').send({ email: 'forgot@example.com' });
      const token = mail.lastToken('auth.password_reset');
      const res = await t.http().post('/api/v1/auth/reset-password').send({ token, newPassword: 'BrandNew12345' });
      expect(res.status).toBe(204);
      expect((await t.http().get('/api/v1/me').set('Authorization', `Bearer ${oldAccess}`)).status).toBe(401);
      const relogin = await t
        .http()
        .post('/api/v1/auth/login')
        .send({ email: 'forgot@example.com', password: 'BrandNew12345' });
      expect(relogin.status).toBe(200);
    });

    it('reset-password rejects an invalid token with 400', async () => {
      const res = await t.http().post('/api/v1/auth/reset-password').send({ token: 'nope', newPassword: 'BrandNew12345' });
      expect(res.status).toBe(400);
      expectContract('POST', '/auth/reset-password', res);
    });
  });
});
