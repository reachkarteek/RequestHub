import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { DashboardsPage } from '../../src/features/dashboards/DashboardsPage';
import { server } from '../msw/server';
import { API, renderWithProviders, testUser } from '../utils';

// Recharts' ResponsiveContainer needs a measured size in jsdom.
class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;

const admin = testUser({ role: 'ADMIN' });
const result = {
  report: 'open-tickets',
  filters: {},
  totals: { open: 12, unassigned: 3, overdue: 2, needsReassignment: 1 },
  series: [
    { key: 'byStatus', points: [{ x: 'NEW', y: 3 }, { x: 'IN_PROGRESS', y: 9 }] },
    { key: 'byPriority', points: [{ x: 'P1', y: 2 }, { x: 'P3', y: 10 }] },
  ],
  rows: [{ assigneeId: 'a', assignee: 'Analyst One', open: 9 }],
};

describe('DashboardsPage', () => {
  it('renders KPI tiles and the assignee table from the report', async () => {
    server.use(
      http.get(`${API}/lookups`, () => HttpResponse.json({ categories: [], priorities: [], teams: [] })),
      http.get(`${API}/reports/open-tickets`, () => HttpResponse.json(result)),
    );
    renderWithProviders(<DashboardsPage />, { route: '/dashboards/open-tickets', path: '/dashboards/:report', user: admin });
    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getByText('Unassigned')).toBeInTheDocument();
    expect(screen.getByText('Analyst One')).toBeInTheDocument();
  });

  it('sends filter changes to the API', async () => {
    const seen: string[] = [];
    server.use(
      http.get(`${API}/lookups`, () => HttpResponse.json({ categories: [], priorities: [], teams: [] })),
      http.get(`${API}/reports/open-tickets`, ({ request }) => {
        seen.push(new URL(request.url).search);
        return HttpResponse.json(result);
      }),
    );
    renderWithProviders(<DashboardsPage />, { route: '/dashboards/open-tickets', path: '/dashboards/:report', user: admin });
    await screen.findByText('12');
    await userEvent.click(screen.getByLabelText('Priority'));
    await userEvent.click(await screen.findByRole('option', { name: 'P1' }));
    await waitFor(() => expect(seen.some((s) => s.includes('priority=P1'))).toBe(true));
  });

  it('shows an error for forbidden roles', async () => {
    server.use(
      http.get(`${API}/lookups`, () => HttpResponse.json({ categories: [], priorities: [], teams: [] })),
      http.get(`${API}/reports/open-tickets`, () =>
        HttpResponse.json({ type: 'x', title: 'Not permitted', status: 403, detail: 'Dashboards are available to team leads and administrators.' }, { status: 403 }),
      ),
    );
    renderWithProviders(<DashboardsPage />, { route: '/dashboards/open-tickets', path: '/dashboards/:report', user: admin });
    expect(await screen.findByText(/available to team leads/)).toBeInTheDocument();
  });
});
