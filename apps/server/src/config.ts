import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface Config {
  port: number;
  host: string;
  databasePath: string;
  /** Absolute public URL, e.g. https://air.example-rink.org (used in QR codes and feeds). */
  publicUrl: string | null;
  /** Directory with the built web app, or null when the API runs alone. */
  staticDir: string | null;
  trustProxy: boolean;
  sessionDays: number;
  demo: boolean;
  vapidSubject: string;
  /** Run the reminder scheduler. */
  scheduler: boolean;
  logRequests: boolean;
}

function bool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

function defaultStaticDir(): string | null {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const candidate of [join(here, 'public'), resolve(here, '../../../dist/public')]) {
    if (existsSync(join(candidate, 'index.html'))) return candidate;
  }
  return null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = env.RINKAIR_DATA_DIR ?? env.DATA_DIR ?? './data';
  const publicUrl = (env.RINKAIR_PUBLIC_URL ?? env.PUBLIC_URL ?? '').replace(/\/+$/, '') || null;
  return {
    port: Number(env.PORT ?? 8080),
    host: env.HOST ?? '0.0.0.0',
    databasePath: env.RINKAIR_DATABASE ?? env.DATABASE_PATH ?? join(dataDir, 'rinkair.db'),
    publicUrl,
    staticDir: env.RINKAIR_STATIC_DIR ?? defaultStaticDir(),
    trustProxy: bool(env.RINKAIR_TRUST_PROXY ?? env.TRUST_PROXY, false),
    sessionDays: Number(env.RINKAIR_SESSION_DAYS ?? 30),
    demo: bool(env.RINKAIR_DEMO, false),
    vapidSubject:
      env.RINKAIR_VAPID_SUBJECT ??
      (publicUrl?.startsWith('https://') ? publicUrl : 'mailto:rinkair@example.invalid'),
    scheduler: bool(env.RINKAIR_SCHEDULER, true),
    logRequests: bool(env.RINKAIR_LOG_REQUESTS, true),
  };
}
