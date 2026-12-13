import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { expectContract } from '../support/openapi-validator';
import { FakeAiProvider } from '../support/fake-ai';
import { AiProvider } from '../../src/ai/ai-provider';
import { AiSuggestionService } from '../../src/ai/ai-suggestion.service';

describe('AI endpoints (US6, FR-027–FR-030)', () => {
  let t: TestApp;
  const fake = new FakeAiProvider();
  let anl: TestUser;
  let req: TestUser;
  let admin: TestUser;
  let ticket: { id: string; version: number };

  const create = async (title: string, description: string) =>
    (await t.http().post('/api/v1/tickets').set(req.auth).field('title', title).field('description', description).field('priorityCode', 'P3')).body;

  beforeAll(async () => {
    t = await createTestApp((b) => {
      b.overrideProvider(AiProvider).useValue(fake);
    });
    await resetDb(t.prisma);
    anl = await createUser(t.prisma, 'ANALYST');
    req = await createUser(t.prisma, 'REQUESTER');
    admin = await createUser(t.prisma, 'ADMIN');
    ticket = await create('VPN connection drops', 'The corporate VPN disconnects every ten minutes on Wi-Fi');
    await t.app.get(AiSuggestionService).enrich(ticket.id);
  });
  afterAll(() => t.close());

  it('GET suggestions returns category (with confidence) and sentiment for staff', async () => {
    const res = await t.http().get(`/api/v1/tickets/${ticket.id}/ai/suggestions`).set(anl.auth);
    expect(res.status).toBe(200);
    expectContract('GET', '/tickets/{ticketId}/ai/suggestions', res);
    expect(res.body.aiAvailable).toBe(true);
    const cat = res.body.suggestions.find((s: { type: string }) => s.type === 'CATEGORY');
    expect(cat.content.confidence).toBeCloseTo(0.87);
    expect(res.body.suggestions.some((s: { type: string }) => s.type === 'SENTIMENT')).toBe(true);
    const detail = await t.http().get(`/api/v1/tickets/${ticket.id}`).set(anl.auth);
    expect(detail.body.sentiment).toBe('negative');
  });

  it('requesters cannot see AI output', async () => {
    const res = await t.http().get(`/api/v1/tickets/${ticket.id}/ai/suggestions`).set(req.auth);
    expect(res.status).toBe(403);
  });

  it('accepting the category applies it and the timeline shows AI_SUGGESTED', async () => {
    const list = await t.http().get(`/api/v1/tickets/${ticket.id}/ai/suggestions`).set(anl.auth);
    const cat = list.body.suggestions.find((s: { type: string }) => s.type === 'CATEGORY');
    const res = await t.http().post(`/api/v1/ai/suggestions/${cat.id}/review`).set(anl.auth).send({ outcome: 'ACCEPTED' });
    expect(res.status).toBe(200);
    expectContract('POST', '/ai/suggestions/{suggestionId}/review', res);
    expect(res.body.outcome).toBe('ACCEPTED');
    const detail = await t.http().get(`/api/v1/tickets/${ticket.id}`).set(anl.auth);
    expect(detail.body.category.id).toBe(cat.content.categoryId);
    const tl = await t.http().get(`/api/v1/tickets/${ticket.id}/timeline`).set(anl.auth);
    const upd = tl.body.find((e: { action: string }) => e.action === 'ticket.updated');
    expect(upd).toMatchObject({ source: 'AI_SUGGESTED', actor: { id: anl.user.id } });
    expect((await t.http().post(`/api/v1/ai/suggestions/${cat.id}/review`).set(anl.auth).send({ outcome: 'IGNORED' })).status).toBe(422);
  });

  it('reply draft is created (201) but never posted as a comment', async () => {
    const before = await t.prisma.comment.count({ where: { ticketId: ticket.id } });
    const res = await t.http().post(`/api/v1/tickets/${ticket.id}/ai/reply-draft`).set(anl.auth);
    expect(res.status).toBe(201);
    expectContract('POST', '/tickets/{ticketId}/ai/reply-draft', res);
    expect(await t.prisma.comment.count({ where: { ticketId: ticket.id } })).toBe(before);

    // Sending the draft as a comment records it as ACCEPTED.
    await t.http().post(`/api/v1/tickets/${ticket.id}/comments`).set(anl.auth).field('body', res.body.content.draft).field('aiSuggestionId', res.body.id);
    const s = await t.prisma.aiSuggestion.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(s.outcome).toBe('ACCEPTED');
  });

  it('similar tickets: up to 5 resolved tickets visible to the caller', async () => {
    for (const title of ['VPN keeps disconnecting on Wi-Fi', 'VPN drops every few minutes', 'Printer out of toner']) {
      const tk = await create(title, `${title} — resolved`);
      await t.app.get(AiSuggestionService).enrich(tk.id);
      await t.prisma.ticket.update({ where: { id: tk.id }, data: { status: 'RESOLVED', resolvedAt: new Date() } });
    }
    const res = await t.http().get(`/api/v1/tickets/${ticket.id}/ai/similar`).set(anl.auth);
    expect(res.status).toBe(200);
    expectContract('GET', '/tickets/{ticketId}/ai/similar', res);
    expect(res.body.length).toBeGreaterThan(0);
    expect(res.body.length).toBeLessThanOrEqual(5);
    expect(res.body[0].title).toMatch(/VPN/);
  });

  it('with AI disabled: aiAvailable=false and reply-draft → 503', async () => {
    await t.http().patch('/api/v1/admin/settings').set(admin.auth).send({ aiEnabled: false });
    const list = await t.http().get(`/api/v1/tickets/${ticket.id}/ai/suggestions`).set(anl.auth);
    expect(list.body.aiAvailable).toBe(false);
    const draft = await t.http().post(`/api/v1/tickets/${ticket.id}/ai/reply-draft`).set(anl.auth);
    expect(draft.status).toBe(503);
    expectContract('POST', '/tickets/{ticketId}/ai/reply-draft', draft);
    await t.http().patch('/api/v1/admin/settings').set(admin.auth).send({ aiEnabled: true });
  });
});
