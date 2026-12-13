import { expect, test, type Page } from '@playwright/test';
import nodemailer from 'nodemailer';

/**
 * RequestHub end-user demo. Drives the real app like a user, with on-screen captions, a visible
 * cursor and click highlights, and records one continuous video.
 *
 *   npx playwright test -c e2e/demo/playwright.demo.config.ts
 */

const MAILHOG = process.env.DEMO_MAILHOG ?? 'http://localhost:8026';
const SMTP_PORT = Number(process.env.DEMO_SMTP_PORT ?? 1026);
const ADMIN = { email: 'admin@srmp.local', password: process.env.DEMO_ADMIN_PASSWORD ?? 'ChangeMe12345' };
const ANALYST = { email: 'analyst3@demo.local', password: 'DemoPassword123' };
const LEAD = { email: 'lead.desk@demo.local', password: 'DemoPassword123' };
const stamp = Date.now().toString().slice(-5);
const REQUESTER = { name: 'Priya Sharma', email: `priya.sharma.${stamp}@example.com`, password: 'Welcome12345' };
const TICKET_TITLE = 'Laptop screen flickers after Windows update';
const EMAIL_SUBJECT = `VPN keeps disconnecting from home (${stamp})`;

// ---------------------------------------------------------------- presentation helpers

/** Fake cursor + click ripple + caption restore, injected into every page. */
const OVERLAY = `
(() => {
  const css = \`
    #demo-cursor{position:fixed;z-index:2147483647;width:22px;height:22px;margin:-3px 0 0 -3px;pointer-events:none;
      background:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='22' height='22'><path d='M2 2 L2 18 L7 13 L10.5 20 L13 19 L9.6 12 L17 12 Z' fill='white' stroke='%2323272F' stroke-width='1.6'/></svg>") no-repeat;transition:transform .05s}
    .demo-ripple{position:fixed;z-index:2147483646;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;pointer-events:none;
      border:3px solid #61DAFB;animation:demo-r .55s ease-out forwards}
    @keyframes demo-r{from{transform:scale(.3);opacity:1}to{transform:scale(1.6);opacity:0}}
    #demo-caption{position:fixed;z-index:2147483645;left:50%;bottom:28px;transform:translateX(-50%);max-width:880px;
      background:rgba(22,24,29,.92);color:#fff;border-left:4px solid #61DAFB;border-radius:12px;padding:14px 22px;
      font:600 19px/1.4 Inter,Segoe UI,system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.35);pointer-events:none}
    #demo-caption small{display:block;font-weight:500;font-size:15px;color:#B9C0CE;margin-top:3px}
    #demo-caption .step{color:#61DAFB;font-size:13px;letter-spacing:.08em;text-transform:uppercase;display:block;margin-bottom:2px}\`;
  const add = () => {
    if (document.getElementById('demo-cursor')) return;
    const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    const c = document.createElement('div'); c.id = 'demo-cursor'; document.body.appendChild(c);
    document.addEventListener('mousemove', e => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    document.addEventListener('mousedown', e => {
      const r = document.createElement('div'); r.className = 'demo-ripple';
      r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.body.appendChild(r);
      setTimeout(() => r.remove(), 600);
    }, true);
    const saved = sessionStorage.getItem('demo-caption');
    if (saved) window.__demoCaption(saved);
  };
  window.__demoCaption = (html) => {
    let el = document.getElementById('demo-caption');
    if (!html) { el && el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'demo-caption'; document.body.appendChild(el); }
    el.innerHTML = html;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
})();`;

const pause = (page: Page, ms: number) => page.waitForTimeout(ms);

async function caption(page: Page, step: string, text: string, sub?: string) {
  const html = `<span class="step">${step}</span>${text}${sub ? `<small>${sub}</small>` : ''}`;
  await page.evaluate((h) => {
    sessionStorage.setItem('demo-caption', h);
    (window as unknown as { __demoCaption: (h: string) => void }).__demoCaption(h);
  }, html);
}

async function clearCaption(page: Page) {
  await page.evaluate(() => {
    sessionStorage.removeItem('demo-caption');
    (window as unknown as { __demoCaption: (h: string) => void }).__demoCaption('');
  });
}

/** Full-screen title card in the brand style. */
async function card(page: Page, kicker: string, title: string, sub: string, ms = 4000) {
  await page.setContent(`
    <html><body style="margin:0;height:100vh;display:grid;place-items:center;font-family:Inter,Segoe UI,system-ui,sans-serif;
      background:radial-gradient(900px 500px at 15% 10%,rgba(97,218,251,.22),transparent 60%),
      radial-gradient(800px 500px at 90% 100%,rgba(8,126,164,.4),transparent 60%),linear-gradient(160deg,#16181D,#23272F)">
      <div style="text-align:center;color:#fff;max-width:900px;padding:0 40px">
        <div style="display:inline-flex;align-items:center;gap:14px;margin-bottom:28px">
          <svg width="56" height="56" viewBox="0 0 48 48"><rect width="48" height="48" rx="12" fill="#16181D" stroke="#343A46"/>
          <g stroke="#61DAFB" stroke-width="2" opacity=".8"><line x1="24" y1="24" x2="39" y2="24"/><line x1="24" y1="24" x2="31.5" y2="37"/><line x1="24" y1="24" x2="16.5" y2="37"/><line x1="24" y1="24" x2="9" y2="24"/><line x1="24" y1="24" x2="16.5" y2="11"/><line x1="24" y1="24" x2="31.5" y2="11"/></g>
          <g fill="#61DAFB"><circle cx="39" cy="24" r="3.2"/><circle cx="31.5" cy="37" r="3.2"/><circle cx="16.5" cy="37" r="3.2"/><circle cx="9" cy="24" r="3.2"/><circle cx="16.5" cy="11" r="3.2"/><circle cx="31.5" cy="11" r="3.2"/></g>
          <circle cx="24" cy="24" r="6" fill="#087EA4"/></svg>
          <span style="font-size:40px;font-weight:800;letter-spacing:-.02em">Request<span style="color:#61DAFB">Hub</span></span>
        </div>
        <div style="color:#61DAFB;font-weight:700;letter-spacing:.12em;text-transform:uppercase;font-size:16px">${kicker}</div>
        <div style="font-size:52px;font-weight:800;letter-spacing:-.03em;line-height:1.1;margin:12px 0 18px">${title}</div>
        <div style="font-size:22px;color:#B9C0CE;line-height:1.5">${sub}</div>
      </div></body></html>`);
  await pause(page, ms);
}

/** Moves the visible cursor to an element before clicking, so viewers can follow. */
async function click(page: Page, locator: ReturnType<Page['locator']>, wait = 500) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 18 });
  await pause(page, 200);
  await locator.click();
  await pause(page, wait);
}

async function type(page: Page, locator: ReturnType<Page['locator']>, text: string) {
  await click(page, locator, 150);
  await locator.pressSequentially(text, { delay: 28 });
}

async function signIn(page: Page, who: { email: string; password: string }) {
  await page.goto('/login');
  await type(page, page.getByLabel('Email'), who.email);
  await type(page, page.getByLabel('Password'), who.password);
  await click(page, page.getByRole('button', { name: 'Sign in' }), 300);
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await pause(page, 900);
}

async function signOut(page: Page) {
  await click(page, page.getByRole('button', { name: 'Sign out' }), 300);
  await expect(page).toHaveURL(/login/);
}

async function openTicket(page: Page, title: string) {
  await page.goto(`/tickets?q=${encodeURIComponent(title.split(' ').slice(0, 3).join(' '))}`);
  await click(page, page.getByRole('gridcell', { name: title }).first(), 1200);
}

// ---------------------------------------------------------------- the demo

test('RequestHub end-user demo', async ({ page, request }) => {
  await page.addInitScript(OVERLAY);
  // Start from an empty test inbox (demo data generates many SLA alert emails).
  await request.delete(`${MAILHOG}/api/v1/messages`);

  // An email sent to the support mailbox now — it will be a ticket by the time we look.
  await nodemailer
    .createTransport({ host: 'localhost', port: SMTP_PORT, secure: false, ignoreTLS: true })
    .sendMail({
      from: 'Requester 7 <requester7@demo.local>',
      to: 'support@srmp.local',
      subject: EMAIL_SUBJECT,
      text: 'Hi, my VPN drops every 10 minutes when I work from home. It started on Monday. Thanks!',
    });

  // 0 — Intro
  await card(page, 'Product demo', 'Every service request, one hub.', 'Raise, track and resolve requests — with SLAs, dashboards, email intake and AI assistance built in.', 5000);
  await card(page, 'In this demo', 'From request to resolution', '1 · A requester raises a request &nbsp; 2 · Support works it through its lifecycle<br/>3 · Email intake & queues &nbsp; 4 · Dashboards for team leads &nbsp; 5 · Administration & audit', 5500);

  // 1 — Register
  await card(page, 'Part 1', 'The requester', 'Self-service registration, email verification and raising a request.', 3000);
  await page.goto('/register');
  await caption(page, 'Registration', 'Anyone in the organisation can create an account in seconds', 'Passwords follow the policy: at least 10 characters with letters and numbers.');
  await pause(page, 1500);
  await type(page, page.getByLabel('Full name'), REQUESTER.name);
  await type(page, page.getByLabel('Email', { exact: true }), REQUESTER.email);
  await type(page, page.getByLabel('Password', { exact: true }), REQUESTER.password);
  await type(page, page.getByLabel('Confirm password'), REQUESTER.password);
  await click(page, page.getByRole('button', { name: 'Register' }), 1800);

  // 2 — Verification email (wait until it has actually arrived)
  await expect
    .poll(async () => {
      const r = await request.get(`${MAILHOG}/api/v2/search?kind=to&query=${encodeURIComponent(REQUESTER.email)}`);
      return (await r.json()).total;
    }, { timeout: 60_000 })
    .toBeGreaterThan(0);
  await page.goto(MAILHOG);
  await caption(page, 'Email verification', 'A confirmation link arrives by email', 'Shown here in the local test inbox — in production it lands in the user’s Outlook.');
  await pause(page, 1200);
  await click(page, page.getByText('Confirm your RequestHub account').first(), 2500);
  const res = await request.get(`${MAILHOG}/api/v2/search?kind=to&query=${encodeURIComponent(REQUESTER.email)}`);
  const body = ((await res.json()).items[0].Content.Body as string).replace(/=\r?\n/g, '').replace(/=3D/g, '=').replace(/&#x3D;/gi, '=');
  const link = body.match(/https?:\/\/[^\s"'<>]*\/verify-email\?token=[^\s"'<>]*/)![0];
  await page.goto(link.replace('http://localhost:8090', ''));
  await caption(page, 'Email verification', 'One click and the account is active');
  await pause(page, 2200);

  // 3 — Raise a request
  await signIn(page, REQUESTER);
  await caption(page, 'Raise a request', 'Describe the problem, pick a priority and attach evidence', 'Up to 5 files of 10 MB each — screenshots, logs, documents.');
  await page.goto('/tickets/new');
  await pause(page, 1000);
  await type(page, page.getByLabel('Title'), TICKET_TITLE);
  await type(page, page.getByLabel('Description'), 'Since this morning\'s update the screen flickers every few seconds, especially on battery. External monitor is fine.');
  await click(page, page.getByLabel('Priority'), 400);
  await click(page, page.getByRole('option', { name: /P2/ }), 400);
  await page.getByTestId('file-input').setInputFiles({ name: 'flicker-screenshot.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex') });
  await pause(page, 900);
  await click(page, page.getByRole('button', { name: 'Submit request' }), 1500);
  await caption(page, 'Raise a request', 'A reference number is issued instantly', 'The requester also receives a confirmation email.');
  await pause(page, 2200);
  await click(page, page.getByRole('link', { name: 'View request' }), 1200);
  await caption(page, 'Track progress', 'Status, SLA deadlines, attachments and the full conversation in one place');
  await pause(page, 3500);
  await signOut(page);

  // 4 — Analyst home
  await card(page, 'Part 2', 'The support analyst', 'A personal home page, one-click pickup and a guided ticket lifecycle.', 3000);
  await signIn(page, ANALYST);
  await caption(page, 'Analyst home', 'My workload at a glance — every tile is clickable', 'Open, on hold, at risk, breached, unassigned, plus first-response and resolution SLA performance.');
  await pause(page, 4000);
  await click(page, page.getByRole('link', { name: /^At risk:/ }), 1200);
  await caption(page, 'Analyst home', 'A tile opens exactly the tickets it counts', 'Filters are shown as chips and can be cleared in one click.');
  await pause(page, 3000);
  await page.goBack();
  await pause(page, 800);
  const panel = page.getByRole('region', { name: /Unassigned tickets/ });
  await panel.scrollIntoViewIfNeeded();
  await caption(page, 'Pick up work', 'The most urgent unassigned tickets, ready to take', 'Sorted by priority, with SLA status and waiting time.');
  await pause(page, 2500);
  const row = page.getByRole('row', { name: new RegExp(TICKET_TITLE) });
  await click(page, row.getByRole('button', { name: 'Assign to me' }), 1800);

  // 5 — Work the ticket
  await openTicket(page, TICKET_TITLE);
  await caption(page, 'Ticket lifecycle', 'Only the next valid actions are offered', 'New → Assigned → In Progress → Pending User → Resolved → Closed — enforced by the server.');
  await pause(page, 3000);
  await click(page, page.getByRole('button', { name: 'Start work' }), 1500);
  await click(page, page.getByRole('button', { name: 'Request info' }), 600);
  await type(page, page.getByLabel('Message to requester'), 'Thanks Priya — which laptop model is this, and does it also flicker in Safe Mode?');
  await click(page, page.getByRole('dialog').getByRole('button', { name: 'Request info' }), 1500);
  await caption(page, 'SLA tracking', 'Waiting on the requester pauses the SLA clock', 'Response and resolution targets are tracked per priority, in business hours.');
  await pause(page, 3000);
  await caption(page, 'Internal notes & AI', 'Analysts can add internal notes the requester never sees', 'With Azure OpenAI configured, the side panel suggests categories, summaries and reply drafts.');
  await click(page, page.getByRole('switch', { name: 'Internal note' }).or(page.getByLabel('Internal note')), 400);
  await type(page, page.getByLabel(/Internal note \(staff only\)/), 'Known issue with display driver 31.0 — check driver version.');
  await click(page, page.getByRole('button', { name: 'Add internal note' }), 1800);
  await signOut(page);

  // 6 — Requester replies
  await signIn(page, REQUESTER);
  await openTicket(page, TICKET_TITLE);
  await caption(page, 'Conversation', 'The requester replies — on the portal or simply by replying to the email', 'Their reply resumes the ticket automatically.');
  await pause(page, 1500);
  await type(page, page.getByLabel('Add a comment'), 'It\'s a Contoso X14. In Safe Mode it doesn\'t flicker.');
  await click(page, page.getByRole('button', { name: 'Send' }), 2200);
  await signOut(page);

  // 7 — Resolve
  await signIn(page, ANALYST);
  await openTicket(page, TICKET_TITLE);
  await click(page, page.getByRole('button', { name: 'Resolve' }), 600);
  await type(page, page.getByLabel(/Resolution note/), 'Rolled back the display driver to 30.9 and paused driver updates. Flicker gone.');
  await click(page, page.getByRole('dialog').getByRole('button', { name: 'Resolve' }), 1500);
  await click(page, page.getByRole('tab', { name: 'Timeline' }), 800);
  await caption(page, 'Full history', 'Every step is recorded: who did what, and when', 'The timeline is built from the tamper-proof audit log.');
  await pause(page, 3500);

  // 8 — Email intake & queues
  await card(page, 'Part 3', 'Email intake & queues', 'Emails become tickets automatically; queues keep the team organised.', 3000);
  await openTicket(page, EMAIL_SUBJECT);
  await caption(page, 'Email intake', 'An email to the support mailbox became this ticket automatically', 'Replies to notifications are added as comments; duplicates and auto-replies are ignored.');
  await pause(page, 4000);
  await page.goto('/queue');
  await caption(page, 'Queues', 'My queue, team queue and unassigned — each with a live count');
  await pause(page, 2500);
  await click(page, page.getByRole('tab', { name: /Team Queue/ }), 1500);
  await click(page, page.getByRole('tab', { name: /Unassigned/ }), 1800);
  await signOut(page);

  // 9 — Requester confirms
  await signIn(page, REQUESTER);
  await openTicket(page, TICKET_TITLE);
  await caption(page, 'Close the loop', 'The requester confirms the fix — or reopens if it’s still an issue', 'Unconfirmed resolutions close automatically after 5 business days.');
  await pause(page, 2000);
  await click(page, page.getByRole('button', { name: 'Confirm resolved' }), 2500);
  await signOut(page);

  // 10 — Dashboards
  await card(page, 'Part 4', 'The team lead', 'Live dashboards, SLA compliance and team performance.', 3000);
  await signIn(page, LEAD);
  await page.goto('/dashboards/open-tickets');
  await caption(page, 'Dashboards', 'Open tickets by status, priority and assignee', 'Totals always match the ticket list for the same filters.');
  await pause(page, 3500);
  for (const [tab, text] of [
    ['SLA Compliance', 'Response and resolution SLA compliance by priority'],
    ['Trends', 'Tickets created vs. resolved over time'],
    ['Team Performance', 'Resolved tickets, resolution time and SLA % per analyst'],
    ['Category Analysis', 'Volume, resolution time and breach rate per category'],
  ] as const) {
    await click(page, page.getByRole('tab', { name: tab }), 500);
    await caption(page, 'Dashboards', text, 'Filter by date range, team, category and priority — and export to CSV.');
    await pause(page, 2800);
  }
  await signOut(page);

  // 11 — Administration
  await card(page, 'Part 5', 'The administrator', 'Users and roles, SLA policies, settings, email log and audit trail.', 3000);
  await signIn(page, ADMIN);
  await page.goto('/admin/users');
  await caption(page, 'Users & roles', 'Create accounts, assign roles and teams, reset passwords, deactivate', 'New users must change their temporary password at first sign-in.');
  await pause(page, 2500);
  await click(page, page.getByRole('button', { name: 'Create user' }), 1800);
  await click(page, page.getByRole('dialog').getByRole('button', { name: 'Cancel' }), 600);
  await page.goto('/admin/sla-policies');
  await caption(page, 'SLA policies', 'Response and resolution targets per priority, business hours and holidays', 'New policy versions apply to new tickets only.');
  await pause(page, 3500);
  await page.goto('/admin/settings');
  await caption(page, 'Settings', 'Default team, auto-close period, at-risk threshold and AI on/off');
  await pause(page, 3000);
  await page.goto('/admin/email-log');
  await caption(page, 'Email log', 'Every message to the support mailbox and what happened to it');
  await pause(page, 3000);
  await page.goto('/admin/audit');
  await caption(page, 'Audit log', 'A tamper-proof record of every change — click any entry for before/after values');
  await pause(page, 2000);
  await click(page, page.getByRole('gridcell', { name: 'ticket.status_changed' }).first(), 2500);
  await page.keyboard.press('Escape');
  await clearCaption(page);

  // Outro
  await card(page, 'RequestHub', 'Every service request, one hub.', 'Self-service portal · email intake · SLA tracking · dashboards · AI assistance · full audit trail', 6000);
});
