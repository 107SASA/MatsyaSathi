import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext.jsx';
import { canAccess, firstAllowedPath } from '../auth/permissions.js';
import { NAV_ITEMS } from '../nav.js';
import Icon from '../components/Icon.jsx';
import Spinner from '../components/Spinner.jsx';

function destinationFor(user, intended) {
  const fallback = firstAllowedPath(user);
  if (!intended || intended === '/login') return fallback;
  const key = intended.replace(/^\//, '').split('/')[0];
  if (!key) return canAccess(user, 'dashboard') ? intended : fallback;
  if (key === 'profile' || key === 'alerts') return intended;
  const item = NAV_ITEMS.find((i) => i.path === key);
  const module = item?.module ?? key;
  return canAccess(user, module) ? intended : fallback;
}

export default function LoginPage() {
  const { status, login, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname ?? '';

  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (status === 'authed') return <Navigate to={destinationFor(user, from)} replace />;

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const admin = await login(userId.trim(), password);
      navigate(destinationFor(admin, from), { replace: true });
    } catch (err) {
      setError(
        err?.response?.data?.error?.message ??
          'Login failed. Check your user ID and password.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-surface p-6">
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-[10%] -top-[20%] h-[70%] w-[70%] rounded-full bg-primary-fixed-dim/20 blur-3xl" />
        <div className="absolute -right-[10%] top-[60%] h-[50%] w-[50%] rounded-full bg-tertiary-fixed-dim/20 blur-3xl" />
      </div>

      <main className="z-10 w-full max-w-[420px]">
        <div className="mb-xl flex flex-col items-center text-center">
          <img
            src={`${import.meta.env.BASE_URL}logo.png`}
            alt="Matsya Sathi"
            className="mb-4 h-16 w-16 rounded-xl bg-white object-contain p-1 shadow-sm"
          />
          <h1 className="text-headline-lg text-primary">Matsya Sathi</h1>
          <p className="mt-1 text-title-md text-on-surface-variant">Admin Console</p>
        </div>

        <form
          onSubmit={onSubmit}
          className="flex flex-col gap-lg rounded-xl border border-outline-variant bg-surface-container-lowest p-6 shadow-sm sm:p-8"
        >
          <label className="flex flex-col gap-1">
            <span className="text-label-md font-medium text-on-surface">User ID</span>
            <div className="relative">
              <Icon
                name="person"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
              />
              <input
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="admin"
                className="w-full rounded-lg border border-outline-variant bg-surface py-3 pl-11 pr-4 text-body-lg text-on-surface outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              />
            </div>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-label-md font-medium text-on-surface">Password</span>
            <div className="relative">
              <Icon
                name="lock"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant"
              />
              <input
                type={showPass ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-outline-variant bg-surface py-3 pl-11 pr-11 text-body-lg text-on-surface outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              />
              <button
                type="button"
                onClick={() => setShowPass((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
                aria-label={showPass ? 'Hide password' : 'Show password'}
              >
                <Icon name={showPass ? 'visibility' : 'visibility_off'} />
              </button>
            </div>
          </label>

          {error && (
            <p className="rounded-lg bg-error-container px-3 py-2 text-body-md text-on-error-container">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary py-3 text-title-md text-on-primary transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60"
          >
            {busy ? <Spinner size={18} /> : null}
            {busy ? 'Signing in…' : 'Sign In'}
            {!busy && <Icon name="arrow_forward" size={20} />}
          </button>
        </form>
      </main>
    </div>
  );
}
