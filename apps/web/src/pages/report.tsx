import { addDays, localDate } from '@rinkair/core';
import { packOrDefault } from '@rinkair/rules';
import { Icon } from '../components/icons';
import { ErrorBox, LevelPill, Spinner } from '../components/ui';
import { useApp, useRink } from '../context';
import { LEVEL_TEXT, calendarDate, dateTime, time } from '../lib/format';
import { useApi, useTitle } from '../lib/hooks';
import { useLocation } from '../lib/router';
import type { Check, IncidentView, Instrument } from '../types';

const FUEL: Record<string, string> = {
  propane: 'Propane',
  gasoline: 'Gasoline',
  'natural-gas': 'Natural gas',
  diesel: 'Diesel',
  electric: 'Electric',
  none: 'None',
};

/** Printable "Air Quality Record Keeping Log" for inspectors and the public. */
export function ReportPage() {
  const rink = useRink();
  const { meta } = useApp();
  const { query } = useLocation();
  useTitle('Air quality log');
  const today = localDate(new Date(), rink.timezone);
  const to = query.get('to') ?? today;
  const from = query.get('from') ?? addDays(to, -30);
  const pack = packOrDefault(rink.rulePack);
  const checks = useApi<{ checks: Check[] }>(
    `/rinks/${rink.id}/checks?from=${from}&to=${to}&voided=1&limit=5000`,
  );
  const incidents = useApi<{ incidents: IncidentView[] }>(`/rinks/${rink.id}/incidents`);
  const instruments = useApi<{ instruments: Instrument[] }>('/instruments?archived=1');
  if (checks.error) return <ErrorBox error={checks.error} />;
  if (!checks.data || !incidents.data || !instruments.data) return <Spinner />;
  const list = [...checks.data.checks].reverse();
  const inRange = incidents.data.incidents.filter((i) => {
    const d = localDate(new Date(i.openedAt), rink.timezone);
    return d >= from && d <= to;
  });

  return (
    <div class="stack">
      <div class="row between no-print">
        <p class="muted">Print or save as PDF for your inspector, board of health or front desk.</p>
        <button onClick={() => window.print()}>
          <Icon name="print" /> Print
        </button>
      </div>
      <article class="card stack">
        <header style="display:block;border-bottom:3px solid var(--ink);padding-bottom:10px">
          <h1 style="font-size:1.8rem">Air Quality Record Keeping Log</h1>
          <p style="margin-top:6px">
            <strong>{rink.name}</strong>
            {rink.facility ? ` · ${rink.facility}` : ''}
          </p>
          <p class="muted">
            {calendarDate(from, { month: 'long', day: 'numeric', year: 'numeric' })} –{' '}
            {calendarDate(to, { month: 'long', day: 'numeric', year: 'numeric' })} · Rules:{' '}
            {pack.name} ({pack.citation}) · Times in {rink.timezone.replace(/_/g, ' ')}
          </p>
        </header>

        <section>
          <h2>Resurfacing equipment and meters</h2>
          <p style="margin-top:6px">
            Resurfacer: {FUEL[rink.resurfacerFuel]} · Edger: {FUEL[rink.edgerFuel]} · Sampling
            points: {rink.locations.join('; ')}
          </p>
          <table class="data" style="margin-top:8px">
            <thead>
              <tr>
                <th>Meter</th>
                <th>Model / serial</th>
                <th>Gases</th>
                <th>Last calibrated</th>
                <th>Next due</th>
              </tr>
            </thead>
            <tbody>
              {instruments.data.instruments.map((i) => (
                <tr>
                  <td>{i.name}</td>
                  <td>{[i.model, i.serial].filter(Boolean).join(' · ') || '–'}</td>
                  <td>{i.gases.map((g) => (g === 'co' ? 'CO' : 'NO₂')).join(', ')}</td>
                  <td>{i.lastCalibratedOn ?? '–'}</td>
                  <td>{i.calibrationDueOn ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section>
          <h2>Air sample results</h2>
          <p class="muted" style="margin-top:4px">
            Action levels: CO above {pack.limits.co.bands[0]?.threshold} ppm, NO₂ above{' '}
            {pack.limits.no2.bands[0]?.threshold} ppm. {pack.schedule.summary}
          </p>
          <table class="data" style="margin-top:8px">
            <thead>
              <tr>
                <th>Date and time</th>
                <th>After resurfacing</th>
                <th>Location</th>
                <th class="num">CO ppm</th>
                <th class="num">NO₂ ppm</th>
                <th>Result</th>
                <th>Tester · meter</th>
              </tr>
            </thead>
            <tbody>
              {list.flatMap((c) =>
                c.readings.map((r, i) => (
                  <tr class={c.voidedAt ? 'voided' : ''}>
                    <td>{i === 0 ? dateTime(c.takenAt, rink.timezone) : ''}</td>
                    <td>
                      {i === 0 && c.resurfacingAt
                        ? `${time(c.resurfacingAt, rink.timezone)} (+${c.minutesAfter} min)`
                        : ''}
                    </td>
                    <td>{r.location}</td>
                    <td class="num">{r.coPpm ?? '–'}</td>
                    <td class="num">{r.no2Ppm ?? '–'}</td>
                    <td>
                      {i === 0 ? (
                        <LevelPill
                          level={c.level}
                          label={`${LEVEL_TEXT[c.level].short}${c.isRetest ? ' · retest' : ''}`}
                        />
                      ) : (
                        ''
                      )}
                    </td>
                    <td>
                      {i === 0
                        ? `${c.testerName}${c.instrumentName ? ` · ${c.instrumentName}` : ''}${c.voidedAt ? ` · VOID: ${c.voidReason}` : ''}`
                        : ''}
                    </td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
          {list.length === 0 ? <p class="muted">No samples in this period.</p> : null}
        </section>

        <section>
          <h2>Corrective actions</h2>
          {inRange.length === 0 ? (
            <p class="muted" style="margin-top:6px">
              None in this period.
            </p>
          ) : (
            inRange.map((i) => (
              <div style="margin-top:12px;break-inside:avoid">
                <p>
                  <LevelPill level={i.level} />{' '}
                  <strong>{dateTime(i.openedAt, rink.timezone)}</strong>
                  {i.closedAt ? ` → closed ${dateTime(i.closedAt, rink.timezone)}` : ' (open)'}
                </p>
                <ul style="margin:6px 0;padding-left:20px">
                  {i.steps.map((s) => (
                    <li>
                      {s.doneAt ? '☑' : '☐'} {s.label}
                      {s.doneAt ? ` (${time(s.doneAt, rink.timezone)})` : ''}
                    </li>
                  ))}
                </ul>
                {i.resolution ? <p>Resolution: {i.resolution}</p> : null}
                {i.notes ? <p class="muted">Notes: {i.notes}</p> : null}
              </div>
            ))
          )}
        </section>

        <section style="margin-top:20px">
          <p>
            Reviewed by: ______________________________ Date: ______________ Signature:
            ______________________
          </p>
          <p class="muted" style="margin-top:10px;font-size:.85rem">
            Generated {dateTime(new Date().toISOString(), rink.timezone)} by Rinkair v{meta.version}{' '}
            (build {meta.build}). Record retention: {pack.records.retention}
          </p>
        </section>
      </article>
    </div>
  );
}
