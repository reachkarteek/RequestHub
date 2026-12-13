import { createTestApp, type TestApp } from '../support/app';

/** Security hardening (T143): headers, CORS, rate limiting, no secrets in errors. */
describe('Security hardening', () => {
  let t: TestApp;
  const saved = process.env.AUTH_RATE_LIMIT_PER_MINUTE;

  beforeAll(async () => {
    process.env.AUTH_RATE_LIMIT_PER_MINUTE = '3';
    t = await createTestApp();
  });
  afterAll(async () => {
    process.env.AUTH_RATE_LIMIT_PER_MINUTE = saved;
    await t.close();
  });

  it('sets helmet security headers', async () => {
    const res = await t.http().get('/api/v1/health/live');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('restricts CORS to APP_BASE_URL', async () => {
    const ok = await t.http().options('/api/v1/health/live').set('Origin', 'http://localhost:8080').set('Access-Control-Request-Method', 'GET');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:8080');
    const bad = await t.http().options('/api/v1/health/live').set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'GET');
    expect(bad.headers['access-control-allow-origin']).not.toBe('https://evil.example');
  });

  it('rate-limits /auth/* per client and returns problem+json 429', async () => {
    const attempt = () => t.http().post('/api/v1/auth/forgot-password').send({ email: 'x@example.com' });
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await attempt()).status);
    expect(statuses.slice(0, 3)).toEqual([202, 202, 202]);
    const limited = await attempt();
    expect(limited.status).toBe(429);
    expect(limited.headers['content-type']).toContain('application/problem+json');
    // Non-auth endpoints are not affected.
    expect((await t.http().get('/api/v1/health/live')).status).toBe(200);
  });
});
