import { AiSuggestionService, isValidCategory, wordCount } from '../../../src/ai/ai-suggestion.service';
import { NullAiProvider } from '../../../src/ai/null-ai.provider';
import { ServiceUnavailableError } from '../../../src/common/errors/domain-errors';
import { FakeAiProvider } from '../../support/fake-ai';

describe('AI suggestion rules', () => {
  it('only accepts active category ids', () => {
    const active = new Set(['a', 'b']);
    expect(isValidCategory('a', active)).toBe(true);
    expect(isValidCategory('zzz', active)).toBe(false);
    expect(isValidCategory(null, active)).toBe(false);
  });

  it('counts words for the > 500-word summary rule', () => {
    expect(wordCount('one two  three\nfour')).toBe(4);
    expect(wordCount('')).toBe(0);
  });

  it('NullAiProvider is unavailable and throws 503-type errors without crashing callers', () => {
    const p = new NullAiProvider();
    expect(p.available()).toBe(false);
    expect(() => p.summarize()).toThrow(ServiceUnavailableError);
  });
});

describe('AiSuggestionService', () => {
  const ticket = {
    id: 't1', title: 'VPN fails', description: 'short text', requesterId: 'r1', version: 3,
    comments: [{ authorId: 'r1', body: 'still failing' }],
  };
  const user = { id: 'anl', role: 'ANALYST', teamId: 'team', email: '', displayName: '', tokenVersion: 0, mustChangePassword: false } as never;
  let prisma: Record<string, any>;
  let tickets: { getForUser: jest.Mock; update: jest.Mock };
  let audit: { record: jest.Mock };
  let settings: { get: jest.Mock };
  let provider: FakeAiProvider;
  let svc: AiSuggestionService;

  beforeEach(() => {
    prisma = {
      ticket: { findUniqueOrThrow: jest.fn().mockResolvedValue(ticket), update: jest.fn() },
      category: { findMany: jest.fn().mockResolvedValue([{ id: 'cat-vpn', name: 'VPN' }]) },
      aiSuggestion: {
        create: jest.fn().mockImplementation(async ({ data }) => ({ id: 's1', createdAt: new Date(), ...data })),
        findUnique: jest.fn(),
        update: jest.fn().mockImplementation(async ({ data }) => ({ id: 's1', type: 'CATEGORY', content: {}, createdAt: new Date(), ...data })),
      },
      $executeRaw: jest.fn(),
    };
    tickets = { getForUser: jest.fn().mockResolvedValue(ticket), update: jest.fn() };
    audit = { record: jest.fn() };
    settings = { get: jest.fn().mockResolvedValue(true) };
    provider = new FakeAiProvider();
    svc = new AiSuggestionService(prisma as never, audit as never, settings as never, tickets as never, provider);
  });

  it('stores a PENDING category suggestion restricted to active categories', async () => {
    await svc.enrich('t1');
    const cat = prisma.aiSuggestion.create.mock.calls.find((c: any[]) => c[0].data.type === 'CATEGORY')[0].data;
    expect(cat).toMatchObject({ outcome: 'PENDING', content: { categoryId: 'cat-vpn' }, promptVersion: 'classify.v1' });
  });

  it('discards a suggestion naming an unknown/inactive category', async () => {
    provider.categoryId = 'not-a-category';
    await svc.enrich('t1');
    const cat = prisma.aiSuggestion.create.mock.calls.find((c: any[]) => c[0].data.type === 'CATEGORY')[0].data;
    expect(cat.outcome).toBe('DISCARDED');
  });

  it('summarizes only descriptions longer than 500 words', async () => {
    await svc.enrich('t1');
    expect(prisma.aiSuggestion.create.mock.calls.some((c: any[]) => c[0].data.type === 'SUMMARY')).toBe(false);
    prisma.ticket.findUniqueOrThrow.mockResolvedValue({ ...ticket, description: 'word '.repeat(501) });
    await svc.enrich('t1');
    expect(prisma.aiSuggestion.create.mock.calls.some((c: any[]) => c[0].data.type === 'SUMMARY')).toBe(true);
  });

  it('copies sentiment onto the ticket and swallows provider failures', async () => {
    await svc.enrich('t1');
    expect(prisma.ticket.update).toHaveBeenCalledWith({ where: { id: 't1' }, data: { sentiment: 'negative' } });
    provider.fail = true;
    await expect(svc.enrich('t1')).resolves.toBeUndefined();
  });

  it('does nothing when AI is disabled by an administrator', async () => {
    settings.get.mockResolvedValue(false);
    await svc.enrich('t1');
    expect(prisma.aiSuggestion.create).not.toHaveBeenCalled();
  });

  it('accepting a CATEGORY applies it via ticket update audited as AI_SUGGESTED', async () => {
    prisma.aiSuggestion.findUnique.mockResolvedValue({ id: 's1', ticketId: 't1', type: 'CATEGORY', outcome: 'PENDING', content: { categoryId: 'cat-vpn' }, promptVersion: 'classify.v1' });
    await svc.review(user, 's1', 'ACCEPTED');
    expect(tickets.update).toHaveBeenCalledWith(user, 't1', { version: 3, categoryId: 'cat-vpn' }, { auditSource: 'AI_SUGGESTED' });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'ai.suggestion_reviewed', source: 'AI_SUGGESTED' }));
  });

  it('editing applies the analyst-chosen category with PORTAL source; ignoring changes nothing', async () => {
    prisma.aiSuggestion.findUnique.mockResolvedValue({ id: 's1', ticketId: 't1', type: 'CATEGORY', outcome: 'PENDING', content: { categoryId: 'cat-vpn' }, promptVersion: 'classify.v1' });
    await svc.review(user, 's1', 'EDITED', 'cat-other');
    expect(tickets.update).toHaveBeenCalledWith(user, 't1', { version: 3, categoryId: 'cat-other' }, { auditSource: 'PORTAL' });
    tickets.update.mockClear();
    prisma.aiSuggestion.findUnique.mockResolvedValue({ id: 's2', ticketId: 't1', type: 'CATEGORY', outcome: 'PENDING', content: { categoryId: 'cat-vpn' }, promptVersion: 'classify.v1' });
    await svc.review(user, 's2', 'IGNORED');
    expect(tickets.update).not.toHaveBeenCalled();
  });

  it('reply drafts are returned, never sent', async () => {
    const draft = await svc.replyDraft(user, 't1');
    expect(draft).toMatchObject({ type: 'REPLY_DRAFT', outcome: 'PENDING' });
    expect((draft.content as { draft: string }).draft).toContain('VPN fails');
  });

  it('reply draft → 503 when unavailable', async () => {
    provider.enabled = false;
    await expect(svc.replyDraft(user, 't1')).rejects.toBeInstanceOf(ServiceUnavailableError);
  });
});
