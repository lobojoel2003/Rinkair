import { useState } from 'preact/hooks';
import { errorMessage, post } from '../lib/api';
import { useTitle } from '../lib/hooks';

export function LoginPage({ demo, onDone }: { demo: boolean; onDone: () => void }) {
  useTitle('Sign in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/auth/login', { email, password });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="auth">
      <form class="card stack" onSubmit={submit}>
        <div class="logo">
          <img src="/icons/icon.svg" alt="" />
          <div>
            <h1>Rinkair</h1>
            <p class="muted">Air quality checks for ice rinks</p>
          </div>
        </div>
        {error ? (
          <div class="alert" role="alert">
            {error}
          </div>
        ) : null}
        <label class="field">
          Email
          <input
            type="email"
            autocomplete="username"
            required
            value={email}
            onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
          />
        </label>
        <label class="field">
          Password
          <input
            type="password"
            autocomplete="current-password"
            required
            value={password}
            onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
          />
        </label>
        <button type="submit" class="btn-xl" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        {demo ? (
          <div class="note">
            <strong>Demo:</strong> demo@rinkair.app / rinkair-demo{' '}
            <button
              type="button"
              class="btn-ghost btn-small"
              onClick={() => {
                setEmail('demo@rinkair.app');
                setPassword('rinkair-demo');
              }}
            >
              Fill in
            </button>
          </div>
        ) : (
          <p class="muted">Forgot your password? Ask a Rinkair admin at your rink to reset it.</p>
        )}
      </form>
    </div>
  );
}
