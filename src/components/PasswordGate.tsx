import { useState, type FormEvent, type ReactNode } from 'react';
import { BrandMarkIcon } from './Icons';

const EXPECTED_HASH = '56ceb8a0003988b825092051620cff1220be3ea620f62b66fa26bbcda79bc8a3';
const SESSION_KEY = 'studio_gate_unlocked_v1';

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await window.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function isLocalHost(): boolean {
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

export function PasswordGate({ children }: { children: ReactNode }) {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (isLocalHost()) return true;
    try {
      return window.sessionStorage.getItem(SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);

  if (unlocked) {
    return <>{children}</>;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setChecking(true);
    setError(false);
    try {
      const hash = await sha256Hex(password);
      if (hash === EXPECTED_HASH) {
        try {
          window.sessionStorage.setItem(SESSION_KEY, '1');
        } catch {
          // Ignore storage errors
        }
        setUnlocked(true);
      } else {
        setError(true);
      }
    } catch {
      setError(true);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="gate-shell">
      <form
        className="gate-card t-shake"
        data-state={error ? 'error' : 'idle'}
        onSubmit={(e) => void handleSubmit(e)}
      >
        <div className="gate-card__head">
          <span className="topbar__logo" aria-hidden="true">
            <BrandMarkIcon size={20} />
          </span>
          <div>
            <h1 className="gate-card__title">Content Suite Studio</h1>
            <p className="gate-card__sub">Bitte Passwort eingeben</p>
          </div>
        </div>

        <div className="field">
          <label htmlFor="gate-pw" className="sr-only">
            Passwort
          </label>
          <input
            id="gate-pw"
            type="password"
            className="field__input"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError(false);
            }}
            placeholder="Passwort…"
            autoFocus
            autoComplete="current-password"
          />
          {error && (
            <span className="gate-card__error" role="alert">
              Falsches Passwort. Bitte erneut versuchen.
            </span>
          )}
        </div>

        <button
          type="submit"
          className="btn btn--primary"
          disabled={checking || !password}
        >
          {checking ? 'Prüfe…' : 'Entsperren'}
        </button>
      </form>
    </div>
  );
}
