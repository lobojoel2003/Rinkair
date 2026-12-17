#!/usr/bin/env node
// Bundles the server into dist/server.mjs (no runtime node_modules needed) and
// writes dist/THIRD_PARTY_NOTICES.md for the bundled and web dependencies.
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const git = (cmd) => {
  try {
    return execSync(cmd, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return null;
  }
};
const version = process.env.RINKAIR_VERSION || pkg.version;
const buildNumber = process.env.RINKAIR_BUILD || 'local';
const commit = process.env.RINKAIR_COMMIT || git('git rev-parse --short HEAD') || 'unknown';
const builtAt = new Date().toISOString();

mkdirSync(join(root, 'dist'), { recursive: true });
const result = await build({
  entryPoints: [join(here, 'src/index.ts')],
  outfile: join(root, 'dist/server.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  tsconfig: join(here, 'tsconfig.json'),
  sourcemap: 'linked',
  legalComments: 'none',
  metafile: true,
  logLevel: 'info',
  define: {
    __RINKAIR_VERSION__: JSON.stringify(version),
    __RINKAIR_BUILD__: JSON.stringify(buildNumber),
    __RINKAIR_COMMIT__: JSON.stringify(commit),
    __RINKAIR_BUILT_AT__: JSON.stringify(builtAt),
  },
  banner: {
    js: [
      `// Rinkair server v${version} (build ${buildNumber}, ${commit}). AGPL-3.0-or-later.`,
      "import { createRequire as __rinkairRequire } from 'node:module';",
      'const require = __rinkairRequire(import.meta.url);',
    ].join('\n'),
  },
});

// Third-party notices: packages bundled into the server plus the web app's runtime dependencies.
const packages = new Map();
const addPackage = (dir) => {
  const file = join(dir, 'package.json');
  if (!existsSync(file)) return;
  const p = JSON.parse(readFileSync(file, 'utf8'));
  if (!p.name || p.name.startsWith('@rinkair/') || packages.has(p.name)) return;
  const licenseFile = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  packages.set(p.name, {
    name: p.name,
    version: p.version,
    license: typeof p.license === 'string' ? p.license : (p.license?.type ?? 'see package'),
    text: licenseFile ? readFileSync(join(dir, licenseFile), 'utf8').trim() : null,
  });
};
for (const input of Object.keys(result.metafile.inputs)) {
  const m = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(input);
  if (m) addPackage(resolve(process.cwd(), m[1]));
}
for (const name of [
  'preact',
  'workbox-window',
  'workbox-core',
  'workbox-precaching',
  'workbox-routing',
  'workbox-strategies',
  'workbox-expiration',
]) {
  addPackage(join(root, 'node_modules', name));
}
const list = [...packages.values()].sort((a, b) => a.name.localeCompare(b.name));
writeFileSync(
  join(root, 'dist/THIRD_PARTY_NOTICES.md'),
  [
    '# Third-party notices',
    '',
    `Rinkair v${version} includes the following open source packages.`,
    '',
    ...list.flatMap((p) => [
      `## ${p.name} ${p.version} (${p.license})`,
      '',
      p.text ? '```text\n' + p.text + '\n```' : '',
      '',
    ]),
  ].join('\n'),
);
writeFileSync(
  join(root, 'dist/build-info.json'),
  JSON.stringify({ name: 'rinkair', version, build: buildNumber, commit, builtAt }, null, 2) + '\n',
);
console.log(
  `[build] rinkair v${version} build ${buildNumber} (${commit}); ${list.length} third-party packages noted`,
);
