#!/usr/bin/env node
// Rasterises apps/web/public/icons/icon.svg into the PNG icons the PWA manifest needs.
// Usage: node scripts/icons.mjs   (uses Playwright's Chromium)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const dir = fileURLToPath(new URL('../apps/web/public/icons/', import.meta.url));
const svg = readFileSync(`${dir}icon.svg`, 'utf8');
const inner = svg.replace(/<rect width="512" height="512" rx="112"[^>]*>/, '');
const maskable = inner.replace('<defs>', '<defs>').replace('role="img"', 'role="img"');

const browser = await chromium.launch();
const page = await browser.newPage();
async function render(file, size, html) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${html}</body></html>`,
  );
  await page.screenshot({
    path: `${dir}${file}`,
    omitBackground: true,
    clip: { x: 0, y: 0, width: size, height: size },
  });
  console.log(`wrote ${file}`);
}
const sized = (s, size) => s.replace('<svg ', `<svg width="${size}" height="${size}" `);
// Full-bleed background with the artwork inside the maskable safe zone (80%).
const bleed = (size) =>
  `<div style="width:${size}px;height:${size}px;background:linear-gradient(135deg,#0b2f4d,#0e6fb8);display:grid;place-items:center">${sized(maskable, Math.round(size * 0.8))}</div>`;

await render('icon-192.png', 192, sized(svg, 192));
await render('icon-512.png', 512, sized(svg, 512));
await render('icon-maskable-512.png', 512, bleed(512));
await render('apple-touch-icon.png', 180, bleed(180));
await browser.close();
