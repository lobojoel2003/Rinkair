import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';

type Listener = () => void;
const listeners = new Set<Listener>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== 'undefined') window.addEventListener('popstate', emit);

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  if (to === location.pathname + location.search) return;
  if (options.replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  window.scrollTo({ top: 0 });
  emit();
}

export function useLocation(): { path: string; query: URLSearchParams } {
  const [, force] = useState(0);
  const rendered = location.pathname + location.search;
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    // A redirect may have run between render and this effect.
    if (location.pathname + location.search !== rendered) l();
    return () => void listeners.delete(l);
  }, []);
  return { path: location.pathname, query: new URLSearchParams(location.search) };
}

/** Matches `/rinks/:id/record` style patterns; returns params or null. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean);
  const s = path.split('/').filter(Boolean);
  if (p.length !== s.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    const part = p[i]!;
    if (part.startsWith(':')) params[part.slice(1)] = decodeURIComponent(s[i]!);
    else if (part !== s[i]) return null;
  }
  return params;
}

export function Link(
  props: { href: string; children: ComponentChildren; replace?: boolean } & Omit<
    JSX.HTMLAttributes<HTMLAnchorElement>,
    'href'
  >,
) {
  const { href, replace, children, ...rest } = props;
  return (
    <a
      {...rest}
      href={href}
      onClick={(e) => {
        if (
          e.defaultPrevented ||
          e.button !== 0 ||
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey ||
          e.altKey
        )
          return;
        if (
          (rest as { target?: string }).target === '_blank' ||
          !href.startsWith('/') ||
          href.startsWith('/api/') ||
          href.startsWith('/p/')
        )
          return;
        e.preventDefault();
        navigate(href, replace ? { replace } : {});
      }}
    >
      {children}
    </a>
  );
}
