import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { get } from './api';

export interface Resource<T> {
  data: T | null;
  error: unknown;
  loading: boolean;
  reload: () => Promise<void>;
  setData: (value: T) => void;
}

/** Fetches `path` (null to skip) and optionally refreshes it every `refreshMs`. */
export function useApi<T>(path: string | null, refreshMs?: number): Resource<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const current = useRef(path);
  current.current = path;

  const load = useCallback(async () => {
    if (!path) return;
    const requested = path;
    try {
      const result = await get<T>(requested);
      if (current.current === requested) {
        setData(result);
        setError(null);
      }
    } catch (err) {
      if (current.current === requested) setError(err);
    } finally {
      if (current.current === requested) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    setLoading(Boolean(path));
    setData(null);
    void load();
    if (!path || !refreshMs) return;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, refreshMs);
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [path, refreshMs, load]);

  return { data, error, loading, reload: load, setData };
}

/** Current time, ticking every `ms`. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export function useTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · Rinkair` : 'Rinkair';
  }, [title]);
}
