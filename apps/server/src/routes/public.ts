import { addDays, buildIcs, localDate } from '@rinkair/core';
import { packOrDefault, type Level } from '@rinkair/rules';
import { type Context, Hono } from 'hono';
import { encode } from 'uqr';
import { type AppEnv, type Deps, baseUrl } from '../context';
import { planFor } from '../services/plan';
import type { Check, Rink } from '../types';

const STALE_DAYS = 7;

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

/** Compact SVG QR code (one path, crisp edges, quiet zone included). */
export function qrSvg(text: string, options: { size?: number; label?: string } = {}): string {
  const qr = encode(text, { ecc: 'M', border: 2 });
  const n = qr.size;
  let d = '';
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (qr.data[y]![x]) {
        let w = 1;
        while (x + w < n && qr.data[y]![x + w]) w++;
        d += `M${x} ${y}h${w}v1h-${w}z`;
        x += w;
      } else x++;
    }
  }
  const size = options.size ?? 256;
  const title = options.label ? `<title>${escapeHtml(options.label)}</title>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img">${title}<rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#0b1f33"/></svg>`;
}

interface PublicStatus {
  rink: { name: string; facility: string | null };
  state: Level | 'none' | 'stale';
  headline: string;
  message: string;
  checkedAt: string | null;
  values: { coPpm: number | null; no2Ppm: number | null } | null;
  limits: { coPpm: number | null; no2Ppm: number | null };
  rule: { name: string; citation: string; kind: string };
  response: { level: 'amber' | 'red'; since: string } | null;
  nextCheck: string | null;
}

export function publicStatus(deps: Deps, rink: Rink): PublicStatus {
  const { store } = deps;
  const now = deps.now();
  const pack = packOrDefault(rink.rulePack);
  const latest: Check | null = store.latestCheck(rink.id);
  const open = store.openIncident(rink.id);
  const action = (p: 'co' | 'no2') =>
    pack.limits[p].bands.filter(
      (b) => b.level === 'amber' && !b.sustainedMinutes && !b.consecutive,
    )[0]?.threshold ?? null;
  const today = localDate(now, rink.timezone);
  const { planned } = planFor(store, rink, today, addDays(today, 7), now);
  const next = planned.find((p) => p.status === 'upcoming' || p.status === 'due');

  let state: PublicStatus['state'];
  let headline: string;
  let message: string;
  if (open?.level === 'red') {
    state = 'red';
    headline = 'Ice closed for air quality';
    message =
      'A reading reached the evacuation level. The ice has been cleared while staff ventilate the rink and retest the air.';
  } else if (open) {
    state = 'amber';
    headline = 'Air quality action under way';
    message =
      'A reading was above the action level. Staff are increasing ventilation, have parked the ice equipment and are retesting.';
  } else if (!latest) {
    state = 'none';
    headline = 'No reading yet';
    message = 'This rink has not recorded an air quality reading in Rinkair yet.';
  } else if (now.getTime() - Date.parse(latest.takenAt) > STALE_DAYS * 86400_000) {
    state = 'stale';
    headline = 'No recent reading';
    message = `The last reading is more than ${STALE_DAYS} days old. Ask staff for the latest air quality record.`;
  } else {
    state = 'green';
    headline = 'Air quality within limits';
    message = `The latest reading was within the ${pack.kind === 'regulation' ? `${pack.name} limits` : 'recommended limits'} for carbon monoxide and nitrogen dioxide.`;
  }
  return {
    rink: { name: rink.name, facility: rink.facility },
    state,
    headline,
    message,
    checkedAt: latest?.takenAt ?? null,
    values: latest && rink.publicShowValues ? { coPpm: latest.coMax, no2Ppm: latest.no2Max } : null,
    limits: { coPpm: action('co'), no2Ppm: action('no2') },
    rule: { name: pack.name, citation: pack.citation, kind: pack.kind },
    response: open ? { level: open.level, since: open.openedAt } : null,
    nextCheck: next?.dueAt ?? null,
  };
}

function ago(iso: string, now: Date): string {
  const mins = Math.round((now.getTime() - Date.parse(iso)) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} days ago`;
}

const COLORS: Record<PublicStatus['state'], { bg: string; fg: string; icon: string }> = {
  green: {
    bg: '#0f7b45',
    fg: '#ffffff',
    icon: '<path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/>',
  },
  amber: {
    bg: '#f2a900',
    fg: '#1d1300',
    icon: '<path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>',
  },
  red: {
    bg: '#c62828',
    fg: '#ffffff',
    icon: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/>',
  },
  none: {
    bg: '#5b6b7c',
    fg: '#ffffff',
    icon: '<path d="M11 18h2v-2h-2v2zm1-16a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm0-14a4 4 0 0 0-4 4h2a2 2 0 1 1 4 0c0 2-3 1.75-3 5h2c0-2.25 3-2.5 3-5a4 4 0 0 0-4-4z"/>',
  },
  stale: {
    bg: '#5b6b7c',
    fg: '#ffffff',
    icon: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/>',
  },
};

const BASE_CSS = `
:root{color-scheme:light dark;--bg:#f4f7fb;--card:#fff;--ink:#0b1f33;--muted:#4a5d72;--line:#dbe3ec}
@media (prefers-color-scheme:dark){:root{--bg:#0a1420;--card:#12202f;--ink:#e8f0f8;--muted:#9fb3c8;--line:#24364a}}
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--ink)}
main{max-width:560px;margin:0 auto;padding:20px 16px 40px}
header{display:flex;align-items:center;gap:10px;margin-bottom:16px}header img{width:36px;height:36px}
h1{font-size:1.35rem;margin:0;line-height:1.2}.sub{color:var(--muted);font-size:.95rem;margin:0}
.status{border-radius:18px;padding:22px;display:flex;gap:16px;align-items:flex-start}
.status svg{flex:none;width:48px;height:48px;fill:currentColor}
.status h2{margin:0 0 6px;font-size:1.5rem;line-height:1.2}.status p{margin:0}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;margin-top:14px}
.values{display:grid;grid-template-columns:1fr 1fr;gap:12px}.value b{display:block;font-size:1.6rem;font-variant-numeric:tabular-nums}
.value span{color:var(--muted);font-size:.9rem}dl{margin:0}dt{font-weight:600}dd{margin:0 0 10px;color:var(--muted)}
footer{margin-top:24px;color:var(--muted);font-size:.85rem;text-align:center}a{color:inherit}
`;

function renderStatusPage(s: PublicStatus, rink: Rink, now: Date, base: string): string {
  const c = COLORS[s.state];
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: rink.timezone,
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const checked = s.checkedAt
    ? `Last checked ${escapeHtml(ago(s.checkedAt, now))} · ${escapeHtml(fmt.format(new Date(s.checkedAt)))}`
    : 'No readings recorded';
  const values = s.values
    ? `<div class="card values">
        <div class="value"><span>Carbon monoxide (CO)</span><b>${s.values.coPpm ?? '–'} <small>ppm</small></b><span>Action level: above ${s.limits.coPpm ?? '–'} ppm</span></div>
        <div class="value"><span>Nitrogen dioxide (NO₂)</span><b>${s.values.no2Ppm ?? '–'} <small>ppm</small></b><span>Action level: above ${s.limits.no2Ppm ?? '–'} ppm</span></div>
      </div>`
    : '';
  const next =
    s.nextCheck && !s.response
      ? `<p class="sub">Next scheduled check: ${escapeHtml(fmt.format(new Date(s.nextCheck)))}</p>`
      : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="120">
<title>${escapeHtml(s.headline)} · ${escapeHtml(rink.name)}</title>
<meta name="description" content="Latest air quality reading for ${escapeHtml(rink.name)}">
<meta name="theme-color" content="${c.bg}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>${BASE_CSS}</style></head>
<body><main>
<header><img src="/icons/icon.svg" alt=""><div><h1>${escapeHtml(rink.name)}</h1>${rink.facility ? `<p class="sub">${escapeHtml(rink.facility)}</p>` : ''}</div></header>
<section class="status" style="background:${c.bg};color:${c.fg}" aria-live="polite">
<svg viewBox="0 0 24 24" aria-hidden="true">${c.icon}</svg>
<div><h2>${escapeHtml(s.headline)}</h2><p>${escapeHtml(s.message)}</p></div></section>
<div class="card"><p style="margin:0">${checked}</p>${next}</div>
${values}
<div class="card"><dl>
<dt>What is measured?</dt><dd>Ice resurfacers and edgers that burn propane or gasoline give off carbon monoxide and nitrogen dioxide. Staff measure both gases on the ice 20 minutes after resurfacing.</dd>
<dt>Which limits?</dt><dd>${escapeHtml(s.rule.name)}${s.rule.kind === 'regulation' ? ` (${escapeHtml(s.rule.citation)})` : ' — voluntary guidance'}.</dd>
<dt>Feeling unwell?</dt><dd>Headache, dizziness, nausea or shortness of breath at the rink: tell staff, get fresh air, and call 911 if symptoms are serious.</dd>
<dt>Records</dt><dd>Ask at the front desk to see the full air quality log.</dd>
</dl></div>
<footer>This page refreshes every 2 minutes · <a href="${escapeHtml(`${base}/p/${rink.publicSlug}.json`)}">JSON</a> · Powered by <a href="https://github.com/lobojoel2003/Rinkair">Rinkair</a></footer>
</main></body></html>`;
}

function renderSign(rink: Rink, url: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Air quality sign · ${escapeHtml(rink.name)}</title>
<style>
@page{size:letter portrait;margin:0.6in}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#0b1f33;background:#fff}
.sign{max-width:7.3in;margin:0 auto;padding:0.4in 0;text-align:center}
.brand{display:inline-flex;align-items:center;gap:10px;font-weight:700;font-size:20px;color:#0e5a8a}
.brand img{width:40px;height:40px}
h1{font-size:44px;line-height:1.1;margin:28px 0 12px}
p.lead{font-size:22px;margin:0 0 28px;color:#33475b}
.qr{display:inline-block;padding:18px;border:6px solid #0e5a8a;border-radius:24px}
.qr svg{display:block;width:4.2in;height:4.2in}
.url{font-size:18px;margin-top:18px;word-break:break-all;color:#33475b}
.legend{display:flex;justify-content:center;gap:24px;margin-top:28px;font-size:18px}
.dot{display:inline-block;width:18px;height:18px;border-radius:50%;vertical-align:-3px;margin-right:6px}
.rink{margin-top:24px;font-size:20px;font-weight:600}
.print{margin:24px auto;display:block;font-size:16px;padding:10px 18px;border-radius:8px;border:1px solid #0e5a8a;background:#0e5a8a;color:#fff;cursor:pointer}
@media print{.print{display:none}}
</style></head>
<body><div class="sign">
<div class="brand"><img src="/icons/icon.svg" alt="">Rinkair</div>
<h1>Scan to see the latest air quality reading</h1>
<p class="lead">We test this rink for carbon monoxide and nitrogen dioxide after ice resurfacing.</p>
<div class="qr">${qrSvg(url, { label: `QR code for ${url}` })}</div>
<div class="url">${escapeHtml(url)}</div>
<div class="legend"><span><i class="dot" style="background:#0f7b45"></i>Within limits</span><span><i class="dot" style="background:#f2a900"></i>Action under way</span><span><i class="dot" style="background:#c62828"></i>Ice closed</span></div>
<div class="rink">${escapeHtml(rink.name)}${rink.facility ? ` · ${escapeHtml(rink.facility)}` : ''}</div>
</div>
<button class="print" type="button" onclick="window.print()">Print this sign</button>
</body></html>`;
}

export function publicRoutes(deps: Deps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const find = (slug: string) => {
    const rink = deps.store.getRinkBySlug(slug.toLowerCase());
    return rink && rink.publicEnabled ? rink : null;
  };
  const missing = (c: Context) =>
    c.html(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found</title><style>${BASE_CSS}</style></head><body><main><h1>Rink not found</h1><p class="sub">This air quality page does not exist or is turned off.</p></main></body></html>`,
      404,
    );

  app.get('/:slug{[a-z0-9-]+\\.json}', (c) => {
    const rink = find(c.req.param('slug').replace(/\.json$/, ''));
    if (!rink) return c.json({ error: { code: 'not_found', message: 'Rink not found' } }, 404);
    // Never let a cached "green" hide an open response.
    c.header('cache-control', 'no-cache');
    c.header('access-control-allow-origin', '*');
    return c.json(publicStatus(deps, rink));
  });

  app.get('/:slug/qr.svg', (c) => {
    const rink = find(c.req.param('slug'));
    if (!rink) return c.text('Not found', 404);
    const url = `${baseUrl(c, deps.config)}/p/${rink.publicSlug}`;
    return c.body(
      qrSvg(url, {
        label: `Air quality for ${rink.name}`,
        size: Number(c.req.query('size') ?? 256) || 256,
      }),
      200,
      {
        'content-type': 'image/svg+xml; charset=utf-8',
        'cache-control': 'public, max-age=3600',
      },
    );
  });

  app.get('/:slug/sign', (c) => {
    const rink = find(c.req.param('slug'));
    if (!rink) return missing(c);
    c.header(
      'content-security-policy',
      "default-src 'self'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    );
    return c.html(renderSign(rink, `${baseUrl(c, deps.config)}/p/${rink.publicSlug}`));
  });

  app.get('/:slug', (c) => {
    const rink = find(c.req.param('slug'));
    if (!rink) return missing(c);
    c.header('cache-control', 'no-cache');
    return c.html(
      renderStatusPage(publicStatus(deps, rink), rink, deps.now(), baseUrl(c, deps.config)),
    );
  });

  return app;
}

/** Private iCalendar feed of planned checks for staff calendars. */
export function feedRoutes(deps: Deps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.get('/:file{[A-Za-z0-9_-]+\\.ics}', (c) => {
    const token = c.req.param('file').replace(/\.ics$/, '');
    const rink = deps.store.getRinkByFeedToken(token);
    if (!rink) return c.text('Not found', 404);
    const now = deps.now();
    const pack = packOrDefault(rink.rulePack);
    const today = localDate(now, rink.timezone);
    const { planned } = planFor(deps.store, rink, addDays(today, -7), addDays(today, 42), now);
    const base = baseUrl(c, deps.config);
    const ics = buildIcs({
      name: `Air checks · ${rink.name}`,
      now,
      refreshMinutes: 60,
      events: planned.map((p) => ({
        uid: `${rink.id}-${p.resurfacingAt}@rinkair`,
        start: new Date(p.dueAt),
        end: new Date(p.windowEndAt),
        summary: `${p.status === 'done' ? '✓ ' : ''}Air check · ${rink.name}`,
        description: `${pack.schedule.minutesAfterResurfacing} minutes after the ${p.resurfacingLocalTime} ${p.machine === 'edger' ? 'edging' : 'resurfacing'}${p.label ? ` (${p.label})` : ''}. ${p.reason}. ${pack.schedule.locations.guidance}`,
        url: `${base}/rinks/${rink.id}/record?resurfacing=${encodeURIComponent(p.resurfacingAt)}`,
        ...(p.status === 'done' ? {} : { alarmMinutesBefore: 0 }),
      })),
    });
    return c.body(ics, 200, {
      'content-type': 'text/calendar; charset=utf-8',
      'cache-control': 'private, max-age=300',
    });
  });
  return app;
}
