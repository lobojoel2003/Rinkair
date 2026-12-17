#!/usr/bin/env node
// Runs the API (tsx watch, port 8080) and the Vite dev server (port 5173) together.
import { spawn } from 'node:child_process';

const procs = [
  spawn('npm', ['run', 'dev', '-w', '@rinkair/server'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      RINKAIR_DEMO: process.env.RINKAIR_DEMO ?? '1',
      NODE_OPTIONS: '--disable-warning=ExperimentalWarning',
    },
  }),
  spawn('npm', ['run', 'dev', '-w', '@rinkair/web'], { stdio: 'inherit' }),
];
const stop = () => procs.forEach((p) => p.kill('SIGTERM'));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const p of procs) p.on('exit', (code) => code && stop());
