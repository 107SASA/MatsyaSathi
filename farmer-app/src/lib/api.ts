import { API_BASE_URL } from "../config";
import { useAuthStore } from "../store/auth";

export class ApiError extends Error {
  status: number;
  requestId?: string;
  /** Per-field messages parsed from the backend's "field: msg; field: msg" 400s. */
  fieldErrors: Record<string, string>;

  constructor(
    message: string,
    status: number,
    requestId?: string,
    fieldErrors: Record<string, string> = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.requestId = requestId;
    this.fieldErrors = fieldErrors;
  }
}

function parseFieldErrors(message: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of message.split(";")) {
    const idx = part.indexOf(":");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key && val && !key.includes(" ")) out[key] = val;
  }
  return out;
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  /** Attach the Bearer token + refresh-on-401. Default: true. */
  auth?: boolean;
  query?: Record<string, string | number | boolean | undefined | null>;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: RequestOptions["query"]): string {
  // Hand-rolled — RN's URL/URLSearchParams are unreliable across engines.
  const base = `${API_BASE_URL}/${path.replace(/^\//, "")}`;
  if (!query) return base;
  const qs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");
  return qs ? `${base}?${qs}` : base;
}

let refreshInFlight: Promise<boolean> | null = null;

/** Swap the refresh token for a fresh pair. Returns false if it can't. */
async function refreshSession(): Promise<boolean> {
  const { refreshToken } = useAuthStore.getState();
  if (!refreshToken) return false;

  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(buildUrl("/auth/token/refresh"), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) return false;
        const data = await res.json();
        useAuthStore.getState().setTokens(data.accessToken, data.refreshToken);
        return true;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

async function raw<T>(path: string, opts: RequestOptions, retry: boolean): Promise<T> {
  const { method = "GET", body, auth = true, query, signal } = opts;
  const headers: Record<string, string> = { accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (auth) {
    const token = useAuthStore.getState().token;
    if (token) headers.authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError(
      "Can't reach the server. Check your connection and try again.",
      0,
    );
  }

  if (res.status === 401 && auth && retry && (await refreshSession())) {
    return raw<T>(path, opts, false);
  }

  if (res.status === 204) return undefined as T;

  let payload: any = null;
  try {
    payload = await res.json();
  } catch {
    /* empty / non-json body */
  }

  if (!res.ok) {
    const message: string =
      payload?.error?.message || `Request failed (${res.status})`;
    if (res.status === 401 && auth) useAuthStore.getState().signOut();
    throw new ApiError(
      message,
      res.status,
      payload?.error?.requestId,
      res.status === 400 ? parseFieldErrors(message) : {},
    );
  }

  return payload as T;
}

export function apiFetch<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  return raw<T>(path, opts, true);
}

/** Backend list envelope. */
export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
