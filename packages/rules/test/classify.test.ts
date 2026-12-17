import { describe, expect, it } from 'vitest';
import {
  actionThreshold,
  classifyCheck,
  classifyValue,
  massachusetts,
  minnesota,
  rhodeIsland,
  thresholdFor,
  voluntary,
  worstLevel,
  type HistoryCheck,
} from '../src/index';

const r = (coPpm: number | null, no2Ppm: number | null = null) => ({ coPpm, no2Ppm });
const at = (iso: string) => ({ takenAt: iso });
const hist = (takenAt: string, co: number | null, no2: number | null = null): HistoryCheck => ({
  takenAt,
  coMax: co,
  coAvg: co,
  no2Max: no2,
  no2Avg: no2,
});

describe('classifyValue', () => {
  it('uses strict "more than" limits in Minnesota', () => {
    expect(classifyValue(minnesota, 'co', 20)).toBe('green');
    expect(classifyValue(minnesota, 'co', 20.1)).toBe('amber');
    expect(classifyValue(minnesota, 'no2', 0.3)).toBe('green');
    expect(classifyValue(minnesota, 'no2', 0.31)).toBe('amber');
  });

  it('uses inclusive evacuation limits in Rhode Island', () => {
    expect(classifyValue(rhodeIsland, 'co', 84)).toBe('amber');
    expect(classifyValue(rhodeIsland, 'co', 85)).toBe('red');
    expect(classifyValue(rhodeIsland, 'no2', 2)).toBe('red');
  });

  it('treats missing values as green', () => {
    expect(classifyValue(voluntary, 'co', null)).toBe('green');
    expect(classifyValue(voluntary, 'co', Number.NaN)).toBe('green');
  });
});

describe('classifyCheck', () => {
  it('is green below every limit and flags readings close to the limit', () => {
    const c = classifyCheck(voluntary, [r(16, 0.1)]);
    expect(c.level).toBe('green');
    expect(c.driver).toBeNull();
    expect(c.steps).toEqual([]);
    expect(c.nearLimit).toEqual(['co']);
  });

  it('turns amber at the action level with the corrective steps', () => {
    const c = classifyCheck(voluntary, [r(12), r(25), r(18)]);
    expect(c.level).toBe('amber');
    expect(c.driver).toBe('co');
    expect(c.co).toMatchObject({ max: 25, avg: 18.33, level: 'amber' });
    expect(c.readings).toEqual(['green', 'amber', 'green']);
    expect(c.steps).toEqual([
      'medical',
      'park-machine',
      'ventilate',
      'retest',
      'long-term',
      'tell-health',
    ]);
  });

  it('turns red at the evacuation level with clearing the ice first', () => {
    const c = classifyCheck(voluntary, [r(90, 0.2)]);
    expect(c.level).toBe('red');
    expect(c.steps[0]).toBe('clear-ice');
    expect(c.steps).toContain('call-fire');
  });

  it('lets NO2 drive the level', () => {
    const c = classifyCheck(massachusetts, [r(5, 2.5)]);
    expect(c.level).toBe('red');
    expect(c.driver).toBe('no2');
  });

  it('adds Massachusetts notification steps above 60 ppm', () => {
    const c = classifyCheck(massachusetts, [r(61)]);
    expect(c.level).toBe('amber');
    expect(c.steps).toContain('notify-fire-1h');
    expect(c.steps).toContain('notify-boh-24h');
  });

  it('triggers Massachusetts notification after 6 consecutive samples above 30 ppm', () => {
    const history = [5, 4, 3, 2, 1].map((h) => hist(`2026-12-17T1${h}:00:00.000Z`, 35));
    const five = classifyCheck(massachusetts, [r(35)], {
      ...at('2026-12-17T16:00:00.000Z'),
      history: history.slice(0, 4),
    });
    expect(five.steps).not.toContain('notify-fire-1h');
    expect(five.watch[0]).toMatchObject({ count: 5 });
    const six = classifyCheck(massachusetts, [r(35)], {
      ...at('2026-12-17T16:00:00.000Z'),
      history,
    });
    expect(six.steps).toContain('notify-fire-1h');
    const broken = classifyCheck(massachusetts, [r(35)], {
      ...at('2026-12-17T16:00:00.000Z'),
      history: [history[0]!, hist('2026-12-17T14:00:00.000Z', 10), ...history.slice(2)],
    });
    expect(broken.steps).not.toContain('notify-fire-1h');
  });

  it('waits five minutes before a Minnesota evacuation', () => {
    const first = classifyCheck(minnesota, [r(90)], at('2026-12-17T18:00:00.000Z'));
    expect(first.level).toBe('amber');
    expect(first.watch.find((w) => w.band.id === 'mn-co-evacuate-5')).toMatchObject({
      deadlineAt: '2026-12-17T18:05:00.000Z',
    });
    const early = classifyCheck(minnesota, [r(88)], {
      ...at('2026-12-17T18:03:00.000Z'),
      history: [hist('2026-12-17T18:00:00.000Z', 90)],
    });
    expect(early.level).toBe('amber');
    const still = classifyCheck(minnesota, [r(88)], {
      ...at('2026-12-17T18:06:00.000Z'),
      history: [hist('2026-12-17T18:00:00.000Z', 90)],
    });
    expect(still.level).toBe('red');
    expect(still.steps).toContain('clear-ice');
    expect(still.watch.filter((w) => w.band.level === 'red')).toEqual([]);
  });

  it('evacuates in Minnesota after two hours above 20 ppm', () => {
    const history = [100, 80, 60, 40, 20, 0].map((m) =>
      hist(new Date(Date.parse('2026-12-17T20:00:00.000Z') - (m + 20) * 60_000).toISOString(), 25),
    );
    const c = classifyCheck(minnesota, [r(24)], { ...at('2026-12-17T20:00:00.000Z'), history });
    expect(c.level).toBe('red');
    expect(c.co.band?.id).toBe('mn-co-evacuate-120');
  });

  it('ignores history that is not continuous or is in the future', () => {
    const c = classifyCheck(minnesota, [r(24)], {
      ...at('2026-12-17T20:00:00.000Z'),
      history: [
        hist('2026-12-17T21:00:00.000Z', 25),
        hist('2026-12-17T19:30:00.000Z', 10),
        hist('2026-12-17T17:00:00.000Z', 25),
      ],
    });
    expect(c.level).toBe('amber');
  });

  it('asks Rhode Island to telephone after an hour above the corrective level', () => {
    const c = classifyCheck(rhodeIsland, [r(40)], {
      ...at('2026-12-17T20:00:00.000Z'),
      history: [
        hist('2026-12-17T19:40:00.000Z', 45),
        hist('2026-12-17T19:20:00.000Z', 45),
        hist('2026-12-17T19:00:00.000Z', 45),
      ],
    });
    expect(c.level).toBe('amber');
    expect(c.steps).toContain('phone-ridoh');
  });

  it('handles checks with no readings for a pollutant', () => {
    const c = classifyCheck(minnesota, [r(null, 0.1), r(null, null)]);
    expect(c.co).toEqual({ max: null, avg: null, level: 'green', band: null });
    expect(c.no2.max).toBe(0.1);
  });
});

describe('helpers', () => {
  it('finds action and evacuation thresholds for display', () => {
    expect(actionThreshold(massachusetts, 'co')?.threshold).toBe(30);
    expect(thresholdFor(massachusetts, 'co', 'red')?.threshold).toBe(125);
    expect(thresholdFor(minnesota, 'co', 'red')).toBeUndefined();
    expect(worstLevel(['green', 'red', 'amber'])).toBe('red');
    expect(worstLevel([])).toBe('green');
  });
});
