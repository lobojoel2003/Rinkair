import type { RulePack } from '@rinkair/rules';
import { useMemo } from 'preact/hooks';

export function PackPicker({
  packs,
  value,
  onChange,
  disabled,
}: {
  packs: RulePack[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <div class="stack" style="gap:8px">
      {packs.map((p) => (
        <label class="pack-option">
          <input
            type="radio"
            name="rulePack"
            value={p.id}
            checked={value === p.id}
            disabled={disabled}
            onChange={() => onChange(p.id)}
          />
          <span>
            <strong>{p.name}</strong>{' '}
            <small>· {p.kind === 'regulation' ? p.citation : 'voluntary guidance'}</small>
            <br />
            <small>{p.summary}</small>
          </span>
        </label>
      ))}
    </div>
  );
}

export function TimezoneSelect({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (tz: string) => void;
  disabled?: boolean;
}) {
  const zones = useMemo(() => {
    const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    const list = intl.supportedValuesOf?.('timeZone') ?? [];
    return list.includes(value) ? list : [value, ...list];
  }, [value]);
  return (
    <label class="field">
      Time zone
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange((e.target as HTMLSelectElement).value)}
      >
        {zones.map((z) => (
          <option value={z}>{z.replace(/_/g, ' ')}</option>
        ))}
      </select>
    </label>
  );
}

export const FUELS: { id: string; label: string }[] = [
  { id: 'propane', label: 'Propane' },
  { id: 'gasoline', label: 'Gasoline' },
  { id: 'natural-gas', label: 'Natural gas' },
  { id: 'diesel', label: 'Diesel' },
  { id: 'electric', label: 'Electric' },
  { id: 'none', label: 'None' },
];
