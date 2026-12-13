import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { RegisterPage } from '../../src/auth/pages/RegisterPage';
import { server } from '../msw/server';
import { API, renderWithProviders } from '../utils';

async function fill(password = 'Password1234', confirm = password) {
  await userEvent.type(await screen.findByLabelText(/full name/i), 'Rita Requester');
  await userEvent.type(screen.getByLabelText(/^email/i), 'rita@example.com');
  await userEvent.type(screen.getByLabelText(/^password/i), password);
  await userEvent.type(screen.getByLabelText(/confirm password/i), confirm);
  await userEvent.click(screen.getByRole('button', { name: /register/i }));
}

describe('RegisterPage', () => {
  it('enforces the password policy client-side', async () => {
    renderWithProviders(<RegisterPage />);
    await fill('short1');
    expect(await screen.findByText('At least 10 characters')).toBeInTheDocument();
  });

  it('requires matching passwords', async () => {
    renderWithProviders(<RegisterPage />);
    await fill('Password1234', 'Password9999');
    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
  });

  it('shows the check-your-email message after registering', async () => {
    let body: Record<string, string> | undefined;
    server.use(
      http.post(`${API}/auth/register`, async ({ request }) => {
        body = (await request.json()) as Record<string, string>;
        return HttpResponse.json({ message: 'ok' }, { status: 202 });
      }),
    );
    renderWithProviders(<RegisterPage />);
    await fill();
    expect(await screen.findByText(/check your email/i)).toBeInTheDocument();
    expect(body).toEqual({ email: 'rita@example.com', displayName: 'Rita Requester', password: 'Password1234' });
  });
});
