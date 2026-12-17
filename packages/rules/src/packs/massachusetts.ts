import { step } from '../steps.js';
import type { RulePack } from '../types.js';

const C = '105 CMR 675';
const notifySteps = [
  'medical',
  'park-machine',
  'ventilate',
  'retest',
  'long-term',
  'notify-fire-1h',
  'notify-boh-24h',
];
const correctionSteps = ['medical', 'park-machine', 'ventilate', 'retest', 'long-term'];
const evacSteps = [
  'clear-ice',
  'call-fire',
  'medical',
  'park-machine',
  'ventilate',
  'retest',
  'long-term',
  'notify-after-evacuation',
  'independent-readings',
];

export const massachusetts: RulePack = {
  id: 'ma',
  name: 'Massachusetts',
  citation: '105 CMR 675.000 (State Sanitary Code, Chapter XI)',
  jurisdiction: 'Massachusetts, United States',
  kind: 'regulation',
  reviewed: '2026-12-17',
  revision: 1,
  summary:
    'Sample at least 3 times a week (2 weekdays, 1 weekend), 20 minutes after resurfacing. Correct above 30 ppm CO or 0.5 ppm NO₂, notify above 60 ppm CO or 1.0 ppm NO₂, evacuate above 125 ppm CO or 2.0 ppm NO₂.',
  sources: [
    {
      label: '105 CMR 675.000 (mass.gov)',
      url: 'https://www.mass.gov/regulations/105-CMR-67500-state-sanitary-code-chapter-xi-requirements-to-maintain-air-quality-in-indoor-skating-rinks',
    },
    {
      label: '105 CMR 675.006 Air sampling',
      url: 'https://www.law.cornell.edu/regulations/massachusetts/105-CMR-675-006',
    },
    {
      label: '105 CMR 675.008 Action levels',
      url: 'https://www.law.cornell.edu/regulations/massachusetts/105-CMR-675-008',
    },
    {
      label: '105 CMR 675.011 Evacuation',
      url: 'https://www.law.cornell.edu/regulations/massachusetts/105-CMR-675-011',
    },
    {
      label: 'Mass. DPH: Indoor skating rinks',
      url: 'https://www.mass.gov/lists/indoor-skating-rinks-community-sanitation',
    },
  ],
  limits: {
    co: {
      unit: 'ppm',
      standard: 'At or below 30 ppm (correction level, 675.008)',
      bands: [
        {
          id: 'ma-co-correction',
          level: 'amber',
          threshold: 30,
          inclusive: false,
          basis: 'single',
          label: 'Correction level',
          meaning:
            'Increase ventilation immediately until a later sample is below 30 ppm, and put a long-term measure in place.',
          steps: correctionSteps,
          source: `${C}.008–.009`,
        },
        {
          id: 'ma-co-notification',
          level: 'amber',
          threshold: 60,
          inclusive: false,
          basis: 'single',
          label: 'Notification level',
          meaning:
            'Notify the fire department within 1 hour, and the local board of health and DPH within 24 hours.',
          steps: notifySteps,
          source: `${C}.008, .010`,
        },
        {
          id: 'ma-co-notification-6',
          level: 'amber',
          threshold: 30,
          inclusive: false,
          basis: 'single',
          consecutive: 6,
          label: 'Notification level (6 consecutive samples above 30 ppm)',
          meaning:
            'Notify the fire department within 1 hour, and the local board of health and DPH within 24 hours.',
          steps: notifySteps,
          source: `${C}.008, .010`,
        },
        {
          id: 'ma-co-evacuation',
          level: 'red',
          threshold: 125,
          inclusive: false,
          basis: 'single',
          label: 'Evacuation level',
          meaning: 'Evacuate everyone from the rink immediately and contact the fire department.',
          steps: evacSteps,
          source: `${C}.008, .011`,
        },
      ],
    },
    no2: {
      unit: 'ppm',
      standard: 'At or below 0.5 ppm (correction level, 675.008)',
      bands: [
        {
          id: 'ma-no2-correction',
          level: 'amber',
          threshold: 0.5,
          inclusive: false,
          basis: 'single',
          label: 'Correction level',
          meaning:
            'Increase ventilation immediately until a later sample is below 0.5 ppm, and put a long-term measure in place.',
          steps: correctionSteps,
          source: `${C}.008–.009`,
        },
        {
          id: 'ma-no2-notification',
          level: 'amber',
          threshold: 1,
          inclusive: false,
          basis: 'single',
          label: 'Notification level',
          meaning:
            'Notify the fire department within 1 hour, and the local board of health and DPH within 24 hours.',
          steps: notifySteps,
          source: `${C}.008, .010`,
        },
        {
          id: 'ma-no2-notification-6',
          level: 'amber',
          threshold: 0.5,
          inclusive: false,
          basis: 'single',
          consecutive: 6,
          label: 'Notification level (6 consecutive samples above 0.5 ppm)',
          meaning:
            'Notify the fire department within 1 hour, and the local board of health and DPH within 24 hours.',
          steps: notifySteps,
          source: `${C}.008, .010`,
        },
        {
          id: 'ma-no2-evacuation',
          level: 'red',
          threshold: 2,
          inclusive: false,
          basis: 'single',
          label: 'Evacuation level',
          meaning: 'Evacuate everyone from the rink immediately and contact the fire department.',
          steps: evacSteps,
          source: `${C}.008, .011`,
        },
      ],
    },
  },
  schedule: {
    minChecksPerWeek: 3,
    minWeekendChecks: 1,
    minWeekdayChecks: 2,
    edgerChecksPerWeek: 0,
    checkEveryResurfacingBelow: 4,
    minutesAfterResurfacing: 20,
    windowMinutes: 15,
    weekStartsOn: 1,
    locations: {
      count: 1,
      guidance:
        'Center ice, or the perimeter of the ice surface at the center ice line, 3 to 6 feet above the ice.',
      suggested: ['Center ice line, 3–6 ft'],
    },
    peakUse: false,
    timingNotes: [
      'Sample no more than 4 hours and no less than 1 hour before the end of the last scheduled ice use of the day (675.006).',
      'Samples must be taken by trained staff (675.006(C)).',
    ],
    summary:
      'At least 3 times a week, at least 2 on weekdays and 1 during weekend operations, 20 minutes after resurfacing ends. Fewer than 4 resurfacings in a week: sample after every one.',
  },
  steps: [
    step.clearIce(`${C}.011`),
    {
      id: 'call-fire',
      kind: 'notify',
      label: 'Contact the fire department',
      detail: 'For help evacuating and assessing the hazard.',
      required: true,
      source: `${C}.011`,
    },
    step.medical(),
    step.parkMachine(
      false,
      'Recommended. Not named in 105 CMR 675, but it stops more fumes entering the rink.',
    ),
    step.ventilate(
      'Increase ventilation through any appropriate and safe means and keep it up until a later sample is below the correction level.',
      `${C}.009`,
    ),
    step.retest(
      'Retest every 20 minutes until below 30 ppm CO and 0.5 ppm NO₂',
      '105 CMR 675.009 (20-minute interval is common practice)',
    ),
    step.longTerm(true, `${C}.009`),
    {
      id: 'notify-fire-1h',
      kind: 'notify',
      label: 'Notify the fire department within 1 hour',
      required: true,
      source: `${C}.010`,
    },
    {
      id: 'notify-boh-24h',
      kind: 'notify',
      label: 'Notify the local board of health and the DPH Bureau within 24 hours',
      required: true,
      source: `${C}.010`,
    },
    {
      id: 'notify-after-evacuation',
      kind: 'notify',
      label:
        'Contact the local board of health after evacuating, and the DPH Bureau within 2 hours',
      required: true,
      source: `${C}.011`,
    },
    {
      id: 'independent-readings',
      kind: 'record',
      label: 'Get independent readings below the correction levels before re-opening',
      detail: 'From the fire department, the local health department or the DPH Bureau.',
      required: true,
      source: `${C}.011`,
    },
  ],
  response: {
    retestIntervalMinutes: 20,
    reopen: {
      amber: {
        consecutiveGreen: 1,
        withinMinutes: null,
        summary: 'A later sample below 30 ppm CO and 0.5 ppm NO₂.',
      },
      red: {
        consecutiveGreen: 3,
        withinMinutes: 180,
        summary:
          'Three consecutive samples within 3 hours below the correction levels, long-term measures in place, and independent readings (675.011).',
      },
    },
    followUp: null,
  },
  records: {
    retention:
      '105 CMR 675 does not state a period. Keep the log available for the local board of health; Rinkair keeps every record until the rink is deleted.',
    keep: [
      'Log cover with the rink name, owners and operator, titled “Air Quality Record Keeping Log”',
      'Resurfacing equipment section and air sample results section',
      'Date, location and exact time of every sample and follow-up sample',
      'NO₂ below 0.5 ppm may be recorded as “below detection”',
      'Each calibration: date and who performed it (675.007(D))',
    ],
    reporting: [
      'Notification level: fire department within 1 hour; local board of health and DPH Bureau within 24 hours (675.010).',
      'Evacuation level: local board of health after evacuating; DPH Bureau within 2 hours (675.011).',
    ],
  },
  instruments: {
    requirement:
      'NO₂: colorimetric tubes or computer-chip samplers. CO: colorimetric tubes, in-place, hand-held or computer-chip monitors (675.005). Calibrate real-time monitors monthly or per the manufacturer and log each calibration (675.014).',
    calibrationIntervalDays: 30,
  },
  applies:
    'Indoor skating rinks using combustion resurfacing equipment powered by gasoline, propane or other combustible fuels (675.004).',
  exemptions: [
    'Outdoor rinks',
    'Rinks using only non-fossil-fuelled (for example electric) resurfacing equipment',
  ],
  notes: [
    'The regulation does not say whether edgers need separate samples, so this pack plans none. Add “always check” to edger times if your board of health expects them.',
    'The 20-minute retest interval is common practice; 675.009 requires ventilation until a later sample is below the correction level.',
  ],
};
