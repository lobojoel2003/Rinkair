import { useState } from 'preact/hooks';
import { PackPicker, TimezoneSelect } from '../components/fields';
import { errorMessage, post } from '../lib/api';
import { useTitle } from '../lib/hooks';
import type { Meta } from '../types';

export function SetupPage({ meta, onDone }: { meta: Meta; onDone: () => void }) {
  useTitle('Set up');
  const [step, setStep] = useState(1);
  const [admin, setAdmin] = useState({ name: '', email: '', password: '' });
  const [rink, setRink] = useState({
    name: '',
    facility: '',
    rulePack: 'default',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago',
    resurfacerFuel: 'propane',
    edgerFuel: 'propane',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set =
    <T extends object>(setter: (fn: (v: T) => T) => void, key: keyof T) =>
    (e: Event) =>
      setter((v) => ({ ...v, [key]: (e.target as HTMLInputElement).value }));

  const submit = async (e: Event) => {
    e.preventDefault();
    if (step === 1) return setStep(2);
    setBusy(true);
    setError(null);
    try {
      await post('/setup', { admin, rink: { ...rink, facility: rink.facility || null } });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="auth">
      <form class="card stack" onSubmit={submit} style="max-width:620px">
        <div class="logo">
          <img src="/icons/icon.svg" alt="" />
          <div>
            <h1>Welcome to Rinkair</h1>
            <p class="muted">
              Step {step} of 2 · {step === 1 ? 'Your admin account' : 'Your rink'}
            </p>
          </div>
        </div>
        {error ? (
          <div class="alert" role="alert">
            {error}
          </div>
        ) : null}
        {step === 1 ? (
          <>
            <label class="field">
              Your name
              <input
                required
                autocomplete="name"
                value={admin.name}
                onInput={set(setAdmin, 'name')}
              />
            </label>
            <label class="field">
              Email
              <input
                type="email"
                required
                autocomplete="email"
                value={admin.email}
                onInput={set(setAdmin, 'email')}
              />
            </label>
            <label class="field">
              Password <small>At least 10 characters</small>
              <input
                type="password"
                required
                minLength={10}
                autocomplete="new-password"
                value={admin.password}
                onInput={set(setAdmin, 'password')}
              />
            </label>
            <button type="submit" class="btn-xl">
              Next: your rink
            </button>
          </>
        ) : (
          <>
            <div class="form-grid two">
              <label class="field">
                Rink name
                <input
                  required
                  placeholder="Rink 1"
                  value={rink.name}
                  onInput={set(setRink, 'name')}
                />
              </label>
              <label class="field">
                Facility <small>optional</small>
                <input
                  placeholder="Lakeside Ice Arena"
                  value={rink.facility}
                  onInput={set(setRink, 'facility')}
                />
              </label>
            </div>
            <fieldset class="stack" style="border:0;padding:0;margin:0">
              <legend style="font-weight:600;margin-bottom:8px">Which rules apply?</legend>
              <PackPicker
                packs={meta.packs}
                value={rink.rulePack}
                onChange={(rulePack) => setRink((r) => ({ ...r, rulePack }))}
              />
            </fieldset>
            <TimezoneSelect
              value={rink.timezone}
              onChange={(timezone) => setRink((r) => ({ ...r, timezone }))}
            />
            <div class="row">
              <button type="button" class="btn-secondary" onClick={() => setStep(1)}>
                Back
              </button>
              <button type="submit" class="btn-xl" style="flex:1" disabled={busy}>
                {busy ? 'Setting up…' : 'Start using Rinkair'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
