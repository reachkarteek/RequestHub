import type { INestApplication } from '@nestjs/common';
import { NotificationsService, type NotifyInput } from '../../src/email/notifications/notifications.service';

/** Spies on NotificationsService.notify so tests can read links/tokens from queued emails. */
export function captureNotifications(app: INestApplication) {
  const svc = app.get(NotificationsService);
  const calls: NotifyInput[] = [];
  const spy = jest.spyOn(svc, 'notify').mockImplementation(async (input: NotifyInput) => {
    calls.push(input);
    return 'captured';
  });
  return {
    calls,
    restore: () => spy.mockRestore(),
    clear: () => calls.splice(0, calls.length),
    /** Token from the most recent notification of the given event. */
    lastToken(event: NotifyInput['event']): string {
      const call = [...calls].reverse().find((c) => c.event === event);
      const link = String(call?.data?.link ?? '');
      const token = new URL(link).searchParams.get('token');
      if (!token) throw new Error(`No ${event} notification captured`);
      return token;
    },
  };
}

/** Extracts a cookie value from a supertest response's Set-Cookie header. */
export function cookieFrom(res: { headers: Record<string, unknown> }, name: string): string | undefined {
  const raw = res.headers['set-cookie'] as string[] | string | undefined;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const hit = list.find((c) => c.startsWith(`${name}=`));
  return hit ? hit.split(';')[0].slice(name.length + 1) : undefined;
}

export function rawSetCookie(res: { headers: Record<string, unknown> }, name: string): string | undefined {
  const raw = res.headers['set-cookie'] as string[] | string | undefined;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.find((c) => c.startsWith(`${name}=`));
}
