#!/usr/bin/env node
/**
 * Regenerates the README screenshots in docs/images from a demo install.
 *   npm run build && npm run screenshots
 * Starts dist/server.mjs with demo data on a temporary database, with the
 * clock set to a busy Saturday afternoon, and drives Chromium with Playwright.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'docs/images');
const port = 8097;
const base = `http://localhost:${port}`;
// Saturday 19 December 2026, 4:24 pm in Minneapolis: four minutes after a planned check fell due.
const demoNow = '2026-12-19T22:24:00.000Z';
const dataDir = mkdtempSync(join(tmpdir(), 'rinkair-shots-'));

const server = spawn(
  process.execPath,
  ['--disable-warning=ExperimentalWarning', join(root, 'dist/server.mjs')],
  {
    env: {
      ...process.env,
      PORT: String(port),
      RINKAIR_DATA_DIR: dataDir,
      RINKAIR_DEMO: '1',
      RINKAIR_DEMO_NOW: demoNow,
      RINKAIR_SCHEDULER: '0',
      RINKAIR_LOG_REQUESTS: '0',
    },
    stdio: ['ignore', 'inherit', 'inherit'],
  },
);
const cleanup = () => {
  server.kill();
  rmSync(dataDir, { recursive: true, force: true });
};
process.on('exit', cleanup);

for (let i = 0; i < 50; i++) {
  try {
    if ((await fetch(`${base}/api/health`)).ok) break;
  } catch {
    /* starting */
  }
  await new Promise((r) => setTimeout(r, 200));
}

const browser = await chromium.launch();
const login = async (context) => {
  const res = await context.request.post(`${base}/api/auth/login`, {
    data: { email: 'demo@rinkair.app', password: 'rinkair-demo' },
  });
  if (!res.ok()) throw new Error('login failed');
};
const desktop = await browser.newContext({
  viewport: { width: 1280, height: 860 },
  deviceScaleFactor: 2,
  colorScheme: 'light',
});
const phone = await browser.newContext({ ...devices['iPhone 13'], colorScheme: 'light' });
for (const ctx of [desktop, phone]) {
  await ctx.clock.install({ time: new Date(demoNow) });
  await login(ctx);
}
const rinkId = (await (await desktop.request.get(`${base}/api/rinks`)).json()).rinks[0].id;
const settle = async (page) => {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(400);
};
const shot = async (page, name, opts = {}) => {
  await settle(page);
  await page.screenshot({ path: join(out, `${name}.png`), ...opts });
  console.log(`  docs/images/${name}.png`);
};

const d = await desktop.newPage();
const p = await phone.newPage();

await d.goto(`${base}/rinks/${rinkId}`);
await shot(d, 'dashboard');
await p.goto(`${base}/rinks/${rinkId}`);
await shot(p, 'mobile-dashboard');

await p.goto(`${base}/rinks/${rinkId}/record`);
await settle(p);
const inputs = p.locator('.reading input[inputmode="decimal"]');
const values = ['11', '0.12', '13', '0.14', '17', '0.18'];
for (let i = 0; i < values.length; i++) await inputs.nth(i).fill(values[i]);
await p.evaluate(() =>
  window.scrollTo(
    0,
    document.querySelector('.reading').getBoundingClientRect().top + window.scrollY - 76,
  ),
);
await shot(p, 'mobile-record');

await d.goto(`${base}/rinks/${rinkId}/schedule`);
await shot(d, 'schedule');
await d.goto(`${base}/rinks/${rinkId}/history`);
await shot(d, 'history', { fullPage: true });
await p.goto(`${base}/p/lakeside-rink-1`);
await shot(p, 'public-green');
await d.goto(`${base}/p/lakeside-rink-1/sign`);
await d.setViewportSize({ width: 900, height: 1180 });
await shot(d, 'door-sign');
await d.setViewportSize({ width: 1280, height: 860 });
await d.goto(`${base}/rules/mn`);
await shot(d, 'rule-pack');

// A red response: a high reading, then a retest five minutes later that is still high.
const first = await desktop.request.post(`${base}/api/rinks/${rinkId}/checks`, {
  data: {
    clientId: 'shots-first',
    takenAt: new Date(Date.parse(demoNow) - 6 * 60_000).toISOString(),
    readings: [
      { location: 'Center line, board height', coPpm: 91, no2Ppm: 0.9 },
      { location: 'Home bench', coPpm: 94, no2Ppm: 1.0 },
      { location: 'Resurfacer door', coPpm: 102, no2Ppm: 1.2 },
    ],
    notes: 'Blue haze over the ice after three back-to-back resurfacings.',
  },
});
if (!first.ok()) throw new Error(await first.text());
await p.goto(`${base}/rinks/${rinkId}/record?retest=1`);
await settle(p);
const retest = ['88', '0.9', '90', '1.0', '97', '1.1'];
for (let i = 0; i < retest.length; i++)
  await p.locator('.reading input[inputmode="decimal"]').nth(i).fill(retest[i]);
await p.getByRole('button', { name: 'Save check' }).click();
await p.waitForURL(/incidents/);
for (const label of [
  'Clear the ice and evacuate everyone',
  'Call the local fire department',
  'Park the resurfacer and edger and shut off the engines',
]) {
  await p.getByRole('checkbox', { name: label }).check();
  await p.waitForTimeout(300);
}
await p.evaluate(() => window.scrollTo(0, 0));
await shot(p, 'mobile-response');
await d.goto(p.url());
await shot(d, 'response', { fullPage: true });
await p.goto(`${base}/p/lakeside-rink-1`);
await shot(p, 'public-red');
await d.goto(`${base}/rinks/${rinkId}/report?from=2026-11-01&to=2026-12-19`);
await shot(d, 'report');

await browser.close();
cleanup();
process.exit(0);
