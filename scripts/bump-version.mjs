#!/usr/bin/env node
/**
 * Sets one version across the monorepo and opens a CHANGELOG section.
 *   npm run release:bump -- 1.1.0
 * Then commit, tag vX.Y.Z and push the tag: the release workflow does the rest.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version ?? '')) {
  console.error('Usage: npm run release:bump -- <semver>, e.g. 1.1.0');
  process.exit(1);
}
const root = fileURLToPath(new URL('..', import.meta.url));
const files = [
  'package.json',
  'packages/rules/package.json',
  'packages/core/package.json',
  'apps/server/package.json',
  'apps/web/package.json',
];
for (const f of files) {
  const path = root + f;
  const pkg = JSON.parse(readFileSync(path, 'utf8'));
  pkg.version = version;
  for (const key of ['dependencies', 'devDependencies']) {
    for (const dep of Object.keys(pkg[key] ?? {}))
      if (dep.startsWith('@rinkair/')) pkg[key][dep] = version;
  }
  writeFileSync(path, JSON.stringify(pkg, null, 2) + '\n');
  console.log(`${f} → ${version}`);
}
const changelog = root + 'CHANGELOG.md';
const text = readFileSync(changelog, 'utf8');
if (!text.includes(`## [${version}]`)) {
  const today = new Date().toISOString().slice(0, 10);
  writeFileSync(
    changelog,
    text.replace(
      '## [Unreleased]',
      `## [Unreleased]\n\n## [${version}] - ${today}\n\n### Added\n\n- `,
    ),
  );
  console.log(`CHANGELOG.md: added a section for ${version}; fill it in before tagging.`);
}
console.log('Next: npm install (to refresh the lockfile), commit, then git tag v' + version);
