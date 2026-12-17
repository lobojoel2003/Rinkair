import { addDays, localDate } from '@rinkair/core';
import { useState } from 'preact/hooks';
import { Icon } from '../components/icons';
import { ComplianceChips } from '../components/status';
import { ErrorBox, LevelPill, Spinner } from '../components/ui';
import { useRink } from '../context';
import { calendarDate, dateTime, time } from '../lib/format';
import { useApi, useTitle } from '../lib/hooks';
import { Link } from '../lib/router';
import type { Check, IncidentView, WeekCompliance } from '../types';

export function HistoryPage() {
  const rink = useRink();
  useTitle('History');
  const today = localDate(new Date(), rink.timezone);
  const [range, setRange] = useState({ from: addDays(today, -30), to: today });
  const compliance = useApi<{ weeks: WeekCompliance[] }>(`/rinks/${rink.id}/compliance?weeks=8`);
  const checks = useApi<{ checks: Check[] }>(
    `/rinks/${rink.id}/checks?from=${range.from}&to=${range.to}&voided=1&limit=1000`,
  );
  const incidents = useApi<{ incidents: IncidentView[] }>(`/rinks/${rink.id}/incidents`);
  const query = `from=${range.from}&to=${range.to}`;

  return (
    <div class="stack">
      <div class="page-head">
        <div>
          <h1>History</h1>
          <p>Records stay available on request, as the rules require.</p>
        </div>
        <div class="row">
          <a class="btn btn-secondary" href={`/api/rinks/${rink.id}/export.csv?${query}`} download>
            <Icon name="download" /> CSV
          </a>
          <Link class="btn btn-secondary" href={`/rinks/${rink.id}/report?${query}`}>
            <Icon name="print" /> Printable log
          </Link>
        </div>
      </div>

      <section class="card">
        <h2>Weekly requirements</h2>
        {compliance.error ? <ErrorBox error={compliance.error} /> : null}
        {!compliance.data ? (
          <Spinner />
        ) : (
          <div class="table-wrap">
            <table class="data">
              <thead>
                <tr>
                  <th>Week</th>
                  <th class="num">Checks</th>
                  <th>Status</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {compliance.data.weeks.map((w) => (
                  <tr>
                    <td>
                      {calendarDate(w.weekStart, { month: 'short', day: 'numeric' })} –{' '}
                      {calendarDate(w.weekEnd, { month: 'short', day: 'numeric' })}
                    </td>
                    <td class="num">
                      {w.completed} of {w.required}
                      {w.edgerRequired ? ` · edger ${w.edgerDone} of ${w.edgerRequired}` : ''}
                    </td>
                    <td>
                      <ComplianceChips week={w} compact />
                    </td>
                    <td class="muted" style="font-size:.88rem">
                      {w.issues.join('; ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section class="card">
        <header>
          <h2>Checks</h2>
          <div class="row">
            <label class="field" style="font-weight:500">
              <span class="sr-only">From</span>
              <input
                type="date"
                value={range.from}
                max={range.to}
                onChange={(e) =>
                  setRange((r) => ({ ...r, from: (e.target as HTMLInputElement).value }))
                }
              />
            </label>
            <span class="muted">to</span>
            <label class="field" style="font-weight:500">
              <span class="sr-only">To</span>
              <input
                type="date"
                value={range.to}
                min={range.from}
                max={today}
                onChange={(e) =>
                  setRange((r) => ({ ...r, to: (e.target as HTMLInputElement).value }))
                }
              />
            </label>
          </div>
        </header>
        {checks.error ? <ErrorBox error={checks.error} /> : null}
        {!checks.data ? (
          <Spinner />
        ) : checks.data.checks.length === 0 ? (
          <p class="muted">No checks in this period.</p>
        ) : (
          <div class="table-wrap">
            <table class="data">
              <thead>
                <tr>
                  <th>Taken</th>
                  <th>Level</th>
                  <th class="num">CO</th>
                  <th class="num">NO₂</th>
                  <th>After</th>
                  <th>By</th>
                </tr>
              </thead>
              <tbody>
                {checks.data.checks.map((c) => (
                  <tr class={c.voidedAt ? 'voided' : ''}>
                    <td>
                      <Link href={`/rinks/${rink.id}/checks/${c.id}`}>
                        {dateTime(c.takenAt, rink.timezone)}
                      </Link>
                      {c.isRetest ? <small> · retest</small> : null}
                    </td>
                    <td>
                      <LevelPill level={c.level} />
                    </td>
                    <td class="num">{c.coMax ?? '–'}</td>
                    <td class="num">{c.no2Max ?? '–'}</td>
                    <td>
                      {c.resurfacingAt
                        ? `${time(c.resurfacingAt, rink.timezone)} +${c.minutesAfter}′`
                        : '–'}{' '}
                      {c.onTime || c.isRetest ? null : <span class="chip warn">off schedule</span>}
                    </td>
                    <td>{c.testerName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section class="card">
        <h2>Air quality responses</h2>
        {!incidents.data ? (
          <Spinner />
        ) : incidents.data.incidents.length === 0 ? (
          <p class="muted">No responses yet.</p>
        ) : (
          <ul class="list">
            {incidents.data.incidents.map((i) => (
              <li>
                <Link href={`/rinks/${rink.id}/incidents/${i.id}`} class="rowlink">
                  <LevelPill level={i.level} />
                  <span style="flex:1">
                    <strong>{dateTime(i.openedAt, rink.timezone)}</strong>
                    <br />
                    <small>{i.status === 'open' ? 'Open now' : i.resolution}</small>
                  </span>
                  <Icon name="chevron" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
