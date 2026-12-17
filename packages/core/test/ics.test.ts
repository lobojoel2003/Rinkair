import { describe, expect, it } from 'vitest';
import { buildIcs, parseIcs } from '../src/ics';

const TZ = 'America/New_York';
const wrap = (body: string) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Test//EN', body, 'END:VCALENDAR'].join('\r\n');

describe('parseIcs', () => {
  it('reads UTC, zoned and floating timed events and skips all-day ones', () => {
    const ics = wrap(
      [
        'BEGIN:VEVENT',
        'UID:a',
        'SUMMARY:Learn to skate',
        'DTSTART:20261218T220000Z',
        'DTEND:20261218T230000Z',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:b',
        'SUMMARY:Bantam practice\\, rink 1',
        'DTSTART;TZID=America/Chicago:20261218T180000',
        'DURATION:PT1H30M',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:c',
        'SUMMARY:Holiday',
        'DTSTART;VALUE=DATE:20261225',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:d',
        'SUMMARY:Floating',
        'DTSTART:20261219T090000',
        'END:VEVENT',
      ].join('\r\n'),
    );
    const sessions = parseIcs(ics, { timeZone: TZ, from: '2026-12-01', to: '2026-12-31' });
    expect(
      sessions.map((s) => [s.uid, s.start.toISOString(), s.end?.toISOString() ?? null]),
    ).toEqual([
      ['a', '2026-12-18T22:00:00.000Z', '2026-12-18T23:00:00.000Z'],
      ['b', '2026-12-19T00:00:00.000Z', '2026-12-19T01:30:00.000Z'],
      ['d', '2026-12-19T14:00:00.000Z', null],
    ]);
    expect(sessions[1]!.summary).toBe('Bantam practice, rink 1');
  });

  it('expands weekly rules with BYDAY, COUNT, EXDATE and overrides', () => {
    const ics = wrap(
      [
        'BEGIN:VEVENT',
        'UID:weekly',
        'SUMMARY:Public skate',
        'DTSTART;TZID=America/New_York:20261207T170000',
        'DTEND;TZID=America/New_York:20261207T180000',
        'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=6',
        'EXDATE;TZID=America/New_York:20261209T170000',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:weekly',
        'RECURRENCE-ID;TZID=America/New_York:20261214T170000',
        'SUMMARY:Public skate (moved)',
        'DTSTART;TZID=America/New_York:20261214T190000',
        'DTEND;TZID=America/New_York:20261214T200000',
        'END:VEVENT',
      ].join('\r\n'),
    );
    const sessions = parseIcs(ics, { timeZone: TZ, from: '2026-12-01', to: '2026-12-31' });
    expect(sessions.map((s) => s.start.toISOString())).toEqual([
      '2026-12-07T22:00:00.000Z',
      '2026-12-15T00:00:00.000Z', // the moved 19:00 session
      '2026-12-16T22:00:00.000Z',
      '2026-12-21T22:00:00.000Z',
      '2026-12-23T22:00:00.000Z',
    ]);
  });

  it('honours UNTIL, INTERVAL and the requested range', () => {
    const ics = wrap(
      [
        'BEGIN:VEVENT',
        'UID:x',
        'DTSTART:20261201T120000Z',
        'RRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20261209T235959Z',
        'END:VEVENT',
      ].join('\r\n'),
    );
    const sessions = parseIcs(ics, { timeZone: 'UTC', from: '2026-12-03', to: '2026-12-31' });
    expect(sessions.map((s) => s.start.getUTCDate())).toEqual([3, 5, 7, 9]);
  });

  it('ignores cancelled events and nested alarms', () => {
    const ics = wrap(
      [
        'BEGIN:VEVENT',
        'UID:y',
        'STATUS:CANCELLED',
        'DTSTART:20261201T120000Z',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:z',
        'DTSTART:20261202T120000Z',
        'BEGIN:VALARM',
        'DESCRIPTION:not the summary',
        'END:VALARM',
        'SUMMARY:Real',
        'END:VEVENT',
      ].join('\r\n'),
    );
    const sessions = parseIcs(ics, { timeZone: 'UTC', from: '2026-12-01', to: '2026-12-31' });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.summary).toBe('Real');
  });
});

describe('buildIcs', () => {
  it('writes escaped, folded events with alarms', () => {
    const text = buildIcs({
      name: 'Rink 1, checks',
      now: new Date('2026-12-17T00:00:00Z'),
      events: [
        {
          uid: 'u1@rinkair',
          start: new Date('2026-12-18T23:50:00Z'),
          end: new Date('2026-12-19T00:30:00Z'),
          summary: 'Air check due; Rink 1',
          description: 'x'.repeat(120),
          alarmMinutesBefore: 0,
        },
      ],
    });
    expect(text).toContain('X-WR-CALNAME:Rink 1\\, checks');
    expect(text).toContain('DTSTART:20261218T235000Z');
    expect(text).toContain('SUMMARY:Air check due\\; Rink 1');
    expect(text).toContain('TRIGGER:-PT0M');
    for (const line of text.split('\r\n'))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    // Round trip through the parser.
    const parsed = parseIcs(text, { timeZone: 'UTC', from: '2026-12-01', to: '2026-12-31' });
    expect(parsed[0]!.summary).toBe('Air check due; Rink 1');
  });
});
