import { describe, expect, it } from 'vitest';
import { DEFAULT_PACK_ID, PACKS, getPack, packOrDefault } from '../src/index';

describe('bundled rule packs', () => {
  it('ships Massachusetts, Minnesota, Rhode Island and the default', () => {
    expect(PACKS.map((p) => p.id).sort()).toEqual(['default', 'ma', 'mn', 'ri']);
    expect(getPack(DEFAULT_PACK_ID)?.kind).toBe('guidance');
    expect(packOrDefault('zz').id).toBe('default');
    expect(packOrDefault('mn').id).toBe('mn');
  });

  for (const pack of PACKS) {
    describe(pack.name, () => {
      const stepIds = new Set(pack.steps.map((s) => s.id));

      it('has unique band ids that reference known steps', () => {
        const bands = [...pack.limits.co.bands, ...pack.limits.no2.bands];
        expect(new Set(bands.map((b) => b.id)).size).toBe(bands.length);
        for (const band of bands) {
          expect(band.steps.length).toBeGreaterThan(0);
          for (const id of band.steps) expect(stepIds, `${band.id} → ${id}`).toContain(id);
        }
      });

      it('has unique step ids and exactly one automatic retest step', () => {
        expect(stepIds.size).toBe(pack.steps.length);
        expect(pack.steps.filter((s) => s.automatic)).toEqual([
          expect.objectContaining({ id: 'retest' }),
        ]);
      });

      it('has an amber action band below its red band for each pollutant', () => {
        for (const p of ['co', 'no2'] as const) {
          const immediate = pack.limits[p].bands.filter(
            (b) => !b.sustainedMinutes && !b.consecutive,
          );
          const amber = Math.min(
            ...immediate.filter((b) => b.level === 'amber').map((b) => b.threshold),
          );
          const red = pack.limits[p].bands.filter((b) => b.level === 'red').map((b) => b.threshold);
          expect(red.length).toBeGreaterThan(0);
          for (const r of red) expect(r).toBeGreaterThanOrEqual(amber);
        }
      });

      it('red bands always clear the ice', () => {
        for (const band of [...pack.limits.co.bands, ...pack.limits.no2.bands]) {
          if (band.level === 'red') expect(band.steps).toContain('clear-ice');
          expect(band.steps).toContain('retest');
          expect(band.steps).toContain('ventilate');
        }
      });

      it('has a sensible cadence and https sources', () => {
        const s = pack.schedule;
        expect(s.minChecksPerWeek).toBeGreaterThanOrEqual(s.minWeekendChecks + s.minWeekdayChecks);
        expect(s.minutesAfterResurfacing).toBe(20);
        expect(s.locations.suggested.length).toBeGreaterThanOrEqual(s.locations.count);
        expect(pack.sources.length).toBeGreaterThan(0);
        for (const src of pack.sources) expect(src.url).toMatch(/^https:\/\//);
        expect(pack.reviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      });
    });
  }
});
