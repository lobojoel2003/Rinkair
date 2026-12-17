/**
 * Minimal, dependency-free iCalendar (RFC 5545) reading and writing:
 * enough to import a rink's ice schedule and publish a feed of due checks.
 */
import {
  MINUTE,
  addDays,
  daysBetween,
  formatDateString,
  localDate,
  startOfWeek,
  weekdayOf,
  zonedToUtc,
} from './time';

export interface IcsSession {
  uid: string;
  summary: string;
  start: Date;
  end: Date | null;
}

interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}

function unfold(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n')
    .filter((l) => l.length > 0);
}

function parseProp(line: string): Prop | null {
  // Split at the first colon that is not inside a quoted parameter value.
  let inQuote = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQuote = !inQuote;
    else if (ch === ':' && !inQuote) {
      colon = i;
      break;
    }
  }
  if (colon < 0) return null;
  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const [name, ...rawParams] = head.split(';');
  const params: Record<string, string> = {};
  for (const p of rawParams) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: (name ?? '').toUpperCase(), params, value };
}

function unescapeText(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));
}

interface LocalStamp {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  utc: boolean;
  dateOnly: boolean;
}

function parseStamp(value: string): LocalStamp | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
    hour: m[4] ? Number(m[4]) : 0,
    minute: m[5] ? Number(m[5]) : 0,
    utc: Boolean(m[7]),
    dateOnly: !m[4],
  };
}

function stampToDate(s: LocalStamp, timeZone: string): Date {
  if (s.utc) return new Date(Date.UTC(s.year, s.month - 1, s.day, s.hour, s.minute));
  return zonedToUtc(s, timeZone);
}

const DAY_CODES: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

interface RawEvent {
  uid: string;
  summary: string;
  status: string;
  start: Prop | null;
  end: Prop | null;
  duration: string | null;
  rrule: string | null;
  exdates: Prop[];
  recurrenceId: Prop | null;
}

function parseDuration(value: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value);
  if (!m) return null;
  const sign = m[1] === '-' ? -1 : 1;
  const mins =
    Number(m[2] ?? 0) * 7 * 1440 +
    Number(m[3] ?? 0) * 1440 +
    Number(m[4] ?? 0) * 60 +
    Number(m[5] ?? 0) +
    Math.floor(Number(m[6] ?? 0) / 60);
  return sign * mins;
}

/**
 * Parses timed VEVENTs from an iCalendar document and expands simple
 * DAILY/WEEKLY recurrence rules between `from` and `to` (local dates,
 * inclusive). All-day and cancelled events are ignored.
 */
export function parseIcs(
  text: string,
  options: { timeZone: string; from: string; to: string; maxEvents?: number },
): IcsSession[] {
  const lines = unfold(text);
  const events: RawEvent[] = [];
  let current: RawEvent | null = null;
  let depth = 0;
  for (const line of lines) {
    const prop = parseProp(line);
    if (!prop) continue;
    if (prop.name === 'BEGIN') {
      if (prop.value.toUpperCase() === 'VEVENT') {
        current = {
          uid: '',
          summary: '',
          status: '',
          start: null,
          end: null,
          duration: null,
          rrule: null,
          exdates: [],
          recurrenceId: null,
        };
        depth = 0;
      } else if (current) depth++;
      continue;
    }
    if (prop.name === 'END') {
      if (prop.value.toUpperCase() === 'VEVENT' && current) {
        events.push(current);
        current = null;
      } else if (current) depth--;
      continue;
    }
    if (!current || depth > 0) continue;
    switch (prop.name) {
      case 'UID':
        current.uid = prop.value;
        break;
      case 'SUMMARY':
        current.summary = unescapeText(prop.value);
        break;
      case 'STATUS':
        current.status = prop.value.toUpperCase();
        break;
      case 'DTSTART':
        current.start = prop;
        break;
      case 'DTEND':
        current.end = prop;
        break;
      case 'DURATION':
        current.duration = prop.value;
        break;
      case 'RRULE':
        current.rrule = prop.value;
        break;
      case 'EXDATE':
        current.exdates.push(prop);
        break;
      case 'RECURRENCE-ID':
        current.recurrenceId = prop;
        break;
    }
  }

  const max = options.maxEvents ?? 5000;
  const fromMs = zonedToUtc(
    { ...ymd(options.from), hour: 0, minute: 0 },
    options.timeZone,
  ).getTime();
  const toMs = zonedToUtc(
    { ...ymd(addDays(options.to, 1)), hour: 0, minute: 0 },
    options.timeZone,
  ).getTime();
  const out: IcsSession[] = [];
  const overrides = new Map<string, Set<number>>();
  for (const ev of events) {
    if (ev.recurrenceId) {
      const tz = ev.recurrenceId.params.TZID ?? options.timeZone;
      const s = parseStamp(ev.recurrenceId.value);
      if (s) {
        const set = overrides.get(ev.uid) ?? new Set<number>();
        set.add(stampToDate(s, tz).getTime());
        overrides.set(ev.uid, set);
      }
    }
  }

  for (const ev of events) {
    if (!ev.start || ev.status === 'CANCELLED') continue;
    const tz = ev.start.params.TZID ?? options.timeZone;
    const start = parseStamp(ev.start.value);
    if (!start || start.dateOnly || ev.start.params.VALUE === 'DATE') continue;
    let lengthMin: number | null = null;
    if (ev.end) {
      const end = parseStamp(ev.end.value);
      if (end && !end.dateOnly) {
        const endTz = ev.end.params.TZID ?? tz;
        lengthMin = Math.round(
          (stampToDate(end, endTz).getTime() - stampToDate(start, tz).getTime()) / MINUTE,
        );
      }
    } else if (ev.duration) {
      lengthMin = parseDuration(ev.duration);
    }
    const excluded = new Set<number>();
    for (const ex of ev.exdates) {
      const exTz = ex.params.TZID ?? tz;
      for (const v of ex.value.split(',')) {
        const s = parseStamp(v);
        if (s) excluded.add(stampToDate(s, exTz).getTime());
      }
    }
    if (!ev.recurrenceId) for (const t of overrides.get(ev.uid) ?? []) excluded.add(t);

    const push = (d: Date) => {
      const t = d.getTime();
      if (t < fromMs || t >= toMs || excluded.has(t)) return;
      out.push({
        uid: ev.uid,
        summary: ev.summary,
        start: d,
        end: lengthMin !== null ? new Date(t + lengthMin * MINUTE) : null,
      });
    };

    if (!ev.rrule || ev.recurrenceId) {
      push(stampToDate(start, tz));
      continue;
    }
    for (const d of expandRrule(ev.rrule, start, tz, toMs, max)) push(d);
    if (out.length > max) break;
  }
  out.sort((a, b) => a.start.getTime() - b.start.getTime());
  return out.slice(0, max);
}

function ymd(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return { year: y!, month: m!, day: d! };
}

function* expandRrule(
  rrule: string,
  start: LocalStamp,
  timeZone: string,
  toMs: number,
  max: number,
): Generator<Date> {
  const parts: Record<string, string> = {};
  for (const p of rrule.split(';')) {
    const eq = p.indexOf('=');
    if (eq > 0) parts[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).toUpperCase();
  }
  const freq = parts.FREQ;
  if (freq !== 'DAILY' && freq !== 'WEEKLY') {
    // Unsupported frequencies import the first occurrence only.
    yield stampToDate(start, timeZone);
    return;
  }
  const interval = Math.max(1, Number(parts.INTERVAL ?? 1) || 1);
  const count = parts.COUNT ? Number(parts.COUNT) : Infinity;
  const untilStamp = parts.UNTIL ? parseStamp(parts.UNTIL) : null;
  const untilMs = untilStamp
    ? untilStamp.dateOnly
      ? zonedToUtc({ ...untilStamp, hour: 23, minute: 59 }, timeZone).getTime()
      : stampToDate(untilStamp, timeZone).getTime()
    : Infinity;
  const startDate = formatDateString(start.year, start.month, start.day);
  const byDay =
    freq === 'WEEKLY' && parts.BYDAY
      ? parts.BYDAY.split(',')
          .map((c) => DAY_CODES[c.replace(/^[+-]?\d+/, '')])
          .filter((n): n is number => n !== undefined)
      : [weekdayOf(startDate)];
  let emitted = 0;
  const startMs = stampToDate(start, timeZone).getTime();
  // RFC 5545 default week start (WKST) is Monday.
  const firstWeek = startOfWeek(startDate, 1);
  for (let i = 0; emitted < Math.min(count, max) && i < 3660; i++) {
    const date = addDays(startDate, i);
    if (freq === 'DAILY') {
      if (i % interval !== 0) continue;
    } else {
      const week = Math.floor(daysBetween(firstWeek, date) / 7);
      if (week % interval !== 0 || !byDay.includes(weekdayOf(date))) continue;
    }
    const d = zonedToUtc({ ...ymd(date), hour: start.hour, minute: start.minute }, timeZone);
    const t = d.getTime();
    if (t < startMs) continue;
    if (t > untilMs || t >= toMs) return;
    emitted++;
    yield d;
  }
}

/* ---------------------------------------------------------------- writing */

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Folds a content line at 75 octets as RFC 5545 requires. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let chunk = '';
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length === 0 ? 75 : 74)) {
      out.push(chunk);
      chunk = '';
      size = 0;
    }
    chunk += ch;
    size += n;
  }
  out.push(chunk);
  return out.join('\r\n ');
}

function stamp(d: Date): string {
  return d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

export interface IcsEventInput {
  uid: string;
  start: Date;
  end: Date;
  summary: string;
  description?: string;
  url?: string;
  /** Minutes before start to alert; omit for no alarm. */
  alarmMinutesBefore?: number;
}

export function buildIcs(input: {
  name: string;
  events: IcsEventInput[];
  now?: Date;
  refreshMinutes?: number;
}): string {
  const now = input.now ?? new Date();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rinkair//Air quality checks//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(input.name)}`,
    `REFRESH-INTERVAL;VALUE=DURATION:PT${input.refreshMinutes ?? 60}M`,
    `X-PUBLISHED-TTL:PT${input.refreshMinutes ?? 60}M`,
  ];
  for (const ev of input.events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeText(ev.uid)}`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(ev.start)}`,
      `DTEND:${stamp(ev.end)}`,
      `SUMMARY:${escapeText(ev.summary)}`,
    );
    if (ev.description) lines.push(`DESCRIPTION:${escapeText(ev.description)}`);
    if (ev.url) lines.push(`URL:${ev.url}`);
    if (ev.alarmMinutesBefore !== undefined) {
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeText(ev.summary)}`,
        `TRIGGER:-PT${Math.max(0, Math.round(ev.alarmMinutesBefore))}M`,
        'END:VALARM',
      );
    }
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Local date range helper for imports: today … today + days. */
export function importRange(
  now: Date,
  timeZone: string,
  days: number,
): { from: string; to: string } {
  const from = localDate(now, timeZone);
  return { from, to: addDays(from, days) };
}
