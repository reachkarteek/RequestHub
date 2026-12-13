import { expect, test } from '@playwright/test';
import nodemailer from 'nodemailer';
import { listMessages, waitForMessage } from './support/mailhog';
import { ADMIN, apiLogin, registerRequester, unique } from './support/api';

/** Quickstart V4 — email intake end to end through Mailhog (US4). */
const smtp = nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? 'localhost',
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: false,
  ignoreTLS: true,
});

async function waitForTicket(request: Parameters<typeof apiLogin>[0], auth: Record<string, string>, title: string) {
  for (let i = 0; i < 60; i++) {
    const res = await request.get('/api/v1/tickets', { headers: auth, params: { q: title } });
    const items = (await res.json()).items as { reference: string; title: string; id: string }[];
    const hit = items.find((t) => t.title === title);
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`ticket "${title}" not created`);
}

test('email → ticket, reply → comment, duplicate ignored, unknown sender invited', async ({ request }) => {
  test.setTimeout(300_000);
  const requester = await registerRequester(request, unique('mailer'));
  const auth = await apiLogin(request, requester.email, requester.password);
  const title = `Printer broken ${Date.now()}`;
  const messageId = `<${Date.now()}@e2e.example.com>`;

  await smtp.sendMail({ from: requester.email, to: 'support@srmp.local', subject: title, text: '3rd floor printer jams', messageId });
  const ticket = await waitForTicket(request, auth, title); // SC-004: within 2 minutes

  const notice = await waitForMessage(requester.email, ticket.reference, 60_000);
  await smtp.sendMail({
    from: requester.email,
    to: 'support@srmp.local',
    subject: `Re: ${notice.Content.Headers.Subject[0]}`,
    text: 'Still jamming after restart',
    inReplyTo: notice.Content.Headers['Message-ID'][0],
  });
  await expect
    .poll(async () => {
      const t = await (await request.get(`/api/v1/tickets/${ticket.id}`, { headers: auth })).json();
      return (t.comments as { body: string }[]).map((c) => c.body);
    }, { timeout: 120_000 })
    .toContain('Still jamming after restart');

  // Duplicate Message-ID → no second ticket.
  await smtp.sendMail({ from: requester.email, to: 'support@srmp.local', subject: title, text: 'again', messageId });
  const admin = await apiLogin(request, ADMIN.email, ADMIN.password);
  await expect
    .poll(async () => {
      const log = await (await request.get('/api/v1/admin/inbound-emails', { headers: admin })).json();
      return (log.items as { result: string; subject: string }[]).some((r) => r.result === 'DUPLICATE' && r.subject === title);
    }, { timeout: 120_000 })
    .toBe(true);
  const list = await (await request.get('/api/v1/tickets', { headers: auth, params: { q: title } })).json();
  expect(list.items.filter((t: { title: string }) => t.title === title)).toHaveLength(1);

  // Unknown sender → invitation, no ticket.
  const stranger = unique('stranger');
  await smtp.sendMail({ from: stranger, to: 'support@srmp.local', subject: 'Need help', text: 'hello' });
  const invite = await waitForMessage(stranger, 'register', 120_000);
  expect(invite).toBeTruthy();
  expect((await listMessages(stranger)).length).toBeGreaterThan(0);
});
