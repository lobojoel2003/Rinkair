import { useCallback, useEffect, useState } from 'preact/hooks';
import { Layout } from './components/layout';
import { Spinner, ToastProvider } from './components/ui';
import { AppContext, type AppState } from './context';
import { ApiError, get, isNetworkError, onUnauthenticated, post } from './lib/api';
import { match, navigate, useLocation } from './lib/router';
import { CheckPage } from './pages/check';
import { DashboardPage } from './pages/dashboard';
import { HistoryPage } from './pages/history';
import { IncidentPage } from './pages/incident';
import { LoginPage } from './pages/login';
import { RecordPage } from './pages/record';
import { ReportPage } from './pages/report';
import { RinkSettingsPage } from './pages/rink-settings';
import { RulePackPage } from './pages/rule-pack';
import { SchedulePage } from './pages/schedule';
import { SettingsPage } from './pages/settings';
import { SetupPage } from './pages/setup';
import type { Meta, RinkDto, User } from './types';

type Phase = 'loading' | 'setup' | 'login' | 'ready' | 'offline';
const RINK_KEY = 'rinkair.rink';

export function App() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [meta, setMeta] = useState<Meta | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [rinks, setRinks] = useState<RinkDto[]>([]);
  const [rinkId, setRinkId] = useState<string | null>(() => localStorage.getItem(RINK_KEY));

  const loadRinks = useCallback(async () => {
    const { rinks } = await get<{ rinks: RinkDto[] }>('/rinks');
    setRinks(rinks);
  }, []);

  const boot = useCallback(async () => {
    try {
      const m = await get<Meta>('/meta');
      setMeta(m);
      if (m.needsSetup) return setPhase('setup');
      const me = await get<{ user: User }>('/auth/me');
      setUser(me.user);
      await loadRinks();
      setPhase('ready');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setPhase('login');
      else if (isNetworkError(err)) setPhase('offline');
      else setPhase('login');
    }
  }, [loadRinks]);

  useEffect(() => {
    void boot();
    return onUnauthenticated(() => {
      setUser(null);
      setPhase('login');
    });
  }, [boot]);

  const selectRink = useCallback((id: string) => {
    localStorage.setItem(RINK_KEY, id);
    setRinkId(id);
  }, []);

  const rink = rinks.find((r) => r.id === rinkId) ?? rinks[0] ?? null;

  if (phase === 'loading') return <Spinner label="Starting Rinkair" />;
  if (phase === 'offline')
    return (
      <div class="auth">
        <div class="card stack">
          <h1>You are offline</h1>
          <p>
            Rinkair could not reach the server. Checks you recorded on this device are kept and will
            sync later.
          </p>
          <button onClick={() => void boot()}>Try again</button>
        </div>
      </div>
    );
  if (phase === 'setup' && meta)
    return (
      <ToastProvider>
        <SetupPage
          meta={meta}
          onDone={() => void boot().then(() => navigate('/', { replace: true }))}
        />
      </ToastProvider>
    );
  if (phase === 'login' || !user || !meta)
    return (
      <ToastProvider>
        <LoginPage demo={meta?.demo ?? false} onDone={() => void boot()} />
      </ToastProvider>
    );

  const state: AppState = {
    meta,
    user,
    rinks,
    rink,
    selectRink,
    refreshRinks: loadRinks,
    signOut: async () => {
      await post('/auth/logout').catch(() => undefined);
      if ('caches' in window) await caches.delete('rinkair-api').catch(() => undefined);
      setUser(null);
      setPhase('login');
      navigate('/', { replace: true });
    },
  };

  return (
    <AppContext.Provider value={state}>
      <ToastProvider>
        <Routes />
      </ToastProvider>
    </AppContext.Provider>
  );
}

const ROUTES: [string, () => preact.JSX.Element][] = [
  ['/rinks/:id', DashboardPage],
  ['/rinks/:id/record', RecordPage],
  ['/rinks/:id/checks/:checkId', CheckPage],
  ['/rinks/:id/incidents/:incidentId', IncidentPage],
  ['/rinks/:id/schedule', SchedulePage],
  ['/rinks/:id/history', HistoryPage],
  ['/rinks/:id/report', ReportPage],
  ['/rinks/:id/settings', RinkSettingsPage],
  ['/settings', SettingsPage],
  ['/rules/:packId', RulePackPage],
];

function Routes() {
  const { path } = useLocation();
  return (
    <AppContext.Consumer>
      {(app) => {
        if (!app) return null;
        const current = app.rink;
        if (!current)
          return (
            <Layout>
              <p>No rinks yet.</p>
            </Layout>
          );
        if (path === '/' || path === '/record' || path === '/index.html') {
          queueMicrotask(() =>
            navigate(path === '/record' ? `/rinks/${current.id}/record` : `/rinks/${current.id}`, {
              replace: true,
            }),
          );
          return <Spinner />;
        }
        for (const [pattern, Page] of ROUTES) {
          const params = match(pattern, path);
          if (!params) continue;
          if (params.id && params.id !== current.id) {
            if (app.rinks.some((r) => r.id === params.id)) {
              queueMicrotask(() => app.selectRink(params.id!));
              return <Spinner />;
            }
            return (
              <Layout>
                <NotFound />
              </Layout>
            );
          }
          return (
            <Layout>
              <Page />
            </Layout>
          );
        }
        return (
          <Layout>
            <NotFound />
          </Layout>
        );
      }}
    </AppContext.Consumer>
  );
}

function NotFound() {
  return (
    <div class="card empty">
      <h2>Page not found</h2>
      <p style="margin-top:8px">
        <a href="/">Back to today</a>
      </p>
    </div>
  );
}
