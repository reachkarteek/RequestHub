import {
  addBusinessMinutes, businessSecondsBetween, computeDueTimes, computeState, extendDue, type SlaCalendar,
} from '../../../src/sla/sla-calculator';

const utc: SlaCalendar = {
  timeZone: 'UTC',
  businessDays: [1, 2, 3, 4, 5],
  businessStart: '09:00',
  businessEnd: '17:00',
  holidays: ['2026-12-25'],
};
const d = (iso: string) => new Date(iso);

describe('addBusinessMinutes', () => {
  it('adds within the same business day', () => {
    expect(addBusinessMinutes(d('2026-12-14T10:00:00Z'), 120, utc)).toEqual(d('2026-12-14T12:00:00Z'));
  });

  it('rolls over the night into the next business day', () => {
    expect(addBusinessMinutes(d('2026-12-14T16:00:00Z'), 120, utc)).toEqual(d('2026-12-15T10:00:00Z'));
  });

  it('starts at opening time when created before hours', () => {
    expect(addBusinessMinutes(d('2026-12-14T06:00:00Z'), 60, utc)).toEqual(d('2026-12-14T10:00:00Z'));
  });

  it('skips weekends', () => {
    // Friday 16:00 + 2h → Monday 10:00
    expect(addBusinessMinutes(d('2026-12-18T16:00:00Z'), 120, utc)).toEqual(d('2026-12-21T10:00:00Z'));
  });

  it('skips holidays', () => {
    // Thu 24 Dec 16:00 + 2h → Fri 25 is a holiday → Mon 28 10:00
    expect(addBusinessMinutes(d('2026-12-24T16:00:00Z'), 120, utc)).toEqual(d('2026-12-28T10:00:00Z'));
  });

  it('respects the policy time zone, including DST', () => {
    const ny: SlaCalendar = { ...utc, timeZone: 'America/New_York', holidays: [] };
    // 2026-03-06 (Fri) 16:00 EST = 21:00Z; +2h business → Mon 2026-03-09 10:00 EDT = 14:00Z (DST starts Mar 8)
    expect(addBusinessMinutes(d('2026-03-06T21:00:00Z'), 120, ny)).toEqual(d('2026-03-09T14:00:00Z'));
  });

  it('one business day (480 min) from Monday 09:00 ends Monday 17:00', () => {
    expect(addBusinessMinutes(d('2026-12-14T09:00:00Z'), 480, utc)).toEqual(d('2026-12-14T17:00:00Z'));
  });
});

describe('businessSecondsBetween', () => {
  it('counts only business hours', () => {
    expect(businessSecondsBetween(d('2026-12-14T16:00:00Z'), d('2026-12-15T10:00:00Z'), utc)).toBe(2 * 3600);
  });
  it('is zero across a weekend', () => {
    expect(businessSecondsBetween(d('2026-12-19T10:00:00Z'), d('2026-12-20T15:00:00Z'), utc)).toBe(0);
  });
  it('is negative when reversed', () => {
    expect(businessSecondsBetween(d('2026-12-14T12:00:00Z'), d('2026-12-14T10:00:00Z'), utc)).toBe(-7200);
  });
});

describe('computeDueTimes', () => {
  it('uses calendar time for 24×7 targets (P1)', () => {
    const due = computeDueTimes(d('2026-12-19T23:00:00Z'), { responseMinutes: 60, resolutionMinutes: 240, calendarHours: true }, utc);
    expect(due).toEqual({ responseDueAt: d('2026-12-20T00:00:00Z'), resolutionDueAt: d('2026-12-20T03:00:00Z') });
  });
  it('uses business time otherwise', () => {
    const due = computeDueTimes(d('2026-12-14T16:00:00Z'), { responseMinutes: 240, resolutionMinutes: 480, calendarHours: false }, utc);
    expect(due).toEqual({ responseDueAt: d('2026-12-15T12:00:00Z'), resolutionDueAt: d('2026-12-15T16:00:00Z') });
  });
});

describe('pause accumulation (extendDue)', () => {
  it('extends a business due time by the paused business seconds', () => {
    const paused = businessSecondsBetween(d('2026-12-14T13:00:00Z'), d('2026-12-14T15:00:00Z'), utc);
    expect(extendDue(d('2026-12-14T16:00:00Z'), paused, false, utc)).toEqual(d('2026-12-15T10:00:00Z'));
  });
  it('extends calendar targets by wall-clock seconds', () => {
    expect(extendDue(d('2026-12-14T16:00:00Z'), 7200, true, utc)).toEqual(d('2026-12-14T18:00:00Z'));
  });
});

describe('computeState', () => {
  const target = { responseMinutes: 60, resolutionMinutes: 600, calendarHours: true };
  const base = {
    status: 'IN_PROGRESS',
    responseDueAt: d('2026-12-14T11:00:00Z'),
    resolutionDueAt: d('2026-12-14T20:00:00Z'),
    firstRespondedAt: d('2026-12-14T10:15:00Z'),
    resolvedAt: null,
    slaPausedAt: null,
  };

  it('ON_TRACK with plenty of time', () => {
    expect(computeState(base, target, utc, d('2026-12-14T12:00:00Z'))?.state).toBe('ON_TRACK');
  });

  it('AT_RISK when remaining < 20% of target', () => {
    // 600 min target → 120 min threshold; 100 min left
    const s = computeState(base, target, utc, d('2026-12-14T18:20:00Z'));
    expect(s?.state).toBe('AT_RISK');
    expect(s?.remainingSeconds).toBe(100 * 60);
  });

  it('respects a custom threshold', () => {
    expect(computeState(base, target, utc, d('2026-12-14T18:20:00Z'), 0.1)?.state).toBe('ON_TRACK');
  });

  it('BREACHED when past due', () => {
    const s = computeState(base, target, utc, d('2026-12-14T21:00:00Z'));
    expect(s?.state).toBe('BREACHED');
    expect(s?.remainingSeconds).toBe(-3600);
  });

  it('BREACHED when the response target was missed', () => {
    const s = computeState({ ...base, firstRespondedAt: null }, target, utc, d('2026-12-14T11:30:00Z'));
    expect(s?.state).toBe('BREACHED');
    expect(s?.response).toBe('breached');
  });

  it('PAUSED while pending user', () => {
    const s = computeState({ ...base, slaPausedAt: d('2026-12-14T12:00:00Z') }, target, utc, d('2026-12-14T23:00:00Z'));
    expect(s).toMatchObject({ state: 'PAUSED', remainingSeconds: null });
  });

  it('MET / BREACHED once resolved', () => {
    const met = computeState({ ...base, status: 'RESOLVED', resolvedAt: d('2026-12-14T19:00:00Z') }, target, utc, d('2026-12-15T00:00:00Z'));
    expect(met?.state).toBe('MET');
    const late = computeState({ ...base, status: 'CLOSED', resolvedAt: d('2026-12-14T21:00:00Z') }, target, utc, d('2026-12-15T00:00:00Z'));
    expect(late?.state).toBe('BREACHED');
  });

  it('returns null without due times', () => {
    expect(computeState({ ...base, responseDueAt: null }, target, utc, d('2026-12-14T12:00:00Z'))).toBeNull();
  });
});
