import { expect, test } from '@playwright/test';
import { ADMIN, apiLogin, registerRequester, signIn, unique } from './support/api';

/** Quickstart V7 — administration and audit (US7). */
test('admin creates a user, the user must change password, deactivation is audited', async ({ page, browser, request }) => {
  const email = unique('new.analyst');
  const name = `Newly Created ${Date.now()}`;
  await signIn(page, ADMIN.email, ADMIN.password);
  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'Create user' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Display name').fill(name);
  await dialog.getByLabel('Team').click();
  await page.getByRole('option', { name: 'Service Desk' }).click();
  await dialog.getByLabel('Temporary password').fill('Temporary123');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await page.getByLabel('Search name or email').fill(email);
  await expect(page.getByText(name)).toBeVisible();

  // First sign-in forces a password change.
  const other = await (await browser.newContext()).newPage();
  await other.goto('/login');
  await other.getByLabel('Email').fill(email);
  await other.getByLabel('Password').fill('Temporary123');
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(other).toHaveURL(/change-password/);
  await other.getByLabel('Current password').fill('Temporary123');
  await other.getByLabel('New password', { exact: true }).fill('MyOwnPassword9');
  await other.getByLabel('Confirm new password').fill('MyOwnPassword9');
  await other.getByRole('button', { name: 'Change password' }).click();
  await expect(other.getByRole('button', { name: 'Sign out' })).toBeVisible();

  // Give them a ticket, then deactivate them.
  const requester = await registerRequester(request, unique('req'));
  const reqAuth = await apiLogin(request, requester.email, requester.password);
  const created = await (await request.post('/api/v1/tickets', {
    headers: reqAuth,
    multipart: { title: 'Assigned to soon-deactivated analyst', description: 'x', priorityCode: 'P3' },
  })).json();
  const adminAuth = await apiLogin(request, ADMIN.email, ADMIN.password);
  const users = await (await request.get('/api/v1/admin/users', { headers: adminAuth, params: { q: email } })).json();
  const analystId = users.items[0].id;
  await request.put(`/api/v1/tickets/${created.id}/assignment`, { headers: adminAuth, data: { assigneeId: analystId, version: created.version } });

  await page.reload();
  await page.getByLabel('Search name or email').fill(email);
  const row = page.getByRole('row', { name: new RegExp(name) });
  await row.getByRole('button', { name: 'Deactivate' }).click();
  await expect(page.getByText(/open tickets flagged for reassignment/)).toBeVisible();

  await other.reload();
  await expect(other).toHaveURL(/login/);

  const ticket = await (await request.get(`/api/v1/tickets/${created.id}`, { headers: adminAuth })).json();
  expect(ticket.needsReassignment).toBe(true);

  await page.goto('/admin/audit');
  await page.getByLabel('Entity id').fill(analystId);
  await expect(page.getByText('user.deactivated')).toBeVisible();
  await expect(page.getByText('user.created')).toBeVisible();
});
