import { MINUTE } from '@rinkair/core';
import { packOrDefault, type Level } from '@rinkair/rules';
import type { Store } from '../db/store';
import { HttpError, notFound } from '../errors';
import type { Incident, IncidentStep, IncidentView, User } from '../types';

/** Live (non-voided) checks of an incident, oldest first. */
const liveChecks = (incident: Incident) => incident.checks.filter((c) => c.voidedAt === null);

export function reopenStatus(incident: Incident): IncidentView['reopen'] {
  const pack = packOrDefault(incident.rulePack);
  const rule = pack.response.reopen[incident.level];
  const checks = liveChecks(incident);
  let have = 0;
  for (let i = checks.length - 1; i >= 0; i--) {
    const c = checks[i]!;
    if (c.level !== 'green' || !c.isRetest) break;
    if (rule.withinMinutes !== null && have > 0) {
      const newest = Date.parse(checks[checks.length - 1]!.takenAt);
      if (newest - Date.parse(c.takenAt) > rule.withinMinutes * MINUTE) break;
    }
    have++;
  }
  have = Math.min(have, rule.consecutiveGreen);
  return {
    needed: rule.consecutiveGreen,
    have,
    withinMinutes: rule.withinMinutes,
    met: have >= rule.consecutiveGreen,
    summary: rule.summary,
  };
}

export function viewIncident(incident: Incident): IncidentView {
  const pack = packOrDefault(incident.rulePack);
  const checks = liveChecks(incident);
  const last = checks[checks.length - 1];
  const reopen = reopenStatus(incident);
  let retestDueAt: string | null = null;
  if (incident.status === 'open' && last && !reopen.met) {
    let due = Date.parse(last.takenAt) + pack.response.retestIntervalMinutes * MINUTE;
    for (const w of last.watch) if (w.deadlineAt) due = Math.min(due, Date.parse(w.deadlineAt));
    retestDueAt = new Date(due).toISOString();
  }
  return {
    ...incident,
    retestDueAt,
    reopen,
    outstanding: incident.steps.filter((s) => s.required && !s.doneAt).map((s) => s.id),
  };
}

export function stepsFromPack(rulePack: string, ids: string[]): IncidentStep[] {
  const pack = packOrDefault(rulePack);
  const wanted = new Set(ids);
  return pack.steps
    .filter((s) => wanted.has(s.id))
    .map((s) => ({
      id: s.id,
      kind: s.kind,
      label: s.label,
      ...(s.detail ? { detail: s.detail } : {}),
      required: s.required,
      doneAt: null,
      doneBy: null,
      note: null,
    }));
}

/** Adds steps the incident does not have yet, keeping the pack's order. */
export function mergeSteps(
  rulePack: string,
  current: IncidentStep[],
  ids: string[],
): IncidentStep[] {
  const have = new Map(current.map((s) => [s.id, s]));
  const pack = packOrDefault(rulePack);
  const all = new Set([...current.map((s) => s.id), ...ids]);
  const fresh = new Map(stepsFromPack(rulePack, ids).map((s) => [s.id, s]));
  const ordered: IncidentStep[] = [];
  for (const s of pack.steps) {
    if (!all.has(s.id)) continue;
    const step = have.get(s.id) ?? fresh.get(s.id);
    if (step) ordered.push(step);
  }
  // Keep any step the pack no longer lists (pack revisions) at the end.
  for (const s of current) if (!ordered.includes(s)) ordered.push(s);
  return ordered;
}

/** Ticks or unticks the automatic retest step from the incident's checks. */
export function syncRetestStep(store: Store, incidentId: string, userId: string | null): void {
  const incident = store.getIncident(incidentId);
  if (!incident || incident.status !== 'open') return;
  const reopen = reopenStatus(incident);
  const pack = packOrDefault(incident.rulePack);
  const automatic = new Set(pack.steps.filter((s) => s.automatic).map((s) => s.id));
  const checks = liveChecks(incident);
  const last = checks[checks.length - 1];
  let changed = false;
  const steps = incident.steps.map((s) => {
    if (!automatic.has(s.id)) return s;
    if (reopen.met && !s.doneAt) {
      changed = true;
      return {
        ...s,
        doneAt: last?.takenAt ?? new Date().toISOString(),
        doneBy: userId,
        note: null,
      };
    }
    if (!reopen.met && s.doneAt) {
      changed = true;
      return { ...s, doneAt: null, doneBy: null };
    }
    return s;
  });
  if (changed) store.updateIncident(incidentId, { steps });
}

export function setStep(
  store: Store,
  incidentId: string,
  stepId: string,
  done: boolean,
  note: string | null,
  user: User,
  now: Date,
): IncidentView {
  return store.db.tx(() => {
    const incident = store.getIncident(incidentId);
    if (!incident) throw notFound('Response');
    if (incident.status !== 'open')
      throw new HttpError(409, 'closed', 'This response is already closed');
    const pack = packOrDefault(incident.rulePack);
    if (pack.steps.find((s) => s.id === stepId)?.automatic) {
      throw new HttpError(
        409,
        'automatic_step',
        'This step is completed by recording passing retests',
      );
    }
    const step = incident.steps.find((s) => s.id === stepId);
    if (!step) throw notFound('Step');
    const steps = incident.steps.map((s) =>
      s.id === stepId
        ? {
            ...s,
            doneAt: done ? now.toISOString() : null,
            doneBy: done ? user.id : null,
            note: note ?? s.note,
          }
        : s,
    );
    store.updateIncident(incidentId, { steps });
    store.audit(user.id, done ? 'step.done' : 'step.undone', 'incident', incidentId, {
      stepId,
      note,
    });
    return viewIncident(store.getIncident(incidentId)!);
  });
}

export function closeIncident(
  store: Store,
  incidentId: string,
  input: { resolution: string; force?: boolean },
  user: User,
  now: Date,
): IncidentView {
  return store.db.tx(() => {
    const incident = store.getIncident(incidentId);
    if (!incident) throw notFound('Response');
    if (incident.status !== 'open')
      throw new HttpError(409, 'closed', 'This response is already closed');
    const view = viewIncident(incident);
    if (!input.force && view.outstanding.length > 0) {
      const labels = incident.steps
        .filter((s) => view.outstanding.includes(s.id))
        .map((s) => s.label);
      throw new HttpError(
        409,
        'steps_outstanding',
        `Finish these steps first: ${labels.join('; ')}`,
        {
          outstanding: view.outstanding,
        },
      );
    }
    if (input.force && user.role !== 'admin') {
      throw new HttpError(
        403,
        'forbidden',
        'Only an admin can close a response with steps outstanding',
      );
    }
    store.updateIncident(incidentId, {
      status: 'closed',
      closedAt: now.toISOString(),
      closedBy: user.id,
      resolution: input.resolution,
    });
    store.audit(
      user.id,
      input.force ? 'incident.force_close' : 'incident.close',
      'incident',
      incidentId,
      {
        resolution: input.resolution,
        outstanding: view.outstanding,
      },
    );
    return viewIncident(store.getIncident(incidentId)!);
  });
}

export function worse(a: Level, b: Level): Level {
  const order: Record<Level, number> = { green: 0, amber: 1, red: 2 };
  return order[a] >= order[b] ? a : b;
}
