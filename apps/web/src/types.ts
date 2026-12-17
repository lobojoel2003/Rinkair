import type { Occurrence, PlannedCheckWithStatus, WeekCompliance } from '@rinkair/core';
import type { RulePack } from '@rinkair/rules';
import type {
  Check,
  IncidentView,
  Instrument,
  ResurfacingEventRow,
  ResurfacingRuleRow,
  Rink,
  User,
} from '../../server/src/types';

export type {
  Check,
  IncidentView,
  Instrument,
  ResurfacingEventRow,
  ResurfacingRuleRow,
  Rink,
  User,
};
export type { Occurrence, PlannedCheckWithStatus, WeekCompliance };

export interface RinkDto extends Rink {
  publicUrl: string;
  feedUrl: string;
  pack: { id: string; name: string; citation: string; kind: RulePack['kind']; revision: number };
  electricOnly: boolean;
}

export interface Meta {
  version: string;
  build: string;
  commit: string;
  builtAt: string | null;
  needsSetup: boolean;
  demo: boolean;
  packs: RulePack[];
  pushPublicKey: string;
}

export interface Dashboard {
  rink: RinkDto;
  now: string;
  today: string;
  latestCheck: Check | null;
  openIncident: IncidentView | null;
  next: PlannedCheckWithStatus | null;
  todayPlan: PlannedCheckWithStatus[];
  todayResurfacings: Occurrence[];
  upcoming: PlannedCheckWithStatus[];
  week: WeekCompliance;
  lastWeek: WeekCompliance;
  instruments: Instrument[];
  hints: string[];
  timingNotes: string[];
}

export interface Plan {
  occurrences: Occurrence[];
  planned: PlannedCheckWithStatus[];
}

export interface CheckResult {
  check: Check;
  incident: IncidentView | null;
  created: boolean;
  opened: boolean;
}
