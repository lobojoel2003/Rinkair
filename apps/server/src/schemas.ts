import { isValidTimeZone } from '@rinkair/core';
import { PACKS } from '@rinkair/rules';
import { z } from 'zod';

const packIds = PACKS.map((p) => p.id) as [string, ...string[]];

export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:MM');
export const date = z.iso.date();
export const instant = z.iso.datetime({ offset: true });
export const timezone = z.string().refine(isValidTimeZone, 'Unknown time zone');
export const fuel = z.enum(['propane', 'gasoline', 'natural-gas', 'diesel', 'electric', 'none']);
export const machine = z.enum(['resurfacer', 'edger']);
export const rulePack = z.enum(packIds);
const text = (max: number) => z.string().trim().max(max);
const name = z.string().trim().min(1).max(120);
export const password = z.string().min(10, 'Use at least 10 characters').max(200);

export const loginBody = z.object({
  email: z.string().trim().min(3).max(200),
  password: z.string().min(1).max(200),
});

export const rinkBody = z.object({
  name,
  facility: text(160).nullish(),
  rulePack,
  timezone,
  strategy: z.enum(['minimum', 'daily', 'every']).default('minimum'),
  locations: z.array(text(60).min(1)).min(1).max(12).optional(),
  resurfacerFuel: fuel.default('propane'),
  edgerFuel: fuel.default('propane'),
  publicEnabled: z.boolean().default(true),
  publicShowValues: z.boolean().default(true),
});

export const rinkPatch = rinkBody.partial().extend({
  publicSlug: z
    .string()
    .regex(/^[a-z0-9](?:[a-z0-9-]{1,58})[a-z0-9]$/, 'Use 3–60 lowercase letters, digits and dashes')
    .optional(),
});

export const setupBody = z.object({
  admin: z.object({ name, email: z.email().max(200), password }),
  rink: rinkBody,
});

export const userBody = z.object({
  name,
  email: z.email().max(200),
  role: z.enum(['admin', 'staff']),
  password,
});

export const userPatch = z.object({
  name: name.optional(),
  role: z.enum(['admin', 'staff']).optional(),
  disabled: z.boolean().optional(),
  password: password.optional(),
});

export const passwordBody = z.object({ current: z.string().min(1).max(200), next: password });

export const ruleBody = z.object({
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  time,
  label: text(80).nullish(),
  machine: machine.default('resurfacer'),
  alwaysCheck: z.boolean().default(false),
  startsOn: date.nullish(),
  endsOn: date.nullish(),
});

export const rulePatch = z.object({
  weekday: z.number().int().min(0).max(6).optional(),
  time: time.optional(),
  label: text(80).nullish(),
  machine: machine.optional(),
  alwaysCheck: z.boolean().optional(),
  startsOn: date.nullish(),
  endsOn: date.nullish(),
});

export const eventBody = z.union([
  z.object({
    kind: z.enum(['extra', 'skip']),
    at: instant,
    label: text(80).nullish(),
    machine: machine.optional(),
  }),
  z.object({
    kind: z.enum(['extra', 'skip']),
    date,
    time,
    label: text(80).nullish(),
    machine: machine.optional(),
  }),
]);

export const importBody = z.object({
  ics: z.string().min(1).max(2_000_000),
  anchor: z.enum(['start', 'end']).default('end'),
  offsetMinutes: z.number().int().min(-180).max(180).default(0),
  days: z.number().int().min(1).max(365).default(90),
  replace: z.boolean().default(true),
  machine: machine.default('resurfacer'),
  dryRun: z.boolean().default(false),
});

const ppm = (max: number) => z.number().min(0).max(max).nullable();

export const checkBody = z.object({
  clientId: z.string().trim().min(8).max(80),
  takenAt: instant.optional(),
  resurfacingAt: instant.nullish(),
  instrumentId: z.string().max(80).nullish(),
  source: z.enum(['manual', 'bluetooth']).default('manual'),
  testerName: text(120).optional(),
  notes: text(2000).nullish(),
  readings: z
    .array(
      z
        .object({ location: text(60).min(1), coPpm: ppm(5000), no2Ppm: ppm(100) })
        .refine((r) => r.coPpm !== null || r.no2Ppm !== null, 'Enter CO, NO₂ or both'),
    )
    .min(1)
    .max(12),
});

export const voidBody = z.object({ reason: text(500).min(3) });
export const stepBody = z.object({ done: z.boolean(), note: text(500).nullish() });
export const closeBody = z.object({
  resolution: text(2000).min(3),
  force: z.boolean().default(false),
});
export const incidentPatch = z.object({ notes: text(5000).nullable() });

export const instrumentBody = z.object({
  name,
  model: text(120).nullish(),
  serial: text(120).nullish(),
  gases: z
    .array(z.enum(['co', 'no2']))
    .min(1)
    .max(2)
    .default(['co', 'no2']),
  lastCalibratedOn: date.nullish(),
  calibrationIntervalDays: z.number().int().min(1).max(3650).nullish(),
  notes: text(2000).nullish(),
  archived: z.boolean().default(false),
});

export const pushBody = z.object({
  endpoint: z.url().max(2000),
  keys: z.object({ p256dh: z.string().min(10).max(400), auth: z.string().min(4).max(200) }),
});

export const rangeQuery = z.object({ from: date, to: date });
