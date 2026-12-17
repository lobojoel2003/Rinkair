import { addDays, localDate } from '@rinkair/core';
import { actionThreshold, classifyCheck, packOrDefault, type Level } from '@rinkair/rules';
import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import type { MeterReading } from '../bluetooth';
import { Icon } from '../components/icons';
import { MeterPanel } from '../components/meter';
import { LEVEL_ICON, LevelPill, Spinner, useToast } from '../components/ui';
import { useApp, useRink } from '../context';
import { errorMessage, isNetworkError, post } from '../lib/api';
import { LEVEL_TEXT, time, toLocalInput } from '../lib/format';
import { useApi, useTitle } from '../lib/hooks';
import { enqueue } from '../lib/outbox';
import { Link, navigate, useLocation } from '../lib/router';
import { uuid } from '../lib/uuid';
import type { CheckResult, Instrument, Plan } from '../types';

interface Row {
  location: string;
  co: string;
  no2: string;
  fromMeter: boolean;
}

const INSTRUMENT_KEY = 'rinkair.instrument';
const toNumber = (v: string) => {
  const t = v.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

export function RecordPage() {
  const rink = useRink();
  const { user, meta } = useApp();
  const { query } = useLocation();
  const toast = useToast();
  const retest = query.get('retest') === '1';
  useTitle(retest ? 'Record a retest' : 'Record a check');
  const pack = packOrDefault(rink.rulePack);
  const today = localDate(new Date(), rink.timezone);
  const plan = useApi<Plan>(`/rinks/${rink.id}/plan?from=${addDays(today, -1)}&to=${today}`);
  const instruments = useApi<{ instruments: Instrument[] }>('/instruments');

  const [clientId] = useState(uuid);
  const [rows, setRows] = useState<Row[]>(() =>
    rink.locations.map((location) => ({ location, co: '', no2: '', fromMeter: false })),
  );
  const [resurfacingAt, setResurfacingAt] = useState<string>(query.get('resurfacing') ?? '');
  const [takenAt, setTakenAt] = useState<string | null>(null);
  const [instrumentId, setInstrumentId] = useState<string>(
    () => localStorage.getItem(INSTRUMENT_KEY) ?? '',
  );
  const [testerName, setTesterName] = useState(user.name);
  const [notes, setNotes] = useState('');
  const [meterReading, setMeterReading] = useState<MeterReading | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pick the resurfacing this check most likely follows.
  useEffect(() => {
    if (resurfacingAt || !plan.data) return;
    const now = Date.now();
    const due = plan.data.planned.find((p) => p.status === 'due');
    const recent = [...plan.data.occurrences]
      .reverse()
      .find((o) => Date.parse(o.at) <= now && now - Date.parse(o.at) < 3 * 3600_000);
    const pick = due?.resurfacingAt ?? recent?.at;
    if (pick) setResurfacingAt(pick);
  }, [plan.data, resurfacingAt]);

  // Keep the remembered meter only if it still exists.
  useEffect(() => {
    if (
      instruments.data &&
      instrumentId &&
      !instruments.data.instruments.some((i) => i.id === instrumentId)
    )
      setInstrumentId('');
    if (instruments.data && !instrumentId && instruments.data.instruments.length === 1)
      setInstrumentId(instruments.data.instruments[0]!.id);
  }, [instruments.data, instrumentId]);

  const parsed = rows.map((r) => ({
    location: r.location.trim(),
    coPpm: toNumber(r.co),
    no2Ppm: toNumber(r.no2),
  }));
  const invalid = parsed.some((r) => Number.isNaN(r.coPpm) || Number.isNaN(r.no2Ppm));
  const filled = parsed.filter(
    (r) =>
      r.location &&
      (r.coPpm !== null || r.no2Ppm !== null) &&
      !Number.isNaN(r.coPpm) &&
      !Number.isNaN(r.no2Ppm),
  );
  const cls = useMemo(
    () =>
      filled.length > 0
        ? classifyCheck(pack, filled as { coPpm: number | null; no2Ppm: number | null }[])
        : null,
    [JSON.stringify(filled), pack],
  );
  const rowLevel = (r: (typeof parsed)[number]): Level | null => {
    if ((r.coPpm === null && r.no2Ppm === null) || Number.isNaN(r.coPpm) || Number.isNaN(r.no2Ppm))
      return null;
    return (
      classifyCheck(pack, [r as { coPpm: number | null; no2Ppm: number | null }]).readings[0] ??
      'green'
    );
  };
  const coAction = actionThreshold(pack, 'co');
  const no2Action = actionThreshold(pack, 'no2');

  const onMeter = useCallback((r: MeterReading | null) => setMeterReading(r), []);
  const update = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const submit = async (e: Event) => {
    e.preventDefault();
    setError(null);
    if (invalid) return setError('Readings must be positive numbers.');
    if (filled.length === 0) return setError('Enter at least one CO or NO₂ reading.');
    const body = {
      clientId,
      takenAt: takenAt ? new Date(takenAt).toISOString() : new Date().toISOString(),
      resurfacingAt: resurfacingAt || null,
      instrumentId: instrumentId || null,
      source: rows.some((r) => r.fromMeter) ? 'bluetooth' : 'manual',
      testerName,
      notes: notes || null,
      readings: filled,
    };
    if (instrumentId) localStorage.setItem(INSTRUMENT_KEY, instrumentId);
    setBusy(true);
    try {
      const result = await post<CheckResult>(`/rinks/${rink.id}/checks`, body);
      if (result.incident && result.incident.status === 'open') {
        navigate(`/rinks/${rink.id}/incidents/${result.incident.id}`, { replace: true });
      } else {
        navigate(`/rinks/${rink.id}/checks/${result.check.id}?saved=1`, { replace: true });
      }
    } catch (err) {
      if (isNetworkError(err)) {
        enqueue({ rinkId: rink.id, rinkName: rink.name, body, queuedAt: new Date().toISOString() });
        toast('No connection: the check is saved on this device and will sync automatically.');
        if (cls && cls.level !== 'green') {
          setError(
            `${LEVEL_TEXT[cls.level].label}: follow your response checklist now. It will open here once you are back online.`,
          );
          setBusy(false);
          return;
        }
        navigate(`/rinks/${rink.id}`, { replace: true });
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const occ = plan.data?.occurrences ?? [];
  const planned = new Set((plan.data?.planned ?? []).map((p) => p.resurfacingAt));
  const options = occ
    .filter((o) => Date.parse(o.at) <= Date.now() + 15 * 60_000)
    .slice(-12)
    .reverse();
  const allowSimulator = meta.demo || query.has('simulator');

  return (
    <form class="stack" onSubmit={submit} noValidate>
      <div class="page-head">
        <div>
          <h1>{retest ? 'Record a retest' : 'Record a check'}</h1>
          <p>
            {rink.name} · {pack.schedule.locations.guidance}
          </p>
        </div>
      </div>

      <section class="card stack">
        <div class="form-grid two">
          <label class="field">
            After which resurfacing?
            {plan.loading ? (
              <Spinner />
            ) : (
              <select
                value={resurfacingAt}
                onChange={(e) => setResurfacingAt((e.target as HTMLSelectElement).value)}
              >
                <option value="">Work it out from the schedule</option>
                {resurfacingAt && !options.some((o) => o.at === resurfacingAt) ? (
                  <option value={resurfacingAt}>{time(resurfacingAt, rink.timezone)}</option>
                ) : null}
                {options.map((o) => (
                  <option value={o.at}>
                    {o.localDate === today ? 'Today' : 'Yesterday'} {time(o.at, rink.timezone)} ·{' '}
                    {o.machine === 'edger' ? 'edging' : 'resurfacing'}
                    {o.label ? ` (${o.label})` : ''}
                    {planned.has(o.at) ? ' ★ planned' : ''}
                  </option>
                ))}
              </select>
            )}
          </label>
          <label class="field">
            When was it taken?
            <div class="row nowrap">
              <select
                value={takenAt === null ? 'now' : 'custom'}
                onChange={(e) =>
                  setTakenAt(
                    (e.target as HTMLSelectElement).value === 'now'
                      ? null
                      : toLocalInput(new Date().toISOString()),
                  )
                }
                style="max-width:130px"
              >
                <option value="now">Just now</option>
                <option value="custom">Earlier</option>
              </select>
              {takenAt !== null ? (
                <input
                  type="datetime-local"
                  value={takenAt}
                  max={toLocalInput(new Date().toISOString())}
                  onInput={(e) => setTakenAt((e.target as HTMLInputElement).value)}
                  aria-label="Time taken"
                />
              ) : null}
            </div>
          </label>
          <label class="field">
            Meter
            <select
              value={instrumentId}
              onChange={(e) => setInstrumentId((e.target as HTMLSelectElement).value)}
            >
              <option value="">Not recorded</option>
              {(instruments.data?.instruments ?? []).map((i) => (
                <option value={i.id}>
                  {i.name}
                  {i.serial ? ` (${i.serial})` : ''}
                  {i.calibrationStatus === 'overdue' ? ' · calibration overdue' : ''}
                </option>
              ))}
            </select>
          </label>
          <label class="field">
            Taken by
            <input
              value={testerName}
              onInput={(e) => setTesterName((e.target as HTMLInputElement).value)}
            />
          </label>
        </div>
        <MeterPanel allowSimulator={allowSimulator} onReading={onMeter} />
      </section>

      <section class="stack" aria-label="Readings">
        {rows.map((r, i) => {
          const level = rowLevel(parsed[i]!);
          return (
            <div
              class={`card reading ${level && level !== 'green' ? `level-border-${level}` : ''}`}
            >
              <div class="row between nowrap">
                <input
                  aria-label={`Sampling point ${i + 1} name`}
                  value={r.location}
                  style="font-size:1rem;font-weight:700;min-height:40px;padding:6px 10px;max-width:320px"
                  onInput={(e) => update(i, { location: (e.target as HTMLInputElement).value })}
                />
                {level ? (
                  <LevelPill level={level} />
                ) : (
                  <span class="muted" style="font-size:.85rem">
                    Point {i + 1}
                  </span>
                )}
              </div>
              <div class="inputs">
                <label class="field">
                  CO <small>action above {coAction?.threshold ?? '–'} ppm</small>
                  <span class="unit" data-unit="ppm">
                    <input
                      inputMode="decimal"
                      autocomplete="off"
                      placeholder="0"
                      value={r.co}
                      aria-invalid={Number.isNaN(parsed[i]!.coPpm)}
                      onInput={(e) =>
                        update(i, { co: (e.target as HTMLInputElement).value, fromMeter: false })
                      }
                    />
                  </span>
                </label>
                <label class="field">
                  NO₂ <small>action above {no2Action?.threshold ?? '–'} ppm</small>
                  <span class="unit" data-unit="ppm">
                    <input
                      inputMode="decimal"
                      autocomplete="off"
                      placeholder="0.00"
                      value={r.no2}
                      aria-invalid={Number.isNaN(parsed[i]!.no2Ppm)}
                      onInput={(e) =>
                        update(i, { no2: (e.target as HTMLInputElement).value, fromMeter: false })
                      }
                    />
                  </span>
                </label>
              </div>
              <div class="row between">
                {meterReading ? (
                  <button
                    type="button"
                    class="btn-secondary btn-small"
                    onClick={() =>
                      update(i, {
                        co: meterReading.coPpm !== null ? String(meterReading.coPpm) : r.co,
                        no2: meterReading.no2Ppm !== null ? String(meterReading.no2Ppm) : r.no2,
                        fromMeter: true,
                      })
                    }
                  >
                    <Icon name="bluetooth" /> Fill from meter
                  </button>
                ) : (
                  <span />
                )}
                {rows.length > 1 ? (
                  <button
                    type="button"
                    class="btn-ghost btn-small"
                    onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                    aria-label={`Remove ${r.location}`}
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
        <button
          type="button"
          class="btn-ghost"
          onClick={() =>
            setRows((rs) => [
              ...rs,
              { location: `Point ${rs.length + 1}`, co: '', no2: '', fromMeter: false },
            ])
          }
          disabled={rows.length >= 12}
        >
          <Icon name="plus" /> Add a sampling point
        </button>
      </section>

      <label class="field card">
        Notes <small>optional: haze, odour, how many resurfacings back to back, doors open…</small>
        <textarea
          value={notes}
          onInput={(e) => setNotes((e.target as HTMLTextAreaElement).value)}
        />
      </label>

      <div class="preview stack">
        {cls ? (
          <div class={`banner level-${cls.level}`} role="status" aria-live="polite">
            <Icon name={LEVEL_ICON[cls.level]} />
            <span class="grow">
              {LEVEL_TEXT[cls.level].label}
              <small>
                {cls.level === 'green'
                  ? cls.nearLimit.length > 0
                    ? `Close to the action level for ${cls.nearLimit.map((p) => (p === 'co' ? 'CO' : 'NO₂')).join(' and ')}. Keep the ventilation running.`
                    : `Within ${pack.name} limits.`
                  : (cls.co.band ?? cls.no2.band)?.meaning}
                {cls.watch[0] && cls.level !== 'red' ? ` ${cls.watch[0].message}` : ''}
              </small>
            </span>
          </div>
        ) : null}
        {filled.length > 0 && filled.length < pack.schedule.locations.count ? (
          <div class="note">
            {pack.name} expects readings at {pack.schedule.locations.count} sampling points; this
            check has {filled.length}.
          </div>
        ) : null}
        {error ? (
          <div class="alert" role="alert">
            {error}
          </div>
        ) : null}
        <div class="row nowrap">
          <Link href={`/rinks/${rink.id}`} class="btn btn-secondary">
            Cancel
          </Link>
          <button type="submit" class="btn-xl" style="flex:1" disabled={busy}>
            {busy ? 'Saving…' : 'Save check'}
          </button>
        </div>
      </div>
    </form>
  );
}
