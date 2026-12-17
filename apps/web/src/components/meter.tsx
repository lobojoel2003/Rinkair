import { useEffect, useState } from 'preact/hooks';
import {
  ADAPTERS,
  bluetoothAvailable,
  connectMeter,
  type AdapterId,
  type Meter,
  type MeterReading,
} from '../bluetooth';
import { errorMessage } from '../lib/api';
import { relative } from '../lib/format';
import { Icon } from './icons';

/** Connects an optional Bluetooth meter and reports its live reading. */
export function MeterPanel({
  allowSimulator,
  onReading,
}: {
  allowSimulator: boolean;
  onReading: (r: MeterReading | null) => void;
}) {
  const [meter, setMeter] = useState<Meter | null>(null);
  const [reading, setReading] = useState<MeterReading | null>(null);
  const [adapter, setAdapter] = useState<AdapterId>(bluetoothAvailable() ? 'ess' : 'simulator');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const adapters = ADAPTERS.filter((a) =>
    a.id === 'simulator' ? allowSimulator : bluetoothAvailable(),
  );

  useEffect(() => {
    if (!meter) return;
    const offR = meter.onReading((r) => {
      setReading(r);
      onReading(r);
    });
    const offD = meter.onDisconnect(() => {
      setMeter(null);
      onReading(null);
    });
    return () => {
      offR();
      offD();
    };
  }, [meter, onReading]);
  useEffect(() => () => meter?.disconnect(), [meter]);

  if (adapters.length === 0) {
    return (
      <p class="muted" style="font-size:.9rem">
        <Icon name="bluetooth" class="inline-icon" /> Bluetooth meters work in Chrome or Edge on
        Android and computers. Type readings in below.
      </p>
    );
  }

  if (meter) {
    return (
      <div class="card flat tight soft-green" aria-live="polite">
        <div class="row between">
          <strong>
            <Icon name="bluetooth" class="inline-icon" /> {meter.name}
            {meter.adapter === 'simulator' ? ' (practice only)' : ''}
          </strong>
          <button type="button" class="btn-ghost btn-small" onClick={() => meter.disconnect()}>
            Disconnect
          </button>
        </div>
        <p class="num" style="margin-top:6px">
          CO <strong>{reading?.coPpm ?? '–'}</strong> ppm · NO₂{' '}
          <strong>{reading?.no2Ppm ?? '–'}</strong> ppm
          {reading ? <small> · {relative(new Date(reading.at).toISOString())}</small> : null}
        </p>
        <small>Use “Fill from meter” on each sampling point when you are standing there.</small>
      </div>
    );
  }

  return (
    <div class="row">
      <label class="sr-only" for="adapter">
        Meter type
      </label>
      <select
        id="adapter"
        style="flex:1;min-width:180px"
        value={adapter}
        onChange={(e) => setAdapter((e.target as HTMLSelectElement).value as AdapterId)}
      >
        {adapters.map((a) => (
          <option value={a.id}>{a.name}</option>
        ))}
      </select>
      <button
        type="button"
        class="btn-secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            setMeter(await connectMeter(adapter));
          } catch (err) {
            if ((err as Error).name !== 'NotFoundError') setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Icon name="bluetooth" /> {busy ? 'Connecting…' : 'Connect meter'}
      </button>
      <small style="width:100%">{ADAPTERS.find((a) => a.id === adapter)?.description}</small>
      {error ? <p class="error-text">{error}</p> : null}
    </div>
  );
}
