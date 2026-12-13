import type { Role } from '@prisma/client';
import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { contractOperations } from '../support/openapi-validator';
import { AUTHZ } from './authz-matrix';

const ROLES: Role[] = ['REQUESTER', 'ANALYST', 'TEAM_LEAD', 'ADMIN'];
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');

/**
 * SC-008: calls every contract operation as each role and anonymously, asserting allow/deny from
 * the declarative matrix. Bodies are empty so allowed calls stop at validation (400) — guards run
 * before pipes, so any 401/403 here is an authorization decision.
 */
describe('Authorization matrix (SC-008)', () => {
  let t: TestApp;
  const users = {} as Record<Role, TestUser>;
  let other: TestUser;
  const params: Record<string, string> = {};

  beforeAll(async () => {
    t = await createTestApp();
    const { team } = await resetDb(t.prisma);
    for (const r of ROLES) users[r] = await createUser(t.prisma, r);
    other = await createUser(t.prisma, 'REQUESTER');

    const tk = await t
      .http()
      .post('/api/v1/tickets')
      .set(users.REQUESTER.auth)
      .field('title', 'Matrix fixture')
      .field('description', 'x')
      .field('priorityCode', 'P3')
      .attach('files', PNG, 'f.png');
    const sugg = await t.prisma.aiSuggestion.create({
      data: { ticketId: tk.body.id, type: 'SUMMARY', content: { summary: 'x' }, model: 'm', promptVersion: 'v' },
    });
    const policy = await t.prisma.slaPolicy.findFirstOrThrow({ where: { isActive: true } });
    const cat = await t.prisma.category.findFirstOrThrow();
    Object.assign(params, {
      ticketId: tk.body.id,
      attachmentId: tk.body.attachments[0].id,
      suggestionId: sugg.id,
      userId: other.user.id,
      teamId: team.id,
      categoryId: cat.id,
      policyId: policy.id,
      report: 'open-tickets',
    });
  });
  afterAll(() => t.close());

  it('covers every contract operation', () => {
    const missing = contractOperations()
      .map((o) => `${o.method} ${o.path}`)
      .filter((k) => !(k in AUTHZ));
    expect(missing).toEqual([]);
  });

  const call = (method: string, path: string, auth?: Record<string, string>) => {
    const url = '/api/v1' + path.replace(/\{(\w+)\}/g, (_, p) => params[p]);
    const req = t.http()[method.toLowerCase() as 'get'](url);
    if (auth) req.set(auth);
    req.set('X-Requested-With', 'XMLHttpRequest');
    return ['POST', 'PUT', 'PATCH'].includes(method) ? req.send({}) : req;
  };

  it('enforces the matrix for every role and anonymous callers', async () => {
    const failures: string[] = [];
    for (const { method, path } of contractOperations()) {
      const key = `${method} ${path}`;
      const access = AUTHZ[key];
      // Skip calls that would end the fixture sessions.
      if (key === 'POST /auth/logout') continue;

      const anon = await call(method, path);
      if (access !== 'public' && anon.status !== 401) failures.push(`${key} anonymous → ${anon.status} (expected 401)`);
      if (access === 'public') continue;

      for (const role of ROLES) {
        const res = await call(method, path, users[role].auth);
        const allowed = access === 'any' || access.includes(role);
        if (allowed && (res.status === 401 || res.status === 403)) {
          failures.push(`${key} as ${role} → ${res.status} (expected allowed)`);
        }
        if (!allowed && res.status !== 403) failures.push(`${key} as ${role} → ${res.status} (expected 403)`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("denies another requester access to the fixture ticket's resources", async () => {
    for (const path of ['/tickets/{ticketId}', '/tickets/{ticketId}/timeline', '/tickets/{ticketId}/transitions', '/attachments/{attachmentId}']) {
      expect((await call('GET', path, other.auth)).status).toBe(403);
    }
    expect((await call('POST', '/tickets/{ticketId}/comments', other.auth)).status).toBe(400); // validation first
    const withBody = await t.http().post(`/api/v1/tickets/${params.ticketId}/comments`).set(other.auth).field('body', 'hi');
    expect(withBody.status).toBe(403);
  });
});
