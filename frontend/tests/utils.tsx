import { CssBaseline, ThemeProvider } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { AuthProvider } from '../src/auth/AuthProvider';
import { NotifierProvider } from '../src/lib/notifier';
import { theme } from '../src/lib/theme';
import { server } from './msw/server';

export const API = 'http://localhost:3000/api/v1';

export const problem = (status: number, title: string, detail?: string, extra: object = {}) =>
  HttpResponse.json(
    { type: `https://srmp.local/problems/x`, title, status, detail, ...extra },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );

export const testUser = (overrides: Record<string, unknown> = {}) => ({
  id: '00000000-0000-7000-8000-000000000001',
  email: 'rita@example.com',
  displayName: 'Rita',
  role: 'REQUESTER',
  status: 'ACTIVE',
  team: null,
  mustChangePassword: false,
  notificationPrefs: {},
  lastLoginAt: null,
  ...overrides,
});

/** Signed-out by default; pass `user` to start with an authenticated session. */
export function renderWithProviders(
  ui: ReactElement,
  { route = '/', path = '*', user }: { route?: string; path?: string; user?: Record<string, unknown> } = {},
) {
  server.use(
    http.post(`${API}/auth/refresh`, () =>
      user ? HttpResponse.json({ accessToken: 'tok', expiresIn: 900, user }) : problem(401, 'Authentication required'),
    ),
  );
  const router = createMemoryRouter(
    [
      { path, element: ui },
      { path: '/login', element: <div>login page</div> },
      { path: '/tickets', element: <div>tickets page</div> },
    ],
    { initialEntries: [route] },
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    router,
    ...render(
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <QueryClientProvider client={qc}>
          <NotifierProvider>
            <AuthProvider>
              <RouterProvider router={router} />
            </AuthProvider>
          </NotifierProvider>
        </QueryClientProvider>
      </ThemeProvider>,
    ),
  };
}
