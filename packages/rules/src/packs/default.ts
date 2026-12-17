import { step } from '../steps.js';
import type { RulePack } from '../types.js';

const CT = 'Connecticut DPH ice rink guidance';
const correctiveSteps = [
  'medical',
  'park-machine',
  'ventilate',
  'retest',
  'long-term',
  'tell-health',
];
const evacSteps = ['clear-ice', 'call-fire', ...correctiveSteps];

export const voluntary: RulePack = {
  id: 'default',
  name: 'Voluntary guidance',
  citation: 'Connecticut DPH guidance, with Minnesota’s action levels and cadence',
  jurisdiction: 'Anywhere without a rink air quality rule',
  kind: 'guidance',
  reviewed: '2026-12-17',
  revision: 1,
  summary:
    'Check at least twice a week, once on a weekend day, 20 minutes after resurfacing at the busiest times. Act above 20 ppm CO or 0.3 ppm NO₂; evacuate above 83 ppm CO or 2 ppm NO₂.',
  sources: [
    {
      label: 'Connecticut DPH: Ice rink guidance',
      url: 'https://portal.ct.gov/-/media/Departments-and-Agencies/DPH/dph/environmental_health/eoha/pdf/IceRinkGuidancepdf.pdf',
    },
    { label: 'Minn. R. 4620.4600', url: 'https://www.revisor.mn.gov/rules/4620.4600/' },
    { label: 'Minn. R. 4620.4510', url: 'https://www.revisor.mn.gov/rules/4620.4510/' },
    {
      label: 'Environmental Law Institute: Air quality in indoor ice arenas',
      url: 'https://www.eli.org/buildings/air-quality-indoor-ice-arenas',
    },
    {
      label: 'Health Canada: Improving air quality in ice arenas',
      url: 'https://www.canada.ca/en/health-canada/services/publications/healthy-living/factsheet-improving-air-quality-ice-arenas.html',
    },
  ],
  limits: {
    co: {
      unit: 'ppm',
      standard: '≤ 20 ppm',
      bands: [
        {
          id: 'default-co-action',
          level: 'amber',
          threshold: 20,
          inclusive: false,
          basis: 'single',
          label: 'Action level',
          meaning: 'Stop combustion equipment, increase ventilation and retest every 20 minutes.',
          steps: correctiveSteps,
          source: `${CT}; Minn. R. 4620.4600`,
        },
        {
          id: 'default-co-evacuate',
          level: 'red',
          threshold: 83,
          inclusive: false,
          basis: 'single',
          label: 'Evacuation level',
          meaning: 'Evacuate the building and call the fire department.',
          steps: evacSteps,
          source: `${CT}; Minn. R. 4620.4600`,
        },
      ],
    },
    no2: {
      unit: 'ppm',
      standard: '≤ 0.3 ppm',
      bands: [
        {
          id: 'default-no2-action',
          level: 'amber',
          threshold: 0.3,
          inclusive: false,
          basis: 'single',
          label: 'Action level',
          meaning: 'Stop combustion equipment, increase ventilation and retest every 20 minutes.',
          steps: correctiveSteps,
          source: `${CT}; Minn. R. 4620.4600`,
        },
        {
          id: 'default-no2-evacuate',
          level: 'red',
          threshold: 2,
          inclusive: false,
          basis: 'single',
          label: 'Evacuation level',
          meaning: 'Evacuate the building and call the fire department.',
          steps: evacSteps,
          source: `${CT}; Minn. R. 4620.4600`,
        },
      ],
    },
  },
  schedule: {
    minChecksPerWeek: 2,
    minWeekendChecks: 1,
    minWeekdayChecks: 0,
    edgerChecksPerWeek: 1,
    checkEveryResurfacingBelow: null,
    minutesAfterResurfacing: 20,
    windowMinutes: 25,
    weekStartsOn: 1,
    locations: {
      count: 1,
      guidance:
        'At board height (about 3–6 ft or 1 m above the ice), inside the boards, at the center line.',
      suggested: ['Center line, board height'],
    },
    peakUse: true,
    timingNotes: ['Check after the busiest stretch of resurfacing, when fumes build up most.'],
    summary:
      'At least twice a week, including a weekend day, 20 minutes after resurfacing at the busiest times. Edger: once a week.',
  },
  steps: [
    step.clearIce(CT),
    {
      id: 'call-fire',
      kind: 'notify',
      label: 'Call the fire department',
      detail: 'Ask for help evacuating the building and assessing the hazard.',
      required: true,
      source: CT,
    },
    step.medical(),
    step.parkMachine(
      true,
      'Stop all combustion-powered ice equipment until readings are back in the green.',
      CT,
    ),
    step.ventilate(
      'Run exhaust fans at full speed and bring in outside air where it is safe to do so.',
      CT,
    ),
    step.retest(
      'Retest every 20 minutes until readings are back in the green',
      'Minn. R. 4620.4600',
    ),
    step.longTerm(false),
    {
      id: 'tell-health',
      kind: 'notify',
      label: 'Tell your local health department',
      detail: 'Not required where there is no rule, but they can help find the cause.',
      required: false,
    },
  ],
  response: {
    retestIntervalMinutes: 20,
    reopen: {
      amber: {
        consecutiveGreen: 1,
        withinMinutes: null,
        summary: 'A retest at or below 20 ppm CO and 0.3 ppm NO₂.',
      },
      red: {
        consecutiveGreen: 2,
        withinMinutes: 180,
        summary: 'Two consecutive retests within 3 hours at or below the action levels.',
      },
    },
    followUp: {
      nextResurfacings: 5,
      dailyDays: 3,
      summary:
        'Then check after each of the next 5 resurfacings and once a day for the next 3 days.',
    },
  },
  records: {
    retention: 'Keep at least 3 years (as Minnesota and Rhode Island require).',
    keep: [
      'Date, time, equipment used, results and corrective actions',
      'Meter calibration records',
    ],
    reporting: [],
  },
  instruments: {
    requirement:
      'An electronic real-time meter reading CO 0–100 ppm in 1 ppm steps and NO₂ 0–5 ppm in 0.1 ppm steps, calibrated per the manufacturer. Low-cost NO₂ sensors can be inaccurate at these levels.',
    calibrationIntervalDays: null,
  },
  applies: 'Any indoor rink that uses propane, gasoline or natural gas ice resurfacers or edgers.',
  exemptions: ['Rinks using only electric ice equipment'],
  notes: [
    'Health Canada and some provinces suggest acting at lower levels. Rinkair marks readings at 75% of the action level as close to the limit.',
    'Check whether your state, province or local health department has its own rules; they take precedence.',
  ],
};
