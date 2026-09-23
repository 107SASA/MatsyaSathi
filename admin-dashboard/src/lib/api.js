import axios from 'axios';

import { tokenStore } from '../auth/tokenStore.js';

const baseURL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

/** The single axios instance the whole app uses. */
export const api = axios.create({
  baseURL,
  withCredentials: true, // send/receive the refresh cookie once the backend sets one
  timeout: 15000,
});

// --- Request: attach the in-memory access token ---------------------------
api.interceptors.request.use((config) => {
  const token = tokenStore.access;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// --- Response: transparent refresh once, else bounce to /login -----------
const AUTH_FREE_PATHS = ['/auth/admin/login', '/auth/token/refresh'];

let refreshInFlight = null;

async function runRefresh() {
  const refreshToken = tokenStore.refresh;
  if (!refreshToken) throw new Error('no refresh token');
  // Bare axios (not `api`) so we don't recurse through this interceptor.
  const { data } = await axios.post(
    `${baseURL}/auth/token/refresh`,
    { refreshToken },
    { withCredentials: true },
  );
  tokenStore.set({
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
  });
  return data.accessToken;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config, response } = error;
    const status = response?.status;
    const isAuthFree = AUTH_FREE_PATHS.some((p) => config?.url?.includes(p));

    if (status !== 401 || isAuthFree || config?._retried) {
      if (status === 401 && !isAuthFree) {
        tokenStore.clear();
        tokenStore.emitAuthLost();
      }
      return Promise.reject(error);
    }

    // First 401 on a normal call: try to refresh (de-duped across parallel 401s).
    try {
      refreshInFlight = refreshInFlight ?? runRefresh();
      const newAccess = await refreshInFlight;
      refreshInFlight = null;

      config._retried = true;
      config.headers.Authorization = `Bearer ${newAccess}`;
      return api(config);
    } catch (refreshErr) {
      refreshInFlight = null;
      tokenStore.clear();
      tokenStore.emitAuthLost();
      return Promise.reject(refreshErr);
    }
  },
);

export default api;
