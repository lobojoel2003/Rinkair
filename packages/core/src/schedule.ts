import type { CheckSchedule, Level } from '@rinkair/rules';
import {
  MINUTE,
  WEEKDAY_NAMES,
  addDays,
  daysBetween,
  isWeekend,
  localDate,
  localDateTimeToUtc,
  localTime,
  startOfWeek,
  weekdayOf,
} from './time';

export type Machine = 'resurfacer' | 'edger';
export type PlanStrategy = 'minimum' | 'daily' | 'every';

/** A weekly recurring resurfacing (e.g. every Monday at 17:30). */
export interface ResurfacingRule {
  id: string;
  /** 0 = Sunday … 6 = Saturday */
  weekday: number;
  /** Local time `HH:MM`. */
  time: string;
  label?: string | null;
  machine: Machine;
  /** Always plan a check after this resurfacing. */
  alwaysCheck?: boolean;
  /** First local date the rule applies (inclusive). */
  startsOn?: string | null;
  /** Last local date the rule applies (inclusive). */
  endsOn?: string | null;
}

/** A one-off addition to, or cancellation of, the weekly schedule. */
export interface ResurfacingEvent {
  id: string;
  kind: 'extra' | 'skip';
  /** UTC ISO instant. For skips, the instant of the occurrence being cancelled. */
  at: string;
  label?: string | null;
  machine?: Machine;
}

export interface Occurrence {
  /** UTC ISO instant of the resurfacing. */
  at: string;
  localDate: string;
  localTime: string;
  weekday: number;
  label: string | null;
  machine: Machine;
  ruleId: string | null;
  eventId: string | null;
  alwaysCheck: boolean;
  /** Resurfacings in the three hours up to and including this one. */
  load: number;
}

export type ReasonCode =
  'always' | 'every' | 'weekend' | 'weekday' | 'weekly' | 'edger' | 'daily' | 'follow-up';

export interface PlannedCheck {
  resurfacingAt: string;
  dueAt: string;
  windowEndAt: string;
  localDate: string;
  /** Local time the check is due. */
  dueLocalTime: string;
  resurfacingLocalTime: string;
  weekday: number;
  label: string | null;
  machine: Machine;
  reasonCode: ReasonCode;
  reason: string;
}

export type PlannedStatus = 'upcoming' | 'due' | 'missed' | 'done';

export interface CheckLike {
  id: string;
  takenAt: string;
  resurfacingAt: string | null;
  readingsCount: number;
  level: Level;
  voided?: boolean;
  /** Retests during a response follow their own cadence and are not judged on timing. */
  isRetest?: boolean;
}

export interface PlannedCheckWithStatus extends PlannedCheck {
  status: PlannedStatus;
  checkId: string | null;
  checkLevel: Level | null;
}

const LOAD_WINDOW = 3 * 60 * MINUTE;

function inRuleRange(rule: ResurfacingRule, date: string): boolean {
  if (rule.startsOn && date < rule.startsOn) return false;
  if (rule.endsOn && date > rule.endsOn) return false;
  return true;
}

/**
 * Expands weekly rules and one-off events into concrete resurfacings between
 * two local dates (inclusive), sorted by time.
 */
export function expandResurfacings(input: {
  rules: ResurfacingRule[];
  events: ResurfacingEvent[];
  timeZone: string;
  from: string;
  to: string;
}): Occurrence[] {
  const { rules, events, timeZone, from, to } = input;
  const skips = new Set(
    events.filter((e) => e.kind === 'skip').map((e) => new Date(e.at).toISOString()),
  );
  const seen = new Set<string>();
  const out: Omit<Occurrence, 'load'>[] = [];
  const span = daysBetween(from, to);
  for (let i = 0; i <= span; i++) {
    const date = addDays(from, i);
    const weekday = weekdayOf(date);
    for (const rule of rules) {
      if (rule.weekday !== weekday || !inRuleRange(rule, date)) continue;
      const at = localDateTimeToUtc(date, rule.time, timeZone).toISOString();
      if (skips.has(at)) continue;
      const key = `${at}|${rule.machine}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        at,
        localDate: date,
        localTime: localTime(new Date(at), timeZone),
        weekday,
        label: rule.label ?? null,
        machine: rule.machine,
        ruleId: rule.id,
        eventId: null,
        alwaysCheck: Boolean(rule.alwaysCheck),
      });
    }
  }
  for (const ev of events) {
    if (ev.kind !== 'extra') continue;
    const instant = new Date(ev.at);
    const date = localDate(instant, timeZone);
    if (date < from || date > to) continue;
    const at = instant.toISOString();
    if (skips.has(at)) continue;
    const machine = ev.machine ?? 'resurfacer';
    const key = `${at}|${machine}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      at,
      localDate: date,
      localTime: localTime(instant, timeZone),
      weekday: weekdayOf(date),
      label: ev.label ?? null,
      machine,
      ruleId: null,
      eventId: ev.id,
      alwaysCheck: false,
    });
  }
  out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.machine.localeCompare(b.machine)));
  const times = out.map((o) => Date.parse(o.at));
  return out.map((o, idx) => {
    const t = times[idx]!;
    let load = 0;
    for (let j = idx; j >= 0 && t - times[j]! <= LOAD_WINDOW; j--) load++;
    return { ...o, load };
  });
}

function better(a: Occurrence, b: Occurrence): Occurrence {
  if (a.load !== b.load) return a.load > b.load ? a : b;
  return a.at >= b.at ? a : b;
}

function busiest(list: Occurrence[]): Occurrence | undefined {
  return list.reduce<Occurrence | undefined>((best, o) => (best ? better(best, o) : o), undefined);
}

function describeLoad(o: Occurrence): string {
  return o.load > 1
    ? `busiest stretch (${o.load} resurfacings within 3 hours)`
    : 'latest resurfacing of the day';
}

function toPlanned(
  o: Occurrence,
  schedule: CheckSchedule,
  timeZone: string,
  reasonCode: ReasonCode,
  reason: string,
): PlannedCheck {
  const due = new Date(Date.parse(o.at) + schedule.minutesAfterResurfacing * MINUTE);
  const end = new Date(due.getTime() + schedule.windowMinutes * MINUTE);
  return {
    resurfacingAt: o.at,
    dueAt: due.toISOString(),
    windowEndAt: end.toISOString(),
    localDate: localDate(due, timeZone),
    dueLocalTime: localTime(due, timeZone),
    resurfacingLocalTime: o.localTime,
    weekday: o.weekday,
    label: o.label,
    machine: o.machine,
    reasonCode,
    reason,
  };
}

/** Extra checks planned after a response closes (see `RulePack.response.followUp`). */
export interface FollowUp {
  /** UTC ISO instant the follow-up period starts (usually when the response closed). */
  startAt: string;
  nextResurfacings: number;
  dailyDays: number;
}

function groupByDay(list: Occurrence[]): Map<string, Occurrence[]> {
  const byDay = new Map<string, Occurrence[]>();
  for (const o of list) byDay.set(o.localDate, [...(byDay.get(o.localDate) ?? []), o]);
  return byDay;
}

/**
 * Picks the busiest day (most resurfacings), breaking ties by distance from
 * days already chosen, then the busiest resurfacing on it.
 */
function pickBusiest(
  candidates: Occurrence[],
  takenDays: Set<string>,
  dayCount: Map<string, number>,
): Occurrence | undefined {
  const fresh = candidates.filter((o) => !takenDays.has(o.localDate));
  const pool = fresh.length > 0 ? fresh : candidates;
  const distance = (d: string) =>
    takenDays.size === 0 ? 0 : Math.min(...[...takenDays].map((t) => Math.abs(daysBetween(t, d))));
  let bestDay: Occurrence[] | undefined;
  let bestCount = -1;
  let bestDist = -1;
  for (const [day, occ] of groupByDay(pool)) {
    const count = dayCount.get(day) ?? occ.length;
    const dist = distance(day);
    if (count > bestCount || (count === bestCount && dist > bestDist)) {
      bestDay = occ;
      bestCount = count;
      bestDist = dist;
    }
  }
  return bestDay ? busiest(bestDay) : undefined;
}

/**
 * Chooses which resurfacings get a check. Works week by week so the choice is
 * stable no matter which date range is being viewed; pass occurrences for
 * whole weeks (see {@link buildPlan}).
 */
export function planChecks(input: {
  occurrences: Occurrence[];
  schedule: CheckSchedule;
  strategy: PlanStrategy;
  timeZone: string;
  followUps?: FollowUp[];
}): PlannedCheck[] {
  const { occurrences, schedule, strategy, timeZone } = input;
  const weeks = new Map<string, Occurrence[]>();
  for (const o of occurrences) {
    const wk = startOfWeek(o.localDate, schedule.weekStartsOn);
    weeks.set(wk, [...(weeks.get(wk) ?? []), o]);
  }
  const chosen = new Map<string, { o: Occurrence; code: ReasonCode; reason: string }>();
  const choose = (o: Occurrence, code: ReasonCode, reason: string) => {
    if (!chosen.has(o.at)) chosen.set(o.at, { o, code, reason });
  };
  const minutes = schedule.minutesAfterResurfacing;

  for (const list of weeks.values()) {
    const inWeek = new Set<string>();
    const pick = (o: Occurrence, code: ReasonCode, reason: string) => {
      choose(o, code, reason);
      inWeek.add(o.at);
    };
    const picked = () => list.filter((o) => inWeek.has(o.at));
    const resurfacer = list.filter((o) => o.machine === 'resurfacer');
    const edger = list.filter((o) => o.machine === 'edger');
    const dayCount = new Map<string, number>();
    for (const o of resurfacer) dayCount.set(o.localDate, (dayCount.get(o.localDate) ?? 0) + 1);

    for (const o of list)
      if (o.alwaysCheck) pick(o, 'always', 'Marked “always check” on the schedule');

    if (strategy === 'every') {
      for (const o of list) pick(o, 'every', `${minutes} min after every resurfacing`);
      continue;
    }
    if (strategy === 'daily') {
      for (const day of groupByDay(resurfacer).values()) {
        const o = busiest(day);
        if (o) pick(o, 'daily', `Daily check: ${describeLoad(o)}`);
      }
    }
    const below = schedule.checkEveryResurfacingBelow;
    if (below !== null && resurfacer.length > 0 && resurfacer.length < below) {
      for (const o of resurfacer) {
        pick(o, 'every', `Fewer than ${below} resurfacings this week: check after each one`);
      }
    }
    const takenDays = () =>
      new Set(
        picked()
          .filter((o) => o.machine === 'resurfacer')
          .map((o) => o.localDate),
      );
    const count = (pred: (o: Occurrence) => boolean) =>
      picked().filter((o) => o.machine === 'resurfacer' && pred(o)).length;
    const weekend = (o: Occurrence) => isWeekend(o.localDate);
    const weekday = (o: Occurrence) => !isWeekend(o.localDate);

    while (count(weekend) < schedule.minWeekendChecks) {
      const o = pickBusiest(
        resurfacer.filter((x) => weekend(x) && !inWeek.has(x.at)),
        takenDays(),
        dayCount,
      );
      if (!o) break;
      pick(o, 'weekend', `Weekend check: ${describeLoad(o)}`);
    }
    while (count(weekday) < schedule.minWeekdayChecks) {
      const o = pickBusiest(
        resurfacer.filter((x) => weekday(x) && !inWeek.has(x.at)),
        takenDays(),
        dayCount,
      );
      if (!o) break;
      pick(o, 'weekday', `Weekday check: ${describeLoad(o)}`);
    }
    while (count(() => true) < schedule.minChecksPerWeek) {
      const o = pickBusiest(
        resurfacer.filter((x) => !inWeek.has(x.at)),
        takenDays(),
        dayCount,
      );
      if (!o) break;
      pick(o, 'weekly', `Weekly check: ${describeLoad(o)}`);
    }
    if (schedule.edgerChecksPerWeek > 0) {
      while (picked().filter((o) => o.machine === 'edger').length < schedule.edgerChecksPerWeek) {
        const o = busiest(edger.filter((x) => !inWeek.has(x.at)));
        if (!o) break;
        pick(o, 'edger', `Weekly edger check: ${describeLoad(o)}`);
      }
    }
  }

  for (const f of input.followUps ?? []) {
    const after = occurrences.filter((o) => o.at > f.startAt);
    after.slice(0, f.nextResurfacings).forEach((o, i) => {
      chosen.delete(o.at);
      choose(
        o,
        'follow-up',
        `Follow-up ${i + 1} of ${f.nextResurfacings} after an air quality response`,
      );
    });
    const lastDay = after[Math.min(f.nextResurfacings, after.length) - 1]?.localDate;
    if (f.dailyDays > 0) {
      const days = [...groupByDay(after.filter((o) => !lastDay || o.localDate > lastDay)).values()];
      days.slice(0, f.dailyDays).forEach((day, i) => {
        const o = busiest(day);
        if (!o) return;
        chosen.delete(o.at);
        choose(
          o,
          'follow-up',
          `Daily follow-up ${i + 1} of ${f.dailyDays} after an air quality response`,
        );
      });
    }
  }

  return [...chosen.values()]
    .map(({ o, code, reason }) => toPlanned(o, schedule, timeZone, code, reason))
    .sort((a, b) => (a.dueAt < b.dueAt ? -1 : a.dueAt > b.dueAt ? 1 : 0));
}

/** Expands and plans whole weeks around `[from, to]`, then trims to the range. */
export function buildPlan(input: {
  rules: ResurfacingRule[];
  events: ResurfacingEvent[];
  timeZone: string;
  schedule: CheckSchedule;
  strategy: PlanStrategy;
  from: string;
  to: string;
  followUps?: FollowUp[];
}): { occurrences: Occurrence[]; planned: PlannedCheck[] } {
  let weekFrom = startOfWeek(input.from, input.schedule.weekStartsOn);
  for (const f of input.followUps ?? []) {
    const d = startOfWeek(
      localDate(new Date(f.startAt), input.timeZone),
      input.schedule.weekStartsOn,
    );
    if (d < weekFrom && daysBetween(d, weekFrom) <= 35) weekFrom = d;
  }
  const weekTo = addDays(startOfWeek(input.to, input.schedule.weekStartsOn), 6);
  const all = expandResurfacings({ ...input, from: weekFrom, to: weekTo });
  const planned = planChecks({
    occurrences: all,
    schedule: input.schedule,
    strategy: input.strategy,
    timeZone: input.timeZone,
    followUps: input.followUps ?? [],
  });
  return {
    occurrences: all.filter((o) => o.localDate >= input.from && o.localDate <= input.to),
    planned: planned.filter(
      (p) =>
        startOfDayKey(p, input.timeZone) >= input.from &&
        startOfDayKey(p, input.timeZone) <= input.to,
    ),
  };
}

function startOfDayKey(p: PlannedCheck, timeZone: string): string {
  return localDate(new Date(p.resurfacingAt), timeZone);
}

/** Tolerance before the due time within which an early check still counts. */
export const EARLY_TOLERANCE_MINUTES = 2;

/**
 * Finds the resurfacing a check was taken after, and whether it was taken
 * inside the rule's window (due time minus tolerance … window end).
 */
export function timingOf(
  check: Pick<CheckLike, 'takenAt' | 'resurfacingAt'>,
  occurrences: Occurrence[],
  schedule: CheckSchedule,
): {
  resurfacingAt: string | null;
  machine: Machine | null;
  minutesAfter: number | null;
  onTime: boolean;
} {
  const taken = Date.parse(check.takenAt);
  let ref: Occurrence | undefined;
  if (check.resurfacingAt) {
    const at = new Date(check.resurfacingAt).toISOString();
    ref = occurrences.find((o) => o.at === at);
    if (!ref) {
      const minutesAfter = Math.round((taken - Date.parse(at)) / MINUTE);
      return {
        resurfacingAt: at,
        machine: null,
        minutesAfter,
        onTime: inWindow(minutesAfter, schedule),
      };
    }
  } else {
    for (const o of occurrences) {
      const t = Date.parse(o.at);
      if (t <= taken && (!ref || t > Date.parse(ref.at))) ref = o;
    }
  }
  if (!ref) return { resurfacingAt: null, machine: null, minutesAfter: null, onTime: false };
  const minutesAfter = Math.round((taken - Date.parse(ref.at)) / MINUTE);
  return {
    resurfacingAt: ref.at,
    machine: ref.machine,
    minutesAfter,
    onTime: inWindow(minutesAfter, schedule),
  };
}

function inWindow(minutesAfter: number, schedule: CheckSchedule): boolean {
  const min = schedule.minutesAfterResurfacing - EARLY_TOLERANCE_MINUTES;
  const max = schedule.minutesAfterResurfacing + schedule.windowMinutes;
  return minutesAfter >= min && minutesAfter <= max;
}

/** Attaches a status to each planned check using the recorded checks. */
export function withStatus(
  planned: PlannedCheck[],
  checks: CheckLike[],
  now: Date,
): PlannedCheckWithStatus[] {
  const live = checks.filter((c) => !c.voided);
  const used = new Set<string>();
  return planned.map((p) => {
    const due = Date.parse(p.dueAt);
    const end = Date.parse(p.windowEndAt);
    const match =
      live.find((c) => !used.has(c.id) && c.resurfacingAt === p.resurfacingAt) ??
      live.find((c) => {
        if (used.has(c.id) || c.resurfacingAt) return false;
        const t = Date.parse(c.takenAt);
        return t >= due - EARLY_TOLERANCE_MINUTES * MINUTE && t <= end;
      });
    if (match) used.add(match.id);
    let status: PlannedStatus;
    if (match) status = 'done';
    else if (now.getTime() < due) status = 'upcoming';
    else if (now.getTime() <= end) status = 'due';
    else status = 'missed';
    return { ...p, status, checkId: match?.id ?? null, checkLevel: match?.level ?? null };
  });
}

export type WeekStatus = 'met' | 'short' | 'in-progress' | 'no-ice';

export interface WeekCompliance {
  weekStart: string;
  weekEnd: string;
  /** Complete, on-time resurfacer checks needed this week. */
  required: number;
  completed: number;
  weekendRequired: number;
  weekendDone: number;
  weekdayRequired: number;
  weekdayDone: number;
  edgerRequired: number;
  edgerDone: number;
  checks: number;
  resurfacings: number;
  status: WeekStatus;
  issues: string[];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Summarises how a week measures up against the rule pack's cadence. */
export function weekCompliance(input: {
  weekStart: string;
  occurrences: Occurrence[];
  checks: CheckLike[];
  schedule: CheckSchedule;
  timeZone: string;
  now: Date;
}): WeekCompliance {
  const { weekStart, schedule, timeZone, now } = input;
  const weekEnd = addDays(weekStart, 6);
  const needPoints = schedule.locations.count;
  const occ = input.occurrences.filter((o) => o.localDate >= weekStart && o.localDate <= weekEnd);
  const resurfacer = occ.filter((o) => o.machine === 'resurfacer');
  const edger = occ.filter((o) => o.machine === 'edger');
  const checks = input.checks.filter((c) => {
    if (c.voided) return false;
    const d = localDate(new Date(c.takenAt), timeZone);
    return d >= weekStart && d <= weekEnd;
  });

  let completed = 0;
  let weekendDone = 0;
  let weekdayDone = 0;
  let edgerDone = 0;
  let incomplete = 0;
  let late = 0;
  const usedResurfacings = new Set<string>();
  for (const c of checks) {
    const timing = timingOf(c, input.occurrences, schedule);
    const full = c.readingsCount >= needPoints;
    if (!full) incomplete++;
    if (!timing.onTime) {
      if (!c.isRetest) late++;
      continue;
    }
    if (!full || !timing.resurfacingAt || usedResurfacings.has(timing.resurfacingAt)) continue;
    usedResurfacings.add(timing.resurfacingAt);
    if (timing.machine === 'edger') {
      edgerDone++;
      continue;
    }
    completed++;
    if (isWeekend(localDate(new Date(timing.resurfacingAt), timeZone))) weekendDone++;
    else weekdayDone++;
  }

  const below = schedule.checkEveryResurfacingBelow;
  const weekendAvailable = new Set(
    resurfacer.filter((o) => isWeekend(o.localDate)).map((o) => o.at),
  ).size;
  const weekdayAvailable = resurfacer.length - weekendAvailable;
  const everyMode = below !== null && resurfacer.length > 0 && resurfacer.length < below;
  const required = everyMode
    ? resurfacer.length
    : Math.min(schedule.minChecksPerWeek, resurfacer.length);
  const weekendRequired = everyMode
    ? weekendAvailable
    : Math.min(schedule.minWeekendChecks, weekendAvailable);
  const weekdayRequired = everyMode
    ? weekdayAvailable
    : Math.min(schedule.minWeekdayChecks, weekdayAvailable);
  const edgerRequired = edger.length > 0 ? Math.min(schedule.edgerChecksPerWeek, edger.length) : 0;

  const met =
    completed >= required &&
    weekendDone >= weekendRequired &&
    weekdayDone >= weekdayRequired &&
    edgerDone >= edgerRequired;
  const today = localDate(now, timeZone);
  const finished = today > weekEnd;
  let status: WeekStatus;
  if (occ.length === 0 && checks.length === 0) status = 'no-ice';
  else if (met) status = 'met';
  else status = finished ? 'short' : 'in-progress';

  const issues: string[] = [];
  if (incomplete > 0)
    issues.push(
      `${plural(incomplete, 'check')} had fewer than ${plural(needPoints, 'sampling point')}`,
    );
  if (late > 0)
    issues.push(
      `${plural(late, 'check')} not taken ${schedule.minutesAfterResurfacing}–${schedule.minutesAfterResurfacing + schedule.windowMinutes} min after a resurfacing`,
    );
  if (!met) {
    if (completed < required) issues.push(`${completed} of ${required} required checks completed`);
    if (weekendDone < weekendRequired)
      issues.push(`${weekendDone} of ${weekendRequired} weekend checks completed`);
    if (weekdayDone < weekdayRequired)
      issues.push(`${weekdayDone} of ${weekdayRequired} weekday checks completed`);
    if (edgerDone < edgerRequired)
      issues.push(`${edgerDone} of ${edgerRequired} edger checks completed`);
  }
  if (resurfacer.length > 0 && resurfacer.length < schedule.minChecksPerWeek && !everyMode)
    issues.push(`Only ${plural(resurfacer.length, 'resurfacing')} scheduled this week`);

  return {
    weekStart,
    weekEnd,
    required,
    completed,
    weekendRequired,
    weekendDone,
    weekdayRequired,
    weekdayDone,
    edgerRequired,
    edgerDone,
    checks: checks.length,
    resurfacings: occ.length,
    status,
    issues,
  };
}

export function weekdayName(weekday: number): string {
  return WEEKDAY_NAMES[weekday] ?? '';
}
