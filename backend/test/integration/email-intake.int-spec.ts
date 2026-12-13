import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import nodemailer from 'nodemailer';
import { createTestApp, type TestApp } from '../support/app';
import { resetDb } from '../support/db';
import { createUser, type TestUser } from '../support/auth';
import { EmailIntakeJob } from '../../src/email/inbound/intake.job';
import { NotificationsService } from '../../src/email/notifications/notifications.service';

interface MailhogItem {
  Content: { Headers: Record<string, string[]>; Body: string };
}

describe('Email intake against Mailhog (US4, FR-021–FR-023, SC-004)', () => {
  let mailhog: StartedTestContainer;
  let t: TestApp;
  let requester: TestUser;
  let smtp: nodemailer.Transporter;
  let api: string;
  const saved = { ...process.env };

  const send = (opts: nodemailer.SendMailOptions) =>
    smtp.sendMail({ to: 'support@srmp.local', ...opts });

  const inbox = async (to: string): Promise<MailhogItem[]> => {
    const res = await fetch(`${api}/api/v2/search?kind=to&query=${encodeURIComponent(to)}`);
    return ((await res.json()) as { items: MailhogItem[] }).items;
  };

  const waitFor = async <T>(fn: () => Promise<T | undefined | null | false>, ms = 20_000): Promise<T> => {
    const start = Date.now();
    while (Date.now() - start < ms) {
      const v = await fn();
      if (v) return v as T;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('timed out');
  };

  beforeAll(async () => {
    mailhog = await new GenericContainer('mailhog/mailhog:v1.0.1')
      .withExposedPorts(1025, 8025)
      .withWaitStrategy(Wait.forListeningPorts())
      .start();
    const smtpPort = mailhog.getMappedPort(1025);
    api = `http://${mailhog.getHost()}:${mailhog.getMappedPort(8025)}`;
    Object.assign(process.env, {
      SMTP_HOST: mailhog.getHost(),
      SMTP_PORT: String(smtpPort),
      MAILHOG_API_URL: api,
      INBOUND_SOURCE: 'mailhog',
      JOBS_WORKERS: 'true', // deliver outbound notifications for real
    });
    smtp = nodemailer.createTransport({ host: mailhog.getHost(), port: smtpPort, secure: false, ignoreTLS: true });
    t = await createTestApp();
    await resetDb(t.prisma);
    requester = await createUser(t.prisma, 'REQUESTER', { email: 'mail.user@example.com' });
  }, 180_000);

  afterAll(async () => {
    await t?.close();
    await mailhog?.stop();
    for (const k of ['SMTP_HOST', 'SMTP_PORT', 'MAILHOG_API_URL', 'INBOUND_SOURCE', 'JOBS_WORKERS']) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it('creates a ticket, notifies the requester, threads the reply, and ignores duplicates', async () => {
    const job = t.app.get(EmailIntakeJob);
    await send({ from: requester.user.email, subject: 'Printer broken', text: '3rd floor printer jams', messageId: '<first@example.com>' });
    const [created] = await waitFor(async () => {
      const out = await job.poll();
      return out.length ? out : null;
    });
    expect(created.result).toBe('TICKET_CREATED');
    const ticket = await t.prisma.ticket.findUniqueOrThrow({ where: { id: created.ticketId! } });
    expect(ticket).toMatchObject({ title: 'Printer broken', source: 'EMAIL', requesterId: requester.user.id });

    // Outbound "we received your request" notification is delivered via pg-boss → SMTP → Mailhog.
    const notice = await waitFor(async () =>
      (await inbox(requester.user.email)).find((m) => (m.Content.Headers.Subject?.[0] ?? '').includes(ticket.reference)),
    );
    const noticeId = notice.Content.Headers['Message-ID'][0];

    // Reply keeping the [SR-…] subject token and In-Reply-To → comment, not a new ticket.
    await send({
      from: requester.user.email,
      subject: `Re: ${notice.Content.Headers.Subject[0]}`,
      text: 'It also shows error E-42\n\nOn Mon, SRMP wrote:\n> We received your request',
      inReplyTo: noticeId,
      messageId: '<reply@example.com>',
    });
    const [reply] = await waitFor(async () => {
      const out = await job.poll();
      return out.length ? out : null;
    });
    expect(reply).toMatchObject({ result: 'COMMENT_ADDED', ticketId: ticket.id });
    const comments = await t.prisma.comment.findMany({ where: { ticketId: ticket.id } });
    expect(comments.map((c) => c.body)).toEqual(['It also shows error E-42']);
    expect(comments[0].source).toBe('EMAIL');

    // Same Message-ID again → DUPLICATE, no new ticket or comment.
    await send({ from: requester.user.email, subject: 'Printer broken', text: 'again', messageId: '<first@example.com>' });
    const [dup] = await waitFor(async () => {
      const out = await job.poll();
      return out.length ? out : null;
    });
    expect(dup.result).toBe('DUPLICATE');
    expect(await t.prisma.ticket.count({ where: { requesterId: requester.user.id } })).toBe(1);
  });

  it('rejects unknown senders with an invitation reply', async () => {
    const job = t.app.get(EmailIntakeJob);
    await send({ from: 'stranger@example.com', subject: 'Help', text: 'please', messageId: '<stranger@example.com>' });
    const [out] = await waitFor(async () => {
      const r = await job.poll();
      return r.length ? r : null;
    });
    expect(out.result).toBe('REJECTED_UNKNOWN_SENDER');
    const invite = await waitFor(async () => (await inbox('stranger@example.com'))[0]);
    expect(invite.Content.Headers.Subject[0]).toMatch(/register/i);
    const log = await t.prisma.inboundEmail.findFirst({ where: { fromAddress: 'stranger@example.com' } });
    expect(log?.result).toBe('REJECTED_UNKNOWN_SENDER');
  });

  it('records outbound notifications as SENT', async () => {
    await waitFor(async () => (await t.prisma.notification.count({ where: { status: 'SENT' } })) > 0);
    expect(t.app.get(NotificationsService)).toBeDefined();
  });
});
