import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { FakeAiProvider } from '../support/fake-ai';
import { AiProvider } from '../../src/ai/ai-provider';
import { AiSuggestionService } from '../../src/ai/ai-suggestion.service';
import { SettingsService } from '../../src/settings/settings.service';

/** FR-030 / SC-007: every non-AI flow works when AI is disabled, failing, or slow. */
describe('AI graceful degradation', () => {
  let t: TestApp;
  const fake = new FakeAiProvider();
  let req: TestUser;
  let anl: TestUser;
  let lead: TestUser;

  beforeAll(async () => {
    t = await createTestApp((b) => {
      b.overrideProvider(AiProvider).useValue(fake);
    });
    await resetDb(t.prisma);
    req = await createUser(t.prisma, 'REQUESTER');
    anl = await createUser(t.prisma, 'ANALYST');
    lead = await createUser(t.prisma, 'TEAM_LEAD');
  });
  afterAll(() => t.close());

  async function fullFlow() {
    const c = await t.http().post('/api/v1/tickets').set(req.auth).field('title', 'Laptop slow').field('description', 'Very slow').field('priorityCode', 'P3');
    expect(c.status).toBe(201);
    await t.app.get(AiSuggestionService).enrich(c.body.id); // must never throw
    const a = await t.http().put(`/api/v1/tickets/${c.body.id}/assignment`).set(lead.auth).send({ assigneeId: anl.user.id, version: c.body.version });
    expect(a.status).toBe(200);
    let v = a.body.version;
    for (const [action, comment] of [['start'], ['resolve', 'Cleaned up startup apps']] as const) {
      const r = await t.http().post(`/api/v1/tickets/${c.body.id}/transitions`).set(anl.auth).send({ action, version: v, comment });
      expect(r.status).toBe(200);
      v = r.body.version;
    }
    const close = await t.http().post(`/api/v1/tickets/${c.body.id}/transitions`).set(req.auth).send({ action: 'close', version: v });
    expect(close.body.status).toBe('CLOSED');
    return c.body.id as string;
  }

  it('works with AI disabled by an administrator', async () => {
    await t.app.get(SettingsService).set('ai.enabled', false);
    t.app.get(SettingsService).invalidate();
    const id = await fullFlow();
    expect(await t.prisma.aiSuggestion.count({ where: { ticketId: id } })).toBe(0);
    const s = await t.http().get(`/api/v1/tickets/${id}/ai/suggestions`).set(anl.auth);
    expect(s.body).toEqual({ aiAvailable: false, suggestions: [] });
    await t.app.get(SettingsService).set('ai.enabled', true);
  });

  it('works when the provider fails on every call', async () => {
    fake.fail = true;
    await fullFlow();
    fake.fail = false;
  });

  it('works when the provider is slow', async () => {
    fake.delayMs = 300;
    await fullFlow();
    fake.delayMs = 0;
  });
});
