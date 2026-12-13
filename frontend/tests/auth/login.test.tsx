import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { LoginPage } from '../../src/auth/pages/LoginPage';
import { server } from '../msw/server';
import { API, problem, renderWithProviders, testUser } from '../utils';

describe('LoginPage', () => {
  it('shows validation messages for empty fields', async () => {
    renderWithProviders(<LoginPage />, { route: '/login', path: '/login' });
    await userEvent.click(await screen.findByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
  });

  it('shows the server problem detail on failed sign-in (e.g. lockout)', async () => {
    server.use(http.post(`${API}/auth/login`, () => problem(423, 'Account temporarily locked', 'Try again in 15 minutes.')));
    renderWithProviders(<LoginPage />, { route: '/login', path: '/login' });
    await userEvent.type(await screen.findByLabelText(/email/i), 'rita@example.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'Wrong12345678');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('Try again in 15 minutes.')).toBeInTheDocument();
  });

  it('submits credentials and navigates on success', async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/auth/login`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ accessToken: 'abc', expiresIn: 900, user: testUser() });
      }),
    );
    const { router } = renderWithProviders(<LoginPage />, { route: '/signin?next=/tickets', path: '/signin' });
    await userEvent.type(await screen.findByLabelText(/email/i), 'rita@example.com');
    await userEvent.type(screen.getByLabelText(/password/i), 'Password1234');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('tickets page')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/tickets'));
    expect(body).toEqual({ email: 'rita@example.com', password: 'Password1234' });
  });
});
