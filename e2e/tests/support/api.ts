import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { extractLink, waitForMessage } from './mailhog';

export const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@srmp.local',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'ChangeMe12345',
};
export const DEV_PASSWORD = process.env.E2E_DEV_PASSWORD ?? 'DevPassword123';
export const LEAD = { email: 'lead@srmp.local', password: DEV_PASSWORD };
export const ANALYST = { email: 'analyst1@srmp.local', password: DEV_PASSWORD };

export const unique = (prefix: string) => `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1e4)}@example.com`;

/** Signs in through the UI. */
export async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}

export async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
}

/** Registers a requester via the API and confirms the email through Mailhog. */
export async function registerRequester(request: APIRequestContext, email: string, password = 'Password1234') {
  const res = await request.post('/api/v1/auth/register', { data: { email, displayName: 'E2E Requester', password } });
  expect(res.status()).toBe(202);
  const mail = await waitForMessage(email, 'Confirm your RequestHub account');
  const token = new URL(extractLink(mail, '/verify-email')).searchParams.get('token')!;
  expect((await request.post('/api/v1/auth/verify-email', { data: { token } })).status()).toBe(204);
  return { email, password };
}

/** Logs in via the API and returns a bearer header. */
export async function apiLogin(request: APIRequestContext, email: string, password: string) {
  const res = await request.post('/api/v1/auth/login', { data: { email, password } });
  expect(res.status()).toBe(200);
  const body = await res.json();
  return { Authorization: `Bearer ${body.accessToken}` };
}
