import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@rinkair/rules': r('./packages/rules/src/index.ts'),
      '@rinkair/core': r('./packages/core/src/index.ts'),
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.{ts,tsx}'],
    environment: 'node',
    execArgv: ['--disable-warning=ExperimentalWarning'],
    coverage: {
      provider: 'v8',
      include: [
        'packages/*/src/**',
        'apps/server/src/**',
        'apps/web/src/lib/**',
        'apps/web/src/bluetooth/**',
      ],
      reporter: ['text-summary', 'lcov', 'html'],
    },
  },
});
