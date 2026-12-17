import type { DatabaseSync } from 'node:sqlite';

/**
 * Ordered schema migrations. Never edit a released migration: append a new
 * one. `PRAGMA user_version` records how many have been applied.
 */
export const MIGRATIONS: string[] = [
  /* 1: initial schema */ `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'staff')),
    disabled INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    user_agent TEXT
  );
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE rinks (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    facility TEXT,
    rule_pack TEXT NOT NULL,
    timezone TEXT NOT NULL,
    strategy TEXT NOT NULL DEFAULT 'minimum' CHECK (strategy IN ('minimum', 'daily', 'every')),
    locations TEXT NOT NULL,
    resurfacer_fuel TEXT NOT NULL DEFAULT 'propane',
    edger_fuel TEXT NOT NULL DEFAULT 'propane',
    public_slug TEXT NOT NULL UNIQUE,
    public_enabled INTEGER NOT NULL DEFAULT 1,
    public_show_values INTEGER NOT NULL DEFAULT 1,
    feed_token TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE resurfacing_rules (
    id TEXT PRIMARY KEY,
    rink_id TEXT NOT NULL REFERENCES rinks(id) ON DELETE CASCADE,
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    time TEXT NOT NULL,
    label TEXT,
    machine TEXT NOT NULL DEFAULT 'resurfacer' CHECK (machine IN ('resurfacer', 'edger')),
    always_check INTEGER NOT NULL DEFAULT 0,
    starts_on TEXT,
    ends_on TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX resurfacing_rules_rink ON resurfacing_rules(rink_id);

  CREATE TABLE resurfacing_events (
    id TEXT PRIMARY KEY,
    rink_id TEXT NOT NULL REFERENCES rinks(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('extra', 'skip')),
    at TEXT NOT NULL,
    label TEXT,
    machine TEXT NOT NULL DEFAULT 'resurfacer' CHECK (machine IN ('resurfacer', 'edger')),
    source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ics')),
    import_id TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX resurfacing_events_rink_at ON resurfacing_events(rink_id, at);

  CREATE TABLE instruments (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    model TEXT,
    serial TEXT,
    gases TEXT NOT NULL DEFAULT '["co","no2"]',
    last_calibrated_on TEXT,
    calibration_interval_days INTEGER,
    notes TEXT,
    archived INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE incidents (
    id TEXT PRIMARY KEY,
    rink_id TEXT NOT NULL REFERENCES rinks(id) ON DELETE CASCADE,
    level TEXT NOT NULL CHECK (level IN ('amber', 'red')),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    rule_pack TEXT NOT NULL,
    steps TEXT NOT NULL,
    opened_at TEXT NOT NULL,
    opened_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    closed_at TEXT,
    closed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    resolution TEXT,
    follow_up INTEGER NOT NULL DEFAULT 1,
    notes TEXT
  );
  CREATE INDEX incidents_rink_status ON incidents(rink_id, status);

  CREATE TABLE checks (
    id TEXT PRIMARY KEY,
    rink_id TEXT NOT NULL REFERENCES rinks(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL UNIQUE,
    taken_at TEXT NOT NULL,
    resurfacing_at TEXT,
    resurfacing_machine TEXT,
    minutes_after INTEGER,
    on_time INTEGER NOT NULL DEFAULT 0,
    instrument_id TEXT REFERENCES instruments(id) ON DELETE SET NULL,
    tester_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    tester_name TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'bluetooth')),
    rule_pack TEXT NOT NULL,
    rule_pack_revision INTEGER NOT NULL,
    level TEXT NOT NULL CHECK (level IN ('green', 'amber', 'red')),
    co_max REAL,
    co_avg REAL,
    no2_max REAL,
    no2_avg REAL,
    incident_id TEXT REFERENCES incidents(id) ON DELETE SET NULL,
    is_retest INTEGER NOT NULL DEFAULT 0,
    watch TEXT,
    notes TEXT,
    voided_at TEXT,
    voided_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    void_reason TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX checks_rink_taken ON checks(rink_id, taken_at);
  CREATE INDEX checks_incident ON checks(incident_id);

  CREATE TABLE readings (
    id TEXT PRIMARY KEY,
    check_id TEXT NOT NULL REFERENCES checks(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    location TEXT NOT NULL,
    co_ppm REAL,
    no2_ppm REAL,
    level TEXT NOT NULL CHECK (level IN ('green', 'amber', 'red'))
  );
  CREATE INDEX readings_check ON readings(check_id);

  CREATE TABLE push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE notifications_sent (
    key TEXT PRIMARY KEY,
    sent_at TEXT NOT NULL
  );

  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE audit_log (
    id TEXT PRIMARY KEY,
    at TEXT NOT NULL,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    entity TEXT NOT NULL,
    entity_id TEXT,
    detail TEXT
  );
  CREATE INDEX audit_log_at ON audit_log(at);
  `,
];

export function migrate(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number };
  let version = row.user_version;
  while (version < MIGRATIONS.length) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[version]!);
      version++;
      db.exec(`PRAGMA user_version = ${version}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
  return version;
}
