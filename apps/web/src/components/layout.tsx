import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useApp } from '../context';
import { useOnline } from '../lib/hooks';
import { flushOutbox, readOutbox, subscribeOutbox } from '../lib/outbox';
import { Link, navigate, useLocation } from '../lib/router';
import { Icon, type IconName } from './icons';
import { useToast } from './ui';

function useOutboxSync() {
  const online = useOnline();
  const toast = useToast();
  const [queued, setQueued] = useState(readOutbox().length);
  useEffect(() => subscribeOutbox((items) => setQueued(items.length)), []);
  useEffect(() => {
    const run = async () => {
      if (!navigator.onLine || readOutbox().length === 0) return;
      const { sent } = await flushOutbox();
      if (sent > 0) toast(`Synced ${sent} saved check${sent === 1 ? '' : 's'}`);
    };
    void run();
    const t = setInterval(() => void run(), 60_000);
    return () => clearInterval(t);
  }, [online, toast]);
  return { online, queued };
}

export function Layout({ children }: { children: ComponentChildren }) {
  const { rink, rinks, selectRink } = useApp();
  const { path } = useLocation();
  const { online, queued } = useOutboxSync();
  const base = rink ? `/rinks/${rink.id}` : '';
  const oneFacility = new Set(rinks.map((r) => r.facility)).size <= 1;
  const links: { href: string; label: string; icon: IconName; cls?: string; active: boolean }[] = [
    { href: base, label: 'Today', icon: 'home', active: path === base },
    {
      href: `${base}/schedule`,
      label: 'Schedule',
      icon: 'calendar',
      active: path.startsWith(`${base}/schedule`),
    },
    {
      href: `${base}/record`,
      label: 'Record',
      icon: 'plus',
      cls: 'record',
      active: path.startsWith(`${base}/record`),
    },
    {
      href: `${base}/history`,
      label: 'History',
      icon: 'history',
      active:
        path.startsWith(`${base}/history`) ||
        path.includes('/checks/') ||
        path.includes('/incidents/'),
    },
    {
      href: '/settings',
      label: 'More',
      icon: 'settings',
      active:
        path.startsWith('/settings') || path.endsWith('/settings') || path.startsWith('/rules'),
    },
  ];
  const nav = links.map((l) => (
    <Link
      href={l.href}
      class={`navlink ${l.cls ?? ''} ${l.active ? 'active' : ''}`}
      aria-current={l.active ? 'page' : undefined}
    >
      <Icon name={l.icon} />
      <span>{l.label}</span>
    </Link>
  ));
  return (
    <div class="app">
      <header class="topbar">
        <Link href={base || '/'} class="brand">
          <img src="/icons/icon.svg" alt="" />
          <span>Rinkair</span>
        </Link>
        <span class="spacer" />
        {!online || queued > 0 ? (
          <button
            class={`sync-pill ${online ? '' : 'offline'}`}
            onClick={() => navigate('/settings#outbox')}
            title="Checks waiting to sync"
          >
            <Icon name="offline" class="sr-icon" />
            {online ? `${queued} to sync` : queued > 0 ? `Offline · ${queued} saved` : 'Offline'}
          </button>
        ) : null}
        {rinks.length > 1 && rink ? (
          <label>
            <span class="sr-only">Rink</span>
            <select
              class="rink-switch"
              value={rink.id}
              onChange={(e) => {
                const id = (e.target as HTMLSelectElement).value;
                selectRink(id);
                navigate(
                  path.startsWith('/rinks/')
                    ? path
                        .replace(/^\/rinks\/[^/]+/, `/rinks/${id}`)
                        .replace(/\/(checks|incidents)\/.+$/, '')
                    : `/rinks/${id}`,
                );
              }}
            >
              {rinks.map((r) => (
                <option value={r.id}>
                  {oneFacility || !r.facility ? r.name : `${r.name} · ${r.facility}`}
                </option>
              ))}
            </select>
          </label>
        ) : rink ? (
          <span class="muted" style="color:#cfe3f3;font-weight:600">
            {rink.name}
          </span>
        ) : null}
      </header>
      <div class="shell">
        <nav class="sidenav" aria-label="Main">
          {nav}
        </nav>
        <main class="content" id="main">
          {children}
        </main>
      </div>
      <nav class="bottomnav" aria-label="Main">
        {nav}
      </nav>
    </div>
  );
}
