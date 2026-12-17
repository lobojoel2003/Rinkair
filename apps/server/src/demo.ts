import { randomBytes } from 'node:crypto';
import {
  MINUTE,
  addDays,
  buildPlan,
  expandResurfacings,
  localDate,
  localDateTimeToUtc,
} from '@rinkair/core';
import { packOrDefault } from '@rinkair/rules';
import { hashPassword } from './auth';
import type { Store } from './db/store';
import { recordCheck } from './services/checks';
import { closeIncident, setStep } from './services/incidents';
import { scheduleOf } from './services/plan';
import type { Rink, User } from './types';

/** Small deterministic PRNG so demo data (and screenshots) are reproducible. */
function prng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

function addWeekly(
  store: Store,
  rink: Rink,
  days: number[],
  times: string[],
  extra: { label?: string; machine?: 'resurfacer' | 'edger' } = {},
) {
  for (const weekday of days) {
    for (const time of times) {
      store.createRule({
        rinkId: rink.id,
        weekday,
        time,
        label: extra.label ?? null,
        machine: extra.machine ?? 'resurfacer',
        alwaysCheck: false,
        startsOn: null,
        endsOn: null,
      });
    }
  }
}

interface Scripted {
  /** Local date offset from today and local time of the resurfacing. */
  dayOffset: number;
  co: number[];
  no2: number[];
  retests: { after: number; co: number[]; no2: number[] }[];
  closeAfter: number;
  resolution: string;
}

/**
 * Seeds a demo installation: two rinks at one facility, a realistic weekly
 * schedule, two meters, and eight weeks of checks including one amber and one
 * red response that were worked through and closed.
 */
export async function seedDemo(store: Store, now: Date): Promise<{ rinkId: string; admin: User }> {
  const passwordHash = await hashPassword('rinkair-demo');
  const admin = store.createUser({
    email: 'demo@rinkair.app',
    name: 'Sam Ortega',
    role: 'admin',
    passwordHash,
  });
  const staff = store.createUser({
    email: 'jordan@rinkair.app',
    name: 'Jordan Lee',
    role: 'staff',
    passwordHash,
  });
  const tz = 'America/Chicago';
  const today = localDate(now, tz);

  const rink = store.createRink({
    name: 'Rink 1',
    facility: 'Lakeside Ice Arena',
    rulePack: 'mn',
    timezone: tz,
    strategy: 'minimum',
    locations: ['Center line, board height', 'Home bench', 'Resurfacer door'],
    resurfacerFuel: 'propane',
    edgerFuel: 'gasoline',
    publicSlug: 'lakeside-rink-1',
    publicEnabled: true,
    publicShowValues: true,
    feedToken: randomBytes(18).toString('base64url'),
  });
  const rink2 = store.createRink({
    name: 'Rink 2',
    facility: 'Lakeside Ice Arena',
    rulePack: 'mn',
    timezone: tz,
    strategy: 'minimum',
    locations: ['Center line, board height'],
    resurfacerFuel: 'propane',
    edgerFuel: 'electric',
    publicSlug: 'lakeside-rink-2',
    publicEnabled: true,
    publicShowValues: true,
    feedToken: randomBytes(18).toString('base64url'),
  });

  const weekdays = [1, 2, 3, 4, 5];
  addWeekly(store, rink, weekdays, ['06:15'], { label: 'Early skate' });
  addWeekly(store, rink, weekdays, ['16:00', '19:00']);
  addWeekly(store, rink, weekdays, ['17:30'], { label: 'Youth hockey' });
  addWeekly(store, rink, weekdays, ['20:30'], { label: 'Adult league' });
  addWeekly(store, rink, [6], ['07:00', '08:30', '10:00', '11:30', '13:00', '14:30', '16:00'], {
    label: 'Tournament day',
  });
  addWeekly(store, rink, [0], ['08:00', '09:30', '11:00', '12:30', '14:00']);
  addWeekly(store, rink, [3], ['21:45'], { machine: 'edger' });
  addWeekly(store, rink2, weekdays, ['17:00', '18:30']);
  addWeekly(store, rink2, [6], ['09:00', '10:30', '12:00']);
  addWeekly(store, rink2, [0], ['10:00']);

  // Holiday closure next Christmas Day, and a one-off extra resurfacing.
  const year = Number(today.slice(0, 4));
  const christmas = today <= `${year}-12-25` ? `${year}-12-25` : `${year + 1}-12-25`;
  for (const o of expandResurfacings({
    ...scheduleOf(store, rink),
    timeZone: tz,
    from: christmas,
    to: christmas,
  })) {
    store.createEvent({
      rinkId: rink.id,
      kind: 'skip',
      at: o.at,
      label: 'Closed: holiday',
      machine: o.machine,
      source: 'manual',
      importId: null,
    });
  }
  store.createEvent({
    rinkId: rink.id,
    kind: 'extra',
    at: localDateTimeToUtc(addDays(today, 2), '22:00', tz).toISOString(),
    label: 'Figure skating show',
    machine: 'resurfacer',
    source: 'manual',
    importId: null,
  });

  const meter = store.saveInstrument(
    null,
    {
      name: 'Dual-gas meter A',
      model: 'Handheld CO/NO₂ monitor',
      serial: 'DG2-20431',
      gases: ['co', 'no2'],
      lastCalibratedOn: addDays(today, -172),
      calibrationIntervalDays: 180,
      notes: 'Bump test before each use. Stored in the resurfacer room cabinet.',
      archived: false,
    },
    today,
  );
  store.saveInstrument(
    null,
    {
      name: 'Backup CO meter',
      model: 'Single-gas CO monitor',
      serial: 'CO-77812',
      gases: ['co'],
      lastCalibratedOn: addDays(today, -41),
      calibrationIntervalDays: 180,
      notes: null,
      archived: false,
    },
    today,
  );

  const pack = packOrDefault(rink.rulePack);
  const rand = prng(42);
  const testers = [admin, staff];
  const from = addDays(today, -56);
  let n = 0;
  const readingFor = (coBase: number, no2Base: number, locations: string[]) =>
    locations.map((location, i) => ({
      location,
      coPpm: round1(Math.max(1, coBase + (i === 2 ? 2.5 : i === 1 ? 1 : 0) + rand() * 3 - 1.5)),
      no2Ppm: round2(Math.max(0.01, no2Base + (i === 2 ? 0.03 : 0) + rand() * 0.04 - 0.02)),
    }));
  const record = (
    r: Rink,
    takenAt: Date,
    readings: { location: string; coPpm: number; no2Ppm: number }[],
    resurfacingAt: string | null,
    notes: string | null = null,
  ) => {
    const tester = testers[n++ % testers.length]!;
    return recordCheck(
      store,
      r,
      tester,
      {
        clientId: `demo-${r.id}-${takenAt.toISOString()}`,
        takenAt: takenAt.toISOString(),
        resurfacingAt,
        instrumentId: meter.id,
        source: n % 3 === 0 ? 'bluetooth' : 'manual',
        notes,
        readings,
      },
      takenAt,
    );
  };

  // Scripted responses: a red one six weeks ago and an amber one three weeks ago.
  const scripted: Scripted[] = [
    {
      dayOffset: -40,
      co: [96, 99, 104],
      no2: [0.9, 1.1, 1.3],
      retests: [
        { after: 6, co: [88, 91, 97], no2: [0.8, 0.9, 1.1] },
        { after: 26, co: [49, 52, 58], no2: [0.5, 0.6, 0.7] },
        { after: 46, co: [27, 29, 33], no2: [0.3, 0.3, 0.4] },
        { after: 66, co: [14, 15, 17], no2: [0.18, 0.2, 0.22] },
      ],
      closeAfter: 80,
      resolution:
        'Propane resurfacer taken out of service; catalytic converter replaced and the exhaust fan belt repaired. Fire department cleared the building. Report sent to MDH.',
    },
    {
      dayOffset: -19,
      co: [17, 21, 26],
      no2: [0.16, 0.19, 0.24],
      retests: [{ after: 20, co: [9, 11, 13], no2: [0.1, 0.11, 0.12] }],
      closeAfter: 35,
      resolution:
        'Resurfacer idle speed adjusted and the exhaust fans set to run 30 minutes after every resurfacing.',
    },
  ];

  // Work out when each scripted response happens (the busiest resurfacing that day) and when it closes.
  const { rules, events } = scheduleOf(store, rink);
  const occurrences = expandResurfacings({ rules, events, timeZone: tz, from, to: today });
  const scriptAt = scripted.map((s) => {
    const day = addDays(today, s.dayOffset);
    const list = occurrences.filter((o) => o.localDate === day && o.machine === 'resurfacer');
    const o = [...list].sort((a, b) => b.load - a.load || (a.at < b.at ? 1 : -1))[0]!;
    return { s, o, takenAt: new Date(Date.parse(o.at) + 21 * MINUTE) };
  });
  const followUps = scriptAt.map(({ s, takenAt }) => ({
    startAt: new Date(takenAt.getTime() + s.closeAfter * MINUTE).toISOString(),
    nextResurfacings: pack.response.followUp?.nextResurfacings ?? 0,
    dailyDays: pack.response.followUp?.dailyDays ?? 0,
  }));
  const { planned } = buildPlan({
    rules,
    events,
    timeZone: tz,
    schedule: pack.schedule,
    strategy: rink.strategy,
    from,
    to: today,
    followUps,
  });

  type Item = { at: Date; run: () => void };
  const items: Item[] = [];
  const skipWeek = addDays(today, -28);
  for (const p of planned) {
    const takenAt = new Date(Date.parse(p.dueAt) + Math.floor(rand() * 7) * MINUTE);
    if (takenAt.getTime() > now.getTime() - 5 * MINUTE) continue;
    if (scriptAt.some((x) => x.o.at === p.resurfacingAt)) continue;
    // One missed weekend check, so compliance history is realistic.
    if (
      p.reasonCode === 'weekend' &&
      p.localDate >= addDays(skipWeek, -3) &&
      p.localDate <= addDays(skipWeek, 3)
    )
      continue;
    const coBase = 6 + (p.machine === 'edger' ? 2 : 0) + rand() * 5;
    items.push({
      at: takenAt,
      run: () =>
        record(
          rink,
          takenAt,
          readingFor(coBase, 0.06 + rand() * 0.08, rink.locations),
          p.resurfacingAt,
        ),
    });
  }
  for (const { s, o, takenAt } of scriptAt) {
    items.push({
      at: takenAt,
      run: () => {
        const first = record(
          rink,
          takenAt,
          rink.locations.map((location, i) => ({ location, coPpm: s.co[i]!, no2Ppm: s.no2[i]! })),
          o.at,
          'Haze over the ice after back-to-back resurfacings.',
        );
        const incidentId = first.incident!.id;
        const tick = (stepId: string, minutes: number) => {
          const incident = store.getIncident(incidentId)!;
          if (incident.steps.some((st) => st.id === stepId))
            setStep(
              store,
              incidentId,
              stepId,
              true,
              null,
              admin,
              new Date(takenAt.getTime() + minutes * MINUTE),
            );
        };
        for (const r of s.retests) {
          record(
            rink,
            new Date(takenAt.getTime() + r.after * MINUTE),
            rink.locations.map((location, i) => ({ location, coPpm: r.co[i]!, no2Ppm: r.no2[i]! })),
            null,
          );
        }
        const automatic = new Set(pack.steps.filter((st) => st.automatic).map((st) => st.id));
        const steps = store.getIncident(incidentId)!.steps.filter((st) => !automatic.has(st.id));
        steps.forEach((st, i) => tick(st.id, 2 + i * 2));
        closeIncident(
          store,
          incidentId,
          { resolution: s.resolution },
          admin,
          new Date(takenAt.getTime() + s.closeAfter * MINUTE),
        );
      },
    });
  }
  items.sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const item of items) item.run();

  // A few quiet weeks on Rink 2.
  const plan2 = buildPlan({
    ...scheduleOf(store, rink2),
    timeZone: tz,
    schedule: pack.schedule,
    strategy: 'minimum',
    from: addDays(today, -21),
    to: today,
  });
  for (const p of plan2.planned) {
    const takenAt = new Date(Date.parse(p.dueAt) + Math.floor(rand() * 5) * MINUTE);
    if (takenAt.getTime() > now.getTime() - 5 * MINUTE) continue;
    record(rink2, takenAt, readingFor(5 + rand() * 3, 0.05, rink2.locations), p.resurfacingAt);
  }

  store.audit(admin.id, 'demo.seed', 'rink', rink.id);
  return { rinkId: rink.id, admin };
}
