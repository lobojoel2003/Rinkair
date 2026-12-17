import { packOrDefault } from '@rinkair/rules';
import { useState } from 'preact/hooks';
import { Icon } from '../components/icons';
import {
  AsyncButton,
  Dialog,
  ErrorBox,
  LEVEL_ICON,
  LevelPill,
  Spinner,
  useToast,
} from '../components/ui';
import { useApp, useRink } from '../context';
import { post } from '../lib/api';
import { LEVEL_TEXT, dateTime, time } from '../lib/format';
import { useApi, useTitle } from '../lib/hooks';
import { Link, match, useLocation } from '../lib/router';
import type { Check } from '../types';

export function CheckPage() {
  const rink = useRink();
  const { user } = useApp();
  const { path, query } = useLocation();
  const toast = useToast();
  const { checkId } = match('/rinks/:id/checks/:checkId', path)!;
  const { data, error, reload, setData } = useApi<{ check: Check }>(`/checks/${checkId}`);
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');
  useTitle('Check');
  if (error) return <ErrorBox error={error} onRetry={() => void reload()} />;
  if (!data) return <Spinner />;
  const c = data.check;
  const pack = packOrDefault(c.rulePack);
  const saved = query.get('saved') === '1';

  return (
    <div class="stack">
      {saved && c.level === 'green' ? (
        <div class="banner level-green" role="status">
          <Icon name="ok" />
          <span class="grow">
            Check saved
            <small>Readings are within {pack.name} limits. Nothing else to do.</small>
          </span>
        </div>
      ) : null}
      <div class="page-head">
        <div>
          <h1>Check · {dateTime(c.takenAt, rink.timezone)}</h1>
          <p>
            {c.testerName} · {c.source === 'bluetooth' ? 'Bluetooth meter' : 'Typed in'}
            {c.instrumentName ? ` · ${c.instrumentName}` : ''}
          </p>
        </div>
        <LevelPill level={c.level} label={LEVEL_TEXT[c.level].label} />
      </div>

      {c.voidedAt ? (
        <div class="alert">
          Voided: {c.voidReason}. Voided checks stay in the record but do not count.
        </div>
      ) : null}

      <section class={`hero level-${c.level}`}>
        <Icon name={LEVEL_ICON[c.level]} class="big" />
        <div>
          <h2>{LEVEL_TEXT[c.level].label}</h2>
          <div class="values">
            <div>
              <b>{c.coMax ?? '–'}</b>
              <span>ppm CO (highest)</span>
            </div>
            <div>
              <b>{c.no2Max ?? '–'}</b>
              <span>ppm NO₂ (highest)</span>
            </div>
          </div>
        </div>
      </section>

      {c.watch.length > 0 ? (
        <div class="note">
          {c.watch.map((w) => (
            <p>{w.message}</p>
          ))}
        </div>
      ) : null}

      <section class="card">
        <h2>Readings</h2>
        <div class="table-wrap">
          <table class="data">
            <thead>
              <tr>
                <th>Sampling point</th>
                <th class="num">CO ppm</th>
                <th class="num">NO₂ ppm</th>
                <th>Level</th>
              </tr>
            </thead>
            <tbody>
              {c.readings.map((r) => (
                <tr>
                  <td>{r.location}</td>
                  <td class="num">{r.coPpm ?? '–'}</td>
                  <td class="num">{r.no2Ppm ?? '–'}</td>
                  <td>
                    <LevelPill level={r.level} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <h2>Timing</h2>
        <dl class="stack" style="gap:6px;margin:0">
          <div class="row between">
            <dt class="muted">Resurfacing</dt>
            <dd style="margin:0">
              {c.resurfacingAt ? time(c.resurfacingAt, rink.timezone) : 'Not linked'}
            </dd>
          </div>
          <div class="row between">
            <dt class="muted">Minutes after</dt>
            <dd style="margin:0">{c.minutesAfter ?? '–'}</dd>
          </div>
          <div class="row between">
            <dt class="muted">On schedule</dt>
            <dd style="margin:0">
              {c.onTime ? (
                <span class="chip ok">Yes</span>
              ) : (
                <span class="chip warn">
                  No: aim for {pack.schedule.minutesAfterResurfacing}–
                  {pack.schedule.minutesAfterResurfacing + pack.schedule.windowMinutes} min
                </span>
              )}
            </dd>
          </div>
          <div class="row between">
            <dt class="muted">Rule pack</dt>
            <dd style="margin:0">
              {pack.name} (revision {c.rulePackRevision})
            </dd>
          </div>
        </dl>
        {c.notes ? (
          <>
            <div class="divider" />
            <p style="white-space:pre-wrap">{c.notes}</p>
          </>
        ) : null}
      </section>

      <div class="row">
        {c.incidentId ? (
          <Link href={`/rinks/${rink.id}/incidents/${c.incidentId}`} class="btn">
            Open the response
          </Link>
        ) : null}
        <Link href={`/rinks/${rink.id}`} class="btn btn-secondary">
          Back to today
        </Link>
        {user.role === 'admin' && !c.voidedAt ? (
          <button class="btn-ghost" onClick={() => setVoiding(true)}>
            Void this check
          </button>
        ) : null}
      </div>

      <Dialog open={voiding} onClose={() => setVoiding(false)} title="Void this check">
        <p>
          Voided checks stay in the log with your reason, but stop counting towards the schedule.
        </p>
        <label class="field">
          Reason
          <textarea
            value={reason}
            onInput={(e) => setReason((e.target as HTMLTextAreaElement).value)}
            placeholder="Typed 150 instead of 15.0"
          />
        </label>
        <AsyncButton
          class="btn-danger"
          disabled={reason.trim().length < 3}
          onClick={async () => {
            const res = await post<{ check: Check }>(`/checks/${c.id}/void`, { reason });
            setData(res);
            setVoiding(false);
            toast('Check voided');
          }}
        >
          Void check
        </AsyncButton>
      </Dialog>
    </div>
  );
}
