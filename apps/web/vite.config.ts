import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const pkg = JSON.parse(readFileSync(r('../../package.json'), 'utf8')) as { version: string };
const commit =
  process.env.RINKAIR_COMMIT ||
  (() => {
    try {
      return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
        .toString()
        .trim();
    } catch {
      return 'local';
    }
  })();
const api = process.env.RINKAIR_API ?? 'http://localhost:8080';

export default defineConfig({
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/*.svg', 'icons/*.png', 'push-handler.js'],
      manifest: {
        id: '/',
        name: 'Rinkair: rink air quality checks',
        short_name: 'Rinkair',
        description:
          'Know when to test, record CO and NO₂ readings, and follow the response checklist when they are high.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#0b1f33',
        theme_color: '#0b3a5c',
        categories: ['health', 'utilities', 'productivity'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
        shortcuts: [
          {
            name: 'Record a check',
            url: '/record',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/p\//, /^\/feeds\//],
        importScripts: ['/push-handler.js'],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url, request }) =>
              url.pathname.startsWith('/api/') &&
              request.method === 'GET' &&
              !url.pathname.endsWith('.csv'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'rinkair-api',
              networkTimeoutSeconds: 5,
              expiration: { maxEntries: 200, maxAgeSeconds: 7 * 24 * 3600 },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@rinkair/rules': r('../../packages/rules/src/index.ts'),
      '@rinkair/core': r('../../packages/core/src/index.ts'),
    },
  },
  define: {
    __RINKAIR_VERSION__: JSON.stringify(process.env.RINKAIR_VERSION || pkg.version),
    __RINKAIR_BUILD__: JSON.stringify(process.env.RINKAIR_BUILD || 'local'),
    __RINKAIR_COMMIT__: JSON.stringify(commit),
  },
  server: {
    port: 5173,
    proxy: { '/api': api, '/p/': api, '/feeds': api },
  },
  build: {
    outDir: r('../../dist/public'),
    emptyOutDir: true,
    sourcemap: true,
    target: 'es2022',
  },
});
