import { describe, expect, it } from 'vitest';
import { BASE, SETUP, cid, client, makeApp, readings, setUp } from './helpers';

describe('setup and auth', () => {
  it('reports setup state and version metadata', async () => {
    const { app } = makeApp();
    const c = client(app);
    const meta = await c.get('/api/meta');
    expect(meta.status).toBe(200);
    expect(meta.data.needsSetup).toBe(true);
    expect(meta.data.packs.map((p: { id: string }) => p.id)).toContain('mn');
    expect(typeof meta.data.pushPublicKey).toBe('string');
    const health = await c.get('/api/health');
    expect(health.data).toMatchObject({ status: 'ok' });
    expect(health.headers.get('x-content-type-options')).toBe('nosniff');
    expect(health.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });

  it('sets up once, signs the admin in and refuses a second setup', async () => {
    const { app, admin, rink } = await setUp();
    expect(admin.cookie).toMatch(/^rinkair_session=/);
    expect(rink).toMatchObject({
      name: 'Main Rink',
      rulePack: 'mn',
      locations: ['Center line, board height'],
    });
    expect((await admin.get('/api/auth/me')).data.user.role).toBe('admin');
    const again = await client(app).post('/api/setup', SETUP);
    expect(again.status).toBe(409);
  });

  it('validates setup input', async () => {
    const { app } = makeApp();
    const res = await client(app).post('/api/setup', {
      ...SETUP,
      admin: { ...SETUP.admin, password: 'short' },
    });
    expect(res.status).toBe(400);
    expect(res.data.error.code).toBe('invalid_request');
  });

  it('logs in and out, rejecting bad passwords', async () => {
    const { app } = await setUp();
    const c = client(app);
    expect((await c.get('/api/rinks')).status).toBe(401);
    expect(
      (await c.post('/api/auth/login', { email: SETUP.admin.email, password: 'wrong password' }))
        .status,
    ).toBe(401);
    const ok = await c.post('/api/auth/login', {
      email: 'ADMIN@rink.test',
      password: SETUP.admin.password,
    });
    expect(ok.status).toBe(200);
    expect((await c.get('/api/rinks')).data.rinks).toHaveLength(1);
    await c.post('/api/auth/logout');
    expect((await c.get('/api/rinks')).status).toBe(401);
  });

  it('rate-limits repeated failed logins', async () => {
    const { app } = await setUp();
    const c = client(app);
    let last = 0;
    for (let i = 0; i < 12; i++)
      last = (await c.post('/api/auth/login', { email: 'nobody@rink.test', password: 'x' })).status;
    expect(last).toBe(429);
  });

  it('blocks cross-origin writes', async () => {
    const { admin } = await setUp();
    const res = await admin.post('/api/rinks', {}, { origin: 'https://evil.example' });
    expect(res.status).toBe(403);
  });

  it('changes passwords and enforces roles', async () => {
    const { app, admin } = await setUp();
    const created = await admin.post('/api/users', {
      name: 'Sky Staff',
      email: 'staff@rink.test',
      role: 'staff',
      password: 'another long password',
    });
    expect(created.status).toBe(201);
    const staff = client(app);
    await staff.post('/api/auth/login', {
      email: 'staff@rink.test',
      password: 'another long password',
    });
    expect((await staff.get('/api/users')).status).toBe(403);
    expect((await staff.post('/api/rinks', { name: 'x' })).status).toBe(403);
    const changed = await staff.post('/api/auth/password', {
      current: 'another long password',
      next: 'a brand new password',
    });
    expect(changed.status).toBe(200);
    // The last admin cannot be demoted or deleted.
    const me = (await admin.get('/api/auth/me')).data.user;
    expect((await admin.patch(`/api/users/${me.id}`, { role: 'staff' })).status).toBe(409);
    expect((await admin.del(`/api/users/${me.id}`)).status).toBe(409);
    const disabled = await admin.patch(`/api/users/${created.data.user.id}`, { disabled: true });
    expect(disabled.data.user.disabled).toBe(true);
    expect((await staff.get('/api/rinks')).status).toBe(401);
  });
});

describe('rinks and schedule', () => {
  it('creates and updates rinks with unique public addresses', async () => {
    const { admin, rink } = await setUp();
    const second = await admin.post('/api/rinks', {
      name: 'Practice Rink',
      rulePack: 'ma',
      timezone: 'America/New_York',
    });
    expect(second.status).toBe(201);
    expect(second.data.rink.locations).toEqual(['Center ice line, 3–6 ft']);
    const clash = await admin.patch(`/api/rinks/${second.data.rink.id}`, {
      publicSlug: rink.publicSlug,
    });
    expect(clash.status).toBe(409);
    const ok = await admin.patch(`/api/rinks/${second.data.rink.id}`, {
      publicSlug: 'practice',
      strategy: 'daily',
      locations: ['A', 'B'],
    });
    expect(ok.data.rink).toMatchObject({
      publicSlug: 'practice',
      strategy: 'daily',
      locations: ['A', 'B'],
    });
    expect((await admin.patch(`/api/rinks/${rink.id}`, { timezone: 'Mars/Base' })).status).toBe(
      400,
    );
    const feed = await admin.post(`/api/rinks/${rink.id}/feed-token`);
    expect(feed.data.rink.feedToken).not.toBe(rink.feedToken);
    expect((await admin.del(`/api/rinks/${second.data.rink.id}`)).status).toBe(200);
    expect((await admin.del(`/api/rinks/${rink.id}`)).status).toBe(409);
  });

  it('turns weekly resurfacing times into planned checks', async () => {
    const { admin, rink } = await setUp('2026-12-14T12:00:00.000Z'); // Monday 06:00 CST
    const res = await admin.post(`/api/rinks/${rink.id}/schedule/rules`, {
      weekdays: [1, 3, 5],
      time: '17:30',
      label: 'Youth hockey',
    });
    expect(res.status).toBe(201);
    expect(res.data.rules).toHaveLength(3);
    // Duplicates are ignored.
    expect(
      (await admin.post(`/api/rinks/${rink.id}/schedule/rules`, { weekdays: [1], time: '17:30' }))
        .data.rules,
    ).toHaveLength(0);
    await admin.post(`/api/rinks/${rink.id}/schedule/rules`, { weekdays: [6], time: '10:00' });
    const plan = await admin.get(`/api/rinks/${rink.id}/plan?from=2026-12-14&to=2026-12-20`);
    expect(plan.status).toBe(200);
    expect(plan.data.occurrences).toHaveLength(4);
    expect(
      plan.data.planned.map((p: { localDate: string; reasonCode: string }) => [
        p.localDate,
        p.reasonCode,
      ]),
    ).toEqual([
      ['2026-12-14', 'weekly'],
      ['2026-12-19', 'weekend'],
    ]);
    const dash = await admin.get(`/api/rinks/${rink.id}/dashboard`);
    expect(dash.data.next).toMatchObject({
      localDate: '2026-12-14',
      dueLocalTime: '17:50',
      status: 'upcoming',
    });
    expect(dash.data.week).toMatchObject({ required: 2, completed: 0, status: 'in-progress' });
    expect(dash.data.hints).toEqual(['instrument']);
  });

  it('adds extra resurfacings and skips', async () => {
    const { admin, rink } = await setUp('2026-12-14T12:00:00.000Z');
    await admin.post(`/api/rinks/${rink.id}/schedule/rules`, { weekdays: [2], time: '18:00' });
    const skip = await admin.post(`/api/rinks/${rink.id}/schedule/events`, {
      kind: 'skip',
      date: '2026-12-15',
      time: '18:00',
    });
    expect(skip.status).toBe(201);
    await admin.post(`/api/rinks/${rink.id}/schedule/events`, {
      kind: 'extra',
      at: '2026-12-16T02:00:00Z',
      label: 'Show',
    });
    const plan = await admin.get(`/api/rinks/${rink.id}/plan?from=2026-12-14&to=2026-12-20`);
    expect(
      plan.data.occurrences.map((o: { localTime: string; label: string }) => [
        o.localTime,
        o.label,
      ]),
    ).toEqual([['20:00', 'Show']]);
    expect((await admin.del(`/api/schedule/events/${skip.data.event.id}`)).status).toBe(200);
    expect(
      (await admin.get(`/api/rinks/${rink.id}/plan?from=2026-12-14&to=2026-12-20`)).data
        .occurrences,
    ).toHaveLength(2);
    expect(
      (await admin.get(`/api/rinks/${rink.id}/plan?from=2026-12-20&to=2026-12-14`)).status,
    ).toBe(400);
  });

  it('imports an ice schedule from iCalendar', async () => {
    const { admin, rink } = await setUp('2026-12-14T12:00:00.000Z');
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'UID:1',
      'SUMMARY:Learn to skate',
      'DTSTART;TZID=America/Chicago:20261215T160000',
      'DTEND;TZID=America/Chicago:20261215T170000',
      'RRULE:FREQ=WEEKLY;COUNT=3',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const preview = await admin.post(`/api/rinks/${rink.id}/schedule/import`, {
      ics,
      dryRun: true,
      days: 30,
    });
    expect(preview.data.resurfacings).toHaveLength(3);
    const done = await admin.post(`/api/rinks/${rink.id}/schedule/import`, {
      ics,
      days: 30,
      anchor: 'end',
    });
    expect(done.data).toMatchObject({ imported: 3, removed: 0, sessions: 3 });
    const again = await admin.post(`/api/rinks/${rink.id}/schedule/import`, {
      ics,
      days: 30,
      anchor: 'start',
      offsetMinutes: -15,
    });
    expect(again.data).toMatchObject({ imported: 3, removed: 3 });
    const plan = await admin.get(`/api/rinks/${rink.id}/plan?from=2026-12-14&to=2026-12-20`);
    expect(plan.data.occurrences[0]).toMatchObject({ localTime: '15:45', label: 'Learn to skate' });
  });
});

describe('checks and responses', () => {
  async function withSchedule() {
    // Monday 2026-12-14, 17:00 CST.
    const ctx = await setUp('2026-12-14T23:00:00.000Z');
    await ctx.admin.post(`/api/rinks/${ctx.rink.id}/schedule/rules`, {
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      time: '17:30',
    });
    return ctx;
  }

  it('records a green check on schedule and is idempotent', async () => {
    const ctx = await withSchedule();
    ctx.setNow('2026-12-14T23:51:00.000Z');
    const clientId = cid();
    const res = await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId,
      readings: readings(8, 0.1),
    });
    expect(res.status).toBe(201);
    expect(res.data.check).toMatchObject({
      level: 'green',
      onTime: true,
      minutesAfter: 21,
      resurfacingAt: '2026-12-14T23:30:00.000Z',
      testerName: 'Avery Admin',
      coMax: 8,
    });
    expect(res.data.incident).toBeNull();
    const replay = await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId,
      readings: readings(99),
    });
    expect(replay.status).toBe(200);
    expect(replay.data.check.id).toBe(res.data.check.id);
    const dash = await ctx.admin.get(`/api/rinks/${ctx.rink.id}/dashboard`);
    expect(dash.data.latestCheck.id).toBe(res.data.check.id);
    expect(dash.data.todayPlan[0]).toMatchObject({ status: 'done', checkLevel: 'green' });
  });

  it('rejects invalid and future checks', async () => {
    const ctx = await withSchedule();
    const bad = await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      readings: [{ location: 'x', coPpm: -1, no2Ppm: null }],
    });
    expect(bad.status).toBe(400);
    const empty = await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      readings: [{ location: 'x', coPpm: null, no2Ppm: null }],
    });
    expect(empty.status).toBe(400);
    const future = await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      takenAt: '2027-01-01T00:00:00Z',
      readings: readings(5),
    });
    expect(future.status).toBe(422);
  });

  it('opens an amber response, enforces its checklist and closes after a green retest', async () => {
    const ctx = await withSchedule();
    ctx.setNow('2026-12-14T23:50:00.000Z');
    const amber = await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      readings: readings(26, 0.2),
    });
    expect(amber.data.check.level).toBe('amber');
    const incident = amber.data.incident;
    expect(incident).toMatchObject({
      level: 'amber',
      status: 'open',
      retestDueAt: '2026-12-15T00:10:00.000Z',
    });
    expect(incident.steps.map((s: { id: string }) => s.id)).toEqual([
      'medical',
      'park-machine',
      'ventilate',
      'retest',
      'report-mdh',
    ]);
    expect(amber.data.check.watch.map((w: { bandId: string }) => w.bandId)).toContain(
      'mn-co-evacuate-120',
    );

    const id = incident.id;
    expect((await ctx.admin.post(`/api/incidents/${id}/steps/retest`, { done: true })).status).toBe(
      409,
    );
    expect(
      (await ctx.admin.post(`/api/incidents/${id}/close`, { resolution: 'Fixed it' })).status,
    ).toBe(409);

    ctx.setNow('2026-12-15T00:10:00.000Z');
    const retest = await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      readings: readings(12, 0.1),
    });
    expect(retest.data.check).toMatchObject({ level: 'green', isRetest: true, incidentId: id });
    expect(retest.data.incident.steps.find((s: { id: string }) => s.id === 'retest').doneAt).toBe(
      '2026-12-15T00:10:00.000Z',
    );
    expect(retest.data.incident.reopen).toMatchObject({ met: true, have: 1, needed: 1 });

    for (const step of ['medical', 'park-machine', 'ventilate', 'report-mdh']) {
      const r = await ctx.admin.post(`/api/incidents/${id}/steps/${step}`, {
        done: true,
        note: step === 'report-mdh' ? 'Emailed' : null,
      });
      expect(r.status).toBe(200);
    }
    const closed = await ctx.admin.post(`/api/incidents/${id}/close`, {
      resolution: 'Adjusted the resurfacer carburetor.',
    });
    expect(closed.data.incident).toMatchObject({ status: 'closed', outstanding: [] });

    // Follow-up checks now appear in the plan: next 5 resurfacings, then daily for 3 days.
    const plan = await ctx.admin.get(
      `/api/rinks/${ctx.rink.id}/plan?from=2026-12-15&to=2026-12-31`,
    );
    const follow = plan.data.planned.filter(
      (p: { reasonCode: string }) => p.reasonCode === 'follow-up',
    );
    expect(follow).toHaveLength(8);
    expect(follow[0].localDate).toBe('2026-12-15');
  });

  it('escalates to red when Minnesota evacuation levels persist for five minutes', async () => {
    const ctx = await withSchedule();
    ctx.setNow('2026-12-14T23:50:00.000Z');
    const first = await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      readings: readings(95, 0.5),
    });
    expect(first.data.check.level).toBe('amber');
    expect(first.data.incident.retestDueAt).toBe('2026-12-14T23:55:00.000Z');
    ctx.setNow('2026-12-14T23:56:00.000Z');
    const second = await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      readings: readings(90, 0.5),
    });
    expect(second.data.check.level).toBe('red');
    expect(second.data.incident.level).toBe('red');
    expect(second.data.incident.steps[0].id).toBe('clear-ice');
    expect(second.data.incident.steps.map((s: { id: string }) => s.id)).toContain('call-fire');
  });

  it('closes a response opened by a mistyped check when it is voided', async () => {
    const ctx = await withSchedule();
    ctx.setNow('2026-12-14T23:50:00.000Z');
    const typo = await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      readings: readings(150, 0.1),
    });
    const voided = await ctx.admin.post(`/api/checks/${typo.data.check.id}/void`, {
      reason: 'Typed 150 instead of 15.0',
    });
    expect(voided.data.check.voidReason).toBe('Typed 150 instead of 15.0');
    const incident = await ctx.admin.get(`/api/incidents/${typo.data.incident.id}`);
    expect(incident.data.incident).toMatchObject({ status: 'closed', followUp: false });
    const dash = await ctx.admin.get(`/api/rinks/${ctx.rink.id}/dashboard`);
    expect(dash.data.openIncident).toBeNull();
    expect(dash.data.latestCheck).toBeNull();
    expect(
      (await ctx.admin.post(`/api/checks/${typo.data.check.id}/void`, { reason: 'again' })).status,
    ).toBe(409);
  });

  it('exports records as CSV with formula protection', async () => {
    const ctx = await withSchedule();
    ctx.setNow('2026-12-14T23:51:00.000Z');
    await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      readings: readings(8, 0.1),
      notes: '=cmd()',
    });
    const csv = await ctx.admin.get(
      `/api/rinks/${ctx.rink.id}/export.csv?from=2026-12-01&to=2026-12-31`,
    );
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-disposition')).toContain('.csv');
    const lines = (csv.data as string)
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(lines[0]).toContain('check_id');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('2026-12-14 17:51');
    expect(lines[1]).toContain("'=cmd()");
  });

  it('tracks instruments and calibration status', async () => {
    const ctx = await withSchedule();
    const created = await ctx.admin.post('/api/instruments', {
      name: 'Meter',
      lastCalibratedOn: '2026-06-20',
      calibrationIntervalDays: 180,
    });
    expect(created.data.instrument).toMatchObject({
      calibrationDueOn: '2026-12-17',
      calibrationStatus: 'due-soon',
    });
    const updated = await ctx.admin.put(`/api/instruments/${created.data.instrument.id}`, {
      name: 'Meter',
      lastCalibratedOn: '2026-12-01',
      calibrationIntervalDays: 180,
    });
    expect(updated.data.instrument.calibrationStatus).toBe('ok');
    const check = await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      instrumentId: created.data.instrument.id,
      readings: readings(4),
    });
    expect(check.data.check.instrumentName).toBe('Meter');
    expect(
      (
        await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
          clientId: cid(),
          instrumentId: 'nope',
          readings: readings(4),
        })
      ).status,
    ).toBe(404);
  });
});

describe('public page, QR code and feeds', () => {
  it('shows families the latest reading', async () => {
    const ctx = await setUp('2026-12-14T23:51:00.000Z');
    const none = await client(ctx.app).get(`/p/${ctx.rink.publicSlug}`);
    expect(none.status).toBe(200);
    expect(none.data).toContain('No reading yet');
    await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      readings: readings(7, 0.08),
    });
    const page = await client(ctx.app).get(`/p/${ctx.rink.publicSlug}`);
    expect(page.data).toContain('Air quality within limits');
    expect(page.data).toContain('Main Rink');
    expect(page.headers.get('cache-control')).toBe('no-cache');
    const json = await client(ctx.app).get(`/p/${ctx.rink.publicSlug}.json`);
    expect(json.data).toMatchObject({
      state: 'green',
      values: { coPpm: 7, no2Ppm: 0.08 },
      limits: { coPpm: 20, no2Ppm: 0.3 },
    });
    await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      readings: readings(30),
    });
    expect((await client(ctx.app).get(`/p/${ctx.rink.publicSlug}.json`)).data.state).toBe('amber');
    ctx.setNow('2027-01-30T00:00:00.000Z');
  });

  it('hides values when asked and goes stale after a week', async () => {
    const ctx = await setUp('2026-12-14T23:51:00.000Z');
    await ctx.admin.patch(`/api/rinks/${ctx.rink.id}`, { publicShowValues: false });
    await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      readings: readings(7),
    });
    expect((await client(ctx.app).get(`/p/${ctx.rink.publicSlug}.json`)).data.values).toBeNull();
    ctx.setNow('2026-12-30T00:00:00.000Z');
    expect((await client(ctx.app).get(`/p/${ctx.rink.publicSlug}.json`)).data.state).toBe('stale');
    await ctx.admin.patch(`/api/rinks/${ctx.rink.id}`, { publicEnabled: false });
    expect((await client(ctx.app).get(`/p/${ctx.rink.publicSlug}`)).status).toBe(404);
  });

  it('renders a QR code and a printable door sign', async () => {
    const ctx = await setUp();
    const qr = await client(ctx.app).get(`/p/${ctx.rink.publicSlug}/qr.svg`);
    expect(qr.headers.get('content-type')).toContain('image/svg+xml');
    expect(qr.data).toContain('<path d="M');
    const sign = await client(ctx.app).get(`/p/${ctx.rink.publicSlug}/sign`);
    expect(sign.data).toContain('Scan to see the latest air quality reading');
    expect(sign.data).toContain(`${BASE}/p/${ctx.rink.publicSlug}`);
    expect((await client(ctx.app).get('/p/nope-nope')).status).toBe(404);
  });

  it('publishes a private calendar feed of planned checks', async () => {
    const ctx = await setUp('2026-12-14T12:00:00.000Z');
    await ctx.admin.post(`/api/rinks/${ctx.rink.id}/schedule/rules`, {
      weekdays: [1, 6],
      time: '17:30',
    });
    const feed = await client(ctx.app).get(`/feeds/${ctx.rink.feedToken}.ics`);
    expect(feed.status).toBe(200);
    expect(feed.headers.get('content-type')).toContain('text/calendar');
    expect(feed.data).toContain('BEGIN:VEVENT');
    expect(feed.data).toContain('Air check · Main Rink');
    expect((await client(ctx.app).get('/feeds/wrong-token.ics')).status).toBe(404);
  });
});
