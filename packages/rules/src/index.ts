import { voluntary } from './packs/default.js';
import { massachusetts } from './packs/massachusetts.js';
import { minnesota } from './packs/minnesota.js';
import { rhodeIsland } from './packs/rhode-island.js';
import type { RulePack } from './types.js';

export * from './types.js';
export {
  actionThreshold,
  classifyCheck,
  classifyValue,
  crosses,
  thresholdFor,
  worstLevel,
} from './classify.js';
export { voluntary, massachusetts, minnesota, rhodeIsland };

/** All bundled packs, default first. */
export const PACKS: readonly RulePack[] = [voluntary, massachusetts, minnesota, rhodeIsland];

export const DEFAULT_PACK_ID = 'default';

export function getPack(id: string): RulePack | undefined {
  return PACKS.find((p) => p.id === id);
}

/** Returns the pack, falling back to the voluntary default. */
export function packOrDefault(id: string | null | undefined): RulePack {
  return (id && getPack(id)) || voluntary;
}
