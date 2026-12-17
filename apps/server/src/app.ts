import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie } from 'hono/cookie';
import { SESSION_COOKIE, hashToken } from './auth';
import { type AppEnv, type Deps, baseUrl } from './context';
import { HttpError } from './errors';
import { apiRoutes } from './routes/api';
import { feedRoutes, publicRoutes } from './routes/public';
import { serveStatic } from './static';

const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function createApp(deps: Deps): Hono<AppEnv> {
  const { store, config } = deps;
  const app = new Hono<AppEnv>();

  app.use('*', async (c, next) => {
    const started = performance.now();
    await next();
    c.res.headers.set('x-content-type-options', 'nosniff');
    c.res.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
    c.res.headers.set('x-frame-options', 'DENY');
    c.res.headers.set(
      'permissions-policy',
      'bluetooth=(self), camera=(), microphone=(), geolocation=(), payment=()',
    );
    if (!c.res.headers.has('content-security-policy'))
      c.res.headers.set('content-security-policy', CSP);
    if (baseUrl(c, config).startsWith('https://')) {
      c.res.headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
    }
    if (config.logRequests && c.req.path.startsWith('/api/') && c.req.path !== '/api/health') {
      console.info(
        `${c.req.method} ${c.req.path} ${c.res.status} ${Math.round(performance.now() - started)}ms`,
      );
    }
  });

  app.use('/api/*', async (c, next) => {
    const token = getCookie(c, SESSION_COOKIE);
    const hash = token ? hashToken(token) : null;
    c.set('sessionHash', hash);
    c.set('user', hash ? store.sessionUser(hash) : null);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      // Cookies are SameSite=Lax; additionally refuse cross-origin writes.
      const origin = c.req.header('origin');
      if (origin && origin !== baseUrl(c, config) && origin !== new URL(c.req.url).origin) {
        throw new HttpError(403, 'bad_origin', 'Cross-origin requests are not allowed');
      }
    }
    c.header('cache-control', 'no-store');
    await next();
  });

  app.use(
    '/api/*',
    bodyLimit({
      maxSize: 3 * 1024 * 1024,
      onError: () => {
        throw new HttpError(413, 'too_large', 'Request body is too large');
      },
    }),
  );

  app.route('/api', apiRoutes(deps));
  app.all('/api/*', () => {
    throw new HttpError(404, 'not_found', 'No such API endpoint');
  });
  app.route('/p', publicRoutes(deps));
  app.route('/feeds', feedRoutes(deps));

  if (config.staticDir) {
    app.get('*', serveStatic(config.staticDir));
  } else {
    app.get('/', (c) =>
      c.text(
        'Rinkair API is running. Build the web app (npm run build) or use the Vite dev server on port 5173.',
      ),
    );
  }

  app.onError((err, c) => {
    if (err instanceof HttpError) {
      return c.json(
        { error: { code: err.code, message: err.message, details: err.details } },
        err.status,
      );
    }
    console.error(err);
    return c.json({ error: { code: 'internal', message: 'Something went wrong' } }, 500);
  });

  return app;
}
