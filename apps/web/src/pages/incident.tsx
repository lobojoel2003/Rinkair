import { packOrDefault } from '@rinkair/rules';
import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../components/icons';
import { AsyncButton, Dialog, ErrorBox, LevelPill, Spinner, useToast } from '../components/ui';
import { useApp, useRink } from '../context';
import { ApiError, patch, post } from '../lib/api';
import { countdown, dateTime, time } from '../lib/format';
import { useApi, useNow, useTitle } from '../lib/hooks';
import { Link, match, useLocation } from '../lib/router';
import type { IncidentView } from '../types';

export function IncidentPage() {
  const rink = useRink();
  const { user } = useApp();
  const { path } = useLocation();
  const toast = useToast();
  const now = useNow(1000);
  const { incidentId } = match('/rinks/:id/incidents/:incidentId', path)!;
  const { data, error, reload, setData } = useApi<{ incident: IncidentView }>(
    `/incidents/${incidentId}`,
    15_000,
  );
  const [notes, setNotes] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const [resolution, setResolution] = useState('');
  useTitle('Air quality response');
  useEffect(() => {
    if (data && notes === null) setNotes(data.incident.notes ?? '');
  }, [data, notes]);

  if (error) return <ErrorBox error={error} onRetry={() => void reload()} />;
  if (!data) return <Spinner />;
  const inc = data.incident;
  const pack = packOrDefault(inc.rulePack);
  const open = inc.status === 'open';
  const red = inc.level === 'red';
  const opening = inc.checks[0];
  const last = inc.checks.filter((c) => !c.voidedAt).at(-1);
  const retestMs = inc.retestDueAt ? Date.parse(inc.retestDueAt) - now : null;
  const done = inc.steps.filter((s) => s.doneAt).length;

  const toggle = async (stepId: string, value: boolean) => {
    try {
      setData(
        await post<{ incident: IncidentView }>(`/incidents/${inc.id}/steps/${stepId}`, {
          done: value,
        }),
      );
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not save. Check your connection.');
    }
  };

  return (
    <div class="stack">
      <section class={`hero level-${inc.level}`}>
        <Icon name={red ? 'alarm' : 'warning'} class="big" />
        <div style="flex:1">
          <div style="font-weight:700;font-size:.78rem;text-transform:uppercase;letter-spacing:.06em;opacity:.85">
            {open ? 'Air quality response · open' : 'Air quality response · closed'}
          </div>
          <h2>{red ? 'Clear the ice' : 'Corrective action required'}</h2>
          <p style="margin-top:6px">
            Opened {dateTime(inc.openedAt, rink.timezone)}
            {opening ? ` · CO ${opening.coMax ?? '–'} ppm, NO₂ ${opening.no2Max ?? '–'} ppm` : ''}
          </p>
        </div>
      </section>

      {open ? (
        <section class="card">
          <div class="row between">
            <div>
              <div class="kicker">Retest</div>
              {retestMs !== null ? (
                <>
                  <div class="countdown" style={retestMs <= 0 ? 'color:var(--red)' : ''}>
                    {retestMs > 0 ? countdown(retestMs) : 'Now'}
                  </div>
                  <small>
                    {retestMs > 0
                      ? `due at ${time(inc.retestDueAt!, rink.timezone)}`
                      : `was due at ${time(inc.retestDueAt!, rink.timezone)}`}
                  </small>
                </>
              ) : (
                <p>
                  <strong>Retests passed.</strong> Finish the checklist to close.
                </p>
              )}
            </div>
            <Link href={`/rinks/${rink.id}/record?retest=1`} class="btn btn-xl">
              <Icon name="plus" /> Record retest
            </Link>
          </div>
          {last && last.watch.length > 0 ? (
            <div class="note" style="margin-top:12px">
              {last.watch.map((w) => (
                <p>{w.message}</p>
              ))}
            </div>
          ) : null}
          <div class="divider" />
          <p>
            <strong>To re-open the ice:</strong> {inc.reopen.summary}{' '}
            <span class={`chip ${inc.reopen.met ? 'ok' : ''}`}>
              {inc.reopen.have} of {inc.reopen.needed} passing retest
              {inc.reopen.needed === 1 ? '' : 's'}
            </span>
          </p>
        </section>
      ) : (
        <section class="card">
          <h2>Closed {inc.closedAt ? dateTime(inc.closedAt, rink.timezone) : ''}</h2>
          <p style="margin-top:8px;white-space:pre-wrap">{inc.resolution}</p>
          {inc.followUp && pack.response.followUp ? (
            <p class="muted" style="margin-top:8px">
              {pack.response.followUp.summary} These checks are on the schedule.
            </p>
          ) : null}
        </section>
      )}

      <section class="card">
        <header>
          <h2>Checklist</h2>
          <span class="chip">
            {done} of {inc.steps.length} done
          </span>
        </header>
        <ol class="steps">
          {inc.steps.map((s) => {
            const automatic = pack.steps.find((p) => p.id === s.id)?.automatic;
            const source = pack.steps.find((p) => p.id === s.id)?.source;
            return (
              <li class={`step ${s.doneAt ? 'done' : ''}`}>
                <input
                  type="checkbox"
                  checked={Boolean(s.doneAt)}
                  disabled={!open || automatic}
                  aria-label={s.label}
                  onChange={(e) => void toggle(s.id, (e.target as HTMLInputElement).checked)}
                />
                <div>
                  <div class="label">{s.label}</div>
                  {s.detail ? <p class="muted">{s.detail}</p> : null}
                  <div class="meta">
                    {s.required ? (
                      <span class="chip">Required</span>
                    ) : (
                      <span class="chip">Recommended</span>
                    )}
                    {automatic ? <span class="chip">Ticked by passing retests</span> : null}
                    {s.doneAt ? <span>Done {time(s.doneAt, rink.timezone)}</span> : null}
                    {source ? <span>{source}</span> : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section class="card">
        <h2>Readings in this response</h2>
        <ul class="list">
          {inc.checks.map((c) => (
            <li style={c.voidedAt ? 'opacity:.5;text-decoration:line-through' : ''}>
              <Link href={`/rinks/${rink.id}/checks/${c.id}`} class="rowlink">
                <span class="num" style="width:70px;font-weight:700">
                  {time(c.takenAt, rink.timezone)}
                </span>
                <span style="flex:1">
                  CO {c.coMax ?? '–'} · NO₂ {c.no2Max ?? '–'} ppm
                  <br />
                  <small>
                    {c.isRetest ? 'Retest' : 'Opening check'} · {c.testerName}
                  </small>
                </span>
                <LevelPill level={c.level} />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section class="card">
        <label class="field">
          Notes
          <textarea
            value={notes ?? ''}
            disabled={!open}
            placeholder="Who was called, when the fire department arrived, what was changed…"
            onInput={(e) => setNotes((e.target as HTMLTextAreaElement).value)}
            onBlur={async () => {
              if (notes === (inc.notes ?? '')) return;
              try {
                setData(
                  await patch<{ incident: IncidentView }>(`/incidents/${inc.id}`, {
                    notes: notes || null,
                  }),
                );
                toast('Notes saved');
              } catch {
                toast('Could not save notes');
              }
            }}
          />
        </label>
      </section>

      {open ? (
        <div class="stack">
          {inc.outstanding.length > 0 ? (
            <p class="muted">
              Finish the required steps to close this response.{' '}
              {pack.response.followUp ? pack.response.followUp.summary : ''}
            </p>
          ) : null}
          <button
            class="btn-xl"
            disabled={inc.outstanding.length > 0 && user.role !== 'admin'}
            onClick={() => setClosing(true)}
          >
            Close response and re-open the ice
          </button>
        </div>
      ) : null}

      <Dialog open={closing} onClose={() => setClosing(false)} title="Close this response">
        {inc.outstanding.length > 0 ? (
          <div class="alert">
            {inc.outstanding.length} required step{inc.outstanding.length === 1 ? ' is' : 's are'}{' '}
            not done. As an admin you can still close it; this is logged.
          </div>
        ) : null}
        <label class="field">
          What fixed it?
          <textarea
            value={resolution}
            onInput={(e) => setResolution((e.target as HTMLTextAreaElement).value)}
            placeholder="Resurfacer tuned, exhaust fan belt replaced…"
          />
        </label>
        <AsyncButton
          class="btn-block"
          disabled={resolution.trim().length < 3}
          onClick={async () => {
            const res = await post<{ incident: IncidentView }>(`/incidents/${inc.id}/close`, {
              resolution,
              force: inc.outstanding.length > 0,
            });
            setData(res);
            setClosing(false);
            toast('Response closed');
          }}
        >
          Close response
        </AsyncButton>
      </Dialog>
    </div>
  );
}
