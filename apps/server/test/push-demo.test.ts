import { describe, expect, it } from 'vitest';
import { Db } from '../src/db/database';
import { MIGRATIONS } from '../src/db/migrations';
import { Store } from '../src/db/store';
import { seedDemo } from '../src/demo';
import { runReminders } from '../src/scheduler';
import { complianceFor, planFor } from '../src/services/plan';
import { cid, readings, setUp } from './helpers';

const SUB = {
  endpoint: 'https://push.example/abc',
  keys: { p256dh: 'p256dh-key-value', auth: 'auth-key' },
};

describe('notifications', () => {
  it('pushes red readings and due reminders once each', async () => {
    const ctx = await setUp('2026-12-14T23:00:00.000Z');
    await ctx.admin.post(`/api/rinks/${ctx.rink.id}/schedule/rules`, {
      weekdays: [1],
      time: '17:30',
    });
    expect((await ctx.admin.post('/api/push/subscriptions', SUB)).status).toBe(201);
    expect((await ctx.admin.get('/api/auth/me')).data.pushSubscriptions).toBe(1);

    ctx.setNow('2026-12-14T23:51:00.000Z');
    expect(await runReminders(ctx.store, ctx.push, ctx.now)).toBe(1);
    expect(await runReminders(ctx.store, ctx.push, ctx.now)).toBe(0);
    expect(ctx.pushed[0]!.payload).toMatchObject({ title: 'Air check due · Main Rink' });

    await ctx.admin.post(`/api/rinks/${ctx.rink.id}/checks`, {
      clientId: cid(),
      readings: readings(150),
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(ctx.pushed.at(-1)!.payload.title).toContain('AMBER');

    ctx.setNow('2026-12-15T00:12:00.000Z');
    expect(await runReminders(ctx.store, ctx.push, ctx.now)).toBe(1);
    expect(ctx.pushed.at(-1)!.payload.title).toBe('Retest due · Main Rink');

    expect(
      (await ctx.admin.del('/api/push/subscriptions', { endpoint: SUB.endpoint })).status,
    ).toBe(200);
    expect((await ctx.admin.get('/api/auth/me')).data.pushSubscriptions).toBe(0);
  });

  it('drops subscriptions the push service has expired', async () => {
    const ctx = await setUp();
    ctx.store.savePushSubscription((await ctx.admin.get('/api/auth/me')).data.user.id, {
      endpoint: 'https://gone.example',
      p256dh: 'x'.repeat(20),
      auth: 'y'.repeat(8),
    });
    const { PushService } = await import('../src/push');
    const gone = new PushService(ctx.store, 'mailto:x@example.invalid', async () => {
      throw Object.assign(new Error('gone'), { statusCode: 410 });
    });
    expect(await gone.broadcast({ title: 't', body: 'b', url: '/', tag: 't' })).toEqual({
      sent: 0,
      failed: 1,
    });
    expect(ctx.store.listPushSubscriptions()).toHaveLength(0);
  });
});

describe('database', () => {
  it('migrates a fresh database to the latest version', () => {
    const db = new Db(':memory:');
    const row = db.get<{ user_version: number }>('PRAGMA user_version');
    expect(row?.user_version).toBe(MIGRATIONS.length);
    db.close();
  });
});

describe('demo data', () => {
  it('seeds two rinks with eight weeks of history and closed responses', async () => {
    const store = new Store(new Db(':memory:'));
    const now = new Date('2026-12-17T18:00:00.000Z');
    const { rinkId } = await seedDemo(store, now);
    const rink = store.getRink(rinkId)!;
    expect(store.listRinks()).toHaveLength(2);
    const checks = store.listChecks(rinkId, { limit: 5000 });
    expect(checks.length).toBeGreaterThan(20);
    const incidents = store.listIncidents(rinkId);
    expect(incidents.map((i) => [i.level, i.status])).toEqual([
      ['amber', 'closed'],
      ['red', 'closed'],
    ]);
    expect(store.openIncident(rinkId)).toBeNull();
    const weeks = complianceFor(store, rink, 8, now);
    expect(weeks.filter((w) => w.status === 'met').length).toBeGreaterThanOrEqual(5);
    expect(weeks.some((w) => w.status === 'short')).toBe(true);
    const { planned } = planFor(store, rink, '2026-12-17', '2026-12-20', now);
    expect(planned.length).toBeGreaterThan(0);
  });
});
