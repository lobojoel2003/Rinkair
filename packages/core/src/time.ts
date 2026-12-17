/**
 * Timezone helpers built on Intl only (no dependencies).
 *
 * All instants are handled as JavaScript Dates / UTC ISO strings. Local wall
 * times are expressed in a rink's IANA timezone. Calendar dates are
 * `YYYY-MM-DD` strings so they never drift across timezones.
 */

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** 0 = Sunday … 6 = Saturday */
  weekday: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    });
    formatterCache.set(timeZone, fmt);
  }
  return fmt;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Returns true when `timeZone` is a valid IANA zone name. */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    partsFormatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock parts of `date` in `timeZone`. */
export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const out: Record<string, string> = {};
  for (const p of partsFormatter(timeZone).formatToParts(date)) out[p.type] = p.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour),
    minute: Number(out.minute),
    second: Number(out.second),
    weekday: WEEKDAYS[out.weekday ?? 'Sun'] ?? 0,
  };
}

/** Offset of `timeZone` from UTC at `date`, in minutes (e.g. -300 for EST). */
export function offsetMinutes(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const truncated = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtc - truncated) / 60000);
}

/**
 * Converts a local wall time in `timeZone` to a UTC instant.
 * Times inside a spring-forward gap move forward by the gap; ambiguous times
 * during fall-back resolve to the first (earlier) occurrence.
 */
export function zonedToUtc(
  local: { year: number; month: number; day: number; hour: number; minute: number },
  timeZone: string,
): Date {
  const guess = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute);
  const off1 = offsetMinutes(new Date(guess), timeZone);
  let result = guess - off1 * 60000;
  const off2 = offsetMinutes(new Date(result), timeZone);
  if (off2 !== off1) {
    const candidate = guess - off2 * 60000;
    if (offsetMinutes(new Date(candidate), timeZone) === off2) {
      result = candidate;
    } else {
      // Nonexistent local time (DST gap): shift forward using the pre-gap offset.
      result = guess - Math.min(off1, off2) * 60000;
    }
  }
  return new Date(result);
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isDateString(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1;
}

export function isTimeString(value: string): boolean {
  return TIME_RE.test(value);
}

export function parseDateString(value: string): { year: number; month: number; day: number } {
  const m = DATE_RE.exec(value);
  if (!m) throw new Error(`Invalid date: ${value}`);
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

export function parseTimeString(value: string): { hour: number; minute: number } {
  const m = TIME_RE.exec(value);
  if (!m) throw new Error(`Invalid time: ${value}`);
  return { hour: Number(m[1]), minute: Number(m[2]) };
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function formatDateString(year: number, month: number, day: number): string {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

/** Calendar date (`YYYY-MM-DD`) of `date` in `timeZone`. */
export function localDate(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return formatDateString(p.year, p.month, p.day);
}

/** Local wall time (`HH:MM`) of `date` in `timeZone`. */
export function localTime(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

export function addDays(dateString: string, days: number): string {
  const { year, month, day } = parseDateString(dateString);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return formatDateString(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Weekday (0 = Sunday) of a calendar date. */
export function weekdayOf(dateString: string): number {
  const { year, month, day } = parseDateString(dateString);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** First day of the week containing `dateString`. */
export function startOfWeek(dateString: string, weekStartsOn: number): string {
  const diff = (weekdayOf(dateString) - weekStartsOn + 7) % 7;
  return addDays(dateString, -diff);
}

/** Whole days from `a` to `b` (b - a). */
export function daysBetween(a: string, b: string): number {
  const pa = parseDateString(a);
  const pb = parseDateString(b);
  return Math.round(
    (Date.UTC(pb.year, pb.month - 1, pb.day) - Date.UTC(pa.year, pa.month - 1, pa.day)) / 86400000,
  );
}

/** UTC instant of a local date + `HH:MM` time in `timeZone`. */
export function localDateTimeToUtc(dateString: string, time: string, timeZone: string): Date {
  return zonedToUtc({ ...parseDateString(dateString), ...parseTimeString(time) }, timeZone);
}

export function isWeekend(dateString: string): boolean {
  const wd = weekdayOf(dateString);
  return wd === 0 || wd === 6;
}

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const MINUTE = 60_000;
