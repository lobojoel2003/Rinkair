import { MINUTE, addDays, expandResurfacings, localDate, timingOf } from '@rinkair/core';
import { classifyCheck, packOrDefault, type HistoryCheck } from '@rinkair/rules';
import type { Store } from '../db/store';
import { HttpError, notFound } from '../errors';
import type { Check, CheckWatch, IncidentView, Rink, User } from '../types';
import { mergeSteps, stepsFromPack, syncRetestStep, viewIncident, worse } from './incidents';
import { scheduleOf } from './plan';

export interface CheckInput {
  clientId: string;
  takenAt?: string | undefined;
  resurfacingAt?: string | null | undefined;
  instrumentId?: string | null | undefined;
  source?: 'manual' | 'bluetooth' | undefined;
  testerName?: string | undefined;
  notes?: string | null | undefined;
  readings: { location: string; coPpm: number | null; no2Ppm: number | null }[];
}

export interface CheckResult {
  check: Check;
  incident: IncidentView | null;
  /** True when the check was stored by this call (false on an idempotent replay). */
  created: boolean;
  /** True when this check opened a new response. */
  opened: boolean;
}

/**
 * Stores a check, classifies it against the rink's rule pack, links it to the
 * schedule, and opens, escalates or advances the rink's air quality response.
 * Idempotent on `clientId`, so offline devices can safely resend.
 */
export function recordCheck(
  store: Store,
  rink: Rink,
  user: User,
  input: CheckInput,
  now: Date,
): CheckResult {
  return store.db.tx(() => {
    const existing = store.getCheckByClientId(input.clientId);
    if (existing) {
      if (existing.rinkId !== rink.id)
        throw new HttpError(409, 'client_id_conflict', 'clientId already used');
      const incident = existing.incidentId ? store.getIncident(existing.incidentId) : null;
      return {
        check: existing,
        incident: incident ? viewIncident(incident) : null,
        created: false,
        opened: false,
      };
    }

    const takenAt = new Date(input.takenAt ?? now.toISOString());
    if (takenAt.getTime() > now.getTime() + 5 * MINUTE) {
      throw new HttpError(422, 'future_check', 'A check cannot be recorded in the future');
    }
    if (
      input.instrumentId &&
      !store.getInstrument(input.instrumentId, localDate(now, rink.timezone))
    ) {
      throw notFound('Instrument');
    }
    const takenIso = takenAt.toISOString();
    const pack = packOrDefault(rink.rulePack);

    const history: HistoryCheck[] = store
      .listChecks(rink.id, {
        fromIso: new Date(takenAt.getTime() - 24 * 60 * MINUTE).toISOString(),
        toIso: takenIso,
        limit: 200,
      })
      .map((c) => ({
        takenAt: c.takenAt,
        coMax: c.coMax,
        coAvg: c.coAvg,
        no2Max: c.no2Max,
        no2Avg: c.no2Avg,
      }));
    const cls = classifyCheck(pack, input.readings, { takenAt: takenIso, history });

    const day = localDate(takenAt, rink.timezone);
    const { rules, events } = scheduleOf(store, rink);
    const occurrences = expandResurfacings({
      rules,
      events,
      timeZone: rink.timezone,
      from: addDays(day, -1),
      to: day,
    });
    const timing = timingOf(
      { takenAt: takenIso, resurfacingAt: input.resurfacingAt ?? null },
      occurrences,
      pack.schedule,
    );

    const open = store.openIncident(rink.id);
    let incidentId: string | null = null;
    let opened = false;
    if (open) {
      incidentId = open.id;
      const level = cls.level === 'green' ? open.level : worse(open.level, cls.level);
      const steps = mergeSteps(open.rulePack, open.steps, cls.steps);
      store.updateIncident(open.id, { level: level as 'amber' | 'red', steps });
      if (level !== open.level)
        store.audit(user.id, 'incident.escalate', 'incident', open.id, {
          from: open.level,
          to: level,
        });
    } else if (cls.level !== 'green') {
      incidentId = store.createIncident({
        rinkId: rink.id,
        level: cls.level,
        rulePack: pack.id,
        steps: stepsFromPack(pack.id, cls.steps),
        openedAt: takenIso,
        openedBy: user.id,
      });
      opened = true;
      store.audit(user.id, 'incident.open', 'incident', incidentId, { level: cls.level });
    }

    const watch: CheckWatch[] = cls.watch.map((w) => ({
      pollutant: w.pollutant,
      bandId: w.band.id,
      label: w.band.label,
      level: w.band.level,
      deadlineAt: w.deadlineAt,
      count: w.count,
      message: w.message,
    }));

    const id = store.insertCheck({
      rinkId: rink.id,
      clientId: input.clientId,
      takenAt: takenIso,
      resurfacingAt: timing.resurfacingAt,
      resurfacingMachine: timing.machine,
      minutesAfter: timing.minutesAfter,
      onTime: timing.onTime,
      instrumentId: input.instrumentId ?? null,
      testerId: user.id,
      testerName: input.testerName?.trim() || user.name,
      source: input.source ?? 'manual',
      rulePack: pack.id,
      rulePackRevision: pack.revision,
      level: cls.level,
      coMax: cls.co.max,
      coAvg: cls.co.avg,
      no2Max: cls.no2.max,
      no2Avg: cls.no2.avg,
      incidentId,
      isRetest: Boolean(open),
      watch,
      notes: input.notes?.trim() || null,
      readings: input.readings.map((r, i) => ({
        position: i,
        location: r.location.trim(),
        coPpm: r.coPpm,
        no2Ppm: r.no2Ppm,
        level: cls.readings[i] ?? 'green',
      })),
    });
    store.audit(user.id, 'check.create', 'check', id, { level: cls.level });
    if (incidentId) syncRetestStep(store, incidentId, user.id);

    const incident = incidentId ? store.getIncident(incidentId) : null;
    return {
      check: store.getCheck(id)!,
      incident: incident ? viewIncident(incident) : null,
      created: true,
      opened,
    };
  });
}

/**
 * Voids a check (records are never deleted). A response opened by a check that
 * was entered by mistake is closed without follow-up checks.
 */
export function voidCheck(
  store: Store,
  checkId: string,
  reason: string,
  user: User,
  now: Date,
): Check {
  return store.db.tx(() => {
    const check = store.getCheck(checkId);
    if (!check) throw notFound('Check');
    if (check.voidedAt) throw new HttpError(409, 'already_voided', 'This check is already voided');
    store.voidCheck(checkId, user.id, reason);
    store.audit(user.id, 'check.void', 'check', checkId, { reason });
    if (check.incidentId) {
      const incident = store.getIncident(check.incidentId);
      if (incident && incident.status === 'open') {
        const live = incident.checks.filter((c) => c.voidedAt === null);
        const anyDone = incident.steps.some((s) => s.doneAt);
        if (live.length === 0 && !anyDone) {
          store.updateIncident(incident.id, {
            status: 'closed',
            closedAt: now.toISOString(),
            closedBy: user.id,
            resolution: `Opening check voided: ${reason}`,
            followUp: false,
          });
          store.audit(user.id, 'incident.close', 'incident', incident.id, {
            reason: 'opening check voided',
          });
        } else {
          syncRetestStep(store, incident.id, user.id);
        }
      }
    }
    return store.getCheck(checkId)!;
  });
}
