import {
  MINUTE,
  addDays,
  buildPlan,
  expandResurfacings,
  localDate,
  startOfWeek,
  weekCompliance,
  withStatus,
  type CheckLike,
  type FollowUp,
  type Occurrence,
  type PlannedCheckWithStatus,
  type ResurfacingEvent,
  type ResurfacingRule,
  type WeekCompliance,
} from '@rinkair/core';
import { packOrDefault, type RulePack } from '@rinkair/rules';
import type { Store } from '../db/store';
import type { Check, Rink } from '../types';

export function scheduleOf(
  store: Store,
  rink: Rink,
): { rules: ResurfacingRule[]; events: ResurfacingEvent[] } {
  return {
    rules: store.listRules(rink.id).map((r) => ({
      id: r.id,
      weekday: r.weekday,
      time: r.time,
      label: r.label,
      machine: r.machine,
      alwaysCheck: r.alwaysCheck,
      startsOn: r.startsOn,
      endsOn: r.endsOn,
    })),
    events: store.listEvents(rink.id).map((e) => ({
      id: e.id,
      kind: e.kind,
      at: e.at,
      label: e.label,
      machine: e.machine,
    })),
  };
}

export function checkLike(c: Check): CheckLike {
  return {
    id: c.id,
    takenAt: c.takenAt,
    resurfacingAt: c.resurfacingAt,
    readingsCount: c.readings.length,
    level: c.level,
    voided: c.voidedAt !== null,
    isRetest: c.isRetest,
  };
}

export function followUpsFor(store: Store, rink: Rink, pack: RulePack, now: Date): FollowUp[] {
  const rule = pack.response.followUp;
  if (!rule) return [];
  const since = new Date(now.getTime() - 35 * 24 * 60 * MINUTE).toISOString();
  return store.closedIncidentsWithFollowUp(rink.id, since).map((i) => ({
    startAt: i.closedAt,
    nextResurfacings: rule.nextResurfacings,
    dailyDays: rule.dailyDays,
  }));
}

/** Resurfacings and planned checks (with status) between two local dates. */
export function planFor(
  store: Store,
  rink: Rink,
  from: string,
  to: string,
  now: Date,
): { occurrences: Occurrence[]; planned: PlannedCheckWithStatus[] } {
  const pack = packOrDefault(rink.rulePack);
  const { rules, events } = scheduleOf(store, rink);
  const { occurrences, planned } = buildPlan({
    rules,
    events,
    timeZone: rink.timezone,
    schedule: pack.schedule,
    strategy: rink.strategy,
    from,
    to,
    followUps: followUpsFor(store, rink, pack, now),
  });
  const checks = store
    .listChecks(rink.id, {
      fromIso: new Date(Date.parse(`${addDays(from, -1)}T00:00:00Z`)).toISOString(),
      toIso: new Date(Date.parse(`${addDays(to, 2)}T00:00:00Z`)).toISOString(),
      limit: 5000,
    })
    .map(checkLike);
  return { occurrences, planned: withStatus(planned, checks, now) };
}

/** Compliance for the last `weeks` weeks, most recent first. */
export function complianceFor(
  store: Store,
  rink: Rink,
  weeks: number,
  now: Date,
): WeekCompliance[] {
  const pack = packOrDefault(rink.rulePack);
  const today = localDate(now, rink.timezone);
  const current = startOfWeek(today, pack.schedule.weekStartsOn);
  const first = addDays(current, -7 * (weeks - 1));
  const last = addDays(current, 6);
  const { rules, events } = scheduleOf(store, rink);
  const occurrences = expandResurfacings({
    rules,
    events,
    timeZone: rink.timezone,
    from: addDays(first, -1),
    to: last,
  });
  const checks = store
    .listChecks(rink.id, {
      fromIso: new Date(Date.parse(`${addDays(first, -1)}T00:00:00Z`)).toISOString(),
      toIso: new Date(Date.parse(`${addDays(last, 2)}T00:00:00Z`)).toISOString(),
      limit: 5000,
    })
    .map(checkLike);
  const out: WeekCompliance[] = [];
  for (let i = 0; i < weeks; i++) {
    const weekStart = addDays(current, -7 * i);
    out.push(
      weekCompliance({
        weekStart,
        occurrences,
        checks,
        schedule: pack.schedule,
        timeZone: rink.timezone,
        now,
      }),
    );
  }
  return out;
}
