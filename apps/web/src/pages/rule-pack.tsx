import { getPack } from '@rinkair/rules';
import { Icon } from '../components/icons';
import { useTitle } from '../lib/hooks';
import { match, useLocation } from '../lib/router';

export function RulePackPage() {
  const { path } = useLocation();
  const { packId } = match('/rules/:packId', path)!;
  const pack = getPack(packId ?? '');
  useTitle(pack ? `${pack.name} rules` : 'Rules');
  if (!pack) return <p>Unknown rule pack.</p>;
  const s = pack.schedule;
  return (
    <div class="stack">
      <div class="page-head">
        <div>
          <h1>{pack.name}</h1>
          <p>
            {pack.citation} · {pack.kind === 'regulation' ? 'Regulation' : 'Voluntary guidance'} ·
            reviewed {pack.reviewed}, revision {pack.revision}
          </p>
        </div>
      </div>
      <div class="note">{pack.summary}</div>

      <section class="card">
        <h2>Limits</h2>
        {(['co', 'no2'] as const).map((p) => (
          <div style="margin-top:10px">
            <h3>
              {p === 'co' ? 'Carbon monoxide (CO)' : 'Nitrogen dioxide (NO₂)'}{' '}
              <small class="muted">· standard {pack.limits[p].standard}</small>
            </h3>
            <div class="table-wrap">
              <table class="data">
                <thead>
                  <tr>
                    <th>Level</th>
                    <th>When</th>
                    <th>What to do</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {pack.limits[p].bands.map((b) => (
                    <tr>
                      <td>
                        <span class={`level-pill level-${b.level}`}>
                          {b.level === 'red' ? 'Red' : 'Amber'}
                        </span>
                      </td>
                      <td>
                        {b.inclusive ? '≥' : '>'} {b.threshold} ppm
                        {b.sustainedMinutes
                          ? ` for ${b.sustainedMinutes >= 60 ? `${b.sustainedMinutes / 60} h` : `${b.sustainedMinutes} min`}`
                          : ''}
                        {b.consecutive ? `, ${b.consecutive} samples in a row` : ''}
                        <br />
                        <small>{b.label}</small>
                      </td>
                      <td>{b.meaning}</td>
                      <td>
                        <small>{b.source}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </section>

      <section class="card stack">
        <h2>When to test</h2>
        <p>{s.summary}</p>
        <ul style="margin:0;padding-left:20px">
          <li>
            {s.minChecksPerWeek} checks a week
            {s.minWeekendChecks ? `, ${s.minWeekendChecks} on a weekend day` : ''}
            {s.minWeekdayChecks ? `, ${s.minWeekdayChecks} on weekdays` : ''}
          </li>
          {s.edgerChecksPerWeek ? (
            <li>{s.edgerChecksPerWeek} check a week after using the edger</li>
          ) : null}
          {s.checkEveryResurfacingBelow ? (
            <li>Every resurfacing in weeks with fewer than {s.checkEveryResurfacingBelow}</li>
          ) : null}
          <li>
            {s.minutesAfterResurfacing} minutes after resurfacing (Rinkair accepts{' '}
            {s.minutesAfterResurfacing - 2}–{s.minutesAfterResurfacing + s.windowMinutes} min)
          </li>
          <li>
            {s.locations.count} sampling point{s.locations.count === 1 ? '' : 's'}:{' '}
            {s.locations.guidance}
          </li>
          {s.timingNotes.map((n) => (
            <li>{n}</li>
          ))}
        </ul>
      </section>

      <section class="card stack">
        <h2>Response</h2>
        <ol class="steps">
          {pack.steps.map((st) => (
            <li class="step">
              <Icon
                name={
                  st.kind === 'clear'
                    ? 'alarm'
                    : st.kind === 'ventilate'
                      ? 'air'
                      : st.kind === 'retest'
                        ? 'refresh'
                        : st.kind === 'notify'
                          ? 'bell'
                          : 'check'
                }
              />
              <div>
                <div class="label">{st.label}</div>
                {st.detail ? <p class="muted">{st.detail}</p> : null}
                <div class="meta">
                  <span class="chip">{st.required ? 'Required' : 'Recommended'}</span>
                  {st.source ? <span>{st.source}</span> : null}
                </div>
              </div>
            </li>
          ))}
        </ol>
        <p>
          <strong>Re-opening after amber:</strong> {pack.response.reopen.amber.summary}
          <br />
          <strong>Re-opening after red:</strong> {pack.response.reopen.red.summary}
        </p>
        {pack.response.followUp ? <p>{pack.response.followUp.summary}</p> : null}
      </section>

      <div class="grid-2">
        <section class="card stack">
          <h2>Records</h2>
          <p>{pack.records.retention}</p>
          <ul style="margin:0;padding-left:20px">
            {[...pack.records.keep, ...pack.records.reporting].map((k) => (
              <li>{k}</li>
            ))}
          </ul>
        </section>
        <section class="card stack">
          <h2>Meters</h2>
          <p>{pack.instruments.requirement}</p>
          <h2>Who it applies to</h2>
          <p>{pack.applies}</p>
          {pack.exemptions.length ? (
            <ul style="margin:0;padding-left:20px">
              {pack.exemptions.map((e) => (
                <li>{e}</li>
              ))}
            </ul>
          ) : null}
        </section>
      </div>

      <section class="card stack">
        <h2>Sources</h2>
        <ul style="margin:0;padding-left:20px">
          {pack.sources.map((src) => (
            <li>
              <a href={src.url} target="_blank" rel="noopener">
                {src.label}
              </a>
            </li>
          ))}
        </ul>
        {pack.notes.map((n) => (
          <p class="muted">{n}</p>
        ))}
        <p class="muted">
          Rule packs are a plain-language reading of each source, checked on the date above. They
          are not legal advice: the official text and your health department have the final word.
        </p>
      </section>
    </div>
  );
}
