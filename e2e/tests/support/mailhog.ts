const MAILHOG = process.env.MAILHOG_URL ?? 'http://localhost:8025';

export interface MailhogMessage {
  ID: string;
  Content: { Headers: Record<string, string[]>; Body: string };
  Raw: { From: string; To: string[] };
}

export async function listMessages(to?: string): Promise<MailhogMessage[]> {
  const url = to
    ? `${MAILHOG}/api/v2/search?kind=to&query=${encodeURIComponent(to)}`
    : `${MAILHOG}/api/v2/messages`;
  const res = await fetch(url);
  const json = (await res.json()) as { items: MailhogMessage[] };
  return json.items;
}

/** Polls Mailhog until a message to `to` whose subject contains `subjectPart` arrives. */
export async function waitForMessage(to: string, subjectPart: string, timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const msgs = await listMessages(to);
    const found = msgs.find((m) => (m.Content.Headers.Subject?.[0] ?? '').includes(subjectPart));
    if (found) return found;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`No email to ${to} with subject containing "${subjectPart}"`);
}

/** Extracts the first URL containing `pathPart` from a (possibly quoted-printable) body. */
export function extractLink(msg: MailhogMessage, pathPart: string): string {
  const body = msg.Content.Body.replace(/=\r?\n/g, '').replace(/=3D/g, '=');
  const decoded = body.replace(/&#x3D;/gi, '=').replace(/&amp;/g, '&');
  const notUrl = String.raw`[^\s"'<>]*`;
  const match = decoded.match(new RegExp(`https?://${notUrl}${pathPart}${notUrl}`));
  if (!match) throw new Error(`Link with ${pathPart} not found`);
  return match[0];
}
