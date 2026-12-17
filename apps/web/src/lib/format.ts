import type { Level } from '@rinkair/rules';

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(timeZone: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = timeZone + JSON.stringify(opts);
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(undefined, { timeZone, ...opts });
    cache.set(key, f);
  }
  return f;
}

export const time = (iso: string, tz: string) =>
  fmt(tz, { hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
export const date = (iso: string, tz: string) =>
  fmt(tz, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(iso));
export const dateTime = (iso: string, tz: string) =>
  fmt(tz, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso));
export const longDate = (iso: string, tz: string) =>
  fmt(tz, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(
    new Date(iso),
  );

/** Formats a `YYYY-MM-DD` calendar date without timezone drift. */
export function calendarDate(
  ymd: string,
  opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' },
): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return fmt('UTC', opts).format(new Date(Date.UTC(y!, m! - 1, d!)));
}

/** Formats `HH:MM` as a local clock time (e.g. 5:30 PM in en-US). */
export function clock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return fmt('UTC', { hour: 'numeric', minute: '2-digit' }).format(
    new Date(Date.UTC(2000, 0, 1, h, m)),
  );
}

export function relative(iso: string, now: number = Date.now()): string {
  const diff = Date.parse(iso) - now;
  const mins = Math.round(Math.abs(diff) / 60000);
  const future = diff > 0;
  let text: string;
  if (mins < 1) return 'just now';
  if (mins < 60) text = `${mins} min`;
  else if (mins < 60 * 36) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    text = m && h < 6 ? `${h} h ${m} min` : `${Math.round(mins / 60)} h`;
  } else text = `${Math.round(mins / 1440)} days`;
  return future ? `in ${text}` : `${text} ago`;
}

/** mm:ss or h:mm:ss countdown. */
export function countdown(ms: number): string {
  const total = Math.max(0, Math.round(Math.abs(ms) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return h ? `${h}:${mm}:${String(s).padStart(2, '0')}` : `${mm}:${String(s).padStart(2, '0')}`;
}

export const ppm = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${v}`);

export const LEVEL_TEXT: Record<Level, { label: string; short: string }> = {
  green: { label: 'Within limits', short: 'Green' },
  amber: { label: 'Corrective action', short: 'Amber' },
  red: { label: 'Clear the ice', short: 'Red' },
};

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAYS_LONG = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** `datetime-local` value for an instant, in the browser's zone. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
