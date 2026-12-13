import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';
import { TicketActions } from '../../src/features/tickets/TicketActions';
import { server } from '../msw/server';
import { API, problem, renderWithProviders, testUser } from '../utils';

const team = { id: '22222222-2222-7222-8222-222222222222', name: 'Service Desk', active: true };
const analyst = testUser({ role: 'ANALYST', team });

const ticket = (overrides: Record<string, unknown> = {}) =>
  ({
    id: '33333333-3333-7333-8333-333333333333',
    reference: 'SR-000007',
    title: 'VPN',
    status: 'IN_PROGRESS',
    version: 4,
    team,
    priority: { code: 'P2', name: 'High' },
    category: null,
    assignee: { id: analyst.id, displayName: 'Rita' },
    allowedActions: ['request_info', 'resolve'],
    ...overrides,
  }) as never;

beforeEach(() => {
  server.use(
    http.get(`${API}/lookups`, () => HttpResponse.json({ categories: [], priorities: [], teams: [] })),
    http.get(`${API}/lookups/assignees`, () => HttpResponse.json([])),
  );
});

describe('TicketActions', () => {
  it('renders buttons from allowedActions only', async () => {
    renderWithProviders(<TicketActions ticket={ticket()} onChanged={() => undefined} />, { user: analyst });
    expect(await screen.findByRole('button', { name: 'Request info' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resolve' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start work' })).not.toBeInTheDocument();
  });

  it('requires a comment before resolving and sends the version', async () => {
    let body: Record<string, unknown> | undefined;
    server.use(
      http.post(`${API}/tickets/:id/transitions`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({});
      }),
    );
    const onChanged = vi.fn();
    renderWithProviders(<TicketActions ticket={ticket()} onChanged={onChanged} />, { user: analyst });
    await userEvent.click(await screen.findByRole('button', { name: 'Resolve' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = screen.getAllByRole('button', { name: 'Resolve' }).at(-1)!;
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/resolution note/i), 'Upgraded the client');
    await userEvent.click(confirm);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(body).toEqual({ action: 'resolve', version: 4, comment: 'Upgraded the client' });
    expect(dialog).toBeInTheDocument();
  });

  it('shows a conflict banner on 409', async () => {
    server.use(http.post(`${API}/tickets/:id/transitions`, () => problem(409, 'Conflict', 'changed')));
    renderWithProviders(
      <TicketActions ticket={ticket({ status: 'ASSIGNED', allowedActions: ['start'] })} onChanged={() => undefined} />,
      { user: analyst },
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Start work' }));
    expect(await screen.findByText(/changed by someone else/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  it('labels requester actions on resolved tickets', async () => {
    renderWithProviders(
      <TicketActions ticket={ticket({ status: 'RESOLVED', allowedActions: ['close', 'reopen'] })} onChanged={() => undefined} />,
      { user: testUser() },
    );
    expect(await screen.findByRole('button', { name: 'Confirm resolved' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Still an issue' })).toBeInTheDocument();
  });
});
