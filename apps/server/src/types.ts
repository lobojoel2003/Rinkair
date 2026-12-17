import type { Level } from '@rinkair/rules';
import type { Machine, PlanStrategy } from '@rinkair/core';

export type Role = 'admin' | 'staff';
export type Fuel = 'propane' | 'gasoline' | 'natural-gas' | 'diesel' | 'electric' | 'none';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  disabled: boolean;
  createdAt: string;
}

export interface Rink {
  id: string;
  name: string;
  facility: string | null;
  rulePack: string;
  timezone: string;
  strategy: PlanStrategy;
  locations: string[];
  resurfacerFuel: Fuel;
  edgerFuel: Fuel;
  publicSlug: string;
  publicEnabled: boolean;
  publicShowValues: boolean;
  feedToken: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResurfacingRuleRow {
  id: string;
  rinkId: string;
  weekday: number;
  time: string;
  label: string | null;
  machine: Machine;
  alwaysCheck: boolean;
  startsOn: string | null;
  endsOn: string | null;
}

export interface ResurfacingEventRow {
  id: string;
  rinkId: string;
  kind: 'extra' | 'skip';
  at: string;
  label: string | null;
  machine: Machine;
  source: 'manual' | 'ics';
  importId: string | null;
}

export interface Instrument {
  id: string;
  name: string;
  model: string | null;
  serial: string | null;
  gases: ('co' | 'no2')[];
  lastCalibratedOn: string | null;
  calibrationIntervalDays: number | null;
  calibrationDueOn: string | null;
  calibrationStatus: 'ok' | 'due-soon' | 'overdue' | 'unknown';
  notes: string | null;
  archived: boolean;
}

export interface Reading {
  position: number;
  location: string;
  coPpm: number | null;
  no2Ppm: number | null;
  level: Level;
}

export interface Check {
  id: string;
  rinkId: string;
  clientId: string;
  takenAt: string;
  resurfacingAt: string | null;
  /** Machine used for the linked resurfacing, when it matched the schedule. */
  resurfacingMachine: 'resurfacer' | 'edger' | null;
  minutesAfter: number | null;
  onTime: boolean;
  instrumentId: string | null;
  instrumentName: string | null;
  testerId: string | null;
  testerName: string;
  source: 'manual' | 'bluetooth';
  rulePack: string;
  rulePackRevision: number;
  level: Level;
  coMax: number | null;
  coAvg: number | null;
  no2Max: number | null;
  no2Avg: number | null;
  incidentId: string | null;
  isRetest: boolean;
  /** Bands crossed whose duration or count is not yet met (see rules `WatchBand`). */
  watch: CheckWatch[];
  notes: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  createdAt: string;
  readings: Reading[];
}

export interface CheckWatch {
  pollutant: 'co' | 'no2';
  bandId: string;
  label: string;
  level: 'amber' | 'red';
  deadlineAt: string | null;
  count: number | null;
  message: string;
}

export interface IncidentStep {
  id: string;
  kind: string;
  label: string;
  detail?: string;
  required: boolean;
  doneAt: string | null;
  doneBy: string | null;
  note: string | null;
}

export interface Incident {
  id: string;
  rinkId: string;
  level: 'amber' | 'red';
  status: 'open' | 'closed';
  rulePack: string;
  steps: IncidentStep[];
  openedAt: string;
  openedBy: string | null;
  closedAt: string | null;
  closedBy: string | null;
  resolution: string | null;
  followUp: boolean;
  notes: string | null;
  checks: Check[];
}

export interface IncidentView extends Incident {
  /** When the next retest is due, while open. */
  retestDueAt: string | null;
  reopen: {
    needed: number;
    have: number;
    withinMinutes: number | null;
    met: boolean;
    summary: string;
  };
  /** Required steps not yet done. */
  outstanding: string[];
}
