import { DateTime } from 'luxon';

export interface BusinessCalendar {
  timeZone: string;
  /** ISO weekdays, 1 = Monday … 7 = Sunday */
  businessDays: number[];
  holidays: (Date | string)[];
}

const holidaySet = (cal: BusinessCalendar) =>
  new Set(cal.holidays.map((h) => (typeof h === 'string' ? h.slice(0, 10) : h.toISOString().slice(0, 10))));

export function isBusinessDay(dt: DateTime, cal: BusinessCalendar, holidays = holidaySet(cal)): boolean {
  return cal.businessDays.includes(dt.weekday) && !holidays.has(dt.toISODate()!);
}

/** Adds `days` whole business days (calendar's zone), keeping the time of day. */
export function addBusinessDays(from: Date, days: number, cal: BusinessCalendar): Date {
  const holidays = holidaySet(cal);
  let dt = DateTime.fromJSDate(from, { zone: cal.timeZone });
  let added = 0;
  let guard = 0;
  while (added < days && guard++ < 3660) {
    dt = dt.plus({ days: 1 });
    if (isBusinessDay(dt, cal, holidays)) added++;
  }
  return dt.toJSDate();
}
