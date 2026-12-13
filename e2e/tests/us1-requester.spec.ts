import { expect, test } from '@playwright/test';
import { extractLink, waitForMessage } from './support/mailhog';
import { apiLogin, registerRequester, signIn, unique } from './support/api';

/** Quickstart V1 — register, verify, sign in, raise a request (US1). */
test.describe('US1 requester portal', () => {
  test('register → verify via Mailhog → sign in → create ticket with attachment', async ({ page }) => {
    const email = unique('rita');
    await page.goto('/register');
    await page.getByLabel('Full name').fill('Rita Requester');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill('Password1234');
    await page.getByLabel('Confirm password').fill('Password1234');
    await page.getByRole('button', { name: 'Register' }).click();
    await expect(page.getByText('Check your email')).toBeVisible();

    const mail = await waitForMessage(email, 'Confirm your RequestHub account');
    await page.goto(extractLink(mail, '/verify-email'));
    await expect(page.getByText('Your email is confirmed')).toBeVisible();

    await signIn(page, email, 'Password1234');
    await page.goto('/tickets/new');
    await page.getByLabel('Title').fill('Laptop will not boot');
    await page.getByLabel('Description').fill('Black screen after the logo since this morning.');
    await page.getByTestId('file-input').setInputFiles({
      name: 'error.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('BOOT FAILURE 0x0000007B'),
    });
    await page.getByRole('button', { name: 'Submit request' }).click();
    const ref = await page.locator('strong', { hasText: /^SR-\d{6}$/ }).innerText();

    await page.getByRole('link', { name: 'View request' }).click();
    await expect(page.getByRole('heading', { name: 'Laptop will not boot' })).toBeVisible();
    await expect(page.getByText('New', { exact: true })).toBeVisible();
    await expect(page.getByText('error.txt')).toBeVisible();

    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, email, 'Password1234');
    await page.goto('/tickets');
    await expect(page.getByText(ref)).toBeVisible();
  });

  test('locks the account after 5 failed sign-ins', async ({ page, request }) => {
    const { email } = await registerRequester(request, unique('lock'));
    await page.goto('/login');
    for (let i = 0; i < 5; i++) {
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password').fill('WrongPassword1');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByRole('alert')).toBeVisible();
    }
    await expect(page.getByText(/try again in 15 minutes/i)).toBeVisible();
  });

  test("denies access to another requester's ticket", async ({ page, request }) => {
    const owner = await registerRequester(request, unique('owner'));
    const auth = await apiLogin(request, owner.email, owner.password);
    const created = await request.post('/api/v1/tickets', {
      headers: auth,
      multipart: { title: 'Private issue', description: 'Only mine', priorityCode: 'P3' },
    });
    const ticket = await created.json();

    const intruder = await registerRequester(request, unique('intruder'));
    await signIn(page, intruder.email, intruder.password);
    await page.goto(`/tickets/${ticket.reference}`);
    await expect(page.getByText(/do not have access/i)).toBeVisible();
  });
});
