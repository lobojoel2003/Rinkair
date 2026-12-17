import { serve } from '@hono/node-server';
import { createApp } from './app';
import { loadConfig } from './config';
import { Db } from './db/database';
import { Store } from './db/store';
import { seedDemo } from './demo';
import { PushService } from './push';
import { startScheduler } from './scheduler';
import { VERSION } from './version';

const config = loadConfig();
const db = new Db(config.databasePath);
const store = new Store(db);
// Demo installs can start their clock at a fixed moment (for training and screenshots).
const demoStart =
  config.demo && process.env.RINKAIR_DEMO_NOW ? Date.parse(process.env.RINKAIR_DEMO_NOW) : NaN;
const bootedAt = Date.now();
const now = Number.isFinite(demoStart)
  ? () => new Date(demoStart + (Date.now() - bootedAt))
  : () => new Date();
if (config.demo && store.countUsers() === 0) {
  await seedDemo(store, now());
  console.info('[rinkair] demo data loaded: sign in as demo@rinkair.app / rinkair-demo');
}
const push = new PushService(store, config.vapidSubject);
const app = createApp({ store, config, push, now });
const stopScheduler = config.scheduler ? startScheduler(store, push, now) : () => undefined;

const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
  console.info(
    `[rinkair] v${VERSION.version} (build ${VERSION.build}, ${VERSION.commit}) listening on http://${info.address === '0.0.0.0' ? 'localhost' : info.address}:${info.port}`,
  );
  console.info(
    `[rinkair] database ${config.databasePath}${config.staticDir ? `, web app ${config.staticDir}` : ', API only'}`,
  );
});

let closing = false;
function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  console.info(`[rinkair] ${signal} received, shutting down`);
  stopScheduler();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
