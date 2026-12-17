import { randomUUID } from 'node:crypto';
import { addDays, type Machine, type PlanStrategy } from '@rinkair/core';
import type { Level } from '@rinkair/rules';
import type {
  Check,
  CheckWatch,
  Fuel,
  Incident,
  IncidentStep,
  Instrument,
  Reading,
  ResurfacingEventRow,
  ResurfacingRuleRow,
  Rink,
  Role,
  User,
} from '../types';
import type { Db } from './database';

type Row = Record<string, unknown>;

const s = (v: unknown) => (v === null || v === undefined ? null : String(v));
const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const b = (v: unknown) => Number(v) === 1;

export const nowIso = () => new Date().toISOString();

function toUser(r: Row): User {
  return {
    id: String(r.id),
    email: String(r.email),
    name: String(r.name),
    role: r.role as Role,
    disabled: b(r.disabled),
    createdAt: String(r.created_at),
  };
}

function toRink(r: Row): Rink {
  return {
    id: String(r.id),
    name: String(r.name),
    facility: s(r.facility),
    rulePack: String(r.rule_pack),
    timezone: String(r.timezone),
    strategy: r.strategy as PlanStrategy,
    locations: JSON.parse(String(r.locations)) as string[],
    resurfacerFuel: r.resurfacer_fuel as Fuel,
    edgerFuel: r.edger_fuel as Fuel,
    publicSlug: String(r.public_slug),
    publicEnabled: b(r.public_enabled),
    publicShowValues: b(r.public_show_values),
    feedToken: String(r.feed_token),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function toRule(r: Row): ResurfacingRuleRow {
  return {
    id: String(r.id),
    rinkId: String(r.rink_id),
    weekday: Number(r.weekday),
    time: String(r.time),
    label: s(r.label),
    machine: r.machine as Machine,
    alwaysCheck: b(r.always_check),
    startsOn: s(r.starts_on),
    endsOn: s(r.ends_on),
  };
}

function toEvent(r: Row): ResurfacingEventRow {
  return {
    id: String(r.id),
    rinkId: String(r.rink_id),
    kind: r.kind as 'extra' | 'skip',
    at: String(r.at),
    label: s(r.label),
    machine: r.machine as Machine,
    source: r.source as 'manual' | 'ics',
    importId: s(r.import_id),
  };
}

export function calibrationStatus(
  lastCalibratedOn: string | null,
  intervalDays: number | null,
  today: string,
): Pick<Instrument, 'calibrationDueOn' | 'calibrationStatus'> {
  if (!lastCalibratedOn || !intervalDays)
    return { calibrationDueOn: null, calibrationStatus: 'unknown' };
  const due = addDays(lastCalibratedOn, intervalDays);
  if (due < today) return { calibrationDueOn: due, calibrationStatus: 'overdue' };
  if (due <= addDays(today, 14)) return { calibrationDueOn: due, calibrationStatus: 'due-soon' };
  return { calibrationDueOn: due, calibrationStatus: 'ok' };
}

function toInstrument(r: Row, today: string): Instrument {
  const last = s(r.last_calibrated_on);
  const interval = n(r.calibration_interval_days);
  return {
    id: String(r.id),
    name: String(r.name),
    model: s(r.model),
    serial: s(r.serial),
    gases: JSON.parse(String(r.gases)) as ('co' | 'no2')[],
    lastCalibratedOn: last,
    calibrationIntervalDays: interval,
    ...calibrationStatus(last, interval, today),
    notes: s(r.notes),
    archived: b(r.archived),
  };
}

function toReading(r: Row): Reading {
  return {
    position: Number(r.position),
    location: String(r.location),
    coPpm: n(r.co_ppm),
    no2Ppm: n(r.no2_ppm),
    level: r.level as Level,
  };
}

function toCheck(r: Row, readings: Reading[]): Check {
  return {
    id: String(r.id),
    rinkId: String(r.rink_id),
    clientId: String(r.client_id),
    takenAt: String(r.taken_at),
    resurfacingAt: s(r.resurfacing_at),
    resurfacingMachine: (s(r.resurfacing_machine) as 'resurfacer' | 'edger' | null) ?? null,
    minutesAfter: n(r.minutes_after),
    onTime: b(r.on_time),
    instrumentId: s(r.instrument_id),
    instrumentName: s(r.instrument_name),
    testerId: s(r.tester_id),
    testerName: String(r.tester_name),
    source: r.source as 'manual' | 'bluetooth',
    rulePack: String(r.rule_pack),
    rulePackRevision: Number(r.rule_pack_revision),
    level: r.level as Level,
    coMax: n(r.co_max),
    coAvg: n(r.co_avg),
    no2Max: n(r.no2_max),
    no2Avg: n(r.no2_avg),
    incidentId: s(r.incident_id),
    isRetest: b(r.is_retest),
    watch: r.watch ? (JSON.parse(String(r.watch)) as CheckWatch[]) : [],
    notes: s(r.notes),
    voidedAt: s(r.voided_at),
    voidReason: s(r.void_reason),
    createdAt: String(r.created_at),
    readings,
  };
}

const CHECK_SELECT = `SELECT c.*, i.name AS instrument_name FROM checks c LEFT JOIN instruments i ON i.id = c.instrument_id`;

export interface NewCheck {
  rinkId: string;
  clientId: string;
  takenAt: string;
  resurfacingAt: string | null;
  resurfacingMachine: 'resurfacer' | 'edger' | null;
  minutesAfter: number | null;
  onTime: boolean;
  instrumentId: string | null;
  testerId: string | null;
  testerName: string;
  source: 'manual' | 'bluetooth';
  rulePack: string;
  rulePackRevision: number;
  level: Level;
  coMax: number | null;
  coAvg: number | null;
  no2Max: number | null;
  no2Avg: number | null;
  incidentId: string | null;
  isRetest: boolean;
  watch: CheckWatch[];
  notes: string | null;
  readings: Reading[];
}

/** All SQL lives here; services work with plain objects. */
export class Store {
  constructor(readonly db: Db) {}

  /* ------------------------------------------------------------ settings */
  getSetting(key: string): string | null {
    return (
      this.db.get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key)?.value ?? null
    );
  }

  setSetting(key: string, value: string): void {
    this.db.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key,
      value,
    );
  }

  audit(
    userId: string | null,
    action: string,
    entity: string,
    entityId: string | null,
    detail?: unknown,
  ): void {
    this.db.run(
      'INSERT INTO audit_log (id, at, user_id, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?, ?)',
      randomUUID(),
      nowIso(),
      userId,
      action,
      entity,
      entityId,
      detail === undefined ? null : JSON.stringify(detail),
    );
  }

  /* --------------------------------------------------------------- users */
  countUsers(): number {
    return this.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users')!.n;
  }

  listUsers(): User[] {
    return this.db.all<Row>('SELECT * FROM users ORDER BY name COLLATE NOCASE').map(toUser);
  }

  getUser(id: string): User | null {
    const r = this.db.get<Row>('SELECT * FROM users WHERE id = ?', id);
    return r ? toUser(r) : null;
  }

  getUserWithHash(email: string): (User & { passwordHash: string }) | null {
    const r = this.db.get<Row>('SELECT * FROM users WHERE email = ?', email.trim());
    return r ? { ...toUser(r), passwordHash: String(r.password_hash) } : null;
  }

  getPasswordHash(id: string): string | null {
    return (
      this.db.get<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', id)
        ?.password_hash ?? null
    );
  }

  createUser(input: { email: string; name: string; role: Role; passwordHash: string }): User {
    const id = randomUUID();
    const now = nowIso();
    this.db.run(
      'INSERT INTO users (id, email, name, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      input.email.trim(),
      input.name.trim(),
      input.passwordHash,
      input.role,
      now,
      now,
    );
    return this.getUser(id)!;
  }

  updateUser(
    id: string,
    patch: { name?: string; role?: Role; disabled?: boolean; passwordHash?: string },
  ): User | null {
    const cur = this.db.get<Row>('SELECT * FROM users WHERE id = ?', id);
    if (!cur) return null;
    this.db.run(
      'UPDATE users SET name = ?, role = ?, disabled = ?, password_hash = ?, updated_at = ? WHERE id = ?',
      patch.name ?? String(cur.name),
      patch.role ?? String(cur.role),
      patch.disabled ?? b(cur.disabled),
      patch.passwordHash ?? String(cur.password_hash),
      nowIso(),
      id,
    );
    return this.getUser(id);
  }

  countActiveAdmins(): number {
    return this.db.get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND disabled = 0",
    )!.n;
  }

  deleteUser(id: string): boolean {
    return this.db.run('DELETE FROM users WHERE id = ?', id) > 0;
  }

  /* ------------------------------------------------------------ sessions */
  createSession(
    tokenHash: string,
    userId: string,
    expiresAt: string,
    userAgent: string | null,
  ): void {
    this.db.run(
      'INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)',
      tokenHash,
      userId,
      nowIso(),
      expiresAt,
      userAgent,
    );
  }

  sessionUser(tokenHash: string): User | null {
    const r = this.db.get<Row>(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0`,
      tokenHash,
      nowIso(),
    );
    return r ? toUser(r) : null;
  }

  deleteSession(tokenHash: string): void {
    this.db.run('DELETE FROM sessions WHERE token_hash = ?', tokenHash);
  }

  deleteUserSessions(userId: string, exceptHash?: string): void {
    this.db.run(
      'DELETE FROM sessions WHERE user_id = ? AND token_hash != ?',
      userId,
      exceptHash ?? '',
    );
  }

  pruneSessions(): void {
    this.db.run('DELETE FROM sessions WHERE expires_at <= ?', nowIso());
  }

  /* --------------------------------------------------------------- rinks */
  listRinks(): Rink[] {
    return this.db.all<Row>('SELECT * FROM rinks ORDER BY name COLLATE NOCASE').map(toRink);
  }

  getRink(id: string): Rink | null {
    const r = this.db.get<Row>('SELECT * FROM rinks WHERE id = ?', id);
    return r ? toRink(r) : null;
  }

  getRinkBySlug(slug: string): Rink | null {
    const r = this.db.get<Row>('SELECT * FROM rinks WHERE public_slug = ?', slug);
    return r ? toRink(r) : null;
  }

  getRinkByFeedToken(token: string): Rink | null {
    const r = this.db.get<Row>('SELECT * FROM rinks WHERE feed_token = ?', token);
    return r ? toRink(r) : null;
  }

  createRink(input: Omit<Rink, 'id' | 'createdAt' | 'updatedAt'>): Rink {
    const id = randomUUID();
    const now = nowIso();
    this.db.run(
      `INSERT INTO rinks (id, name, facility, rule_pack, timezone, strategy, locations, resurfacer_fuel, edger_fuel,
        public_slug, public_enabled, public_show_values, feed_token, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.name,
      input.facility,
      input.rulePack,
      input.timezone,
      input.strategy,
      JSON.stringify(input.locations),
      input.resurfacerFuel,
      input.edgerFuel,
      input.publicSlug,
      input.publicEnabled,
      input.publicShowValues,
      input.feedToken,
      now,
      now,
    );
    return this.getRink(id)!;
  }

  updateRink(
    id: string,
    patch: Partial<Omit<Rink, 'id' | 'createdAt' | 'updatedAt'>>,
  ): Rink | null {
    const cur = this.getRink(id);
    if (!cur) return null;
    const next = { ...cur, ...patch };
    this.db.run(
      `UPDATE rinks SET name = ?, facility = ?, rule_pack = ?, timezone = ?, strategy = ?, locations = ?,
        resurfacer_fuel = ?, edger_fuel = ?, public_slug = ?, public_enabled = ?, public_show_values = ?,
        feed_token = ?, updated_at = ? WHERE id = ?`,
      next.name,
      next.facility,
      next.rulePack,
      next.timezone,
      next.strategy,
      JSON.stringify(next.locations),
      next.resurfacerFuel,
      next.edgerFuel,
      next.publicSlug,
      next.publicEnabled,
      next.publicShowValues,
      next.feedToken,
      nowIso(),
      id,
    );
    return this.getRink(id);
  }

  deleteRink(id: string): boolean {
    return this.db.run('DELETE FROM rinks WHERE id = ?', id) > 0;
  }

  /* ------------------------------------------------------------ schedule */
  listRules(rinkId: string): ResurfacingRuleRow[] {
    return this.db
      .all<Row>('SELECT * FROM resurfacing_rules WHERE rink_id = ? ORDER BY weekday, time', rinkId)
      .map(toRule);
  }

  getRule(id: string): ResurfacingRuleRow | null {
    const r = this.db.get<Row>('SELECT * FROM resurfacing_rules WHERE id = ?', id);
    return r ? toRule(r) : null;
  }

  createRule(input: Omit<ResurfacingRuleRow, 'id'>): ResurfacingRuleRow {
    const id = randomUUID();
    this.db.run(
      `INSERT INTO resurfacing_rules (id, rink_id, weekday, time, label, machine, always_check, starts_on, ends_on, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.rinkId,
      input.weekday,
      input.time,
      input.label,
      input.machine,
      input.alwaysCheck,
      input.startsOn,
      input.endsOn,
      nowIso(),
    );
    return this.getRule(id)!;
  }

  updateRule(
    id: string,
    patch: Partial<Omit<ResurfacingRuleRow, 'id' | 'rinkId'>>,
  ): ResurfacingRuleRow | null {
    const cur = this.getRule(id);
    if (!cur) return null;
    const next = { ...cur, ...patch };
    this.db.run(
      `UPDATE resurfacing_rules SET weekday = ?, time = ?, label = ?, machine = ?, always_check = ?, starts_on = ?, ends_on = ?
       WHERE id = ?`,
      next.weekday,
      next.time,
      next.label,
      next.machine,
      next.alwaysCheck,
      next.startsOn,
      next.endsOn,
      id,
    );
    return this.getRule(id);
  }

  deleteRule(id: string): boolean {
    return this.db.run('DELETE FROM resurfacing_rules WHERE id = ?', id) > 0;
  }

  listEvents(rinkId: string, fromIso?: string, toIso?: string): ResurfacingEventRow[] {
    if (fromIso && toIso) {
      return this.db
        .all<Row>(
          'SELECT * FROM resurfacing_events WHERE rink_id = ? AND at >= ? AND at < ? ORDER BY at',
          rinkId,
          fromIso,
          toIso,
        )
        .map(toEvent);
    }
    return this.db
      .all<Row>('SELECT * FROM resurfacing_events WHERE rink_id = ? ORDER BY at', rinkId)
      .map(toEvent);
  }

  getEvent(id: string): ResurfacingEventRow | null {
    const r = this.db.get<Row>('SELECT * FROM resurfacing_events WHERE id = ?', id);
    return r ? toEvent(r) : null;
  }

  createEvent(input: Omit<ResurfacingEventRow, 'id'>): ResurfacingEventRow {
    const id = randomUUID();
    this.db.run(
      `INSERT INTO resurfacing_events (id, rink_id, kind, at, label, machine, source, import_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.rinkId,
      input.kind,
      input.at,
      input.label,
      input.machine,
      input.source,
      input.importId,
      nowIso(),
    );
    return this.getEvent(id)!;
  }

  deleteEvent(id: string): boolean {
    return this.db.run('DELETE FROM resurfacing_events WHERE id = ?', id) > 0;
  }

  deleteImportedEvents(rinkId: string, fromIso: string): number {
    return this.db.run(
      "DELETE FROM resurfacing_events WHERE rink_id = ? AND source = 'ics' AND at >= ?",
      rinkId,
      fromIso,
    );
  }

  /* --------------------------------------------------------- instruments */
  listInstruments(today: string, includeArchived = false): Instrument[] {
    return this.db
      .all<Row>(
        `SELECT * FROM instruments ${includeArchived ? '' : 'WHERE archived = 0'} ORDER BY name COLLATE NOCASE`,
      )
      .map((r) => toInstrument(r, today));
  }

  getInstrument(id: string, today: string): Instrument | null {
    const r = this.db.get<Row>('SELECT * FROM instruments WHERE id = ?', id);
    return r ? toInstrument(r, today) : null;
  }

  saveInstrument(
    id: string | null,
    input: Omit<Instrument, 'id' | 'calibrationDueOn' | 'calibrationStatus'>,
    today: string,
  ): Instrument {
    const now = nowIso();
    if (id) {
      this.db.run(
        `UPDATE instruments SET name = ?, model = ?, serial = ?, gases = ?, last_calibrated_on = ?,
          calibration_interval_days = ?, notes = ?, archived = ?, updated_at = ? WHERE id = ?`,
        input.name,
        input.model,
        input.serial,
        JSON.stringify(input.gases),
        input.lastCalibratedOn,
        input.calibrationIntervalDays,
        input.notes,
        input.archived,
        now,
        id,
      );
    } else {
      id = randomUUID();
      this.db.run(
        `INSERT INTO instruments (id, name, model, serial, gases, last_calibrated_on, calibration_interval_days, notes,
          archived, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        input.name,
        input.model,
        input.serial,
        JSON.stringify(input.gases),
        input.lastCalibratedOn,
        input.calibrationIntervalDays,
        input.notes,
        input.archived,
        now,
        now,
      );
    }
    return this.getInstrument(id, today)!;
  }

  /* -------------------------------------------------------------- checks */
  private readingsFor(checkIds: string[]): Map<string, Reading[]> {
    const map = new Map<string, Reading[]>();
    if (checkIds.length === 0) return map;
    // Chunk to stay well below SQLite's parameter limit.
    for (let i = 0; i < checkIds.length; i += 500) {
      const chunk = checkIds.slice(i, i + 500);
      const rows = this.db.all<Row>(
        `SELECT * FROM readings WHERE check_id IN (${chunk.map(() => '?').join(',')}) ORDER BY position`,
        ...chunk,
      );
      for (const r of rows) {
        const list = map.get(String(r.check_id)) ?? [];
        list.push(toReading(r));
        map.set(String(r.check_id), list);
      }
    }
    return map;
  }

  private hydrate(rows: Row[]): Check[] {
    const readings = this.readingsFor(rows.map((r) => String(r.id)));
    return rows.map((r) => toCheck(r, readings.get(String(r.id)) ?? []));
  }

  getCheck(id: string): Check | null {
    const r = this.db.get<Row>(`${CHECK_SELECT} WHERE c.id = ?`, id);
    return r ? this.hydrate([r])[0]! : null;
  }

  getCheckByClientId(clientId: string): Check | null {
    const r = this.db.get<Row>(`${CHECK_SELECT} WHERE c.client_id = ?`, clientId);
    return r ? this.hydrate([r])[0]! : null;
  }

  listChecks(
    rinkId: string,
    opts: { fromIso?: string; toIso?: string; limit?: number; includeVoided?: boolean } = {},
  ): Check[] {
    const where = ['c.rink_id = ?'];
    const params: string[] = [rinkId];
    if (opts.fromIso) {
      where.push('c.taken_at >= ?');
      params.push(opts.fromIso);
    }
    if (opts.toIso) {
      where.push('c.taken_at < ?');
      params.push(opts.toIso);
    }
    if (!opts.includeVoided) where.push('c.voided_at IS NULL');
    const limit = Math.min(Math.max(opts.limit ?? 500, 1), 5000);
    const rows = this.db.all<Row>(
      `${CHECK_SELECT} WHERE ${where.join(' AND ')} ORDER BY c.taken_at DESC LIMIT ${limit}`,
      ...params,
    );
    return this.hydrate(rows);
  }

  latestCheck(rinkId: string): Check | null {
    const r = this.db.get<Row>(
      `${CHECK_SELECT} WHERE c.rink_id = ? AND c.voided_at IS NULL ORDER BY c.taken_at DESC LIMIT 1`,
      rinkId,
    );
    return r ? this.hydrate([r])[0]! : null;
  }

  checksForIncident(incidentId: string): Check[] {
    return this.hydrate(
      this.db.all<Row>(`${CHECK_SELECT} WHERE c.incident_id = ? ORDER BY c.taken_at`, incidentId),
    );
  }

  insertCheck(input: NewCheck): string {
    const id = randomUUID();
    this.db.run(
      `INSERT INTO checks (id, rink_id, client_id, taken_at, resurfacing_at, resurfacing_machine, minutes_after, on_time, instrument_id,
        tester_id, tester_name, source, rule_pack, rule_pack_revision, level, co_max, co_avg, no2_max, no2_avg,
        incident_id, is_retest, watch, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.rinkId,
      input.clientId,
      input.takenAt,
      input.resurfacingAt,
      input.resurfacingMachine,
      input.minutesAfter,
      input.onTime,
      input.instrumentId,
      input.testerId,
      input.testerName,
      input.source,
      input.rulePack,
      input.rulePackRevision,
      input.level,
      input.coMax,
      input.coAvg,
      input.no2Max,
      input.no2Avg,
      input.incidentId,
      input.isRetest,
      input.watch.length > 0 ? JSON.stringify(input.watch) : null,
      input.notes,
      nowIso(),
    );
    for (const r of input.readings) {
      this.db.run(
        'INSERT INTO readings (id, check_id, position, location, co_ppm, no2_ppm, level) VALUES (?, ?, ?, ?, ?, ?, ?)',
        randomUUID(),
        id,
        r.position,
        r.location,
        r.coPpm,
        r.no2Ppm,
        r.level,
      );
    }
    return id;
  }

  voidCheck(id: string, userId: string, reason: string): void {
    this.db.run(
      'UPDATE checks SET voided_at = ?, voided_by = ?, void_reason = ? WHERE id = ? AND voided_at IS NULL',
      nowIso(),
      userId,
      reason,
      id,
    );
  }

  /* ----------------------------------------------------------- incidents */
  private toIncident(r: Row): Incident {
    const checks = this.checksForIncident(String(r.id));
    return {
      id: String(r.id),
      rinkId: String(r.rink_id),
      level: r.level as 'amber' | 'red',
      status: r.status as 'open' | 'closed',
      rulePack: String(r.rule_pack),
      steps: JSON.parse(String(r.steps)) as IncidentStep[],
      openedAt: String(r.opened_at),
      openedBy: s(r.opened_by),
      closedAt: s(r.closed_at),
      closedBy: s(r.closed_by),
      resolution: s(r.resolution),
      followUp: b(r.follow_up),
      notes: s(r.notes),
      checks,
    };
  }

  getIncident(id: string): Incident | null {
    const r = this.db.get<Row>('SELECT * FROM incidents WHERE id = ?', id);
    return r ? this.toIncident(r) : null;
  }

  openIncident(rinkId: string): Incident | null {
    const r = this.db.get<Row>(
      "SELECT * FROM incidents WHERE rink_id = ? AND status = 'open' ORDER BY opened_at DESC LIMIT 1",
      rinkId,
    );
    return r ? this.toIncident(r) : null;
  }

  listIncidents(rinkId: string, limit = 50): Incident[] {
    return this.db
      .all<Row>(
        'SELECT * FROM incidents WHERE rink_id = ? ORDER BY opened_at DESC LIMIT ?',
        rinkId,
        limit,
      )
      .map((r) => this.toIncident(r));
  }

  createIncident(input: {
    rinkId: string;
    level: 'amber' | 'red';
    rulePack: string;
    steps: IncidentStep[];
    openedAt: string;
    openedBy: string | null;
  }): string {
    const id = randomUUID();
    this.db.run(
      `INSERT INTO incidents (id, rink_id, level, status, rule_pack, steps, opened_at, opened_by)
       VALUES (?, ?, ?, 'open', ?, ?, ?, ?)`,
      id,
      input.rinkId,
      input.level,
      input.rulePack,
      JSON.stringify(input.steps),
      input.openedAt,
      input.openedBy,
    );
    return id;
  }

  updateIncident(
    id: string,
    patch: Partial<
      Pick<
        Incident,
        'level' | 'status' | 'steps' | 'closedAt' | 'closedBy' | 'resolution' | 'notes' | 'followUp'
      >
    >,
  ): void {
    const cur = this.db.get<Row>('SELECT * FROM incidents WHERE id = ?', id);
    if (!cur) return;
    this.db.run(
      'UPDATE incidents SET level = ?, status = ?, steps = ?, closed_at = ?, closed_by = ?, resolution = ?, notes = ?, follow_up = ? WHERE id = ?',
      patch.level ?? String(cur.level),
      patch.status ?? String(cur.status),
      patch.steps ? JSON.stringify(patch.steps) : String(cur.steps),
      patch.closedAt !== undefined ? patch.closedAt : s(cur.closed_at),
      patch.closedBy !== undefined ? patch.closedBy : s(cur.closed_by),
      patch.resolution !== undefined ? patch.resolution : s(cur.resolution),
      patch.notes !== undefined ? patch.notes : s(cur.notes),
      patch.followUp !== undefined ? patch.followUp : b(cur.follow_up),
      id,
    );
  }

  /** Closed incidents that start follow-up checks, closed on or after `sinceIso`. */
  closedIncidentsWithFollowUp(
    rinkId: string,
    sinceIso: string,
  ): { id: string; closedAt: string; rulePack: string }[] {
    return this.db
      .all<Row>(
        "SELECT id, closed_at, rule_pack FROM incidents WHERE rink_id = ? AND status = 'closed' AND follow_up = 1 AND closed_at >= ? ORDER BY closed_at",
        rinkId,
        sinceIso,
      )
      .map((r) => ({
        id: String(r.id),
        closedAt: String(r.closed_at),
        rulePack: String(r.rule_pack),
      }));
  }

  /* ---------------------------------------------------------------- push */
  savePushSubscription(
    userId: string,
    sub: { endpoint: string; p256dh: string; auth: string },
  ): void {
    this.db.run(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
      randomUUID(),
      userId,
      sub.endpoint,
      sub.p256dh,
      sub.auth,
      nowIso(),
    );
  }

  deletePushSubscription(endpoint: string, userId?: string): void {
    if (userId)
      this.db.run(
        'DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?',
        endpoint,
        userId,
      );
    else this.db.run('DELETE FROM push_subscriptions WHERE endpoint = ?', endpoint);
  }

  listPushSubscriptions(): { endpoint: string; p256dh: string; auth: string; userId: string }[] {
    return this.db
      .all<Row>(
        `SELECT p.* FROM push_subscriptions p JOIN users u ON u.id = p.user_id WHERE u.disabled = 0`,
      )
      .map((r) => ({
        endpoint: String(r.endpoint),
        p256dh: String(r.p256dh),
        auth: String(r.auth),
        userId: String(r.user_id),
      }));
  }

  countPushSubscriptions(userId: string): number {
    return this.db.get<{ n: number }>(
      'SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ?',
      userId,
    )!.n;
  }

  /** Records a notification key; returns false if it was already sent. */
  markNotified(key: string): boolean {
    return (
      this.db.run(
        'INSERT OR IGNORE INTO notifications_sent (key, sent_at) VALUES (?, ?)',
        key,
        nowIso(),
      ) > 0
    );
  }

  pruneNotifications(beforeIso: string): void {
    this.db.run('DELETE FROM notifications_sent WHERE sent_at < ?', beforeIso);
  }
}
