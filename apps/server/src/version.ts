declare const __RINKAIR_VERSION__: string | undefined;
declare const __RINKAIR_BUILD__: string | undefined;
declare const __RINKAIR_COMMIT__: string | undefined;
declare const __RINKAIR_BUILT_AT__: string | undefined;

/** Build metadata, injected by esbuild at bundle time (see build.mjs). */
export const VERSION = {
  version:
    typeof __RINKAIR_VERSION__ === 'string'
      ? __RINKAIR_VERSION__
      : (process.env.RINKAIR_VERSION ?? '0.0.0-dev'),
  build:
    typeof __RINKAIR_BUILD__ === 'string'
      ? __RINKAIR_BUILD__
      : (process.env.RINKAIR_BUILD ?? 'dev'),
  commit:
    typeof __RINKAIR_COMMIT__ === 'string'
      ? __RINKAIR_COMMIT__
      : (process.env.RINKAIR_COMMIT ?? 'local'),
  builtAt: typeof __RINKAIR_BUILT_AT__ === 'string' ? __RINKAIR_BUILT_AT__ : null,
};
