import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  isDateString,
  isTimeString,
  isValidTimeZone,
  localDate,
  localDateTimeToUtc,
  localTime,
  offsetMinutes,
  startOfWeek,
  weekdayOf,
  zonedParts,
  zonedToUtc,
} from '../src/time';

const NY = 'America/New_York';

describe('timezone conversion', () => {
  it('converts winter and summer wall times in New York', () => {
    expect(localDateTimeToUtc('2026-01-15', '17:30', NY).toISOString()).toBe(
      '2026-01-15T22:30:00.000Z',
    );
    expect(localDateTimeToUtc('2026-07-15', '17:30', NY).toISOString()).toBe(
      '2026-07-15T21:30:00.000Z',
    );
  });

  it('moves times inside the spring-forward gap forward', () => {
    // 2026-03-08 02:30 does not exist in New York; 03:30 EDT does.
    const d = zonedToUtc({ year: 2026, month: 3, day: 8, hour: 2, minute: 30 }, NY);
    expect(d.toISOString()).toBe('2026-03-08T07:30:00.000Z');
    expect(localTime(d, NY)).toBe('03:30');
  });

  it('resolves ambiguous fall-back times to the first occurrence', () => {
    const d = zonedToUtc({ year: 2026, month: 11, day: 1, hour: 1, minute: 30 }, NY);
    expect(d.toISOString()).toBe('2026-11-01T05:30:00.000Z');
  });

  it('round-trips local dates and times', () => {
    const d = localDateTimeToUtc('2026-12-19', '08:05', 'America/Chicago');
    expect(localDate(d, 'America/Chicago')).toBe('2026-12-19');
    expect(localTime(d, 'America/Chicago')).toBe('08:05');
    expect(zonedParts(d, 'America/Chicago').weekday).toBe(6);
  });

  it('reports offsets', () => {
    expect(offsetMinutes(new Date('2026-01-01T12:00:00Z'), NY)).toBe(-300);
    expect(offsetMinutes(new Date('2026-07-01T12:00:00Z'), NY)).toBe(-240);
    expect(offsetMinutes(new Date('2026-07-01T12:00:00Z'), 'UTC')).toBe(0);
  });

  it('validates zones, dates and times', () => {
    expect(isValidTimeZone('America/Edmonton')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isDateString('2026-02-29')).toBe(false);
    expect(isDateString('2028-02-29')).toBe(true);
    expect(isTimeString('23:59')).toBe(true);
    expect(isTimeString('24:00')).toBe(false);
  });
});

describe('calendar arithmetic', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('finds weekdays and week starts', () => {
    expect(weekdayOf('2026-12-17')).toBe(4); // Thursday
    expect(startOfWeek('2026-12-17', 1)).toBe('2026-12-14');
    expect(startOfWeek('2026-12-17', 0)).toBe('2026-12-13');
    expect(startOfWeek('2026-12-20', 1)).toBe('2026-12-14'); // Sunday belongs to Monday week
  });

  it('counts days between dates', () => {
    expect(daysBetween('2026-03-01', '2026-03-15')).toBe(14);
    expect(daysBetween('2026-03-15', '2026-03-01')).toBe(-14);
  });
});
