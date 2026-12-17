import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from '../src/lib/api';
import {
  discard,
  enqueue,
  flushOutbox,
  readOutbox,
  setOutboxStorage,
  type QueuedCheck,
} from '../src/lib/outbox';

const mem = new Map<string, string>();
setOutboxStorage({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v) });

const item = (id: string): QueuedCheck => ({
  rinkId: 'r1',
  rinkName: 'Rink',
  body: { clientId: id, takenAt: '2026-12-17T18:00:00.000Z', readings: [] },
  queuedAt: '2026-12-17T18:00:00.000Z',
});

describe('offline outbox', () => {
  beforeEach(() => mem.clear());

  it('queues without duplicates and discards', () => {
    enqueue(item('a'));
    enqueue(item('a'));
    enqueue(item('b'));
    expect(readOutbox().map((i) => i.body.clientId)).toEqual(['a', 'b']);
    discard('a');
    expect(readOutbox()).toHaveLength(1);
  });

  it('sends in order and stops at the first network failure', async () => {
    enqueue(item('a'));
    enqueue(item('b'));
    enqueue(item('c'));
    const sent: string[] = [];
    const result = await flushOutbox(async (i) => {
      if (i.body.clientId === 'b') throw new TypeError('Failed to fetch');
      sent.push(i.body.clientId);
    });
    expect(result).toEqual({ sent: 1, failed: 0 });
    expect(sent).toEqual(['a']);
    expect(readOutbox().map((i) => i.body.clientId)).toEqual(['b', 'c']);
  });

  it('keeps rejected checks with their error and carries on', async () => {
    enqueue(item('a'));
    enqueue(item('b'));
    const result = await flushOutbox(async (i) => {
      if (i.body.clientId === 'a') throw new ApiError(400, 'invalid_request', 'readings: bad');
    });
    expect(result).toEqual({ sent: 1, failed: 1 });
    expect(readOutbox()).toEqual([expect.objectContaining({ lastError: 'readings: bad' })]);
  });
});
