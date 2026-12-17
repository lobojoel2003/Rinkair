# @rinkair/rules

Indoor ice rink air quality **rule packs**: carbon monoxide (CO) and nitrogen dioxide (NO₂) limits, testing cadence and response steps for:

| Pack      | Source                                                                    | Checks a week                     | Act above           | Evacuate                           |
| --------- | ------------------------------------------------------------------------- | --------------------------------- | ------------------- | ---------------------------------- |
| `ma`      | Massachusetts 105 CMR 675.000                                             | 3 (2 weekdays, 1 weekend)         | 30 ppm CO / 0.5 NO₂ | 125 ppm CO / 2.0 NO₂               |
| `mn`      | Minnesota Rules 4620.3900–4620.4700                                       | 2 (1 weekend) + edger weekly      | 20 ppm CO / 0.3 NO₂ | 83 ppm CO / 2.0 NO₂ for over 5 min |
| `ri`      | Rhode Island 216-RICR-50-15-4                                             | 3 (2 weekdays, 1 weekend) + edger | 30 ppm CO / 0.5 NO₂ | 85 ppm CO / 2 NO₂ (at or above)    |
| `default` | Voluntary guidance (Connecticut DPH, with Minnesota’s levels and cadence) | 2 (1 weekend) + edger weekly      | 20 ppm CO / 0.3 NO₂ | 83 ppm CO / 2.0 NO₂                |

Every number carries its source. Bands can depend on duration (`sustainedMinutes`, e.g. Minnesota’s five-minute evacuation rule) or on consecutive samples (`consecutive`, e.g. Massachusetts’ six-sample notification rule).

These packs are used by [Rinkair](https://github.com/lobojoel2003/Rinkair), but have no dependencies and work anywhere JavaScript runs.

## Install

```bash
npm install @rinkair/rules
```

## Use

```ts
import { classifyCheck, getPack } from '@rinkair/rules';

const mn = getPack('mn')!;
const result = classifyCheck(mn, [
  { coPpm: 24, no2Ppm: 0.2 }, // one entry per sampling point
]);

result.level; // 'amber': corrective action
result.steps; // ['medical', 'park-machine', 'ventilate', 'retest', 'report-mdh']
mn.steps.find((s) => s.id === 'report-mdh')?.label; // 'Send MDH a written report within 5 business days'
```

Pass earlier readings to evaluate duration and consecutive-sample rules:

```ts
classifyCheck(mn, [{ coPpm: 88, no2Ppm: 0.5 }], {
  takenAt: '2026-12-17T18:06:00Z',
  history: [{ takenAt: '2026-12-17T18:00:00Z', coMax: 90, coAvg: 90, no2Max: 0.5, no2Avg: 0.5 }],
}).level; // 'red': above 83 ppm for more than five minutes
```

## Levels

- **green**: at or below the corrective (action) level.
- **amber**: corrective action required: ventilate, park combustion equipment, retest.
- **red**: evacuation level: clear the ice.

## Accuracy

Each pack records the date it was last `reviewed` against its sources and a `revision` that changes whenever numbers or steps change. The packs are a plain-language reading of public texts and are **not legal advice**; the official regulation and your health department have the final word. Corrections are very welcome: open an issue with a link to the source.

## License

Apache License 2.0. See [LICENSE](./LICENSE) and [NOTICE](./NOTICE). (The Rinkair application itself is AGPL-3.0-or-later.)
