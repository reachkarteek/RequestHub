import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { expectContract } from '../support/openapi-validator';

// Minimal valid PNG (1x1) — magic bytes are what matters for type detection.
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082',
  'hex',
);

describe('Requester ticket endpoints (US1, FR-008, FR-011, FR-012, FR-015)', () => {
  let t: TestApp;
  let rita: TestUser;
  let other: TestUser;
  let analyst: TestUser;
  let defaultTeamId: string;

  beforeAll(async () => {
    t = await createTestApp();
    const { team } = await resetDb(t.prisma);
    defaultTeamId = team.id;
    rita = await createUser(t.prisma, 'REQUESTER');
    other = await createUser(t.prisma, 'REQUESTER');
    analyst = await createUser(t.prisma, 'ANALYST');
  });
  afterAll(() => t.close());

  const create = (u: TestUser, fields: Record<string, string> = {}) => {
    const req = t
      .http()
      .post('/api/v1/tickets')
      .set(u.auth)
      .field('title', fields.title ?? 'Laptop will not boot')
      .field('description', fields.description ?? 'It shows a black screen after the logo.')
      .field('priorityCode', fields.priorityCode ?? 'P3');
    if (fields.categoryId) req.field('categoryId', fields.categoryId);
    return req;
  };

  it('GET /lookups returns active categories, priorities and teams', async () => {
    const res = await t.http().get('/api/v1/lookups').set(rita.auth);
    expect(res.status).toBe(200);
    expectContract('GET', '/lookups', res);
    expect(res.body.priorities.map((p: { code: string }) => p.code)).toEqual(['P1', 'P2', 'P3', 'P4']);
  });

  describe('POST /tickets', () => {
    it('creates a ticket with an attachment: SR-###### reference, status NEW, default team', async () => {
      const res = await create(rita).attach('files', PNG, 'screen.png');
      expect(res.status).toBe(201);
      expectContract('POST', '/tickets', res);
      expect(res.body.reference).toMatch(/^SR-\d{6}$/);
      expect(res.body.status).toBe('NEW');
      expect(res.body.team.id).toBe(defaultTeamId);
      expect(res.body.category).toBeNull();
      expect(res.body.attachments).toHaveLength(1);
      expect(res.body.attachments[0]).toMatchObject({ fileName: 'screen.png', mimeType: 'image/png' });
    });

    it('routes to the category team when a category is chosen', async () => {
      const cat = await t.prisma.category.findFirstOrThrow({ where: { name: 'Hardware' } });
      const res = await create(rita, { categoryId: cat.id });
      expect(res.status).toBe(201);
      expect(res.body.category.id).toBe(cat.id);
      expect(res.body.team.id).toBe(cat.teamId);
    });

    it('rejects a title longer than 200 characters', async () => {
      const res = await create(rita, { title: 'x'.repeat(201) });
      expect(res.status).toBe(400);
      expectContract('POST', '/tickets', res);
    });

    it('rejects a description longer than 20,000 characters', async () => {
      const res = await create(rita, { description: 'y'.repeat(20001) });
      expect(res.status).toBe(400);
    });

    it('rejects more than 5 files', async () => {
      let req = create(rita);
      for (let i = 0; i < 6; i++) req = req.attach('files', PNG, `f${i}.png`);
      expect((await req).status).toBe(400);
    });

    it('rejects a file over 10 MB with 413', async () => {
      const big = Buffer.alloc(10_485_761, 0x41);
      const res = await create(rita).attach('files', big, 'big.txt');
      expect(res.status).toBe(413);
      expectContract('POST', '/tickets', res);
    });

    it('rejects a disallowed file type', async () => {
      const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200, 1)]);
      const res = await create(rita).attach('files', exe, 'tool.exe');
      expect(res.status).toBe(400);
    });
  });

  describe('visibility', () => {
    let ritaTicket: { id: string; reference: string; attachments: { id: string }[] };

    beforeAll(async () => {
      ritaTicket = (await create(rita).attach('files', PNG, 'a.png')).body;
      await create(other);
    });

    it('GET /tickets shows a requester only their own tickets', async () => {
      const res = await t.http().get('/api/v1/tickets').set(rita.auth);
      expect(res.status).toBe(200);
      expectContract('GET', '/tickets', res);
      expect(res.body.items.length).toBeGreaterThan(0);
      for (const item of res.body.items) expect(item.requester.id).toBe(rita.user.id);
    });

    it('GET /tickets/{ref} works by reference for the owner', async () => {
      const res = await t.http().get(`/api/v1/tickets/${ritaTicket.reference}`).set(rita.auth);
      expect(res.status).toBe(200);
      expectContract('GET', '/tickets/{ticketId}', res);
      expect(res.body.id).toBe(ritaTicket.id);
    });

    it('denies another requester with 403 and writes an access.denied audit entry (FR-010)', async () => {
      const res = await t.http().get(`/api/v1/tickets/${ritaTicket.id}`).set(other.auth);
      expect(res.status).toBe(403);
      expectContract('GET', '/tickets/{ticketId}', res);
      const audit = await t.prisma.auditEntry.findFirst({
        where: { action: 'access.denied', entityType: 'ticket', entityId: ritaTicket.id, actorId: other.user.id },
      });
      expect(audit).not.toBeNull();
    });

    it('returns 404 for unknown tickets', async () => {
      const res = await t.http().get('/api/v1/tickets/SR-999999').set(rita.auth);
      expect(res.status).toBe(404);
    });

    it('hides INTERNAL comments from requesters but shows them to staff', async () => {
      const internal = await t
        .http()
        .post(`/api/v1/tickets/${ritaTicket.id}/comments`)
        .set(analyst.auth)
        .field('body', 'Internal note: check warranty')
        .field('visibility', 'INTERNAL');
      expect(internal.status).toBe(201);
      expectContract('POST', '/tickets/{ticketId}/comments', internal);

      const asRequester = await t.http().get(`/api/v1/tickets/${ritaTicket.id}`).set(rita.auth);
      expect(asRequester.body.comments.some((c: { visibility: string }) => c.visibility === 'INTERNAL')).toBe(false);
      const asStaff = await t.http().get(`/api/v1/tickets/${ritaTicket.id}`).set(analyst.auth);
      expect(asStaff.body.comments.some((c: { visibility: string }) => c.visibility === 'INTERNAL')).toBe(true);
    });

    it('forces requester comments to PUBLIC', async () => {
      const res = await t
        .http()
        .post(`/api/v1/tickets/${ritaTicket.id}/comments`)
        .set(rita.auth)
        .field('body', 'Any update?')
        .field('visibility', 'INTERNAL');
      expect(res.status).toBe(201);
      expect(res.body.visibility).toBe('PUBLIC');
    });

    it('streams attachments to the owner and denies other requesters', async () => {
      const id = ritaTicket.attachments[0].id;
      const ok = await t.http().get(`/api/v1/attachments/${id}`).set(rita.auth);
      expect(ok.status).toBe(200);
      expect(ok.headers['content-type']).toContain('image/png');
      const denied = await t.http().get(`/api/v1/attachments/${id}`).set(other.auth);
      expect(denied.status).toBe(403);
      expectContract('GET', '/attachments/{attachmentId}', denied);
    });
  });
});
