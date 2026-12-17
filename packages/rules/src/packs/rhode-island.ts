import { step } from '../steps.js';
import type { RulePack } from '../types.js';

const C = '216-RICR-50-15-4';
const correctiveSteps = [
  'medical',
  'park-machine',
  'ventilate',
  'retest',
  'long-term',
  'report-ridoh',
];
const phoneSteps = [...correctiveSteps, 'phone-ridoh'];
const evacSteps = ['clear-ice', ...phoneSteps];

export const rhodeIsland: RulePack = {
  id: 'ri',
  name: 'Rhode Island',
  citation: '216-RICR-50-15-4 (Air Quality in Ice Arenas)',
  jurisdiction: 'Rhode Island, United States',
  kind: 'regulation',
  reviewed: '2026-12-17',
  revision: 1,
  summary:
    'Measure at least 3 times a week (2 weekdays, 1 weekend day), 20 minutes after resurfacing at the busiest times. Correct above 30 ppm CO or 0.5 ppm NO₂; evacuate at 85 ppm CO or 2 ppm NO₂.',
  sources: [
    {
      label: '216-RICR-50-15-4 Air Quality in Ice Arenas',
      url: 'https://rules.sos.ri.gov/regulations/part/216-50-15-4',
    },
    {
      label: 'RIDOH: Ice rink operators',
      url: 'https://health.ri.gov/carbon-monoxide-poisoning/information/ice-rink-operators',
    },
  ],
  limits: {
    co: {
      unit: 'ppm',
      standard: '≤ 30 ppm, one-hour average (§4.4)',
      bands: [
        {
          id: 'ri-co-corrective',
          level: 'amber',
          threshold: 30,
          inclusive: false,
          basis: 'single',
          label: 'Corrective action level',
          meaning:
            'Increase ventilation, suspend the resurfacer and other combustion equipment, and retest every 20 minutes.',
          steps: correctiveSteps,
          source: `${C} §4.7.2`,
        },
        {
          id: 'ri-co-phone-60',
          level: 'amber',
          threshold: 30,
          inclusive: false,
          basis: 'single',
          sustainedMinutes: 60,
          label: 'Telephone notice (above 30 ppm for 1 hour)',
          meaning: 'Telephone RIDOH immediately.',
          steps: phoneSteps,
          source: `${C} §4.7.3(B)`,
        },
        {
          id: 'ri-co-evacuate',
          level: 'red',
          threshold: 85,
          inclusive: true,
          basis: 'single',
          label: 'Evacuation level',
          meaning: 'Evacuate the ice surface and adjacent areas immediately and telephone RIDOH.',
          steps: evacSteps,
          source: `${C} §4.7.3(B)`,
        },
      ],
    },
    no2: {
      unit: 'ppm',
      standard: '≤ 0.5 ppm, one-hour average (§4.4)',
      bands: [
        {
          id: 'ri-no2-corrective',
          level: 'amber',
          threshold: 0.5,
          inclusive: false,
          basis: 'single',
          label: 'Corrective action level',
          meaning:
            'Increase ventilation, suspend the resurfacer and other combustion equipment, and retest every 20 minutes.',
          steps: correctiveSteps,
          source: `${C} §4.7.2`,
        },
        {
          id: 'ri-no2-phone-60',
          level: 'amber',
          threshold: 0.5,
          inclusive: false,
          basis: 'single',
          sustainedMinutes: 60,
          label: 'Telephone notice (above 0.5 ppm for 1 hour)',
          meaning: 'Telephone RIDOH immediately.',
          steps: phoneSteps,
          source: `${C} §4.7.3(B)`,
        },
        {
          id: 'ri-no2-evacuate',
          level: 'red',
          threshold: 2,
          inclusive: true,
          basis: 'single',
          label: 'Evacuation level',
          meaning: 'Evacuate the ice surface and adjacent areas immediately and telephone RIDOH.',
          steps: evacSteps,
          source: `${C} §4.7.3(B)`,
        },
      ],
    },
  },
  schedule: {
    minChecksPerWeek: 3,
    minWeekendChecks: 1,
    minWeekdayChecks: 2,
    edgerChecksPerWeek: 1,
    checkEveryResurfacingBelow: null,
    minutesAfterResurfacing: 20,
    windowMinutes: 15,
    weekStartsOn: 1,
    locations: {
      count: 1,
      guidance: 'At board height, inside the boards, at the center line of the ice.',
      suggested: ['Center line, board height'],
    },
    peakUse: true,
    timingNotes: ['Measure at a time of maximum use of the resurfacer (§4.6).'],
    summary:
      'At least 3 times each week the arena is open, on at least 2 weekdays and 1 weekend day, 20 minutes after resurfacing. Edger: at least once a week.',
  },
  steps: [
    step.clearIce(`${C} §4.7.3(B)`),
    step.medical(),
    step.parkMachine(
      true,
      'Suspend the resurfacer and other internal combustion equipment until follow-up readings are acceptable.',
      `${C} §4.7.2`,
    ),
    step.ventilate('Increase ventilation immediately.', `${C} §4.7.2`),
    step.retest(
      'Retest at least every 20 minutes until below 30 ppm CO and 0.5 ppm NO₂',
      `${C} §4.7.3(A)`,
    ),
    step.longTerm(true, `${C} §4.7.2`),
    {
      id: 'report-ridoh',
      kind: 'notify',
      label: 'Send RIDOH a written report within 5 working days',
      detail:
        'Explain why the controls failed and document evacuation, notification, corrective and follow-up actions.',
      required: true,
      source: `${C} §4.7.3(C), §4.8.3`,
    },
    {
      id: 'phone-ridoh',
      kind: 'notify',
      label: 'Telephone RIDOH immediately on the 24-hour line',
      required: true,
      source: `${C} §4.7.3(B), §4.9.1`,
    },
  ],
  response: {
    retestIntervalMinutes: 20,
    reopen: {
      amber: {
        consecutiveGreen: 1,
        withinMinutes: null,
        summary: 'A retest below 30 ppm CO and 0.5 ppm NO₂.',
      },
      red: {
        consecutiveGreen: 1,
        withinMinutes: null,
        summary: 'A retest below 30 ppm CO and 0.5 ppm NO₂.',
      },
    },
    followUp: {
      nextResurfacings: 5,
      dailyDays: 3,
      summary:
        'Then measure 20 minutes after each of the next 5 uses of ice maintenance equipment and at least once a day for the next 3 days of operation (§4.7.3(A)).',
    },
  },
  records: {
    retention: 'At least 3 years at the arena; available to RIDOH on request.',
    keep: [
      'Readings on Form ICE-1 or an equivalent',
      'Measuring device model and documentation that it meets §4.6',
      'Calibration records: who calibrated, date, calibration gas concentration and any problems',
    ],
    reporting: [
      'Submit each month’s ICE-1 data to RIDOH by the 5th of the following month.',
      'Exceedances: written report within 5 working days.',
    ],
  },
  instruments: {
    requirement:
      'Reads CO 0–100 ppm in 1 ppm steps and NO₂ 0–5 ppm in 0.1 ppm steps; operated, stored, maintained and calibrated per the manufacturer (§4.6).',
    calibrationIntervalDays: null,
  },
  applies:
    'Arenas using internal combustion resurfacers, gas-fired heaters or other devices that emit CO or NO₂ (§4.2). Arenas need a RIDOH certificate of acceptable air quality.',
  exemptions: ['Arenas using only electric equipment (RIDOH)'],
  notes: [
    'R.I. Gen. Laws § 23-23.6-4 still lists older numbers (35 ppm one-hour average, 100 ppm evacuation). The 2018 regulation is stricter and is what this pack uses.',
  ],
};
