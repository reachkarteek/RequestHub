import { createTestApp, type TestApp } from '../support/app';
import { expectContract } from '../support/openapi-validator';
import { PrismaService } from '../../src/common/prisma/prisma.service';

describe('Health endpoints', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());

  it('GET /health/live → 200', async () => {
    const res = await t.http().get('/api/v1/health/live');
    expect(res.status).toBe(200);
    expectContract('GET', '/health/live', res);
  });

  it('GET /health/ready → 200 when DB and queue are up', async () => {
    const res = await t.http().get('/api/v1/health/ready');
    expect(res.status).toBe(200);
    expectContract('GET', '/health/ready', res);
  });

  it('GET /health/ready → 503 when the DB is unreachable', async () => {
    const prisma = t.app.get(PrismaService);
    const spy = jest.spyOn(prisma, '$queryRaw').mockRejectedValueOnce(new Error('down') as never);
    const res = await t.http().get('/api/v1/health/ready');
    expect(res.status).toBe(503);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expectContract('GET', '/health/ready', res);
    spy.mockRestore();
  });

  it('echoes x-request-id for correlation', async () => {
    const res = await t.http().get('/api/v1/health/live').set('x-request-id', 'abc-123');
    expect(res.headers['x-request-id']).toBe('abc-123');
  });
});
