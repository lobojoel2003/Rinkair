import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import type { Context } from 'hono';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

/** Serves the built PWA with long-lived caching for hashed assets and an SPA fallback. */
export function serveStatic(root: string) {
  const base = resolve(root);
  const file = (path: string) => {
    const full = normalize(join(base, path));
    if (full !== base && !full.startsWith(base + sep)) return null;
    return existsSync(full) && statSync(full).isFile() ? full : null;
  };
  const send = (c: Context, full: string, cache: string) => {
    const ext = extname(full).toLowerCase();
    const stat = statSync(full);
    const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
    if (c.req.header('if-none-match') === etag)
      return c.body(null, 304, { etag, 'cache-control': cache });
    const stream = Readable.toWeb(createReadStream(full)) as ReadableStream;
    return c.body(stream, 200, {
      'content-type': TYPES[ext] ?? 'application/octet-stream',
      'content-length': String(stat.size),
      'cache-control': cache,
      etag,
    });
  };
  return (c: Context) => {
    if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return c.notFound();
    let path: string;
    try {
      path = decodeURIComponent(new URL(c.req.url).pathname);
    } catch {
      return c.text('Bad request', 400);
    }
    const found = path !== '/' ? file(path) : null;
    if (found) {
      const immutable = path.startsWith('/assets/');
      const noCache = /\/(sw\.js|registerSW\.js|manifest\.webmanifest|index\.html)$/.test(path);
      return send(
        c,
        found,
        immutable
          ? 'public, max-age=31536000, immutable'
          : noCache
            ? 'no-cache'
            : 'public, max-age=3600',
      );
    }
    if (extname(path) && !path.endsWith('.html')) return c.notFound();
    const index = file('/index.html');
    return index ? send(c, index, 'no-cache') : c.notFound();
  };
}
