import { expect, test, type Page } from '@playwright/test';
import { ANALYST, apiLogin, LEAD, registerRequester, signIn, unique } from './support/api';

/** Quickstart V2 — assign and move a ticket through the full lifecycle (US2). Needs SEED_DEV_USERS=true. */
test('ticket lifecycle: assign → start → request info → reply → resolve → confirm', async ({ browser, request }) => {
  const requester = await registerRequester(request, unique('lifecycle'));
  const auth = await apiLogin(request, requester.email, requester.password);
  const created = await request.post('/api/v1/tickets', {
    headers: auth,
    multipart: { title: 'Outlook keeps crashing', description: 'Crashes on start', priorityCode: 'P2' },
  });
  const { reference } = await created.json();

  const open = async (who: { email: string; password: string }): Promise<Page> => {
    const page = await (await browser.newContext()).newPage();
    await signIn(page, who.email, who.password);
    await page.goto(`/tickets/${reference}`);
    return page;
  };

  const lead = await open(LEAD);
  await lead.getByLabel('Assign to').click();
  await lead.getByRole('option', { name: /Analyst One/ }).click();
  await expect(lead.getByText('Assigned', { exact: true })).toBeVisible();

  const analyst = await open(ANALYST);
  await analyst.getByRole('button', { name: 'Start work' }).click();
  await expect(analyst.getByText('In Progress', { exact: true })).toBeVisible();
  await analyst.getByRole('button', { name: 'Request info' }).click();
  await analyst.getByLabel('Message to requester').fill('Which Outlook version?');
  await analyst.getByRole('dialog').getByRole('button', { name: 'Request info' }).click();
  await expect(analyst.getByText('Pending User', { exact: true })).toBeVisible();

  const req = await open(requester);
  await req.getByLabel('Add a comment').fill('Version 2412');
  await req.getByRole('button', { name: 'Send' }).click();
  await expect(req.getByText('In Progress', { exact: true })).toBeVisible();

  await analyst.reload();
  await analyst.getByRole('button', { name: 'Resolve' }).click();
  await analyst.getByLabel(/Resolution note/).fill('Repaired Office installation');
  await analyst.getByRole('dialog').getByRole('button', { name: 'Resolve' }).click();
  await expect(analyst.getByText('Resolved', { exact: true })).toBeVisible();

  await req.reload();
  await req.getByRole('button', { name: 'Confirm resolved' }).click();
  await expect(req.getByText('Closed', { exact: true })).toBeVisible();

  await analyst.reload();
  await analyst.getByRole('tab', { name: 'Timeline' }).click();
  for (const step of ['Assigned to', 'In Progress', 'Pending User', 'Resolved', 'Closed']) {
    await expect(analyst.getByText(new RegExp(step)).first()).toBeVisible();
  }
});

test('concurrent edits show a conflict warning', async ({ browser, request }) => {
  const requester = await registerRequester(request, unique('conflict'));
  const auth = await apiLogin(request, requester.email, requester.password);
  const { reference } = await (
    await request.post('/api/v1/tickets', {
      headers: auth,
      multipart: { title: 'Conflict test', description: 'x', priorityCode: 'P3' },
    })
  ).json();

  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  await signIn(a, LEAD.email, LEAD.password);
  await signIn(b, LEAD.email, LEAD.password);
  await a.goto(`/tickets/${reference}`);
  await b.goto(`/tickets/${reference}`);
  await a.getByLabel('Priority').click();
  await a.getByRole('option', { name: /P1/ }).click();
  await b.getByLabel('Priority').click();
  await b.getByRole('option', { name: /P4/ }).click();
  await expect(b.getByText(/changed by someone else/i)).toBeVisible();
});
