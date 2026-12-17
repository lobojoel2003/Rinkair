import { createApp } from '../src/app';
import { loadConfig } from '../src/config';
import { Db } from '../src/db/database';
import { Store } from '../src/db/store';
import { PushService } from '../src/push';

export const BASE = 'http://rink.test';

export function makeApp(
  start = '2026-12-17T18:00:00.000Z',
  overrides: Partial<ReturnType<typeof loadConfig>> = {},
) {
  const db = new Db(':memory:');
  const store = new Store(db);
  const config = {
    ...loadConfig({}),
    databasePath: ':memory:',
    staticDir: null,
    logRequests: false,
    publicUrl: BASE,
    scheduler: false,
    ...overrides,
  };
  const pushed: { endpoint: string; payload: Record<string, unknown> }[] = [];
  const push = new PushService(store, 'mailto:test@example.invalid', async (sub, payload) => {
    pushed.push({
      endpoint: sub.endpoint,
      payload: JSON.parse(payload) as Record<string, unknown>,
    });
  });
  let now = new Date(start);
  const app = createApp({ store, config, push, now: () => now });
  return {
    app,
    store,
    push,
    pushed,
    config,
    get now() {
      return now;
    },
    setNow(iso: string) {
      now = new Date(iso);
    },
  };
}

/** Minimal cookie-keeping client around `app.request`. */
export function client(app: ReturnType<typeof makeApp>['app']) {
  let cookie = '';
  const call = async (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const res = await app.request(`${BASE}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const set = res.headers.get('set-cookie');
    if (set) {
      const pair = set.split(';')[0]!;
      cookie = pair.endsWith('=') ? '' : pair;
    }
    const type = res.headers.get('content-type') ?? '';
    const data = type.includes('json') ? await res.json() : await res.text();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests read loosely typed JSON
    return { status: res.status, data: data as any, headers: res.headers };
  };
  return {
    get: (p: string) => call('GET', p),
    post: (p: string, b?: unknown, h?: Record<string, string>) => call('POST', p, b ?? {}, h),
    patch: (p: string, b: unknown) => call('PATCH', p, b),
    put: (p: string, b: unknown) => call('PUT', p, b),
    del: (p: string, b?: unknown) => call('DELETE', p, b),
    get cookie() {
      return cookie;
    },
  };
}

export const SETUP = {
  admin: { name: 'Avery Admin', email: 'admin@rink.test', password: 'correct horse battery' },
  rink: { name: 'Main Rink', facility: 'Test Arena', rulePack: 'mn', timezone: 'America/Chicago' },
};

export async function setUp(start?: string) {
  const ctx = makeApp(start);
  const admin = client(ctx.app);
  const res = await admin.post('/api/setup', SETUP);
  if (res.status !== 201) throw new Error(`setup failed: ${JSON.stringify(res.data)}`);
  // Object.assign keeps the live `now` getter (a spread would freeze it).
  return Object.assign(ctx, {
    admin,
    rink: res.data.rink as { id: string; publicSlug: string; feedToken: string },
  });
}

let seq = 0;
export const cid = () => `client-${Date.now()}-${++seq}`;
export const readings = (
  co: number,
  no2: number | null = 0.1,
  location = 'Center line, board height',
) => [{ location, coPpm: co, no2Ppm: no2 }];
