/** Pollutants measured during an ice rink air quality check. */
export type Pollutant = 'co' | 'no2';

/**
 * Traffic-light result of a check.
 * - `green`: at or below the corrective action level.
 * - `amber`: corrective action required (ventilate, park the machine, retest).
 * - `red`: evacuation level: clear the ice.
 */
export type Level = 'green' | 'amber' | 'red';

export const LEVEL_ORDER: Record<Level, number> = { green: 0, amber: 1, red: 2 };

/**
 * A threshold band. A value enters the band when it is above `threshold`
 * (or at it, when `inclusive` is true).
 */
export interface Band {
  /** Stable identifier, unique within a pack. */
  id: string;
  level: Exclude<Level, 'green'>;
  threshold: number;
  inclusive: boolean;
  /**
   * `single`: the highest reading of the check is compared.
   * `average`: the average of the check's sampling points is compared.
   */
  basis: 'single' | 'average';
  /** The band applies only once readings stay in it for this many minutes. */
  sustainedMinutes?: number;
  /** The band applies only after this many consecutive checks are in it. */
  consecutive?: number;
  /** Short label, e.g. "Corrective action level". */
  label: string;
  /** What reaching the band requires, in plain language. */
  meaning: string;
  /** Response steps (ids from {@link RulePack.steps}) this band adds. */
  steps: string[];
  /** Where the number comes from, e.g. "Minn. R. 4620.4600". */
  source: string;
}

export interface PollutantLimits {
  unit: 'ppm';
  /** Bands in ascending order of severity. */
  bands: Band[];
  /** The standard to maintain, for display (e.g. "≤ 20 ppm, one-hour average"). */
  standard: string;
}

export interface CheckSchedule {
  /** Minimum number of resurfacer checks in each week the rink is open. */
  minChecksPerWeek: number;
  /** Of those, at least this many on Saturday or Sunday. */
  minWeekendChecks: number;
  /** Of those, at least this many on Monday to Friday. */
  minWeekdayChecks: number;
  /** Separate checks after using an edger, per week the edger is used. */
  edgerChecksPerWeek: number;
  /** Check after every resurfacing when a week has fewer than this many. */
  checkEveryResurfacingBelow: number | null;
  /** Minutes after a resurfacing (or edging) at which a check becomes due. */
  minutesAfterResurfacing: number;
  /** How long after the due time a check still counts as on schedule. */
  windowMinutes: number;
  /** 0 = Sunday, 1 = Monday. */
  weekStartsOn: 0 | 1;
  locations: {
    /** Sampling points each check needs. Rinks may add more. */
    count: number;
    /** Where to stand and how high to hold the meter. */
    guidance: string;
    /** Suggested names for the sampling points. */
    suggested: string[];
  };
  /** Checks should be taken at the times of greatest use. */
  peakUse: boolean;
  /** Extra timing rules the planner cannot enforce, shown to staff. */
  timingNotes: string[];
  /** Plain-language summary of the cadence. */
  summary: string;
}

export type StepKind =
  'clear' | 'machine' | 'ventilate' | 'medical' | 'notify' | 'retest' | 'record';

export interface ActionStep {
  id: string;
  kind: StepKind;
  label: string;
  detail?: string;
  /** Required before the response can be closed. */
  required: boolean;
  /** Completed by the app (e.g. a passing retest) rather than ticked by staff. */
  automatic?: boolean;
  source?: string;
}

export interface ResponseRules {
  /** Retest at most this many minutes apart while a response is open. */
  retestIntervalMinutes: number;
  /** What it takes to close a response and reopen the ice. */
  reopen: Record<
    Exclude<Level, 'green'>,
    {
      /** Consecutive checks at green needed. */
      consecutiveGreen: number;
      /** …all within this many minutes (null: no limit). */
      withinMinutes: number | null;
      summary: string;
    }
  >;
  /** Extra checks planned after a response closes. */
  followUp: {
    /** Check after each of the next N resurfacings. */
    nextResurfacings: number;
    /** Then once a day for the next N days of operation. */
    dailyDays: number;
    summary: string;
  } | null;
}

export interface Source {
  label: string;
  url: string;
}

export interface RulePack {
  /** Stable identifier: `ma`, `mn`, `ri` or `default`. */
  id: string;
  /** Display name, e.g. "Minnesota". */
  name: string;
  /** Citation, e.g. "Minn. R. 4620.3900–4620.4700". */
  citation: string;
  jurisdiction: string;
  kind: 'regulation' | 'guidance';
  /** Date (YYYY-MM-DD) the encoded rules were last reviewed against their sources. */
  reviewed: string;
  /** Pack revision, bumped whenever numbers or steps change. */
  revision: number;
  summary: string;
  sources: Source[];
  limits: Record<Pollutant, PollutantLimits>;
  schedule: CheckSchedule;
  /** Response steps in display order. Bands pick from this list. */
  steps: ActionStep[];
  response: ResponseRules;
  records: {
    retention: string;
    keep: string[];
    reporting: string[];
  };
  instruments: {
    requirement: string;
    /** Days between calibrations, when the source states one. */
    calibrationIntervalDays: number | null;
  };
  applies: string;
  exemptions: string[];
  notes: string[];
}

/** One sampling point of a check. Missing pollutants are `null`. */
export interface ReadingInput {
  coPpm: number | null;
  no2Ppm: number | null;
}

/** An earlier check, used for sustained and consecutive bands. */
export interface HistoryCheck {
  takenAt: string;
  coMax: number | null;
  coAvg: number | null;
  no2Max: number | null;
  no2Avg: number | null;
}

export interface PollutantResult {
  max: number | null;
  avg: number | null;
  level: Level;
  /** Highest band that applies, when not green. */
  band: Band | null;
}

export interface TriggeredBand {
  pollutant: Pollutant;
  band: Band;
  value: number;
}

/** A band whose threshold is crossed but whose duration or count is not yet met. */
export interface WatchBand {
  pollutant: Pollutant;
  band: Band;
  value: number;
  /** When `sustainedMinutes` is reached if readings stay this high. */
  deadlineAt: string | null;
  /** Consecutive checks so far, for `consecutive` bands. */
  count: number | null;
  message: string;
}

export interface CheckClassification {
  level: Level;
  co: PollutantResult;
  no2: PollutantResult;
  /** Per-reading levels in input order (single, immediate bands only). */
  readings: Level[];
  /** Pollutant responsible for the overall level, when not green. */
  driver: Pollutant | null;
  triggered: TriggeredBand[];
  watch: WatchBand[];
  /** Response step ids required by the triggered bands, in pack order. */
  steps: string[];
  /** Pollutants at green but at 75% or more of their first action level. */
  nearLimit: Pollutant[];
}
