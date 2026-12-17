import type { CheckSchedule } from '@rinkair/rules';
import { describe, expect, it } from 'vitest';
import {
  buildPlan,
  expandResurfacings,
  planChecks,
  timingOf,
  weekCompliance,
  withStatus,
  type CheckLike,
  type ResurfacingRule,
} from '../src/schedule';

const TZ = 'America/Chicago';

const schedule: CheckSchedule = {
  minChecksPerWeek: 2,
  minWeekendChecks: 1,
  minWeekdayChecks: 0,
  edgerChecksPerWeek: 0,
  checkEveryResurfacingBelow: null,
  minutesAfterResurfacing: 20,
  windowMinutes: 40,
  weekStartsOn: 1,
  locations: { count: 3, guidance: '', suggested: ['A', 'B', 'C'] },
  peakUse: true,
  timingNotes: [],
  summary: '',
};

/** Massachusetts-style cadence: 3 a week, 2 weekdays, 1 weekend, every one below 4. */
const threeAWeek: CheckSchedule = {
  ...schedule,
  minChecksPerWeek: 3,
  minWeekdayChecks: 2,
  checkEveryResurfacingBelow: 4,
  locations: { ...schedule.locations, count: 1 },
};

let n = 0;
const rule = (
  weekday: number,
  time: string,
  extra: Partial<ResurfacingRule> = {},
): ResurfacingRule => ({
  id: `r${++n}`,
  weekday,
  time,
  machine: 'resurfacer',
  ...extra,
});

// Week of Monday 2026-12-14 … Sunday 2026-12-20.
const weekRules = [
  rule(1, '16:00'),
  rule(1, '17:30'),
  rule(1, '19:00'),
  rule(3, '18:00'),
  rule(5, '17:00'),
  rule(5, '18:15'),
  rule(6, '08:00'),
  rule(6, '09:30'),
  rule(6, '11:00'),
  rule(6, '12:30'),
  rule(0, '10:00'),
];

describe('expandResurfacings', () => {
  it('expands weekly rules into instants in the rink timezone', () => {
    const occ = expandResurfacings({
      rules: [rule(1, '17:30')],
      events: [],
      timeZone: TZ,
      from: '2026-12-14',
      to: '2026-12-27',
    });
    expect(occ.map((o) => o.at)).toEqual(['2026-12-14T23:30:00.000Z', '2026-12-21T23:30:00.000Z']);
    expect(occ[0]!.localTime).toBe('17:30');
  });

  it('applies skips, extras and rule date ranges', () => {
    const r = rule(1, '17:30', { endsOn: '2026-12-20' });
    const occ = expandResurfacings({
      rules: [r, rule(2, '06:00', { startsOn: '2026-12-22' })],
      events: [
        { id: 'e1', kind: 'skip', at: '2026-12-14T23:30:00.000Z' },
        { id: 'e2', kind: 'extra', at: '2026-12-16T15:00:00.000Z', label: 'Tournament' },
      ],
      timeZone: TZ,
      from: '2026-12-14',
      to: '2026-12-27',
    });
    expect(occ.map((o) => [o.localDate, o.localTime, o.label])).toEqual([
      ['2026-12-16', '09:00', 'Tournament'],
      ['2026-12-22', '06:00', null],
    ]);
  });

  it('scores load as resurfacings within the preceding three hours', () => {
    const occ = expandResurfacings({
      rules: weekRules,
      events: [],
      timeZone: TZ,
      from: '2026-12-19',
      to: '2026-12-19',
    });
    expect(occ.map((o) => o.load)).toEqual([1, 2, 3, 3]);
  });
});

describe('planChecks', () => {
  const occurrences = expandResurfacings({
    rules: weekRules,
    events: [],
    timeZone: TZ,
    from: '2026-12-14',
    to: '2026-12-20',
  });

  it('meets the minimum with one weekend check and spreads the rest', () => {
    const planned = planChecks({ occurrences, schedule, strategy: 'minimum', timeZone: TZ });
    expect(planned).toHaveLength(2);
    const weekend = planned.find((p) => p.reasonCode === 'weekend')!;
    expect(weekend.localDate).toBe('2026-12-19');
    expect(weekend.resurfacingLocalTime).toBe('12:30'); // busiest stretch, latest on tie
    expect(weekend.dueLocalTime).toBe('12:50');
    const weekday = planned.find((p) => p.reasonCode === 'weekly')!;
    // Monday is the next busiest day and has the busiest stretch.
    expect(weekday.localDate).toBe('2026-12-14');
    expect(weekday.resurfacingLocalTime).toBe('19:00');
  });

  it('plans one check per day with the daily strategy', () => {
    const planned = planChecks({ occurrences, schedule, strategy: 'daily', timeZone: TZ });
    expect(planned.map((p) => p.localDate)).toEqual([
      '2026-12-14',
      '2026-12-16',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]);
  });

  it('plans every resurfacing with the every strategy', () => {
    const planned = planChecks({ occurrences, schedule, strategy: 'every', timeZone: TZ });
    expect(planned).toHaveLength(occurrences.length);
  });

  it('always includes resurfacings marked always-check', () => {
    const occ = expandResurfacings({
      rules: [...weekRules, rule(4, '07:00', { alwaysCheck: true })],
      events: [],
      timeZone: TZ,
      from: '2026-12-14',
      to: '2026-12-20',
    });
    const planned = planChecks({ occurrences: occ, schedule, strategy: 'minimum', timeZone: TZ });
    expect(planned.some((p) => p.reasonCode === 'always' && p.localDate === '2026-12-17')).toBe(
      true,
    );
    expect(planned.length).toBeGreaterThanOrEqual(2);
  });

  it('plans whole weeks so the choice does not depend on the viewed range', () => {
    const a = buildPlan({
      rules: weekRules,
      events: [],
      timeZone: TZ,
      schedule,
      strategy: 'minimum',
      from: '2026-12-19',
      to: '2026-12-19',
    });
    const b = buildPlan({
      rules: weekRules,
      events: [],
      timeZone: TZ,
      schedule,
      strategy: 'minimum',
      from: '2026-12-14',
      to: '2026-12-20',
    });
    expect(a.planned).toEqual(b.planned.filter((p) => p.localDate === '2026-12-19'));
  });

  it('plans whatever exists when a week has too few resurfacings', () => {
    const occ = expandResurfacings({
      rules: [rule(2, '18:00')],
      events: [],
      timeZone: TZ,
      from: '2026-12-14',
      to: '2026-12-20',
    });
    const planned = planChecks({ occurrences: occ, schedule, strategy: 'minimum', timeZone: TZ });
    expect(planned).toHaveLength(1);
  });
});

const check = (id: string, takenAt: string, extra: Partial<CheckLike> = {}): CheckLike => ({
  id,
  takenAt,
  resurfacingAt: null,
  readingsCount: 3,
  level: 'green',
  ...extra,
});

describe('withStatus', () => {
  const { planned } = buildPlan({
    rules: weekRules,
    events: [],
    timeZone: TZ,
    schedule,
    strategy: 'minimum',
    from: '2026-12-14',
    to: '2026-12-20',
  });
  const monday = planned.find((p) => p.localDate === '2026-12-14')!;

  it('marks upcoming, due and missed by the clock', () => {
    const due = Date.parse(monday.dueAt);
    expect(withStatus([monday], [], new Date(due - 60_000))[0]!.status).toBe('upcoming');
    expect(withStatus([monday], [], new Date(due + 60_000))[0]!.status).toBe('due');
    expect(withStatus([monday], [], new Date(due + 41 * 60_000))[0]!.status).toBe('missed');
  });

  it('matches checks linked to the resurfacing or taken in the window', () => {
    const linked = check('c1', monday.dueAt, {
      resurfacingAt: monday.resurfacingAt,
      level: 'amber',
    });
    const s = withStatus([monday], [linked], new Date(monday.windowEndAt))[0]!;
    expect(s).toMatchObject({ status: 'done', checkId: 'c1', checkLevel: 'amber' });
    const loose = check('c2', new Date(Date.parse(monday.dueAt) + 10 * 60_000).toISOString());
    expect(withStatus([monday], [loose], new Date())[0]!.status).toBe('done');
  });

  it('ignores voided checks', () => {
    const voided = check('c3', monday.dueAt, { resurfacingAt: monday.resurfacingAt, voided: true });
    expect(withStatus([monday], [voided], new Date('2027-01-01'))[0]!.status).toBe('missed');
  });
});

describe('timing and compliance', () => {
  const occurrences = expandResurfacings({
    rules: weekRules,
    events: [],
    timeZone: TZ,
    from: '2026-12-14',
    to: '2026-12-20',
  });
  // Monday 19:00 CST = 2026-12-15T01:00Z; Saturday 12:30 CST = 18:30Z.
  const onTimeMonday = check('m', '2026-12-15T01:21:00.000Z');
  const onTimeSaturday = check('s', '2026-12-19T18:52:00.000Z');

  it('finds the preceding resurfacing and judges timing', () => {
    expect(timingOf(onTimeMonday, occurrences, schedule)).toEqual({
      resurfacingAt: '2026-12-15T01:00:00.000Z',
      machine: 'resurfacer',
      minutesAfter: 21,
      onTime: true,
    });
    expect(timingOf(check('x', '2026-12-15T01:05:00.000Z'), occurrences, schedule).onTime).toBe(
      false,
    );
    expect(
      timingOf(check('y', '2026-12-14T12:00:00.000Z'), occurrences, schedule).resurfacingAt,
    ).toBeNull();
  });

  it('reports a met week', () => {
    const c = weekCompliance({
      weekStart: '2026-12-14',
      occurrences,
      checks: [onTimeMonday, onTimeSaturday],
      schedule,
      timeZone: TZ,
      now: new Date('2026-12-22T12:00:00Z'),
    });
    expect(c).toMatchObject({ status: 'met', completed: 2, weekendDone: 1, issues: [] });
  });

  it('reports a short week with reasons', () => {
    const partial = check('p', '2026-12-17T00:20:00.000Z', { readingsCount: 2 }); // Wed 18:20, only two points
    const c = weekCompliance({
      weekStart: '2026-12-14',
      occurrences,
      checks: [onTimeMonday, partial],
      schedule,
      timeZone: TZ,
      now: new Date('2026-12-22T12:00:00Z'),
    });
    expect(c.status).toBe('short');
    expect(c.issues).toContain('1 check had fewer than 3 sampling points');
    expect(c.issues).toContain('0 of 1 weekend checks completed');
    expect(c.issues).toContain('1 of 2 required checks completed');
  });

  it('does not judge retests on timing', () => {
    const retest = check('r', '2026-12-15T02:15:00.000Z', { isRetest: true }); // 75 min after 19:00
    const c = weekCompliance({
      weekStart: '2026-12-14',
      occurrences,
      checks: [onTimeMonday, onTimeSaturday, retest],
      schedule,
      timeZone: TZ,
      now: new Date('2026-12-22T12:00:00Z'),
    });
    expect(c.issues).toEqual([]);
    const late = weekCompliance({
      weekStart: '2026-12-14',
      occurrences,
      checks: [onTimeMonday, onTimeSaturday, { ...retest, isRetest: false }],
      schedule,
      timeZone: TZ,
      now: new Date('2026-12-22T12:00:00Z'),
    });
    expect(late.issues[0]).toMatch(/not taken 20–60 min after a resurfacing/);
  });

  it('reports a week in progress and a week without ice', () => {
    const progress = weekCompliance({
      weekStart: '2026-12-14',
      occurrences,
      checks: [onTimeMonday],
      schedule,
      timeZone: TZ,
      now: new Date('2026-12-16T12:00:00Z'),
    });
    expect(progress.status).toBe('in-progress');
    const empty = weekCompliance({
      weekStart: '2027-01-04',
      occurrences: [],
      checks: [],
      schedule,
      timeZone: TZ,
      now: new Date('2027-01-20T12:00:00Z'),
    });
    expect(empty.status).toBe('no-ice');
  });
});

describe('weekday, weekend and edger requirements', () => {
  it('plans two weekdays and a weekend day for a 3-a-week rule', () => {
    const occ = expandResurfacings({
      rules: weekRules,
      events: [],
      timeZone: TZ,
      from: '2026-12-14',
      to: '2026-12-20',
    });
    const planned = planChecks({
      occurrences: occ,
      schedule: threeAWeek,
      strategy: 'minimum',
      timeZone: TZ,
    });
    expect(planned.map((p) => [p.localDate, p.reasonCode])).toEqual([
      ['2026-12-14', 'weekday'],
      ['2026-12-18', 'weekday'],
      ['2026-12-19', 'weekend'],
    ]);
  });

  it('checks every resurfacing when a week has fewer than the threshold', () => {
    const rules = [rule(2, '18:00'), rule(4, '18:00'), rule(6, '10:00')];
    const occ = expandResurfacings({
      rules,
      events: [],
      timeZone: TZ,
      from: '2026-12-14',
      to: '2026-12-20',
    });
    const planned = planChecks({
      occurrences: occ,
      schedule: threeAWeek,
      strategy: 'minimum',
      timeZone: TZ,
    });
    expect(planned).toHaveLength(3);
    expect(planned.every((p) => p.reasonCode === 'every')).toBe(true);
    const c = weekCompliance({
      weekStart: '2026-12-14',
      occurrences: occ,
      checks: [],
      schedule: threeAWeek,
      timeZone: TZ,
      now: new Date('2026-12-22T00:00:00Z'),
    });
    expect(c).toMatchObject({
      required: 3,
      weekendRequired: 1,
      weekdayRequired: 2,
      status: 'short',
    });
  });

  it('plans and counts weekly edger checks separately', () => {
    const withEdger = { ...schedule, edgerChecksPerWeek: 1 };
    const rules = [...weekRules, rule(3, '21:00', { machine: 'edger' })];
    const occ = expandResurfacings({
      rules,
      events: [],
      timeZone: TZ,
      from: '2026-12-14',
      to: '2026-12-20',
    });
    const planned = planChecks({
      occurrences: occ,
      schedule: withEdger,
      strategy: 'minimum',
      timeZone: TZ,
    });
    const edger = planned.find((p) => p.reasonCode === 'edger')!;
    expect(edger).toMatchObject({
      machine: 'edger',
      localDate: '2026-12-16',
      dueLocalTime: '21:20',
    });
    // Wednesday 21:00 CST = 2026-12-17T03:00Z.
    const checks = [
      check('m', '2026-12-15T01:21:00.000Z'),
      check('s', '2026-12-19T18:52:00.000Z'),
      check('e', '2026-12-17T03:22:00.000Z'),
    ];
    const c = weekCompliance({
      weekStart: '2026-12-14',
      occurrences: occ,
      checks: checks.map((x) => ({ ...x, readingsCount: 3 })),
      schedule: withEdger,
      timeZone: TZ,
      now: new Date('2026-12-22T00:00:00Z'),
    });
    expect(c).toMatchObject({ status: 'met', edgerRequired: 1, edgerDone: 1, completed: 2 });
  });

  it('does not count two checks after the same resurfacing twice', () => {
    const occ = expandResurfacings({
      rules: weekRules,
      events: [],
      timeZone: TZ,
      from: '2026-12-14',
      to: '2026-12-20',
    });
    const twice = [check('a', '2026-12-15T01:21:00.000Z'), check('b', '2026-12-15T01:25:00.000Z')];
    const c = weekCompliance({
      weekStart: '2026-12-14',
      occurrences: occ,
      checks: twice,
      schedule,
      timeZone: TZ,
      now: new Date('2026-12-22T00:00:00Z'),
    });
    expect(c.completed).toBe(1);
  });
});

describe('follow-ups', () => {
  it('plans the next resurfacings, then one check a day', () => {
    const { planned } = buildPlan({
      rules: weekRules,
      events: [],
      timeZone: TZ,
      schedule,
      strategy: 'minimum',
      from: '2026-12-14',
      to: '2026-12-27',
      // Closed Monday 2026-12-14 at 17:00 CST.
      followUps: [{ startAt: '2026-12-14T23:00:00.000Z', nextResurfacings: 5, dailyDays: 3 }],
    });
    const follow = planned.filter((p) => p.reasonCode === 'follow-up');
    expect(follow.map((p) => [p.localDate, p.resurfacingLocalTime])).toEqual([
      ['2026-12-14', '17:30'],
      ['2026-12-14', '19:00'],
      ['2026-12-16', '18:00'],
      ['2026-12-18', '17:00'],
      ['2026-12-18', '18:15'],
      ['2026-12-19', '12:30'],
      ['2026-12-20', '10:00'],
      ['2026-12-21', '19:00'],
    ]);
  });
});
