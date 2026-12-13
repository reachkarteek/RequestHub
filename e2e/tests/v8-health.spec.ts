import { execSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

/** Quickstart V8 — health probes and request-id correlation. */
test('health endpoints report readiness', async ({ request }) => {
  const live = await request.get('/api/v1/health/live');
  expect(live.status()).toBe(200);
  const ready = await request.get('/api/v1/health/ready');
  expect(ready.status()).toBe(200);
  expect((await ready.json()).checks).toEqual({ database: 'up', queue: 'up' });
});

test('x-request-id is echoed and appears in structured backend logs', async ({ request }) => {
  const id = `e2e-${Date.now()}`;
  const res = await request.get('/api/v1/lookups', { headers: { 'x-request-id': id } });
  expect(res.headers()['x-request-id']).toBe(id);
  expect(res.status()).toBe(401);
  const body = await res.json();
  expect(body.requestId).toBe(id);
  if (process.env.E2E_CHECK_LOGS === '1') {
    const logs = execSync('docker compose logs backend --since 2m', { encoding: 'utf8' });
    expect(logs).toContain(`"requestId":"${id}"`);
  }
});

test('readiness fails when the database is down', async ({ request }) => {
  test.skip(process.env.E2E_DESTRUCTIVE !== '1', 'set E2E_DESTRUCTIVE=1 to stop/start postgres');
  execSync('docker compose stop postgres', { stdio: 'inherit' });
  try {
    await expect.poll(async () => (await request.get('/api/v1/health/ready')).status(), { timeout: 30_000 }).toBe(503);
  } finally {
    execSync('docker compose start postgres', { stdio: 'inherit' });
  }
  await expect.poll(async () => (await request.get('/api/v1/health/ready')).status(), { timeout: 60_000 }).toBe(200);
});
