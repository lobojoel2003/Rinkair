/**
 * Offline outbox for checks. Readings are often taken in a rink basement with
 * poor reception, so a check that cannot reach the server is kept on the
 * device and sent later. The server deduplicates on `clientId`.
 */
import { ApiError, isNetworkError, post } from './api';

export interface QueuedCheck {
  rinkId: string;
  rinkName: string;
  body: { clientId: string; takenAt: string; [key: string]: unknown };
  queuedAt: string;
  lastError?: string;
}

const KEY = 'rinkair.outbox.v1';
const listeners = new Set<(items: QueuedCheck[]) => void>();

export interface OutboxStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

let storage: OutboxStorage | null = typeof localStorage !== 'undefined' ? localStorage : null;
export function setOutboxStorage(s: OutboxStorage): void {
  storage = s;
}

export function readOutbox(): QueuedCheck[] {
  try {
    return JSON.parse(storage?.getItem(KEY) ?? '[]') as QueuedCheck[];
  } catch {
    return [];
  }
}

function write(items: QueuedCheck[]): void {
  storage?.setItem(KEY, JSON.stringify(items));
  listeners.forEach((l) => l(items));
}

export function enqueue(item: QueuedCheck): void {
  const items = readOutbox().filter((i) => i.body.clientId !== item.body.clientId);
  write([...items, item]);
}

export function subscribeOutbox(fn: (items: QueuedCheck[]) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let flushing: Promise<{ sent: number; failed: number }> | null = null;

/** Sends queued checks oldest first. Network failures stop the flush; rejected checks stay with their error. */
export function flushOutbox(
  send: (item: QueuedCheck) => Promise<unknown> = (i) => post(`/rinks/${i.rinkId}/checks`, i.body),
): Promise<{ sent: number; failed: number }> {
  flushing ??= (async () => {
    let sent = 0;
    let failed = 0;
    for (const item of readOutbox()) {
      try {
        await send(item);
        write(readOutbox().filter((i) => i.body.clientId !== item.body.clientId));
        sent++;
      } catch (err) {
        if (isNetworkError(err)) break;
        if (err instanceof ApiError && err.status === 401) break;
        failed++;
        write(
          readOutbox().map((i) =>
            i.body.clientId === item.body.clientId
              ? { ...i, lastError: err instanceof Error ? err.message : String(err) }
              : i,
          ),
        );
      }
    }
    return { sent, failed };
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

export function discard(clientId: string): void {
  write(readOutbox().filter((i) => i.body.clientId !== clientId));
}
