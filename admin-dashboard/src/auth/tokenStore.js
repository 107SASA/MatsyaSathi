/**
 * In-memory token store.
 *
 * Tokens live only in this module closure - never localStorage/sessionStorage -
 * so an XSS payload can't read them from persistent storage and they're gone on
 * refresh/tab-close. The axios interceptor in src/lib/api.js reads them
 * synchronously, which is why this is a plain module and not React state.
 *
 * Trade-off: a full page reload drops the session and the user must log in
 * again. The production fix is an httpOnly, SameSite refresh-token cookie set by
 * the backend on POST /auth/admin/login (see README "Refresh flow").
 */
let accessToken = null;
let refreshToken = null;

// Optional callback invoked when auth is definitively lost (refresh failed).
let onAuthLost = null;

export const tokenStore = {
  get access() {
    return accessToken;
  },
  get refresh() {
    return refreshToken;
  },
  set({ accessToken: a = null, refreshToken: r = null } = {}) {
    accessToken = a;
    refreshToken = r;
  },
  clear() {
    accessToken = null;
    refreshToken = null;
  },
  get isAuthenticated() {
    return Boolean(accessToken);
  },
  onAuthLost(cb) {
    onAuthLost = cb;
  },
  emitAuthLost() {
    if (typeof onAuthLost === 'function') onAuthLost();
  },
};

export default tokenStore;
