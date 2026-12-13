import { DateTime as LuxonDateTime } from 'luxon';

// Luxon's validity generic is unhelpful here; all values come from valid JS Dates.
type DateTime = LuxonDateTime<boolean>;
const DateTime = LuxonDateTime;

/**
 * Pure SLA arithmetic (research R8, Constitution Principle IV). Business time is measured in the
 * policy's IANA time zone within [businessStart, businessEnd) on business days, excluding holidays.
 */
export interface SlaCalendar {
  timeZone: string;
  businessDays: number[]; // ISO weekdays 1..7
  businessStart: string; // "HH:mm"
  businessEnd: string; // "HH:mm"
  holidays: (Date | string)[];
}

export interface SlaTargetSpec {
  responseMinutes: number;
  resolutionMinutes: number;
  /** true = 24×7 wall-clock minutes (e.g. P1) */
  calendarHours: boolean;
}

export type SlaState = 'ON_TRACK' | 'AT_RISK' | 'BREACHED' | 'PAUSED' | 'MET';

const MAX_DAYS = 3660;

function parseHm(hm: string): { hour: number; minute: number } {
  const [h, m] = hm.split(':').map(Number);
  return { hour: h, minute: m };
}

class Cal {
  readonly zone: string;
  readonly days: Set<number>;
  readonly holidays: Set<string>;
  readonly start: { hour: number; minute: number };
  readonly end: { hour: number; minute: number };

  constructor(c: SlaCalendar) {
    this.zone = c.timeZone;
    this.days = new Set(c.businessDays);
    this.holidays = new Set(
      c.holidays.map((h) => (typeof h === 'string' ? h.slice(0, 10) : h.toISOString().slice(0, 10))),
    );
    this.start = parseHm(c.businessStart);
    this.end = parseHm(c.businessEnd);
  }

  isBusinessDay(dt: DateTime): boolean {
    return this.days.has(dt.weekday) && !this.holidays.has(dt.toISODate()!);
  }

  window(dt: DateTime): [DateTime, DateTime] {
    const base = dt.startOf('day');
    return [base.set({ ...this.start }), base.set({ ...this.end })];
  }
}

const nextDay = (dt: DateTime): DateTime => dt.plus({ days: 1 }).startOf('day');

/** Adds business seconds to `start`. */
export function addBusinessSeconds(start: Date, seconds: number, calendar: SlaCalendar): Date {
  if (seconds <= 0) return start;
  const cal = new Cal(calendar);
  let dt: DateTime = DateTime.fromJSDate(start, { zone: cal.zone });
  let remaining = seconds;
  for (let i = 0; i < MAX_DAYS * 2; i++) {
    if (!cal.isBusinessDay(dt)) {
      dt = nextDay(dt);
      continue;
    }
    const [ws, we] = cal.window(dt);
    if (dt < ws) dt = ws;
    if (dt >= we) {
      dt = nextDay(dt);
      continue;
    }
    const available = we.diff(dt, 'seconds').seconds;
    if (remaining <= available) return dt.plus({ seconds: remaining }).toJSDate();
    remaining -= available;
    dt = nextDay(dt);
  }
  throw new Error('SLA calendar has no business time (check business days/holidays)');
}

export const addBusinessMinutes = (start: Date, minutes: number, cal: SlaCalendar) =>
  addBusinessSeconds(start, minutes * 60, cal);

/** Business seconds in [a, b); negative if b < a. */
export function businessSecondsBetween(a: Date, b: Date, calendar: SlaCalendar): number {
  if (b.getTime() === a.getTime()) return 0;
  if (b < a) return -businessSecondsBetween(b, a, calendar);
  const cal = new Cal(calendar);
  const end: DateTime = DateTime.fromJSDate(b, { zone: cal.zone });
  let dt: DateTime = DateTime.fromJSDate(a, { zone: cal.zone });
  let total = 0;
  for (let i = 0; i < MAX_DAYS && dt < end; i++) {
    if (cal.isBusinessDay(dt)) {
      const [ws, we] = cal.window(dt);
      const from = dt > ws ? dt : ws;
      const to = end < we ? end : we;
      if (to > from) total += to.diff(from, 'seconds').seconds;
    }
    dt = nextDay(dt);
  }
  return Math.round(total);
}

/** Elapsed SLA seconds between two instants for a target (business or calendar time). */
export function slaSecondsBetween(a: Date, b: Date, calendarHours: boolean, cal: SlaCalendar): number {
  return calendarHours ? Math.round((b.getTime() - a.getTime()) / 1000) : businessSecondsBetween(a, b, cal);
}

/** Moves a due time forward by SLA seconds (business or calendar time). */
export function extendDue(due: Date, seconds: number, calendarHours: boolean, cal: SlaCalendar): Date {
  if (seconds <= 0) return due;
  return calendarHours ? new Date(due.getTime() + seconds * 1000) : addBusinessSeconds(due, seconds, cal);
}

export function computeDueTimes(start: Date, target: SlaTargetSpec, cal: SlaCalendar) {
  const add = (min: number) =>
    target.calendarHours ? new Date(start.getTime() + min * 60_000) : addBusinessMinutes(start, min, cal);
  return { responseDueAt: add(target.responseMinutes), resolutionDueAt: add(target.resolutionMinutes) };
}

export interface SlaTicketInput {
  status: string;
  responseDueAt: Date | null;
  resolutionDueAt: Date | null;
  firstRespondedAt: Date | null;
  resolvedAt: Date | null;
  slaPausedAt: Date | null;
}

export interface SlaComputation {
  state: SlaState;
  /** Wall-clock seconds to the nearest active due time (negative = overdue); null when paused/met. */
  remainingSeconds: number | null;
  response: 'pending' | 'met' | 'breached' | 'at_risk';
  resolution: 'pending' | 'met' | 'breached' | 'at_risk';
}

/**
 * Derives SLA state from stored data (reproducible for reports). AT_RISK when remaining SLA time on
 * an active target is below `threshold` × the target length.
 */
export function computeState(
  t: SlaTicketInput,
  target: SlaTargetSpec,
  cal: SlaCalendar,
  now: Date,
  threshold = 0.2,
): SlaComputation | null {
  if (!t.responseDueAt || !t.resolutionDueAt) return null;
  const done = t.status === 'RESOLVED' || t.status === 'CLOSED';

  const responseLate = t.firstRespondedAt
    ? t.firstRespondedAt > t.responseDueAt
    : !t.slaPausedAt && now > t.responseDueAt;
  const response: SlaComputation['response'] = t.firstRespondedAt ? (responseLate ? 'breached' : 'met') : responseLate ? 'breached' : 'pending';

  if (done) {
    const resolvedLate = (t.resolvedAt ?? now) > t.resolutionDueAt;
    return {
      state: resolvedLate || response === 'breached' ? 'BREACHED' : 'MET',
      remainingSeconds: null,
      response: response === 'pending' ? 'met' : response,
      resolution: resolvedLate ? 'breached' : 'met',
    };
  }

  const ref = t.slaPausedAt ?? now;
  const resolutionLate = ref > t.resolutionDueAt;
  let resolution: SlaComputation['resolution'] = resolutionLate ? 'breached' : 'pending';
  let responseState: SlaComputation['response'] = response;

  const remainingRatio = (due: Date, minutes: number) =>
    slaSecondsBetween(ref, due, target.calendarHours, cal) / (minutes * 60);
  if (responseState === 'pending' && remainingRatio(t.responseDueAt, target.responseMinutes) < threshold) {
    responseState = 'at_risk';
  }
  if (resolution === 'pending' && remainingRatio(t.resolutionDueAt, target.resolutionMinutes) < threshold) {
    resolution = 'at_risk';
  }

  const breached = responseState === 'breached' || resolution === 'breached';
  const nearestDue =
    !t.firstRespondedAt && t.responseDueAt < t.resolutionDueAt && responseState !== 'breached'
      ? t.responseDueAt
      : t.resolutionDueAt;

  if (t.slaPausedAt) {
    return { state: breached ? 'BREACHED' : 'PAUSED', remainingSeconds: null, response: responseState, resolution };
  }
  return {
    state: breached ? 'BREACHED' : responseState === 'at_risk' || resolution === 'at_risk' ? 'AT_RISK' : 'ON_TRACK',
    remainingSeconds: Math.round((nearestDue.getTime() - now.getTime()) / 1000),
    response: responseState,
    resolution,
  };
}
