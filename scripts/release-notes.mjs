#!/usr/bin/env node
// Prints the CHANGELOG section for a version (used by the release workflow).
//   node scripts/release-notes.mjs 1.0.0
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const version = (process.argv[2] ?? '').replace(/^v/, '');
const text = readFileSync(fileURLToPath(new URL('../CHANGELOG.md', import.meta.url)), 'utf8');
const start = text.indexOf(`## [${version}]`);
if (!version || start < 0) {
  console.error(`No CHANGELOG section for ${version}`);
  process.exit(1);
}
const rest = text.slice(start);
const next = rest.indexOf('\n## [', 1);
const section = (next > 0 ? rest.slice(0, next) : rest).split('\n').slice(1).join('\n').trim();
const links = text.match(/^\[[^\]]+\]: .*$/gm) ?? [];
process.stdout.write(
  `${section}\n${links.filter((l) => l.startsWith(`[${version}]`)).join('\n')}\n`,
);
