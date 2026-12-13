import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { PersonalSummary, UnassignedTickets } from '../../src/features/dashboards/PersonalSummary';
import { TicketListPage } from '../../src/features/tickets/TicketListPage';
import { server } from '../msw/server';
import { API, renderWithProviders, testUser } from '../utils';

const analyst = testUser({ role: 'ANALYST' });
const OPEN = 'NEW,ASSIGNED,IN_PROGRESS,PENDING_USER';
const since = '2026-11-12T10:00:00.000Z';
const summary = {
  openAssigned: 7,
  onHold: 3,
  unassigned: 4,
  atRisk: 2,
  breached: 1,
  resolvedSince: since,
  resolvedLast30Days: 12,
  respondedLast30Days: 15,
  responseCompliancePct: 86.7,
  resolutionCompliancePct: 91.7,
  slaCompliancePct: 91.7,
};

const hrefOf = (el: HTMLElement) => {
  const url = new URL(el.getAttribute('href')!, 'http://x');
  return { path: url.pathname, query: Object.fromEntries(url.searchParams) };
};

describe('Home summary tiles', () => {
  beforeEach(() => server.use(http.get(`${API}/me/summary`, () => HttpResponse.json(summary))));

  it.each([
    ['Open assigned to me', '7', '/tickets', { assignee: 'me', status: OPEN }],
    ['On hold', '3', '/tickets', { assignee: 'me', status: 'PENDING_USER' }],
    ['At risk', '2', '/tickets', { assignee: 'me', status: OPEN, slaState: 'AT_RISK' }],
    ['Breached', '1', '/tickets', { assignee: 'me', status: OPEN, slaState: 'BREACHED' }],
    ['Unassigned in my team', '4', '/queue', { tab: 'unassigned' }],
    ['Resolved \\(30 days\\)', '12', '/tickets', { assignee: 'me', resolvedFrom: since }],
    ['First response SLA \\(15 in 30d\\)', '86.7%', '/tickets', { assignee: 'me', respondedFrom: since }],
    ['Resolution SLA \\(12 in 30d\\)', '91.7%', '/tickets', { assignee: 'me', resolvedFrom: since }],
  ])('"%s" tile (%s) links to its ticket list', async (label, value, path, query) => {
    renderWithProviders(<PersonalSummary />, { user: analyst });
    const tile = await screen.findByRole('link', { name: new RegExp(`^${label}: ${value} — view tickets$`) });
    expect(hrefOf(tile)).toEqual({ path, query });
  });
});

describe('Unassigned tickets panel', () => {
  const rows = [
    { id: '11111111-1111-7111-8111-111111111111', reference: 'SR-000101', title: 'Server down', status: 'NEW', priority: { code: 'P1', name: 'Critical' }, createdAt: new Date(Date.now() - 3_600_000).toISOString() },
    { id: '22222222-2222-7222-8222-222222222222', reference: 'SR-000102', title: 'New mouse', status: 'NEW', priority: { code: 'P4', name: 'Low' }, createdAt: new Date().toISOString() },
  ];

  it('lists unassigned tickets by priority and assigns one to me with its current version', async () => {
    let listQuery: URLSearchParams | undefined;
    let assigned: unknown;
    server.use(
      http.get(`${API}/tickets`, ({ request }) => {
        listQuery = new URL(request.url).searchParams;
        return HttpResponse.json({ page: 1, pageSize: 10, total: 14, items: rows });
      }),
      http.get(`${API}/tickets/:id`, () => HttpResponse.json({ ...rows[0], version: 5 })),
      http.put(`${API}/tickets/:id/assignment`, async ({ request }) => {
        assigned = await request.json();
        return HttpResponse.json({});
      }),
    );
    renderWithProviders(<UnassignedTickets />, { user: analyst });
    expect(await screen.findByRole('heading', { name: 'Unassigned tickets (14)' })).toBeInTheDocument();
    expect(listQuery?.get('assigneeId')).toBe('unassigned');
    expect(listQuery?.get('status')).toBe('NEW');
    expect(listQuery?.get('sort')).toBe('priority');
    expect(screen.getByText('12 more in the queue')).toBeInTheDocument();

    const row = screen.getByText('Server down').closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Assign to me' }));
    await waitFor(() => expect(assigned).toEqual({ assigneeId: 'me', version: 5 }));
    expect(await screen.findByText('SR-000101 assigned to you')).toBeInTheDocument();
  });

  it('says so when someone else took the ticket first', async () => {
    server.use(
      http.get(`${API}/tickets`, () => HttpResponse.json({ page: 1, pageSize: 10, total: 1, items: [rows[0]] })),
      http.get(`${API}/tickets/:id`, () => HttpResponse.json({ ...rows[0], version: 5 })),
      http.put(`${API}/tickets/:id/assignment`, () =>
        HttpResponse.json({ type: 'x', title: 'Conflict', status: 409 }, { status: 409 }),
      ),
    );
    renderWithProviders(<UnassignedTickets />, { user: analyst });
    await userEvent.click(await screen.findByRole('button', { name: 'Assign to me' }));
    expect(await screen.findByText('SR-000101 was just taken by someone else.')).toBeInTheDocument();
  });

  it('shows an empty state', async () => {
    server.use(http.get(`${API}/tickets`, () => HttpResponse.json({ page: 1, pageSize: 10, total: 0, items: [] })));
    renderWithProviders(<UnassignedTickets />, { user: analyst });
    expect(await screen.findByText(/queue is clear/)).toBeInTheDocument();
  });
});

describe('Ticket list filters from a tile link', () => {
  it('sends the filters to the API, shows them as chips, and clears them', async () => {
    const seen: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/tickets`, ({ request }) => {
        seen.push(new URL(request.url).searchParams);
        return HttpResponse.json({ page: 1, pageSize: 25, total: 0, items: [] });
      }),
    );
    renderWithProviders(<TicketListPage />, {
      route: `/tickets?assignee=me&status=${OPEN}&slaState=AT_RISK`,
      path: '/tickets',
      user: analyst,
    });
    expect(await screen.findByRole('heading', { name: 'My tickets' })).toBeInTheDocument();
    await waitFor(() => expect(seen.length).toBeGreaterThan(0));
    const q = seen[seen.length - 1];
    expect(q.get('assigneeId')).toBe('me');
    expect(q.get('slaState')).toBe('AT_RISK');
    expect(q.getAll('status')).toEqual(['NEW', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_USER']);
    expect(screen.getByText('Assigned to me')).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByText('SLA: At risk')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(seen[seen.length - 1].get('slaState')).toBeNull());
    expect(screen.queryByText('Assigned to me')).not.toBeInTheDocument();
  });

  it('passes the first-response window through', async () => {
    const seen: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/tickets`, ({ request }) => {
        seen.push(new URL(request.url).searchParams);
        return HttpResponse.json({ page: 1, pageSize: 25, total: 0, items: [] });
      }),
    );
    renderWithProviders(<TicketListPage />, { route: `/tickets?assignee=me&respondedFrom=${since}`, path: '/tickets', user: analyst });
    await waitFor(() => expect(seen[seen.length - 1]?.get('respondedFrom')).toBe(since));
    expect(screen.getByText(/First response since/)).toBeInTheDocument();
  });
});
