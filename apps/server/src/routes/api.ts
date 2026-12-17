import { randomBytes, randomUUID } from 'node:crypto';
import { getConnInfo } from '@hono/node-server/conninfo';
import {
  addDays,
  daysBetween,
  localDate,
  localDateTimeToUtc,
  parseIcs,
  startOfWeek,
  toCsv,
} from '@rinkair/core';
import { PACKS, packOrDefault } from '@rinkair/rules';
import { Hono } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import {
  RateLimiter,
  SESSION_COOKIE,
  dummyPasswordHash,
  hashPassword,
  hashToken,
  newToken,
  verifyPassword,
} from '../auth';
import {
  type AppEnv,
  type Ctx,
  type Deps,
  baseUrl,
  body,
  isSecure,
  needAdmin,
  needUser,
} from '../context';
import { HttpError, notFound, parse } from '../errors';
import * as S from '../schemas';
import { recordCheck, voidCheck } from '../services/checks';
import { closeIncident, setStep, viewIncident } from '../services/incidents';
import { complianceFor, planFor } from '../services/plan';
import type { Rink, User } from '../types';
import { VERSION } from '../version';

const loginLimiter = new RateLimiter(10, 15 * 60_000);
const ipLimiter = new RateLimiter(60, 15 * 60_000);

export function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'rink'}-${randomBytes(3).toString('hex').slice(0, 4)}`;
}

function clientIp(c: Ctx, trustProxy: boolean): string {
  if (trustProxy) {
    const fwd = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
    if (fwd) return fwd;
  }
  try {
    return getConnInfo(c).remote.address ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

export function rinkDto(rink: Rink, base: string) {
  const pack = packOrDefault(rink.rulePack);
  return {
    ...rink,
    publicUrl: `${base}/p/${rink.publicSlug}`,
    feedUrl: `${base}/feeds/${rink.feedToken}.ics`,
    pack: {
      id: pack.id,
      name: pack.name,
      citation: pack.citation,
      kind: pack.kind,
      revision: pack.revision,
    },
    electricOnly:
      ['electric', 'none'].includes(rink.resurfacerFuel) &&
      ['electric', 'none'].includes(rink.edgerFuel),
  };
}

export function apiRoutes(deps: Deps): Hono<AppEnv> {
  const { store, config, push } = deps;
  const api = new Hono<AppEnv>();
  const today = (rink: Rink) => localDate(deps.now(), rink.timezone);
  const getRink = (id: string) => {
    const rink = store.getRink(id);
    if (!rink) throw notFound('Rink');
    return rink;
  };

  async function startSession(c: Ctx, user: User) {
    const token = newToken();
    const expires = new Date(deps.now().getTime() + config.sessionDays * 86400_000);
    store.createSession(
      hashToken(token),
      user.id,
      expires.toISOString(),
      c.req.header('user-agent')?.slice(0, 300) ?? null,
    );
    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: isSecure(c, config),
      path: '/',
      expires,
    });
  }

  /* ---------------------------------------------------------------- meta */
  api.get('/health', (c) => c.json({ status: 'ok', ...VERSION }));

  api.get('/meta', (c) =>
    c.json({
      ...VERSION,
      needsSetup: store.countUsers() === 0,
      demo: config.demo,
      packs: PACKS,
      pushPublicKey: push.publicKey,
    }),
  );

  /* --------------------------------------------------------------- setup */
  api.post('/setup', async (c) => {
    const input = parse(S.setupBody, await body(c));
    const passwordHash = await hashPassword(input.admin.password);
    const result = store.db.tx(() => {
      if (store.countUsers() > 0)
        throw new HttpError(409, 'already_set_up', 'Rinkair is already set up');
      const user = store.createUser({ ...input.admin, role: 'admin', passwordHash });
      const pack = packOrDefault(input.rink.rulePack);
      const rink = store.createRink({
        ...input.rink,
        facility: input.rink.facility ?? null,
        locations: input.rink.locations ?? pack.schedule.locations.suggested,
        publicSlug: slugify(input.rink.name),
        feedToken: newToken(18),
      });
      store.audit(user.id, 'setup', 'rink', rink.id);
      return { user, rink };
    });
    await startSession(c, result.user);
    return c.json({ user: result.user, rink: rinkDto(result.rink, baseUrl(c, config)) }, 201);
  });

  /* ---------------------------------------------------------------- auth */
  api.post('/auth/login', async (c) => {
    const input = parse(S.loginBody, await body(c));
    const ip = clientIp(c, config.trustProxy);
    const key = `${ip}|${input.email.toLowerCase()}`;
    if (!ipLimiter.check(ip) || !loginLimiter.check(key)) {
      throw new HttpError(
        429,
        'too_many_attempts',
        'Too many sign-in attempts. Try again in 15 minutes.',
      );
    }
    const user = store.getUserWithHash(input.email);
    const ok = await verifyPassword(
      input.password,
      user?.passwordHash ?? (await dummyPasswordHash()),
    );
    if (!user || !ok || user.disabled) {
      throw new HttpError(401, 'invalid_credentials', 'Email or password is incorrect');
    }
    loginLimiter.reset(key);
    const { passwordHash: _hash, ...safe } = user;
    await startSession(c, safe);
    store.audit(user.id, 'login', 'user', user.id);
    return c.json({ user: safe });
  });

  api.post('/auth/logout', (c) => {
    const hash = c.get('sessionHash');
    if (hash) store.deleteSession(hash);
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  api.get('/auth/me', (c) => {
    const user = needUser(c);
    return c.json({ user, pushSubscriptions: store.countPushSubscriptions(user.id) });
  });

  api.post('/auth/password', async (c) => {
    const user = needUser(c);
    const input = parse(S.passwordBody, await body(c));
    const hash = store.getPasswordHash(user.id);
    if (!hash || !(await verifyPassword(input.current, hash))) {
      throw new HttpError(400, 'invalid_password', 'Current password is incorrect');
    }
    store.updateUser(user.id, { passwordHash: await hashPassword(input.next) });
    store.deleteUserSessions(user.id, c.get('sessionHash') ?? undefined);
    store.audit(user.id, 'password.change', 'user', user.id);
    return c.json({ ok: true });
  });

  /* --------------------------------------------------------------- users */
  api.get('/users', (c) => {
    needAdmin(c);
    return c.json({ users: store.listUsers() });
  });

  api.post('/users', async (c) => {
    const admin = needAdmin(c);
    const input = parse(S.userBody, await body(c));
    if (store.getUserWithHash(input.email))
      throw new HttpError(409, 'email_taken', 'That email is already in use');
    const user = store.createUser({ ...input, passwordHash: await hashPassword(input.password) });
    store.audit(admin.id, 'user.create', 'user', user.id, { role: user.role });
    return c.json({ user }, 201);
  });

  api.patch('/users/:id', async (c) => {
    const admin = needAdmin(c);
    const input = parse(S.userPatch, await body(c));
    const target = store.getUser(c.req.param('id'));
    if (!target) throw notFound('User');
    const losesAdmin =
      target.role === 'admin' &&
      !target.disabled &&
      (input.role === 'staff' || input.disabled === true);
    if (losesAdmin && store.countActiveAdmins() <= 1) {
      throw new HttpError(409, 'last_admin', 'Keep at least one active admin');
    }
    const user = store.updateUser(target.id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.role !== undefined ? { role: input.role } : {}),
      ...(input.disabled !== undefined ? { disabled: input.disabled } : {}),
      ...(input.password !== undefined ? { passwordHash: await hashPassword(input.password) } : {}),
    });
    if (input.disabled || input.password) store.deleteUserSessions(target.id);
    store.audit(admin.id, 'user.update', 'user', target.id, {
      ...input,
      password: input.password ? '***' : undefined,
    });
    return c.json({ user });
  });

  api.delete('/users/:id', (c) => {
    const admin = needAdmin(c);
    const target = store.getUser(c.req.param('id'));
    if (!target) throw notFound('User');
    if (target.id === admin.id)
      throw new HttpError(409, 'self_delete', 'You cannot delete your own account');
    if (target.role === 'admin' && !target.disabled && store.countActiveAdmins() <= 1) {
      throw new HttpError(409, 'last_admin', 'Keep at least one active admin');
    }
    store.deleteUser(target.id);
    store.audit(admin.id, 'user.delete', 'user', target.id);
    return c.json({ ok: true });
  });

  /* --------------------------------------------------------------- rinks */
  api.get('/rinks', (c) => {
    needUser(c);
    const base = baseUrl(c, config);
    return c.json({ rinks: store.listRinks().map((r) => rinkDto(r, base)) });
  });

  api.post('/rinks', async (c) => {
    const admin = needAdmin(c);
    const input = parse(S.rinkBody, await body(c));
    const pack = packOrDefault(input.rulePack);
    const rink = store.createRink({
      ...input,
      facility: input.facility ?? null,
      locations: input.locations ?? pack.schedule.locations.suggested,
      publicSlug: slugify(input.name),
      feedToken: newToken(18),
    });
    store.audit(admin.id, 'rink.create', 'rink', rink.id);
    return c.json({ rink: rinkDto(rink, baseUrl(c, config)) }, 201);
  });

  api.get('/rinks/:id', (c) => {
    needUser(c);
    return c.json({ rink: rinkDto(getRink(c.req.param('id')), baseUrl(c, config)) });
  });

  api.patch('/rinks/:id', async (c) => {
    const admin = needAdmin(c);
    const rink = getRink(c.req.param('id'));
    const input = parse(S.rinkPatch, await body(c));
    if (
      input.publicSlug &&
      input.publicSlug !== rink.publicSlug &&
      store.getRinkBySlug(input.publicSlug)
    ) {
      throw new HttpError(409, 'slug_taken', 'That public address is already used by another rink');
    }
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    const updated = store.updateRink(rink.id, patch as Partial<Rink>)!;
    store.audit(admin.id, 'rink.update', 'rink', rink.id, patch);
    return c.json({ rink: rinkDto(updated, baseUrl(c, config)) });
  });

  api.post('/rinks/:id/feed-token', (c) => {
    const admin = needAdmin(c);
    const rink = getRink(c.req.param('id'));
    const updated = store.updateRink(rink.id, { feedToken: newToken(18) })!;
    store.audit(admin.id, 'rink.feed_token', 'rink', rink.id);
    return c.json({ rink: rinkDto(updated, baseUrl(c, config)) });
  });

  api.delete('/rinks/:id', (c) => {
    const admin = needAdmin(c);
    const rink = getRink(c.req.param('id'));
    if (store.listRinks().length <= 1)
      throw new HttpError(409, 'last_rink', 'Keep at least one rink');
    store.deleteRink(rink.id);
    store.audit(admin.id, 'rink.delete', 'rink', rink.id, { name: rink.name });
    return c.json({ ok: true });
  });

  /* ----------------------------------------------------------- dashboard */
  api.get('/rinks/:id/dashboard', (c) => {
    needUser(c);
    const rink = getRink(c.req.param('id'));
    const now = deps.now();
    const day = today(rink);
    const pack = packOrDefault(rink.rulePack);
    const { occurrences, planned } = planFor(store, rink, addDays(day, -1), addDays(day, 14), now);
    const next =
      planned.find((p) => p.status === 'due') ??
      planned.find((p) => p.status === 'upcoming') ??
      null;
    const open = store.openIncident(rink.id);
    const [week, lastWeek] = complianceFor(store, rink, 2, now);
    const instruments = store.listInstruments(day);
    const rules = store.listRules(rink.id);
    const hints: string[] = [];
    if (rules.length === 0 && store.listEvents(rink.id).length === 0) hints.push('schedule');
    if (instruments.length === 0) hints.push('instrument');
    return c.json({
      rink: rinkDto(rink, baseUrl(c, config)),
      now: now.toISOString(),
      today: day,
      latestCheck: store.latestCheck(rink.id),
      openIncident: open ? viewIncident(open) : null,
      next,
      todayPlan: planned.filter((p) => p.localDate === day),
      todayResurfacings: occurrences.filter((o) => o.localDate === day),
      upcoming: planned.filter((p) => p.status === 'upcoming' || p.status === 'due').slice(0, 8),
      week,
      lastWeek,
      instruments: instruments.filter(
        (i) => i.calibrationStatus === 'overdue' || i.calibrationStatus === 'due-soon',
      ),
      hints,
      timingNotes: pack.schedule.timingNotes,
    });
  });

  api.get('/rinks/:id/plan', (c) => {
    needUser(c);
    const rink = getRink(c.req.param('id'));
    const q = parse(S.rangeQuery, c.req.query());
    if (q.to < q.from || daysBetween(q.from, q.to) > 62) {
      throw new HttpError(400, 'invalid_range', 'Choose a range of up to 62 days');
    }
    return c.json(planFor(store, rink, q.from, q.to, deps.now()));
  });

  api.get('/rinks/:id/compliance', (c) => {
    needUser(c);
    const rink = getRink(c.req.param('id'));
    const weeks = Math.min(Math.max(Number(c.req.query('weeks') ?? 8) || 8, 1), 53);
    return c.json({ weeks: complianceFor(store, rink, weeks, deps.now()) });
  });

  /* ------------------------------------------------------------ schedule */
  api.get('/rinks/:id/schedule', (c) => {
    needUser(c);
    const rink = getRink(c.req.param('id'));
    const since = new Date(deps.now().getTime() - 30 * 86400_000).toISOString();
    return c.json({
      rules: store.listRules(rink.id),
      events: store.listEvents(rink.id).filter((e) => e.at >= since),
    });
  });

  api.post('/rinks/:id/schedule/rules', async (c) => {
    const user = needUser(c);
    const rink = getRink(c.req.param('id'));
    const input = parse(S.ruleBody, await body(c));
    if (input.startsOn && input.endsOn && input.endsOn < input.startsOn) {
      throw new HttpError(400, 'invalid_range', 'The end date is before the start date');
    }
    const existing = store.listRules(rink.id);
    const created = store.db.tx(() =>
      [...new Set(input.weekdays)]
        .filter(
          (wd) =>
            !existing.some(
              (r) => r.weekday === wd && r.time === input.time && r.machine === input.machine,
            ),
        )
        .map((weekday) =>
          store.createRule({
            rinkId: rink.id,
            weekday,
            time: input.time,
            label: input.label ?? null,
            machine: input.machine,
            alwaysCheck: input.alwaysCheck,
            startsOn: input.startsOn ?? null,
            endsOn: input.endsOn ?? null,
          }),
        ),
    );
    store.audit(user.id, 'schedule.rule.create', 'rink', rink.id, { count: created.length });
    return c.json({ rules: created }, 201);
  });

  api.patch('/schedule/rules/:ruleId', async (c) => {
    const user = needUser(c);
    const rule = store.getRule(c.req.param('ruleId'));
    if (!rule) throw notFound('Resurfacing time');
    const input = parse(S.rulePatch, await body(c));
    const patch = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    const updated = store.updateRule(rule.id, patch);
    store.audit(user.id, 'schedule.rule.update', 'rink', rule.rinkId, patch);
    return c.json({ rule: updated });
  });

  api.delete('/schedule/rules/:ruleId', (c) => {
    const user = needUser(c);
    const rule = store.getRule(c.req.param('ruleId'));
    if (!rule) throw notFound('Resurfacing time');
    store.deleteRule(rule.id);
    store.audit(user.id, 'schedule.rule.delete', 'rink', rule.rinkId, {
      weekday: rule.weekday,
      time: rule.time,
    });
    return c.json({ ok: true });
  });

  api.post('/rinks/:id/schedule/events', async (c) => {
    const user = needUser(c);
    const rink = getRink(c.req.param('id'));
    const input = parse(S.eventBody, await body(c));
    const at =
      'at' in input
        ? new Date(input.at).toISOString()
        : localDateTimeToUtc(input.date, input.time, rink.timezone).toISOString();
    const event = store.createEvent({
      rinkId: rink.id,
      kind: input.kind,
      at,
      label: input.label ?? null,
      machine: input.machine ?? 'resurfacer',
      source: 'manual',
      importId: null,
    });
    store.audit(user.id, `schedule.${input.kind}`, 'rink', rink.id, { at });
    return c.json({ event }, 201);
  });

  api.delete('/schedule/events/:eventId', (c) => {
    const user = needUser(c);
    const event = store.getEvent(c.req.param('eventId'));
    if (!event) throw notFound('Schedule change');
    store.deleteEvent(event.id);
    store.audit(user.id, 'schedule.event.delete', 'rink', event.rinkId, {
      at: event.at,
      kind: event.kind,
    });
    return c.json({ ok: true });
  });

  api.post('/rinks/:id/schedule/import', async (c) => {
    const user = needUser(c);
    const rink = getRink(c.req.param('id'));
    const input = parse(S.importBody, await body(c));
    const now = deps.now();
    const from = today(rink);
    const to = addDays(from, input.days);
    const sessions = parseIcs(input.ics, { timeZone: rink.timezone, from, to });
    const times = new Map<string, string>();
    for (const s of sessions) {
      const anchor = input.anchor === 'start' ? s.start : (s.end ?? s.start);
      const at = new Date(anchor.getTime() + input.offsetMinutes * 60_000);
      if (at.getTime() < now.getTime()) continue;
      const iso = at.toISOString();
      if (!times.has(iso)) times.set(iso, s.summary);
    }
    const resurfacings = [...times.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
    if (input.dryRun) {
      return c.json({
        sessions: sessions.length,
        resurfacings: resurfacings.map(([at, label]) => ({ at, label })),
      });
    }
    const importId = randomUUID();
    const result = store.db.tx(() => {
      const removed = input.replace ? store.deleteImportedEvents(rink.id, now.toISOString()) : 0;
      for (const [at, label] of resurfacings) {
        store.createEvent({
          rinkId: rink.id,
          kind: 'extra',
          at,
          label: label ? label.slice(0, 80) : 'Imported',
          machine: input.machine,
          source: 'ics',
          importId,
        });
      }
      return { removed, imported: resurfacings.length };
    });
    store.audit(user.id, 'schedule.import', 'rink', rink.id, {
      ...result,
      sessions: sessions.length,
    });
    return c.json({ sessions: sessions.length, ...result, importId });
  });

  /* -------------------------------------------------------------- checks */
  api.get('/rinks/:id/checks', (c) => {
    needUser(c);
    const rink = getRink(c.req.param('id'));
    const q = c.req.query();
    const range = q.from && q.to ? parse(S.rangeQuery, q) : null;
    const checks = store.listChecks(rink.id, {
      ...(range
        ? {
            fromIso: localDateTimeToUtc(range.from, '00:00', rink.timezone).toISOString(),
            toIso: localDateTimeToUtc(addDays(range.to, 1), '00:00', rink.timezone).toISOString(),
          }
        : {}),
      limit: Number(q.limit ?? 200) || 200,
      includeVoided: q.voided === '1',
    });
    return c.json({ checks });
  });

  api.post('/rinks/:id/checks', async (c) => {
    const user = needUser(c);
    const rink = getRink(c.req.param('id'));
    const input = parse(S.checkBody, await body(c));
    const result = recordCheck(store, rink, user, input, deps.now());
    if (result.created && result.check.level !== 'green') {
      const red = result.check.level === 'red';
      void push
        .broadcast({
          title: `${red ? 'RED: clear the ice' : 'AMBER: corrective action'} · ${rink.name}`,
          body: `${result.check.coMax !== null ? `CO ${result.check.coMax} ppm` : ''}${result.check.no2Max !== null ? ` NO₂ ${result.check.no2Max} ppm` : ''}. Open the response checklist.`,
          url: `/rinks/${rink.id}/incidents/${result.incident?.id ?? ''}`,
          tag: `level-${rink.id}`,
          urgent: true,
        })
        .catch(() => undefined);
    }
    return c.json(result, result.created ? 201 : 200);
  });

  api.get('/checks/:checkId', (c) => {
    needUser(c);
    const check = store.getCheck(c.req.param('checkId'));
    if (!check) throw notFound('Check');
    return c.json({ check });
  });

  api.post('/checks/:checkId/void', async (c) => {
    const admin = needAdmin(c);
    const input = parse(S.voidBody, await body(c));
    return c.json({
      check: voidCheck(store, c.req.param('checkId'), input.reason, admin, deps.now()),
    });
  });

  api.get('/rinks/:id/export.csv', (c) => {
    needUser(c);
    const rink = getRink(c.req.param('id'));
    const q = parse(S.rangeQuery.partial(), c.req.query());
    const to = q.to ?? today(rink);
    const from = q.from ?? addDays(to, -365);
    const checks = store
      .listChecks(rink.id, {
        fromIso: localDateTimeToUtc(from, '00:00', rink.timezone).toISOString(),
        toIso: localDateTimeToUtc(addDays(to, 1), '00:00', rink.timezone).toISOString(),
        limit: 5000,
        includeVoided: true,
      })
      .reverse();
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: rink.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const local = (iso: string | null) => (iso ? fmt.format(new Date(iso)).replace(',', '') : '');
    const rows = checks.flatMap((ch) =>
      ch.readings.map((r) => [
        ch.id,
        local(ch.takenAt),
        local(ch.resurfacingAt),
        ch.minutesAfter,
        ch.onTime,
        r.location,
        r.coPpm,
        r.no2Ppm,
        r.level,
        ch.level,
        ch.instrumentName,
        ch.testerName,
        ch.source,
        `${ch.rulePack} r${ch.rulePackRevision}`,
        ch.isRetest,
        ch.notes,
        ch.voidedAt ? `voided: ${ch.voidReason ?? ''}` : '',
      ]),
    );
    const csv = toCsv(
      [
        'check_id',
        `taken_at (${rink.timezone})`,
        'resurfacing_at',
        'minutes_after_resurfacing',
        'on_schedule',
        'location',
        'co_ppm',
        'no2_ppm',
        'reading_level',
        'check_level',
        'instrument',
        'tester',
        'source',
        'rule_pack',
        'retest',
        'notes',
        'status',
      ],
      rows,
      { bom: true },
    );
    const filename = `rinkair-${rink.publicSlug}-${from}-to-${to}.csv`;
    return c.body(csv, 200, {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'no-store',
    });
  });

  /* ----------------------------------------------------------- incidents */
  api.get('/rinks/:id/incidents', (c) => {
    needUser(c);
    const rink = getRink(c.req.param('id'));
    return c.json({ incidents: store.listIncidents(rink.id).map(viewIncident) });
  });

  api.get('/incidents/:incidentId', (c) => {
    needUser(c);
    const incident = store.getIncident(c.req.param('incidentId'));
    if (!incident) throw notFound('Response');
    return c.json({ incident: viewIncident(incident) });
  });

  api.post('/incidents/:incidentId/steps/:stepId', async (c) => {
    const user = needUser(c);
    const input = parse(S.stepBody, await body(c));
    return c.json({
      incident: setStep(
        store,
        c.req.param('incidentId'),
        c.req.param('stepId'),
        input.done,
        input.note ?? null,
        user,
        deps.now(),
      ),
    });
  });

  api.patch('/incidents/:incidentId', async (c) => {
    const user = needUser(c);
    const input = parse(S.incidentPatch, await body(c));
    const incident = store.getIncident(c.req.param('incidentId'));
    if (!incident) throw notFound('Response');
    store.updateIncident(incident.id, { notes: input.notes });
    store.audit(user.id, 'incident.notes', 'incident', incident.id);
    return c.json({ incident: viewIncident(store.getIncident(incident.id)!) });
  });

  api.post('/incidents/:incidentId/close', async (c) => {
    const user = needUser(c);
    const input = parse(S.closeBody, await body(c));
    return c.json({
      incident: closeIncident(store, c.req.param('incidentId'), input, user, deps.now()),
    });
  });

  /* --------------------------------------------------------- instruments */
  api.get('/instruments', (c) => {
    needUser(c);
    const day = localDate(deps.now(), store.listRinks()[0]?.timezone ?? 'UTC');
    return c.json({ instruments: store.listInstruments(day, c.req.query('archived') === '1') });
  });

  const saveInstrument = async (c: Ctx, id: string | null) => {
    const user = needUser(c);
    const input = parse(S.instrumentBody, await body(c));
    if (id && !store.getInstrument(id, '1970-01-01')) throw notFound('Instrument');
    const day = localDate(deps.now(), store.listRinks()[0]?.timezone ?? 'UTC');
    const instrument = store.saveInstrument(
      id,
      {
        name: input.name,
        model: input.model ?? null,
        serial: input.serial ?? null,
        gases: input.gases,
        lastCalibratedOn: input.lastCalibratedOn ?? null,
        calibrationIntervalDays: input.calibrationIntervalDays ?? null,
        notes: input.notes ?? null,
        archived: input.archived,
      },
      day,
    );
    store.audit(
      user.id,
      id ? 'instrument.update' : 'instrument.create',
      'instrument',
      instrument.id,
    );
    return c.json({ instrument }, id ? 200 : 201);
  };
  api.post('/instruments', (c) => saveInstrument(c, null));
  api.put('/instruments/:instrumentId', (c) => saveInstrument(c, c.req.param('instrumentId')));

  /* ---------------------------------------------------------------- push */
  api.post('/push/subscriptions', async (c) => {
    const user = needUser(c);
    const input = parse(S.pushBody, await body(c));
    store.savePushSubscription(user.id, { endpoint: input.endpoint, ...input.keys });
    return c.json({ ok: true }, 201);
  });

  api.delete('/push/subscriptions', async (c) => {
    const user = needUser(c);
    const input = parse(z.object({ endpoint: z.string().max(2000) }), await body(c));
    store.deletePushSubscription(input.endpoint, user.id);
    return c.json({ ok: true });
  });

  api.post('/push/test', async (c) => {
    const user = needUser(c);
    const result = await push.broadcast({
      title: 'Rinkair notifications are on',
      body: `${user.name}, you will be reminded when an air check is due.`,
      url: '/',
      tag: 'test',
    });
    return c.json(result);
  });

  /* --------------------------------------------------------------- audit */
  api.get('/audit', (c) => {
    needAdmin(c);
    const rows = store.db.all<Record<string, unknown>>(
      `SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.at DESC LIMIT 200`,
    );
    return c.json({
      entries: rows.map((r) => ({
        id: r.id,
        at: r.at,
        user: r.user_name ?? null,
        action: r.action,
        entity: r.entity,
        entityId: r.entity_id,
        detail: r.detail ? JSON.parse(String(r.detail)) : null,
      })),
    });
  });

  // Week boundaries for the client (weekStartsOn differs by pack).
  api.get('/rinks/:id/week', (c) => {
    needUser(c);
    const rink = getRink(c.req.param('id'));
    const pack = packOrDefault(rink.rulePack);
    const start = startOfWeek(today(rink), pack.schedule.weekStartsOn);
    return c.json({ start, end: addDays(start, 6) });
  });

  return api;
}
