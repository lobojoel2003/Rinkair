import { PACKS } from '@rinkair/rules';
import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../components/icons';
import { AsyncButton, Dialog, Spinner, useToast } from '../components/ui';
import { useApp } from '../context';
import { patch, post, put } from '../lib/api';
import { dateTime } from '../lib/format';
import { useApi, useTitle } from '../lib/hooks';
import { discard, flushOutbox, readOutbox, subscribeOutbox, type QueuedCheck } from '../lib/outbox';
import { currentSubscription, disablePush, enablePush, pushSupported } from '../lib/push';
import { Link } from '../lib/router';
import type { Instrument, User } from '../types';

export function SettingsPage() {
  const { user, meta, rink, signOut } = useApp();
  useTitle('More');
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);
  return (
    <div class="stack">
      <div class="page-head">
        <div>
          <h1>More</h1>
          <p>
            Signed in as {user.name} ({user.role})
          </p>
        </div>
        <button class="btn-secondary" onClick={() => void signOut()}>
          <Icon name="logout" /> Sign out
        </button>
      </div>

      {rink ? (
        <Link
          href={`/rinks/${rink.id}/settings`}
          class="card row nowrap"
          style="text-decoration:none;color:inherit"
        >
          <Icon name="qr" class="list-icon" />
          <span style="flex:1">
            <strong>{rink.name} settings</strong>
            <br />
            <small>Rules, sampling points, families’ QR page, calendar feed</small>
          </span>
          <Icon name="chevron" />
        </Link>
      ) : null}

      <OutboxSection />
      <NotificationsSection publicKey={meta.pushPublicKey} />
      <InstrumentsSection />
      {user.role === 'admin' ? <UsersSection me={user} /> : null}
      <PasswordSection />

      <section class="card">
        <h2>Rule packs</h2>
        <ul class="list">
          {PACKS.map((p) => (
            <li>
              <Link href={`/rules/${p.id}`} class="rowlink">
                <Icon name="book" />
                <span style="flex:1">
                  <strong>{p.name}</strong>
                  <br />
                  <small>{p.citation}</small>
                </span>
                <Icon name="chevron" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section class="card stack" id="about">
        <h2>About Rinkair</h2>
        <p>
          Version <strong>{meta.version}</strong> · build {meta.build} · {meta.commit}
        </p>
        <p class="muted">
          Rinkair is free software under the GNU AGPL v3. The rule packs are Apache-2.0. It helps
          you follow your rules; it does not replace them, your meter’s instructions or your health
          department’s advice.
        </p>
        <p>
          <a href="https://github.com/lobojoel2003/Rinkair" target="_blank" rel="noopener">
            Source code and documentation <Icon name="external" class="inline-icon" />
          </a>
        </p>
      </section>
      {user.role === 'admin' ? <AuditSection /> : null}
    </div>
  );
}

function OutboxSection() {
  const [items, setItems] = useState<QueuedCheck[]>(readOutbox());
  const toast = useToast();
  useEffect(() => subscribeOutbox(setItems), []);
  if (items.length === 0) return null;
  return (
    <section class="card stack" id="outbox">
      <h2>Waiting to sync</h2>
      <p class="muted">These checks were saved on this device while it was offline.</p>
      <ul class="list">
        {items.map((i) => (
          <li>
            <span style="flex:1">
              <strong>{i.rinkName}</strong> · {new Date(i.body.takenAt).toLocaleString()}
              {i.lastError ? (
                <small class="error-text" style="display:block">
                  {i.lastError}
                </small>
              ) : null}
            </span>
            <button
              class="btn-ghost btn-small"
              onClick={() => confirm('Discard this saved check?') && discard(i.body.clientId)}
            >
              Discard
            </button>
          </li>
        ))}
      </ul>
      <AsyncButton
        onClick={async () => {
          const r = await flushOutbox();
          toast(r.sent ? `Synced ${r.sent}` : 'Still offline or rejected; see the messages above');
        }}
      >
        <Icon name="refresh" /> Sync now
      </AsyncButton>
    </section>
  );
}

function NotificationsSection({ publicKey }: { publicKey: string }) {
  const toast = useToast();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    void currentSubscription().then((s) => setEnabled(Boolean(s)));
  }, []);
  return (
    <section class="card stack" id="notifications">
      <h2>Reminders on this device</h2>
      {!pushSupported() ? (
        <p class="muted">
          This browser cannot receive notifications. On iPhone, add Rinkair to your Home Screen
          first (Share → Add to Home Screen). You can also subscribe to the calendar feed in rink
          settings.
        </p>
      ) : (
        <>
          <p class="muted">
            Get a notification when a check is due, when a retest is due, and when someone records
            an amber or red reading.
          </p>
          <div class="row">
            {enabled ? (
              <>
                <span class="chip ok">On</span>
                <AsyncButton
                  class="btn-secondary"
                  onClick={async () =>
                    (await post<{ sent: number }>('/push/test')).sent
                      ? toast('Test sent')
                      : toast('No devices reached')
                  }
                >
                  Send a test
                </AsyncButton>
                <AsyncButton
                  class="btn-ghost"
                  onClick={async () => {
                    await disablePush();
                    setEnabled(false);
                  }}
                >
                  Turn off
                </AsyncButton>
              </>
            ) : (
              <AsyncButton
                onClick={async () => {
                  await enablePush(publicKey);
                  setEnabled(true);
                  toast('Reminders are on');
                }}
              >
                <Icon name="bell" /> Turn on reminders
              </AsyncButton>
            )}
          </div>
        </>
      )}
    </section>
  );
}

const blankInstrument = {
  name: '',
  model: '',
  serial: '',
  gases: ['co', 'no2'] as ('co' | 'no2')[],
  lastCalibratedOn: '',
  calibrationIntervalDays: '180',
  notes: '',
};

function InstrumentsSection() {
  const { data, reload } = useApi<{ instruments: Instrument[] }>('/instruments');
  const [editing, setEditing] = useState<{
    id: string | null;
    draft: typeof blankInstrument;
  } | null>(null);
  const toast = useToast();
  return (
    <section class="card" id="instruments">
      <header>
        <h2>Gas meters</h2>
        <button
          class="btn-secondary btn-small"
          onClick={() => setEditing({ id: null, draft: { ...blankInstrument } })}
        >
          <Icon name="plus" /> Add
        </button>
      </header>
      {!data ? (
        <Spinner />
      ) : data.instruments.length === 0 ? (
        <p class="muted">
          No meters yet. Add yours to record which meter took each reading and get calibration
          reminders.
        </p>
      ) : (
        <ul class="list">
          {data.instruments.map((i) => (
            <li>
              <Icon name="meter" class="list-icon" />
              <span style="flex:1">
                <strong>{i.name}</strong>{' '}
                <small>{[i.model, i.serial].filter(Boolean).join(' · ')}</small>
                <br />
                <small>
                  {i.gases.map((g) => (g === 'co' ? 'CO' : 'NO₂')).join(' + ')} · calibrated{' '}
                  {i.lastCalibratedOn ?? 'unknown'}
                  {i.calibrationDueOn ? `, next ${i.calibrationDueOn}` : ''}
                </small>
              </span>
              {i.calibrationStatus !== 'ok' ? (
                <span
                  class={`chip ${i.calibrationStatus === 'overdue' ? 'bad' : i.calibrationStatus === 'due-soon' ? 'warn' : ''}`}
                >
                  {i.calibrationStatus === 'overdue'
                    ? 'Overdue'
                    : i.calibrationStatus === 'due-soon'
                      ? 'Due soon'
                      : 'No date'}
                </span>
              ) : null}
              <button
                class="btn-ghost btn-small"
                aria-label={`Edit ${i.name}`}
                onClick={() =>
                  setEditing({
                    id: i.id,
                    draft: {
                      name: i.name,
                      model: i.model ?? '',
                      serial: i.serial ?? '',
                      gases: i.gases,
                      lastCalibratedOn: i.lastCalibratedOn ?? '',
                      calibrationIntervalDays: i.calibrationIntervalDays
                        ? String(i.calibrationIntervalDays)
                        : '',
                      notes: i.notes ?? '',
                    },
                  })
                }
              >
                <Icon name="edit" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit meter' : 'Add a meter'}
      >
        {editing ? (
          <div class="stack">
            <div class="form-grid two">
              {(['name', 'model', 'serial'] as const).map((k) => (
                <label class="field">
                  {k === 'name' ? 'Name' : k === 'model' ? 'Model' : 'Serial number'}
                  <input
                    value={editing.draft[k]}
                    onInput={(e) =>
                      setEditing({
                        ...editing,
                        draft: { ...editing.draft, [k]: (e.target as HTMLInputElement).value },
                      })
                    }
                  />
                </label>
              ))}
              <label class="field">
                Last calibrated
                <input
                  type="date"
                  value={editing.draft.lastCalibratedOn}
                  onInput={(e) =>
                    setEditing({
                      ...editing,
                      draft: {
                        ...editing.draft,
                        lastCalibratedOn: (e.target as HTMLInputElement).value,
                      },
                    })
                  }
                />
              </label>
              <label class="field">
                Calibrate every (days)
                <input
                  type="number"
                  min={1}
                  value={editing.draft.calibrationIntervalDays}
                  onInput={(e) =>
                    setEditing({
                      ...editing,
                      draft: {
                        ...editing.draft,
                        calibrationIntervalDays: (e.target as HTMLInputElement).value,
                      },
                    })
                  }
                />
              </label>
            </div>
            <div class="row">
              {(['co', 'no2'] as const).map((g) => (
                <label class="check-row">
                  <input
                    type="checkbox"
                    checked={editing.draft.gases.includes(g)}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        draft: {
                          ...editing.draft,
                          gases: (e.target as HTMLInputElement).checked
                            ? [...editing.draft.gases, g]
                            : editing.draft.gases.filter((x) => x !== g),
                        },
                      })
                    }
                  />
                  {g === 'co' ? 'Measures CO' : 'Measures NO₂'}
                </label>
              ))}
            </div>
            <label class="field">
              Notes
              <textarea
                value={editing.draft.notes}
                onInput={(e) =>
                  setEditing({
                    ...editing,
                    draft: { ...editing.draft, notes: (e.target as HTMLTextAreaElement).value },
                  })
                }
              />
            </label>
            <AsyncButton
              disabled={!editing.draft.name.trim() || editing.draft.gases.length === 0}
              onClick={async () => {
                const d = editing.draft;
                const body = {
                  name: d.name,
                  model: d.model || null,
                  serial: d.serial || null,
                  gases: d.gases,
                  lastCalibratedOn: d.lastCalibratedOn || null,
                  calibrationIntervalDays: d.calibrationIntervalDays
                    ? Number(d.calibrationIntervalDays)
                    : null,
                  notes: d.notes || null,
                };
                if (editing.id) await put(`/instruments/${editing.id}`, body);
                else await post('/instruments', body);
                setEditing(null);
                toast('Meter saved');
                await reload();
              }}
            >
              Save meter
            </AsyncButton>
            {editing.id ? (
              <AsyncButton
                class="btn-ghost"
                onClick={async () => {
                  const d = editing.draft;
                  await put(`/instruments/${editing.id}`, {
                    name: d.name,
                    gases: d.gases,
                    archived: true,
                  });
                  setEditing(null);
                  await reload();
                }}
              >
                Retire this meter
              </AsyncButton>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}

function UsersSection({ me }: { me: User }) {
  const { data, reload } = useApi<{ users: User[] }>('/users');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: '', email: '', role: 'staff', password: '' });
  const toast = useToast();
  return (
    <section class="card" id="users">
      <header>
        <h2>People</h2>
        <button class="btn-secondary btn-small" onClick={() => setAdding(true)}>
          <Icon name="plus" /> Add
        </button>
      </header>
      {!data ? (
        <Spinner />
      ) : (
        <ul class="list">
          {data.users.map((u) => (
            <li>
              <Icon name="user" class="list-icon" />
              <span style="flex:1">
                <strong>{u.name}</strong>
                {u.id === me.id ? ' (you)' : ''}
                <br />
                <small>{u.email}</small>
              </span>
              {u.disabled ? (
                <span class="chip bad">Disabled</span>
              ) : (
                <span class="chip">{u.role === 'admin' ? 'Admin' : 'Staff'}</span>
              )}
              {u.id !== me.id ? (
                <AsyncButton
                  class="btn-ghost btn-small"
                  onClick={async () => {
                    await patch(`/users/${u.id}`, { disabled: !u.disabled });
                    await reload();
                  }}
                >
                  {u.disabled ? 'Enable' : 'Disable'}
                </AsyncButton>
              ) : null}
              {u.id !== me.id ? (
                <AsyncButton
                  class="btn-ghost btn-small"
                  onClick={async () => {
                    const pw = prompt(`New password for ${u.name} (at least 10 characters)`);
                    if (!pw) return;
                    await patch(`/users/${u.id}`, { password: pw });
                    toast('Password reset; their other sessions were signed out');
                  }}
                >
                  Reset password
                </AsyncButton>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={adding} onClose={() => setAdding(false)} title="Add a person">
        <div class="stack">
          <label class="field">
            Name
            <input
              value={draft.name}
              onInput={(e) =>
                setDraft((d) => ({ ...d, name: (e.target as HTMLInputElement).value }))
              }
            />
          </label>
          <label class="field">
            Email
            <input
              type="email"
              value={draft.email}
              onInput={(e) =>
                setDraft((d) => ({ ...d, email: (e.target as HTMLInputElement).value }))
              }
            />
          </label>
          <label class="field">
            Role
            <select
              value={draft.role}
              onChange={(e) =>
                setDraft((d) => ({ ...d, role: (e.target as HTMLSelectElement).value }))
              }
            >
              <option value="staff">
                Staff: records checks, runs responses, edits the schedule
              </option>
              <option value="admin">Admin: also manages rinks, people and records</option>
            </select>
          </label>
          <label class="field">
            First password <small>Share it in person; they can change it under More.</small>
            <input
              type="text"
              autocomplete="off"
              value={draft.password}
              onInput={(e) =>
                setDraft((d) => ({ ...d, password: (e.target as HTMLInputElement).value }))
              }
            />
          </label>
          <AsyncButton
            onClick={async () => {
              await post('/users', draft);
              setAdding(false);
              setDraft({ name: '', email: '', role: 'staff', password: '' });
              toast('Person added');
              await reload();
            }}
          >
            Add person
          </AsyncButton>
        </div>
      </Dialog>
    </section>
  );
}

function PasswordSection() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const toast = useToast();
  return (
    <section class="card stack">
      <h2>Change your password</h2>
      <div class="form-grid two">
        <label class="field">
          Current password
          <input
            type="password"
            autocomplete="current-password"
            value={current}
            onInput={(e) => setCurrent((e.target as HTMLInputElement).value)}
          />
        </label>
        <label class="field">
          New password
          <input
            type="password"
            autocomplete="new-password"
            minLength={10}
            value={next}
            onInput={(e) => setNext((e.target as HTMLInputElement).value)}
          />
        </label>
      </div>
      <AsyncButton
        class="btn-secondary"
        disabled={!current || next.length < 10}
        onClick={async () => {
          await post('/auth/password', { current, next });
          setCurrent('');
          setNext('');
          toast('Password changed');
        }}
      >
        Change password
      </AsyncButton>
    </section>
  );
}

interface AuditEntry {
  id: string;
  at: string;
  user: string | null;
  action: string;
  entity: string;
}

function AuditSection() {
  const [open, setOpen] = useState(false);
  const { data } = useApi<{ entries: AuditEntry[] }>(open ? '/audit' : null);
  return (
    <details class="card" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary style="font-weight:700;cursor:pointer">Activity log</summary>
      {open && !data ? <Spinner /> : null}
      {data ? (
        <div class="table-wrap">
          <table class="data">
            <tbody>
              {data.entries.map((e) => (
                <tr>
                  <td class="num">
                    {dateTime(e.at, Intl.DateTimeFormat().resolvedOptions().timeZone)}
                  </td>
                  <td>{e.user ?? 'system'}</td>
                  <td>{e.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </details>
  );
}
