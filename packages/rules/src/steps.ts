import type { ActionStep } from './types.js';

/** Building blocks shared by several packs. Packs override wording and sources. */
export const step = {
  clearIce: (source: string): ActionStep => ({
    id: 'clear-ice',
    kind: 'clear',
    label: 'Clear the ice and evacuate everyone',
    detail:
      'Get skaters, spectators and staff out of the arena into fresh air. Keep the ice closed.',
    required: true,
    source,
  }),
  medical: (): ActionStep => ({
    id: 'medical',
    kind: 'medical',
    label: 'Check people for symptoms; call 911 for anyone unwell',
    detail:
      'Headache, dizziness, nausea, vomiting, shortness of breath or confusion can mean carbon monoxide or nitrogen dioxide poisoning. Move them to fresh air.',
    required: true,
  }),
  parkMachine: (required: boolean, detail: string, source?: string): ActionStep => ({
    id: 'park-machine',
    kind: 'machine',
    label: 'Park the resurfacer and edger and shut off the engines',
    detail,
    required,
    ...(source ? { source } : {}),
  }),
  ventilate: (detail: string, source: string): ActionStep => ({
    id: 'ventilate',
    kind: 'ventilate',
    label: 'Increase ventilation now',
    detail,
    required: true,
    source,
  }),
  retest: (label: string, source: string): ActionStep => ({
    id: 'retest',
    kind: 'retest',
    label,
    detail: 'Ticked automatically when retests meet the rule for re-opening.',
    required: true,
    automatic: true,
    source,
  }),
  longTerm: (required: boolean, source?: string): ActionStep => ({
    id: 'long-term',
    kind: 'record',
    label: 'Put a long-term fix in place',
    detail:
      'For example: tune or repair the resurfacer, fit or replace its catalytic converter, improve the ventilation system, or switch to electric equipment.',
    required,
    ...(source ? { source } : {}),
  }),
};
