import { addDays, localDate, localTime } from '@rinkair/core';
import { packOrDefault } from '@rinkair/rules';
import type { Store } from './db/store';
import type { PushService } from './push';
import { viewIncident } from './services/incidents';
import { planFor } from './services/plan';

const machineWord = (m: string) => (m === 'edger' ? 'edging' : 'resurfacing');

/**
 * Sends reminders when a planned check falls due and when a response needs a
 * retest. Each reminder is sent once (tracked in `notifications_sent`).
 */
export async function runReminders(store: Store, push: PushService, now: Date): Promise<number> {
  if (store.listPushSubscriptions().length === 0) return 0;
  let sent = 0;
  for (const rink of store.listRinks()) {
    const pack = packOrDefault(rink.rulePack);
    const today = localDate(now, rink.timezone);
    const { planned } = planFor(store, rink, addDays(today, -1), today, now);
    for (const p of planned) {
      if (p.status !== 'due') continue;
      if (!store.markNotified(`due:${rink.id}:${p.resurfacingAt}`)) continue;
      const points = pack.schedule.locations.count;
      await push.broadcast({
        title: `Air check due · ${rink.name}`,
        body: `Take the reading now, ${pack.schedule.minutesAfterResurfacing} min after the ${p.resurfacingLocalTime} ${machineWord(p.machine)}${points > 1 ? ` at ${points} spots` : ''}. ${p.reason}.`,
        url: `/rinks/${rink.id}/record?resurfacing=${encodeURIComponent(p.resurfacingAt)}`,
        tag: `due-${rink.id}`,
      });
      sent++;
    }
    const open = store.openIncident(rink.id);
    if (open) {
      const view = viewIncident(open);
      const last = open.checks[open.checks.length - 1];
      if (view.retestDueAt && Date.parse(view.retestDueAt) <= now.getTime() && last) {
        if (store.markNotified(`retest:${open.id}:${last.id}`)) {
          await push.broadcast({
            title: `Retest due · ${rink.name}`,
            body: `The air quality response needs a retest (due ${localTime(new Date(view.retestDueAt), rink.timezone)}).`,
            url: `/rinks/${rink.id}/incidents/${open.id}`,
            tag: `retest-${rink.id}`,
            urgent: true,
          });
          sent++;
        }
      }
    }
  }
  return sent;
}

export function startScheduler(
  store: Store,
  push: PushService,
  now: () => Date = () => new Date(),
  intervalMs = 60_000,
): () => void {
  let running = false;
  let lastPrune = 0;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const at = now();
      await runReminders(store, push, at);
      if (at.getTime() - lastPrune > 24 * 3600_000) {
        store.pruneNotifications(new Date(at.getTime() - 14 * 24 * 3600_000).toISOString());
        store.pruneSessions();
        lastPrune = at.getTime();
      }
    } catch (err) {
      console.error('[scheduler]', err);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
