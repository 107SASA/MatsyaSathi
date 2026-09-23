import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { api } from '../lib/api.js';
import { tokenStore } from './tokenStore.js';

const AuthContext = createContext(null);

/**
 * Owns the authenticated admin identity ({ id, userId, role }) and the
 * login/logout actions. Tokens themselves live in tokenStore (in memory).
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // 'loading' until we've decided; then 'authed' | 'anon'
  const [status, setStatus] = useState('loading');

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
    setStatus('anon');
    document.documentElement.classList.remove('dark');
  }, []);

  // When api.js gives up on a 401, drop the session.
  useEffect(() => {
    tokenStore.onAuthLost(() => {
      setUser(null);
      setStatus('anon');
      document.documentElement.classList.remove('dark');
    });
  }, []);

  // On first load there is no persisted token (by design). If a refresh token
  // happens to be in memory (e.g. HMR) or the backend later sets a refresh
  // cookie, try to restore; otherwise we're anonymous.
  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      if (!tokenStore.refresh) {
        if (!cancelled) setStatus('anon');
        return;
      }
      try {
        const { data } = await api.post('/auth/token/refresh', {
          refreshToken: tokenStore.refresh,
        });
        tokenStore.set({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
        });
        const me = await api.get('/auth/me');
        if (!cancelled) {
          setUser(me.data.user);
          setStatus('authed');
        }
      } catch {
        tokenStore.clear();
        if (!cancelled) setStatus('anon');
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', Boolean(user?.darkMode));
  }, [user?.darkMode]);

  const login = useCallback(async (userId, password) => {
    const { data } = await api.post('/auth/admin/login', { userId, password });
    tokenStore.set({
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
    });
    setUser(data.admin);
    setStatus('authed');
    return data.admin;
  }, []);

  const value = useMemo(
    () => ({ user, status, login, logout, setUser }),
    [user, status, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within <AuthProvider>');
  return ctx;
}
