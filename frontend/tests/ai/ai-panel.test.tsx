import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';
import { AiPanel } from '../../src/features/ai/AiPanel';
import { server } from '../msw/server';
import { API, renderWithProviders, testUser } from '../utils';

const analyst = testUser({ role: 'ANALYST' });
const ticket = { id: '44444444-4444-7444-8444-444444444444', reference: 'SR-000010', status: 'IN_PROGRESS' } as never;
const lookups = { categories: [{ id: 'cat-vpn', name: 'VPN', teamId: 't', active: true }, { id: 'cat-hw', name: 'Hardware', teamId: 't', active: true }], priorities: [], teams: [] };

const suggestions = {
  aiAvailable: true,
  suggestions: [
    { id: 's-cat', type: 'CATEGORY', content: { categoryId: 'cat-vpn', confidence: 0.87 }, outcome: 'PENDING', createdAt: '2026-12-12T10:00:00Z' },
    { id: 's-sent', type: 'SENTIMENT', content: { label: 'negative', score: 0.7 }, outcome: 'PENDING', createdAt: '2026-12-12T10:00:00Z' },
  ],
};

beforeEach(() => {
  server.use(
    http.get(`${API}/lookups`, () => HttpResponse.json(lookups)),
    http.get(`${API}/tickets/:id/ai/similar`, () => HttpResponse.json([{ id: 'x', reference: 'SR-000003', title: 'VPN drops' }])),
  );
});

describe('AiPanel', () => {
  it('shows the category suggestion with confidence and accepts it', async () => {
    let reviewed: unknown;
    server.use(
      http.get(`${API}/tickets/:id/ai/suggestions`, () => HttpResponse.json(suggestions)),
      http.post(`${API}/ai/suggestions/:id/review`, async ({ request }) => {
        reviewed = await request.json();
        return HttpResponse.json({ ...suggestions.suggestions[0], outcome: 'ACCEPTED' });
      }),
    );
    const onApplied = vi.fn();
    renderWithProviders(<AiPanel ticket={ticket} onDraft={() => undefined} onApplied={onApplied} />, { user: analyst });
    expect(await screen.findByText('VPN')).toBeInTheDocument();
    expect(screen.getByText('87% confidence')).toBeInTheDocument();
    expect(screen.getByText('negative')).toBeInTheDocument();
    expect(await screen.findByText('VPN drops')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(onApplied).toHaveBeenCalled());
    expect(reviewed).toEqual({ outcome: 'ACCEPTED' });
  });

  it('lets the analyst change the category (EDITED) or ignore it', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.get(`${API}/tickets/:id/ai/suggestions`, () => HttpResponse.json(suggestions)),
      http.post(`${API}/ai/suggestions/:id/review`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(suggestions.suggestions[0]);
      }),
    );
    renderWithProviders(<AiPanel ticket={ticket} onDraft={() => undefined} onApplied={() => undefined} />, { user: analyst });
    await userEvent.click(await screen.findByRole('button', { name: 'Change' }));
    await userEvent.click(screen.getByLabelText('Category'));
    await userEvent.click(await screen.findByRole('option', { name: 'Hardware' }));
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(bodies).toContainEqual({ outcome: 'EDITED', editedValue: 'cat-hw' }));
  });

  it('puts a draft into the composer without sending it', async () => {
    let commentPosted = false;
    server.use(
      http.get(`${API}/tickets/:id/ai/suggestions`, () => HttpResponse.json(suggestions)),
      http.post(`${API}/tickets/:id/ai/reply-draft`, () =>
        HttpResponse.json({ id: 's-draft', type: 'REPLY_DRAFT', content: { draft: 'Hello, please restart.' }, outcome: 'PENDING', createdAt: '' }, { status: 201 }),
      ),
      http.post(`${API}/tickets/:id/comments`, () => {
        commentPosted = true;
        return HttpResponse.json({});
      }),
    );
    const onDraft = vi.fn();
    renderWithProviders(<AiPanel ticket={ticket} onDraft={onDraft} onApplied={() => undefined} />, { user: analyst });
    await userEvent.click(await screen.findByRole('button', { name: 'Draft reply' }));
    await waitFor(() => expect(onDraft).toHaveBeenCalledWith({ body: 'Hello, please restart.', aiSuggestionId: 's-draft' }));
    expect(commentPosted).toBe(false);
  });

  it('shows "Suggestions unavailable" when AI is off', async () => {
    server.use(http.get(`${API}/tickets/:id/ai/suggestions`, () => HttpResponse.json({ aiAvailable: false, suggestions: [] })));
    renderWithProviders(<AiPanel ticket={ticket} onDraft={() => undefined} onApplied={() => undefined} />, { user: analyst });
    expect(await screen.findByText('Suggestions unavailable')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Draft reply' })).not.toBeInTheDocument();
  });
});
