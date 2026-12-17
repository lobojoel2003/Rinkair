#!/usr/bin/env node
// Builds (if needed) and starts Rinkair with demo data on a throwaway database.
import { spawnSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
if (!existsSync(join(root, 'dist/server.mjs')))
  spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
const dir = mkdtempSync(join(tmpdir(), 'rinkair-demo-'));
console.log(`Demo database in ${dir}. Sign in as demo@rinkair.app / rinkair-demo`);
spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(root, 'dist/server.mjs')], {
  stdio: 'inherit',
  env: { ...process.env, RINKAIR_DEMO: '1', RINKAIR_DATA_DIR: dir },
});
