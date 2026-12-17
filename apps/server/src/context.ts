import type { Context } from 'hono';
import type { Config } from './config';
import type { Store } from './db/store';
import { HttpError } from './errors';
import type { PushService } from './push';
import type { User } from './types';

export interface Deps {
  store: Store;
  config: Config;
  push: PushService;
  now: () => Date;
}

export type AppEnv = {
  Variables: {
    user: User | null;
    sessionHash: string | null;
  };
};

export type Ctx = Context<AppEnv>;

export function needUser(c: Ctx): User {
  const user = c.get('user');
  if (!user) throw new HttpError(401, 'unauthenticated', 'Sign in to continue');
  return user;
}

export function needAdmin(c: Ctx): User {
  const user = needUser(c);
  if (user.role !== 'admin') throw new HttpError(403, 'forbidden', 'Only an admin can do this');
  return user;
}

export async function body(c: Ctx): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body must be JSON');
  }
}

/** Absolute base URL for links in QR codes, feeds and notifications. */
export function baseUrl(c: Ctx, config: Config): string {
  if (config.publicUrl) return config.publicUrl;
  const url = new URL(c.req.url);
  if (config.trustProxy) {
    const proto = c.req.header('x-forwarded-proto')?.split(',')[0]?.trim();
    const host = c.req.header('x-forwarded-host')?.split(',')[0]?.trim();
    if (proto) url.protocol = `${proto}:`;
    if (host) url.host = host;
  }
  return url.origin;
}

export function isSecure(c: Ctx, config: Config): boolean {
  return baseUrl(c, config).startsWith('https://');
}
