import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueuePage } from '../../src/features/queue/QueuePage';
import { server } from '../msw/server';
import { API, renderWithProviders, testUser } from '../utils';

const team = { id: '22222222-2222-7222-8222-222222222222', name: 'Service Desk', active: true };

/** Answers each tab's count query by its filter, so a wrong filter shows a wrong number. */
function mockCounts(totals: { mine: number; team: number; unassigned: number; reassign: number }) {
  server.use(
    http.get(`${API}/tickets`, ({ request }) => {
      const q = new URL(request.url).searchParams;
      const total =
        q.get('needsReassignment') === 'true'
          ? totals.reassign
          : q.get('assigneeId') === 'me'
            ? totals.mine
            : q.get('assigneeId') === 'unassigned'
              ? totals.unassigned
              : q.get('assigneeId') === 'assigned'
                ? totals.team
                : -1;
      return HttpResponse.json({ page: 1, pageSize: 25, total, items: [] });
    }),
  );
}

const tabCount = async (name: RegExp) => {
  const tab = await screen.findByRole('tab', { name });
  return within(tab).getByLabelText(/tickets$/);
};

describe('Queue tab counts', () => {
  it('shows a count on every tab for team leads', async () => {
    mockCounts({ mine: 4, team: 17, unassigned: 6, reassign: 2 });
    renderWithProviders(<QueuePage />, { route: '/queue', path: '/queue', user: testUser({ role: 'TEAM_LEAD', team }) });
    expect(await screen.findByLabelText('4 tickets')).toBeInTheDocument();
    expect((await tabCount(/My Queue/)).textContent).toBe('4');
    expect((await tabCount(/Team Queue/)).textContent).toBe('17');
    expect((await tabCount(/Unassigned/)).textContent).toBe('6');
    expect((await tabCount(/Needs reassignment/)).textContent).toBe('2');
  });

  it('shows zero counts and hides the reassignment tab for analysts', async () => {
    mockCounts({ mine: 0, team: 3, unassigned: 0, reassign: 9 });
    renderWithProviders(<QueuePage />, { route: '/queue', path: '/queue', user: testUser({ role: 'ANALYST', team }) });
    expect(await screen.findByLabelText('3 tickets')).toBeInTheDocument();
    expect((await tabCount(/My Queue/)).textContent).toBe('0');
    expect((await tabCount(/Unassigned/)).textContent).toBe('0');
    expect(screen.queryByRole('tab', { name: /Needs reassignment/ })).not.toBeInTheDocument();
  });
});
