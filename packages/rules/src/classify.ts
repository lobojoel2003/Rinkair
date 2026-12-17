import {
  LEVEL_ORDER,
  type Band,
  type CheckClassification,
  type HistoryCheck,
  type Level,
  type Pollutant,
  type PollutantResult,
  type ReadingInput,
  type RulePack,
  type TriggeredBand,
  type WatchBand,
} from './types.js';

const MINUTE = 60_000;
/** Earlier checks older than this never count towards sustained bands. */
const SUSTAIN_LOOKBACK_MINUTES = 24 * 60;
const POLLUTANTS: Pollutant[] = ['co', 'no2'];

/** True when `value` is inside `band`. */
export function crosses(band: Band, value: number): boolean {
  return band.inclusive ? value >= band.threshold : value > band.threshold;
}

function worse(a: Level, b: Level): Level {
  return LEVEL_ORDER[a] >= LEVEL_ORDER[b] ? a : b;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

const isImmediate = (b: Band) => !b.sustainedMinutes && !(b.consecutive && b.consecutive > 1);

function historyValue(h: HistoryCheck, pollutant: Pollutant, band: Band): number | null {
  if (pollutant === 'co') return band.basis === 'average' ? h.coAvg : h.coMax;
  return band.basis === 'average' ? h.no2Avg : h.no2Max;
}

function fmt(value: number, pollutant: Pollutant): string {
  return `${value} ppm ${pollutant === 'co' ? 'CO' : 'NO₂'}`;
}

/** Level of one value against a pollutant's immediate (non-duration) bands. */
export function classifyValue(pack: RulePack, pollutant: Pollutant, ppm: number | null): Level {
  if (ppm === null || !Number.isFinite(ppm)) return 'green';
  let level: Level = 'green';
  for (const band of pack.limits[pollutant].bands) {
    if (isImmediate(band) && band.basis === 'single' && crosses(band, ppm))
      level = worse(level, band.level);
  }
  return level;
}

/** The first action threshold (lowest amber band) of a pollutant. */
export function actionThreshold(pack: RulePack, pollutant: Pollutant): Band | undefined {
  return pack.limits[pollutant].bands
    .filter((b) => isImmediate(b))
    .sort((a, b) => a.threshold - b.threshold)[0];
}

/** The immediate band of a level with the lowest threshold, for display. */
export function thresholdFor(
  pack: RulePack,
  pollutant: Pollutant,
  level: Exclude<Level, 'green'>,
): Band | undefined {
  return pack.limits[pollutant].bands
    .filter((b) => b.level === level && isImmediate(b))
    .sort((a, b) => a.threshold - b.threshold)[0];
}

/**
 * Classifies a check (all its sampling points) against a rule pack.
 *
 * `history` holds the rink's earlier checks (any order); it is needed
 * for bands that depend on how long (`sustainedMinutes`) or how many times in
 * a row (`consecutive`) readings stay high.
 */
export function classifyCheck(
  pack: RulePack,
  readings: ReadingInput[],
  options: { takenAt?: string; history?: HistoryCheck[] } = {},
): CheckClassification {
  const takenAt = options.takenAt ?? new Date().toISOString();
  const takenMs = Date.parse(takenAt);
  const history = (options.history ?? [])
    .filter((h) => Date.parse(h.takenAt) < takenMs)
    .sort((a, b) => Date.parse(b.takenAt) - Date.parse(a.takenAt));
  const values = (p: Pollutant) =>
    readings
      .map((r) => (p === 'co' ? r.coPpm : r.no2Ppm))
      .filter((v): v is number => v !== null && Number.isFinite(v));

  const triggered: TriggeredBand[] = [];
  const watch: WatchBand[] = [];
  const results = {} as Record<Pollutant, PollutantResult>;
  const nearLimit: Pollutant[] = [];

  for (const p of POLLUTANTS) {
    const vals = values(p);
    if (vals.length === 0) {
      results[p] = { max: null, avg: null, level: 'green', band: null };
      continue;
    }
    const max = Math.max(...vals);
    const avg = round(vals.reduce((s, v) => s + v, 0) / vals.length);
    let level: Level = 'green';
    let top: Band | null = null;
    for (const band of pack.limits[p].bands) {
      const value = band.basis === 'average' ? avg : max;
      if (!crosses(band, value)) continue;
      let applies = true;
      if (band.sustainedMinutes) {
        let earliest = takenMs;
        for (const h of history) {
          const t = Date.parse(h.takenAt);
          const hv = historyValue(h, p, band);
          if (takenMs - t > SUSTAIN_LOOKBACK_MINUTES * MINUTE || hv === null || !crosses(band, hv))
            break;
          earliest = t;
        }
        const minutes = (takenMs - earliest) / MINUTE;
        if (minutes < band.sustainedMinutes) {
          applies = false;
          const deadline = new Date(earliest + band.sustainedMinutes * MINUTE).toISOString();
          watch.push({
            pollutant: p,
            band,
            value,
            deadlineAt: deadline,
            count: null,
            message: `Above ${fmt(band.threshold, p)}. If it is still above after ${band.sustainedMinutes} minutes, ${band.meaning.charAt(0).toLowerCase()}${band.meaning.slice(1)}`,
          });
        }
      }
      if (applies && band.consecutive && band.consecutive > 1) {
        let count = 1;
        for (const h of history) {
          const hv = historyValue(h, p, band);
          if (hv === null || !crosses(band, hv)) break;
          count++;
          if (count >= band.consecutive) break;
        }
        if (count < band.consecutive) {
          applies = false;
          watch.push({
            pollutant: p,
            band,
            value,
            deadlineAt: null,
            count,
            message: `${count} of ${band.consecutive} consecutive checks above ${fmt(band.threshold, p)}. At ${band.consecutive}, ${band.meaning.charAt(0).toLowerCase()}${band.meaning.slice(1)}`,
          });
        }
      }
      if (!applies) continue;
      triggered.push({ pollutant: p, band, value });
      if (LEVEL_ORDER[band.level] >= LEVEL_ORDER[level]) {
        level = band.level;
        top = band;
      }
    }
    results[p] = { max, avg, level, band: top };
    const first = actionThreshold(pack, p);
    if (level === 'green' && first && max >= first.threshold * 0.75) nearLimit.push(p);
  }

  const level = worse(results.co.level, results.no2.level);
  let driver: Pollutant | null = null;
  if (level !== 'green')
    driver = LEVEL_ORDER[results.co.level] >= LEVEL_ORDER[results.no2.level] ? 'co' : 'no2';

  const wanted = new Set(triggered.flatMap((t) => t.band.steps));
  const steps = pack.steps.filter((s) => wanted.has(s.id)).map((s) => s.id);

  return {
    level,
    co: results.co,
    no2: results.no2,
    driver,
    triggered,
    // Once at red, warnings about reaching red are noise.
    watch: level === 'red' ? watch.filter((w) => w.band.level !== 'red') : watch,
    steps,
    nearLimit,
    readings: readings.map((r) => {
      let l: Level = 'green';
      for (const p of POLLUTANTS) {
        const v = p === 'co' ? r.coPpm : r.no2Ppm;
        if (v === null || !Number.isFinite(v)) continue;
        l = worse(l, classifyValue(pack, p, v));
      }
      return l;
    }),
  };
}

export function worstLevel(levels: Level[]): Level {
  return levels.reduce<Level>((acc, l) => worse(acc, l), 'green');
}
