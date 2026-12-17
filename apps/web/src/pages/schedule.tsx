import { addDays, localDate } from '@rinkair/core';
import { packOrDefault } from '@rinkair/rules';
import { useState } from 'preact/hooks';
import { Icon } from '../components/icons';
import { AsyncButton, Dialog, ErrorBox, Spinner, useToast } from '../components/ui';
import { useApp, useRink } from '../context';
import { del, patch, post } from '../lib/api';
import { WEEKDAYS, calendarDate, clock, date, time } from '../lib/format';
import { useApi, useTitle } from '../lib/hooks';
import type { Plan, ResurfacingEventRow, ResurfacingRuleRow } from '../types';

const STRATEGIES = [
  {
    id: 'minimum',
    label: 'Rule minimum',
    help: 'Only the checks your rules require, after the busiest resurfacings.',
  },
  {
    id: 'daily',
    label: 'Daily',
    help: 'One check every day the rink resurfaces, plus the rule minimum.',
  },
  { id: 'every', label: 'Every resurfacing', help: 'A check after every resurfacing and edging.' },
] as const;

export function SchedulePage() {
  const rink = useRink();
  const { user, refreshRinks } = useApp();
  const toast = useToast();
  useTitle('Schedule');
  const pack = packOrDefault(rink.rulePack);
  const today = localDate(new Date(), rink.timezone);
  const schedule = useApi<{ rules: ResurfacingRuleRow[]; events: ResurfacingEventRow[] }>(
    `/rinks/${rink.id}/schedule`,
  );
  const plan = useApi<Plan>(`/rinks/${rink.id}/plan?from=${today}&to=${addDays(today, 6)}`);
  const [editing, setEditing] = useState<ResurfacingRuleRow | null>(null);
  const [importing, setImporting] = useState(false);
  const [form, setForm] = useState({
    weekdays: [] as number[],
    time: '',
    label: '',
    machine: 'resurfacer',
    alwaysCheck: false,
  });
  const [extra, setExtra] = useState({ date: today, time: '', label: '', machine: 'resurfacer' });
  const reload = async () => {
    await Promise.all([schedule.reload(), plan.reload()]);
  };

  if (schedule.error) return <ErrorBox error={schedule.error} onRetry={() => void reload()} />;
  if (!schedule.data) return <Spinner />;
  const { rules, events } = schedule.data;
  const order = Array.from({ length: 7 }, (_, i) => (pack.schedule.weekStartsOn + i) % 7);
  const skips = events.filter((e) => e.kind === 'skip' && e.at >= new Date().toISOString());
  const imported = events.filter((e) => e.source === 'ics');
  const days = new Map<string, Plan['occurrences']>();
  for (const o of plan.data?.occurrences ?? [])
    days.set(o.localDate, [...(days.get(o.localDate) ?? []), o]);
  const planned = new Map((plan.data?.planned ?? []).map((p) => [p.resurfacingAt, p]));

  return (
    <div class="stack">
      <div class="page-head">
        <div>
          <h1>Ice schedule</h1>
          <p>
            Checks are planned {pack.schedule.minutesAfterResurfacing} minutes after the
            resurfacings below.
          </p>
        </div>
        <button class="btn-secondary" onClick={() => setImporting(true)}>
          <Icon name="upload" /> Import calendar
        </button>
      </div>

      <section class="card">
        <header>
          <h2>How often to check</h2>
        </header>
        <div class="seg" role="group" aria-label="Check frequency">
          {STRATEGIES.map((s) => (
            <button
              type="button"
              aria-pressed={rink.strategy === s.id}
              disabled={user.role !== 'admin'}
              onClick={async () => {
                await patch(`/rinks/${rink.id}`, { strategy: s.id });
                await refreshRinks();
                await plan.reload();
                toast(`Planning: ${s.label}`);
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
        <p class="muted" style="margin-top:10px">
          {STRATEGIES.find((s) => s.id === rink.strategy)?.help} {pack.name}:{' '}
          {pack.schedule.summary}
        </p>
      </section>

      <section class="card">
        <header>
          <h2>Weekly resurfacing times</h2>
          <span class="muted">{rules.length} times</span>
        </header>
        <div class="week-grid">
          {order.map((wd) => (
            <div class="day">
              <h3>{WEEKDAYS[wd]}</h3>
              {rules
                .filter((r) => r.weekday === wd)
                .map((r) => (
                  <button
                    type="button"
                    class={`time-chip ${r.machine === 'edger' ? 'edger' : ''} ${r.alwaysCheck ? 'always' : ''}`}
                    onClick={() => setEditing(r)}
                    title={`${r.label ?? ''} ${r.machine === 'edger' ? '(edger)' : ''}`.trim()}
                  >
                    <span>{clock(r.time)}</span>
                    {r.alwaysCheck ? (
                      <Icon name="star" />
                    ) : r.machine === 'edger' ? (
                      <small>E</small>
                    ) : null}
                  </button>
                ))}
            </div>
          ))}
        </div>
        <p class="muted" style="margin-top:10px;font-size:.88rem">
          Dashed: edger · <Icon name="star" class="inline-icon" /> always checked · Tap a time to
          change it.
        </p>

        <div class="divider" />
        <form
          class="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (form.weekdays.length === 0 || !form.time)
              return toast('Pick at least one day and a time');
            const res = await post<{ rules: ResurfacingRuleRow[] }>(
              `/rinks/${rink.id}/schedule/rules`,
              {
                ...form,
                label: form.label || null,
              },
            );
            toast(
              res.rules.length
                ? `Added ${res.rules.length} time${res.rules.length === 1 ? '' : 's'}`
                : 'Those times already exist',
            );
            setForm((f) => ({ ...f, time: '', label: '' }));
            await reload();
          }}
        >
          <h3>Add resurfacing times</h3>
          <div class="seg" role="group" aria-label="Days">
            {order.map((wd) => (
              <button
                type="button"
                aria-pressed={form.weekdays.includes(wd)}
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    weekdays: f.weekdays.includes(wd)
                      ? f.weekdays.filter((d) => d !== wd)
                      : [...f.weekdays, wd],
                  }))
                }
              >
                {WEEKDAYS[wd]}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setForm((f) => ({ ...f, weekdays: [1, 2, 3, 4, 5] }))}
            >
              Mon–Fri
            </button>
          </div>
          <div class="form-grid three">
            <label class="field">
              Time
              <input
                type="time"
                required
                value={form.time}
                onInput={(e) =>
                  setForm((f) => ({ ...f, time: (e.target as HTMLInputElement).value }))
                }
              />
            </label>
            <label class="field">
              Label <small>optional</small>
              <input
                value={form.label}
                placeholder="Youth hockey"
                onInput={(e) =>
                  setForm((f) => ({ ...f, label: (e.target as HTMLInputElement).value }))
                }
              />
            </label>
            <label class="field">
              Machine
              <select
                value={form.machine}
                onChange={(e) =>
                  setForm((f) => ({ ...f, machine: (e.target as HTMLSelectElement).value }))
                }
              >
                <option value="resurfacer">Resurfacer</option>
                <option value="edger">Edger</option>
              </select>
            </label>
          </div>
          <label class="check-row">
            <input
              type="checkbox"
              checked={form.alwaysCheck}
              onChange={(e) =>
                setForm((f) => ({ ...f, alwaysCheck: (e.target as HTMLInputElement).checked }))
              }
            />
            Always check after this resurfacing
          </label>
          <button type="submit">
            <Icon name="plus" /> Add times
          </button>
        </form>
      </section>

      <section class="card">
        <header>
          <h2>Next 7 days</h2>
          {imported.length > 0 ? <span class="chip">{imported.length} imported</span> : null}
        </header>
        {plan.loading ? <Spinner /> : null}
        {[...days.entries()].map(([day, list]) => (
          <div style="margin-bottom:14px">
            <h3 style="margin-bottom:6px">
              {day === today ? `Today · ${calendarDate(day)}` : calendarDate(day)}
            </h3>
            <ul class="list">
              {list.map((o) => {
                const p = planned.get(o.at);
                return (
                  <li>
                    <span class="time-col">{time(o.at, rink.timezone)}</span>
                    <span style="flex:1">
                      {o.machine === 'edger' ? 'Edging' : 'Resurfacing'}
                      {o.label ? ` · ${o.label}` : ''}
                      {p ? (
                        <small style="display:block;color:var(--accent);font-weight:600">
                          ★ Check at {time(p.dueAt, rink.timezone)}: {p.reason}
                        </small>
                      ) : null}
                    </span>
                    <AsyncButton
                      class="btn-ghost btn-small"
                      onClick={async () => {
                        await post(`/rinks/${rink.id}/schedule/events`, {
                          kind: 'skip',
                          at: o.at,
                          machine: o.machine,
                          label: 'Skipped',
                        });
                        toast(
                          `Skipped ${time(o.at, rink.timezone)} on ${date(o.at, rink.timezone)}`,
                        );
                        await reload();
                      }}
                    >
                      Skip
                    </AsyncButton>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {days.size === 0 && !plan.loading ? (
          <p class="muted">No resurfacings in the next 7 days.</p>
        ) : null}
      </section>

      <div class="grid-2">
        <section class="card">
          <form
            class="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!extra.time) return toast('Pick a time');
              await post(`/rinks/${rink.id}/schedule/events`, {
                kind: 'extra',
                ...extra,
                label: extra.label || null,
              });
              toast('One-off resurfacing added');
              setExtra((x) => ({ ...x, time: '', label: '' }));
              await reload();
            }}
          >
            <h2>One-off resurfacing</h2>
            <p class="muted">Tournaments, shows and extra sessions.</p>
            <div class="form-grid two">
              <label class="field">
                Date
                <input
                  type="date"
                  required
                  min={today}
                  value={extra.date}
                  onInput={(e) =>
                    setExtra((x) => ({ ...x, date: (e.target as HTMLInputElement).value }))
                  }
                />
              </label>
              <label class="field">
                Time
                <input
                  type="time"
                  required
                  value={extra.time}
                  onInput={(e) =>
                    setExtra((x) => ({ ...x, time: (e.target as HTMLInputElement).value }))
                  }
                />
              </label>
            </div>
            <label class="field">
              Label <small>optional</small>
              <input
                value={extra.label}
                placeholder="Tournament"
                onInput={(e) =>
                  setExtra((x) => ({ ...x, label: (e.target as HTMLInputElement).value }))
                }
              />
            </label>
            <button type="submit" class="btn-secondary">
              Add
            </button>
          </form>
        </section>
        <section class="card">
          <h2>Skipped resurfacings</h2>
          {skips.length === 0 ? (
            <p class="muted" style="margin-top:8px">
              None coming up. Use “Skip” above for holidays and cancelled sessions.
            </p>
          ) : (
            <ul class="list">
              {skips.map((s) => (
                <li>
                  <span style="flex:1">
                    {date(s.at, rink.timezone)} {time(s.at, rink.timezone)}
                    {s.label ? <small> · {s.label}</small> : null}
                  </span>
                  <AsyncButton
                    class="btn-ghost btn-small"
                    onClick={async () => {
                      await del(`/schedule/events/${s.id}`);
                      await reload();
                    }}
                  >
                    Undo
                  </AsyncButton>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title="Resurfacing time">
        {editing ? (
          <RuleEditor
            rule={editing}
            onDone={async () => {
              setEditing(null);
              await reload();
            }}
          />
        ) : null}
      </Dialog>
      <Dialog open={importing} onClose={() => setImporting(false)} title="Import from a calendar">
        <ImportForm
          rinkId={rink.id}
          tz={rink.timezone}
          onDone={async () => {
            setImporting(false);
            await reload();
          }}
        />
      </Dialog>
    </div>
  );
}

function RuleEditor({ rule, onDone }: { rule: ResurfacingRuleRow; onDone: () => Promise<void> }) {
  const [draft, setDraft] = useState({ ...rule, label: rule.label ?? '' });
  const toast = useToast();
  return (
    <form class="stack" onSubmit={(e) => e.preventDefault()}>
      <div class="form-grid two">
        <label class="field">
          Day
          <select
            value={draft.weekday}
            onChange={(e) =>
              setDraft((d) => ({ ...d, weekday: Number((e.target as HTMLSelectElement).value) }))
            }
          >
            {WEEKDAYS.map((w, i) => (
              <option value={i}>{w}</option>
            ))}
          </select>
        </label>
        <label class="field">
          Time
          <input
            type="time"
            value={draft.time}
            onInput={(e) => setDraft((d) => ({ ...d, time: (e.target as HTMLInputElement).value }))}
          />
        </label>
        <label class="field">
          Label
          <input
            value={draft.label}
            onInput={(e) =>
              setDraft((d) => ({ ...d, label: (e.target as HTMLInputElement).value }))
            }
          />
        </label>
        <label class="field">
          Machine
          <select
            value={draft.machine}
            onChange={(e) =>
              setDraft((d) => ({
                ...d,
                machine: (e.target as HTMLSelectElement).value as 'resurfacer' | 'edger',
              }))
            }
          >
            <option value="resurfacer">Resurfacer</option>
            <option value="edger">Edger</option>
          </select>
        </label>
      </div>
      <label class="check-row">
        <input
          type="checkbox"
          checked={draft.alwaysCheck}
          onChange={(e) =>
            setDraft((d) => ({ ...d, alwaysCheck: (e.target as HTMLInputElement).checked }))
          }
        />
        Always check after this resurfacing
      </label>
      <div class="row">
        <AsyncButton
          onClick={async () => {
            await patch(`/schedule/rules/${rule.id}`, {
              weekday: draft.weekday,
              time: draft.time,
              label: draft.label || null,
              machine: draft.machine,
              alwaysCheck: draft.alwaysCheck,
            });
            toast('Saved');
            await onDone();
          }}
        >
          Save
        </AsyncButton>
        <AsyncButton
          class="btn-danger"
          onClick={async () => {
            await del(`/schedule/rules/${rule.id}`);
            toast('Removed');
            await onDone();
          }}
        >
          <Icon name="trash" /> Remove
        </AsyncButton>
      </div>
    </form>
  );
}

function ImportForm({
  rinkId,
  tz,
  onDone,
}: {
  rinkId: string;
  tz: string;
  onDone: () => Promise<void>;
}) {
  const toast = useToast();
  const [ics, setIcs] = useState('');
  const [options, setOptions] = useState({
    anchor: 'end',
    offsetMinutes: 0,
    days: 90,
    replace: true,
    machine: 'resurfacer',
  });
  const [preview, setPreview] = useState<{
    sessions: number;
    resurfacings: { at: string; label: string }[];
  } | null>(null);
  const body = () => ({ ics, ...options });
  return (
    <div class="stack">
      <p class="muted">
        Export your ice schedule as an .ics file from your booking or calendar software. Rinkair
        adds a resurfacing at the end (or start) of each session.
      </p>
      <label class="field">
        Calendar file
        <input
          type="file"
          accept=".ics,text/calendar"
          onChange={async (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (file) setIcs(await file.text());
            setPreview(null);
          }}
        />
      </label>
      <div class="form-grid two">
        <label class="field">
          Resurface at
          <select
            value={options.anchor}
            onChange={(e) =>
              setOptions((o) => ({ ...o, anchor: (e.target as HTMLSelectElement).value }))
            }
          >
            <option value="end">End of each session</option>
            <option value="start">Start of each session</option>
          </select>
        </label>
        <label class="field">
          Adjust by (minutes)
          <input
            type="number"
            min={-180}
            max={180}
            value={options.offsetMinutes}
            onInput={(e) =>
              setOptions((o) => ({
                ...o,
                offsetMinutes: Number((e.target as HTMLInputElement).value) || 0,
              }))
            }
          />
        </label>
        <label class="field">
          Days ahead
          <input
            type="number"
            min={1}
            max={365}
            value={options.days}
            onInput={(e) =>
              setOptions((o) => ({
                ...o,
                days: Number((e.target as HTMLInputElement).value) || 90,
              }))
            }
          />
        </label>
        <label class="field">
          Machine
          <select
            value={options.machine}
            onChange={(e) =>
              setOptions((o) => ({ ...o, machine: (e.target as HTMLSelectElement).value }))
            }
          >
            <option value="resurfacer">Resurfacer</option>
            <option value="edger">Edger</option>
          </select>
        </label>
      </div>
      <label class="check-row">
        <input
          type="checkbox"
          checked={options.replace}
          onChange={(e) =>
            setOptions((o) => ({ ...o, replace: (e.target as HTMLInputElement).checked }))
          }
        />
        Replace times from earlier imports
      </label>
      {preview ? (
        <div class="note">
          {preview.sessions} sessions → {preview.resurfacings.length} resurfacings.
          <ul style="margin:6px 0 0;padding-left:18px">
            {preview.resurfacings.slice(0, 6).map((r) => (
              <li>
                {date(r.at, tz)} {time(r.at, tz)} · {r.label}
              </li>
            ))}
            {preview.resurfacings.length > 6 ? <li>…</li> : null}
          </ul>
        </div>
      ) : null}
      <div class="row">
        <AsyncButton
          class="btn-secondary"
          disabled={!ics}
          onClick={async () =>
            setPreview(await post(`/rinks/${rinkId}/schedule/import`, { ...body(), dryRun: true }))
          }
        >
          Preview
        </AsyncButton>
        <AsyncButton
          disabled={!preview}
          onClick={async () => {
            const res = await post<{ imported: number; removed: number }>(
              `/rinks/${rinkId}/schedule/import`,
              body(),
            );
            toast(
              `Imported ${res.imported} resurfacings${res.removed ? `, replaced ${res.removed}` : ''}`,
            );
            await onDone();
          }}
        >
          Import
        </AsyncButton>
      </div>
    </div>
  );
}
