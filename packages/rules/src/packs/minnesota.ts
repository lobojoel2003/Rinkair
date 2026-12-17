import { step } from '../steps.js';
import type { RulePack } from '../types.js';

const R = 'Minn. R. 4620.4600';
const FORM = 'MDH exceedance form';
const evacSteps = [
  'clear-ice',
  'call-fire',
  'medical',
  'park-machine',
  'ventilate',
  'retest',
  'notify-mdh',
  'report-mdh',
];
const correctiveSteps = ['medical', 'park-machine', 'ventilate', 'retest', 'report-mdh'];

export const minnesota: RulePack = {
  id: 'mn',
  name: 'Minnesota',
  citation: 'Minn. R. 4620.3900–4620.4700',
  jurisdiction: 'Minnesota, United States',
  kind: 'regulation',
  reviewed: '2026-12-17',
  revision: 1,
  summary:
    'Measure CO and NO₂ at least twice a week, once on a weekend day, 20 minutes after resurfacing at the busiest times. Act above 20 ppm CO or 0.3 ppm NO₂; evacuate above 83 ppm CO or 2.0 ppm NO₂ for more than five minutes.',
  sources: [
    {
      label: 'Minn. R. 4620.4510 Air quality measurements',
      url: 'https://www.revisor.mn.gov/rules/4620.4510/',
    },
    {
      label: 'Minn. R. 4620.4600 Corrective action and evacuation',
      url: 'https://www.revisor.mn.gov/rules/4620.4600/',
    },
    {
      label: 'Minn. R. chapter 4620 (indoor ice arenas)',
      url: 'https://www.revisor.mn.gov/rules/4620/',
    },
    {
      label: 'MDH: Indoor ice arenas',
      url: 'https://www.health.state.mn.us/communities/environment/air/arenas/icearenas.html',
    },
    {
      label: 'MDH: Air quality exceedance form',
      url: 'https://www.health.mn.gov/communities/environment/air/docs/arenas/exceedance19.pdf',
    },
    {
      label: 'MDH: Air quality log',
      url: 'https://www.health.state.mn.us/communities/environment/air/docs/arenas/airqualitylog19.pdf',
    },
  ],
  limits: {
    co: {
      unit: 'ppm',
      standard: '≤ 20 ppm, one-hour average (Minn. R. 4620.3950)',
      bands: [
        {
          id: 'mn-co-corrective',
          level: 'amber',
          threshold: 20,
          inclusive: false,
          basis: 'single',
          label: 'Corrective action level',
          meaning:
            'Increase ventilation immediately and retest every 20 minutes until CO is at or below 20 ppm.',
          steps: correctiveSteps,
          source: R,
        },
        {
          id: 'mn-co-evacuate-5',
          level: 'red',
          threshold: 83,
          inclusive: false,
          basis: 'single',
          sustainedMinutes: 5,
          label: 'Evacuation level',
          meaning: 'Evacuate the building and call the fire department.',
          steps: evacSteps,
          source: `${R}; ${FORM} (retest after 5 minutes)`,
        },
        {
          id: 'mn-co-evacuate-60',
          level: 'red',
          threshold: 40,
          inclusive: false,
          basis: 'single',
          sustainedMinutes: 60,
          label: 'Evacuation level (1 hour above 40 ppm)',
          meaning: 'Evacuate the building and call the fire department.',
          steps: evacSteps,
          source: FORM,
        },
        {
          id: 'mn-co-evacuate-120',
          level: 'red',
          threshold: 20,
          inclusive: false,
          basis: 'single',
          sustainedMinutes: 120,
          label: 'Evacuation level (2 hours above 20 ppm)',
          meaning: 'Evacuate the building and call the fire department.',
          steps: evacSteps,
          source: R,
        },
      ],
    },
    no2: {
      unit: 'ppm',
      standard: '≤ 0.3 ppm, one-hour average (Minn. R. 4620.3950)',
      bands: [
        {
          id: 'mn-no2-corrective',
          level: 'amber',
          threshold: 0.3,
          inclusive: false,
          basis: 'single',
          label: 'Corrective action level',
          meaning:
            'Increase ventilation immediately and retest every 20 minutes until NO₂ is at or below 0.3 ppm.',
          steps: correctiveSteps,
          source: R,
        },
        {
          id: 'mn-no2-evacuate-5',
          level: 'red',
          threshold: 2,
          inclusive: false,
          basis: 'single',
          sustainedMinutes: 5,
          label: 'Evacuation level',
          meaning: 'Evacuate the building and call the fire department.',
          steps: evacSteps,
          source: `${R}; ${FORM} (retest after 5 minutes)`,
        },
        {
          id: 'mn-no2-evacuate-60',
          level: 'red',
          threshold: 0.6,
          inclusive: false,
          basis: 'single',
          sustainedMinutes: 60,
          label: 'Evacuation level (1 hour above 0.6 ppm)',
          meaning: 'Evacuate the building and call the fire department.',
          steps: evacSteps,
          source: FORM,
        },
        {
          id: 'mn-no2-evacuate-120',
          level: 'red',
          threshold: 0.3,
          inclusive: false,
          basis: 'single',
          sustainedMinutes: 120,
          label: 'Evacuation level (2 hours above 0.3 ppm)',
          meaning: 'Evacuate the building and call the fire department.',
          steps: evacSteps,
          source: R,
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
    windowMinutes: 15,
    weekStartsOn: 1,
    locations: {
      count: 1,
      guidance: 'At board height, inside the boards, at the center line (red line) of the ice.',
      suggested: ['Center line, board height'],
    },
    peakUse: true,
    timingNotes: [
      'Measure at times of maximum use of the resurfacer. MDH’s log form suggests one weekend day and the next busiest day.',
      'Edger: measure at least once a week after a time of maximum edger use (4620.4510 subp. 4).',
    ],
    summary:
      'At least twice a week after using a combustion resurfacer, including Saturday or Sunday, 20 minutes after resurfacing ends. Edger: at least once a week.',
  },
  steps: [
    step.clearIce(R),
    {
      id: 'call-fire',
      kind: 'notify',
      label: 'Call the local fire department',
      detail: 'Ask for help evacuating the building and assessing the hazard.',
      required: true,
      source: R,
    },
    step.medical(),
    step.parkMachine(
      true,
      'Suspend combustion-powered ice equipment until readings are acceptable.',
      FORM,
    ),
    step.ventilate(
      'Raise the ventilation rate immediately and keep it up until every public area reads ≤ 20 ppm CO and ≤ 0.3 ppm NO₂.',
      R,
    ),
    step.retest('Retest every 20 minutes until CO ≤ 20 ppm and NO₂ ≤ 0.3 ppm', R),
    {
      id: 'notify-mdh',
      kind: 'notify',
      label: 'Contact the Minnesota Department of Health after evacuating',
      required: true,
      source: R,
    },
    {
      id: 'report-mdh',
      kind: 'notify',
      label: 'Send MDH a written report within 5 business days',
      detail:
        'Explain why corrective action was needed, the immediate steps taken and your plan to prevent it happening again. Include the air test records.',
      required: true,
      source: `${R}; ${FORM}`,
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
        consecutiveGreen: 1,
        withinMinutes: null,
        summary:
          'A retest at or below 20 ppm CO and 0.3 ppm NO₂, after the fire department has assessed the hazard.',
      },
    },
    followUp: {
      nextResurfacings: 5,
      dailyDays: 3,
      summary:
        'Then measure 20 minutes after each of the next 5 uses of ice equipment (MDH form) and at least once a day for the next 3 days of operation (4620.4600).',
    },
  },
  records: {
    retention: 'At least 3 years, kept in the arena building (4620.4650).',
    keep: [
      'Every measurement, with date, time, location, results and the person who measured',
      'Measuring devices and their calibration records',
      'Corrective actions taken',
      'Staff training',
    ],
    reporting: [
      'Exceedances: written report to MDH within 5 business days (4620.4600).',
      'MDH’s air quality log form asks arenas to send copies of their logs by January 15, April 15, July 15 and October 15.',
      'Records must be available to the public and MDH during public hours.',
    ],
  },
  instruments: {
    requirement:
      'Colorimetric tubes or electronic real-time gas detection reading CO 0–100 ppm (1 ppm steps) and NO₂ 0–5 ppm (0.1 ppm steps). Operate, store, maintain and calibrate per the manufacturer and keep calibration records at the arena. Avoid meters that auto-zero to ambient air.',
    calibrationIntervalDays: null,
  },
  applies: 'Indoor arenas that use internal combustion engine-powered ice resurfacers or edgers.',
  exemptions: [
    'Measurements are required only when combustion-powered ice equipment is used (4620.4510 subp. 1). Arenas using only electric equipment still need MDH certification.',
  ],
  notes: [
    'Other fuel-burning equipment, such as heaters, needs notice to MDH before use and more frequent testing (4620.4700). Rinkair does not plan those checks.',
    'The 1-hour tier (above 40 ppm CO or 0.6 ppm NO₂) comes from MDH’s exceedance form.',
  ],
};
