#!/usr/bin/env node
/**
 * Packs the built app into release/rinkair-<version>.tar.gz (+ .zip) and the
 * rule packs into an npm tarball, and writes SHA256SUMS.
 *   npm run build && npm run build:rules && node scripts/package-release.mjs
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const out = join(root, 'release');
const name = `rinkair-${version}`;
const stage = join(out, name);
if (!existsSync(join(root, 'dist/server.mjs'))) throw new Error('Run npm run build first');
rmSync(out, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });

cpSync(join(root, 'dist'), stage, { recursive: true });
for (const f of ['README.md', 'LICENSE', 'CHANGELOG.md', '.env.example'])
  cpSync(join(root, f), join(stage, f));
writeFileSync(
  join(stage, 'package.json'),
  JSON.stringify(
    {
      name: 'rinkair',
      version,
      private: true,
      type: 'module',
      license: 'AGPL-3.0-or-later',
      engines: { node: '>=22.13' },
      scripts: { start: 'node --disable-warning=ExperimentalWarning server.mjs' },
    },
    null,
    2,
  ) + '\n',
);
writeFileSync(
  join(stage, 'START.txt'),
  `Rinkair ${version}\n\nRequires Node.js 22.13 or newer.\n\n  node --disable-warning=ExperimentalWarning server.mjs\n\nThen open http://localhost:8080. Settings: see .env.example.\n`,
);

execFileSync('tar', ['-czf', `${name}.tar.gz`, name], { cwd: out });
execFileSync('zip', ['-qr', `${name}.zip`, name], { cwd: out });
rmSync(stage, { recursive: true });

// Rule packs as an npm tarball (Apache-2.0).
execFileSync('npm', ['pack', '--pack-destination', out], {
  cwd: join(root, 'packages/rules'),
  stdio: 'inherit',
});

const sums = readdirSync(out)
  .filter((f) => !f.endsWith('SHA256SUMS'))
  .sort()
  .map(
    (f) =>
      `${createHash('sha256')
        .update(readFileSync(join(out, f)))
        .digest('hex')}  ${f}`,
  );
writeFileSync(join(out, 'SHA256SUMS'), sums.join('\n') + '\n');
console.log(sums.join('\n'));
