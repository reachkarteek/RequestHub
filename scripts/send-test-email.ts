/**
 * Dev helper: sends an email to the local Mailhog SMTP server to exercise email intake (US4).
 *
 *   npm run dev:send-email -- --from requester@example.com --subject "Printer broken" --body "Jams"
 *   npm run dev:send-email -- --from a@b.c --subject "Re: [SR-000012] ..." --body "More info" --in-reply-to "<id@srmp.local>"
 */
import nodemailer from 'nodemailer';

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

async function main() {
  const from = arg('from');
  if (!from) {
    console.error('Usage: --from <address> [--to support@srmp.local] [--subject ...] [--body ...] [--in-reply-to <id>] [--message-id <id>]');
    process.exit(1);
  }
  const transport = nodemailer.createTransport({
    host: arg('host', process.env.SMTP_HOST_LOCAL ?? 'localhost'),
    port: Number(arg('port', '1025')),
    secure: false,
    ignoreTLS: true,
  });
  const info = await transport.sendMail({
    from,
    to: arg('to', 'support@srmp.local'),
    subject: arg('subject', 'Test request'),
    text: arg('body', 'Sent by scripts/send-test-email.ts'),
    inReplyTo: arg('in-reply-to'),
    references: arg('in-reply-to'),
    messageId: arg('message-id'),
  });
  console.log(`Sent ${info.messageId}`);
}

void main();
