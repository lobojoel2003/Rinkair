import { packOrDefault } from '@rinkair/rules';
import { useState } from 'preact/hooks';
import { FUELS, PackPicker, TimezoneSelect } from '../components/fields';
import { Icon } from '../components/icons';
import { AsyncButton, CopyField, Dialog, useToast } from '../components/ui';
import { useApp, useRink } from '../context';
import { del, patch, post } from '../lib/api';
import { useTitle } from '../lib/hooks';
import { Link, navigate } from '../lib/router';
import type { RinkDto } from '../types';

export function RinkSettingsPage() {
  const rink = useRink();
  const { user, meta, refreshRinks, rinks, selectRink } = useApp();
  const toast = useToast();
  useTitle(`${rink.name} settings`);
  const admin = user.role === 'admin';
  const [draft, setDraft] = useState(() => ({ ...rink, facility: rink.facility ?? '' }));
  const [adding, setAdding] = useState(false);
  const pack = packOrDefault(draft.rulePack);
  const set = (key: keyof typeof draft) => (e: Event) =>
    setDraft((d) => ({ ...d, [key]: (e.target as HTMLInputElement).value }));

  const save = async () => {
    const locations = draft.locations.map((l) => l.trim()).filter(Boolean);
    await patch(`/rinks/${rink.id}`, {
      name: draft.name,
      facility: draft.facility || null,
      rulePack: draft.rulePack,
      timezone: draft.timezone,
      locations,
      resurfacerFuel: draft.resurfacerFuel,
      edgerFuel: draft.edgerFuel,
      publicEnabled: draft.publicEnabled,
      publicShowValues: draft.publicShowValues,
      publicSlug: draft.publicSlug,
    });
    await refreshRinks();
    toast('Rink saved');
  };

  return (
    <div class="stack">
      <div class="page-head">
        <div>
          <h1>{rink.name} settings</h1>
          <p>
            {admin
              ? 'Changes apply to everyone at this rink.'
              : 'Only an admin can change these settings.'}
          </p>
        </div>
        {admin ? (
          <button class="btn-secondary" onClick={() => setAdding(true)}>
            <Icon name="plus" /> Add a rink
          </button>
        ) : null}
      </div>

      <section class="card">
        <header>
          <h2>Families’ page and door sign</h2>
          <a class="btn-ghost btn-small" href={rink.publicUrl} target="_blank" rel="noopener">
            Open <Icon name="external" />
          </a>
        </header>
        <div class="row" style="align-items:flex-start;gap:18px">
          <img
            src={`/p/${rink.publicSlug}/qr.svg?size=180`}
            width={160}
            height={160}
            alt={`QR code for ${rink.publicUrl}`}
            style="border-radius:12px;border:1px solid var(--line)"
          />
          <div class="stack" style="flex:1;min-width:240px">
            <CopyField label="Public page" value={rink.publicUrl} />
            <p class="muted">
              Print the sign for your doors. Families scan the code to see the latest reading, with
              no sign-in needed.
            </p>
            <a class="btn" href={`/p/${rink.publicSlug}/sign`} target="_blank" rel="noopener">
              <Icon name="print" /> Print door sign
            </a>
          </div>
        </div>
        <div class="divider" />
        <div class="stack">
          <label class="check-row">
            <input
              type="checkbox"
              disabled={!admin}
              checked={draft.publicEnabled}
              onChange={(e) =>
                setDraft((d) => ({ ...d, publicEnabled: (e.target as HTMLInputElement).checked }))
              }
            />
            Public page is on
          </label>
          <label class="check-row">
            <input
              type="checkbox"
              disabled={!admin}
              checked={draft.publicShowValues}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  publicShowValues: (e.target as HTMLInputElement).checked,
                }))
              }
            />
            Show CO and NO₂ values (not just the colour)
          </label>
          <label class="field">
            Page address
            <input
              disabled={!admin}
              value={draft.publicSlug}
              pattern="[a-z0-9-]{3,60}"
              onInput={set('publicSlug')}
            />
          </label>
        </div>
      </section>

      <section class="card stack">
        <h2>Rink</h2>
        <div class="form-grid two">
          <label class="field">
            Name
            <input disabled={!admin} value={draft.name} onInput={set('name')} />
          </label>
          <label class="field">
            Facility
            <input disabled={!admin} value={draft.facility} onInput={set('facility')} />
          </label>
          <TimezoneSelect
            disabled={!admin}
            value={draft.timezone}
            onChange={(timezone) => setDraft((d) => ({ ...d, timezone }))}
          />
          <label class="field">
            Resurfacer fuel
            <select disabled={!admin} value={draft.resurfacerFuel} onChange={set('resurfacerFuel')}>
              {FUELS.map((f) => (
                <option value={f.id}>{f.label}</option>
              ))}
            </select>
          </label>
          <label class="field">
            Edger fuel
            <select disabled={!admin} value={draft.edgerFuel} onChange={set('edgerFuel')}>
              {FUELS.map((f) => (
                <option value={f.id}>{f.label}</option>
              ))}
            </select>
          </label>
        </div>
        <fieldset class="stack" style="border:0;padding:0;margin:0">
          <legend style="font-weight:600;margin-bottom:8px">
            Rules <Link href={`/rules/${draft.rulePack}`}>(details)</Link>
          </legend>
          <PackPicker
            disabled={!admin}
            packs={meta.packs}
            value={draft.rulePack}
            onChange={(rulePack) => setDraft((d) => ({ ...d, rulePack }))}
          />
        </fieldset>
        <fieldset class="stack" style="border:0;padding:0;margin:0">
          <legend style="font-weight:600;margin-bottom:4px">Sampling points</legend>
          <p class="muted">
            {pack.name} needs {pack.schedule.locations.count}: {pack.schedule.locations.guidance}{' '}
            You can add more.
          </p>
          {draft.locations.map((loc, i) => (
            <div class="row nowrap">
              <input
                disabled={!admin}
                value={loc}
                aria-label={`Sampling point ${i + 1}`}
                onInput={(e) =>
                  setDraft((d) => ({
                    ...d,
                    locations: d.locations.map((l, j) =>
                      j === i ? (e.target as HTMLInputElement).value : l,
                    ),
                  }))
                }
              />
              {admin && draft.locations.length > 1 ? (
                <button
                  type="button"
                  class="btn-secondary"
                  aria-label="Remove"
                  onClick={() =>
                    setDraft((d) => ({ ...d, locations: d.locations.filter((_, j) => j !== i) }))
                  }
                >
                  <Icon name="trash" />
                </button>
              ) : null}
            </div>
          ))}
          {admin ? (
            <button
              type="button"
              class="btn-ghost"
              onClick={() => setDraft((d) => ({ ...d, locations: [...d.locations, ''] }))}
            >
              <Icon name="plus" /> Add a sampling point
            </button>
          ) : null}
        </fieldset>
        {admin ? (
          <AsyncButton class="btn-xl" onClick={save}>
            Save rink settings
          </AsyncButton>
        ) : null}
      </section>

      <section class="card stack">
        <h2>Calendar feed for staff</h2>
        <p class="muted">
          Subscribe in Google Calendar, Outlook or Apple Calendar to get an alert when each check is
          due. Keep this link private.
        </p>
        <CopyField label="Feed address" value={rink.feedUrl} />
        {admin ? (
          <AsyncButton
            class="btn-secondary"
            onClick={async () => {
              await post(`/rinks/${rink.id}/feed-token`);
              await refreshRinks();
              toast('New feed address created; the old one no longer works');
            }}
          >
            <Icon name="refresh" /> Make a new address
          </AsyncButton>
        ) : null}
      </section>

      {admin && rinks.length > 1 ? (
        <section class="card stack">
          <h2>Delete this rink</h2>
          <p class="muted">
            Deletes the rink with its schedule, checks and responses. Export the records first.
          </p>
          <AsyncButton
            class="btn-danger"
            onClick={async () => {
              if (!confirm(`Delete ${rink.name} and all its records?`)) return;
              await del(`/rinks/${rink.id}`);
              const next = rinks.find((r) => r.id !== rink.id)!;
              selectRink(next.id);
              await refreshRinks();
              navigate(`/rinks/${next.id}`, { replace: true });
            }}
          >
            <Icon name="trash" /> Delete rink
          </AsyncButton>
        </section>
      ) : null}

      <Dialog open={adding} onClose={() => setAdding(false)} title="Add a rink">
        <AddRink
          onDone={async (created) => {
            setAdding(false);
            await refreshRinks();
            selectRink(created.id);
            navigate(`/rinks/${created.id}/schedule`);
          }}
        />
      </Dialog>
    </div>
  );
}

function AddRink({ onDone }: { onDone: (rink: RinkDto) => Promise<void> }) {
  const { meta, rink } = useApp();
  const [draft, setDraft] = useState({
    name: '',
    facility: rink?.facility ?? '',
    rulePack: rink?.rulePack ?? 'default',
    timezone: rink?.timezone ?? 'America/Chicago',
  });
  return (
    <div class="stack">
      <label class="field">
        Name
        <input
          value={draft.name}
          onInput={(e) => setDraft((d) => ({ ...d, name: (e.target as HTMLInputElement).value }))}
        />
      </label>
      <label class="field">
        Facility
        <input
          value={draft.facility}
          onInput={(e) =>
            setDraft((d) => ({ ...d, facility: (e.target as HTMLInputElement).value }))
          }
        />
      </label>
      <label class="field">
        Rules
        <select
          value={draft.rulePack}
          onChange={(e) =>
            setDraft((d) => ({ ...d, rulePack: (e.target as HTMLSelectElement).value }))
          }
        >
          {meta.packs.map((p) => (
            <option value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>
      <TimezoneSelect
        value={draft.timezone}
        onChange={(timezone) => setDraft((d) => ({ ...d, timezone }))}
      />
      <AsyncButton
        disabled={!draft.name.trim()}
        onClick={async () => {
          const res = await post<{ rink: RinkDto }>('/rinks', {
            ...draft,
            facility: draft.facility || null,
          });
          await onDone(res.rink);
        }}
      >
        Add rink
      </AsyncButton>
    </div>
  );
}
