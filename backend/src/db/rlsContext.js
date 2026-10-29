import { AsyncLocalStorage } from 'node:async_hooks';

import { verifyToken, ROLES } from '../modules/auth/tokens.js';

/**
 * Request-scoped RLS claims written into PostgreSQL via SET LOCAL
 * (`app.role`, `app.user_id`, `app.farmer_id`, `app.phone`, `app.login_user_id`).
 *
 * HTTP requests always run inside `rlsContext` middleware. CLI scripts
 * (seed, create-admin) have no store and fall back to role SERVICE so
 * migrations/seeds still work.
 */
const als = new AsyncLocalStorage();

const cliStore = {
  role: 'SERVICE',
  userId: '',
  farmerId: '',
  phone: '',
  loginUserId: '',
  nested: false,
};

function blankStore() {
  return {
    role: 'ANON',
    userId: '',
    farmerId: '',
    phone: '',
    loginUserId: '',
    nested: false,
  };
}

export function getRlsStore() {
  return als.getStore() ?? cliStore;
}

export function patchRlsContext(partial) {
  const store = als.getStore();
  if (!store) return;
  Object.assign(store, partial);
}

export function runWithRlsContext(ctx, fn) {
  return als.run({ ...blankStore(), ...ctx }, fn);
}

/**
 * Run `fn` with the same claims but flagged as already inside an RLS
 * transaction. The flag lives on a per-call copy, so concurrent queries of
 * the same request (Promise.all) are not affected by it.
 */
export function runNestedRls(store, fn) {
  return als.run({ ...store, nested: true }, fn);
}

function asText(value) {
  return value == null ? '' : String(value);
}

/** Apply SET LOCAL on the current transaction client. */
export async function applyRls(tx, store = getRlsStore()) {
  await tx.$executeRaw`
    SELECT
      set_config('app.role', ${asText(store.role || 'ANON')}, true),
      set_config('app.user_id', ${asText(store.userId)}, true),
      set_config('app.farmer_id', ${asText(store.farmerId)}, true),
      set_config('app.phone', ${asText(store.phone)}, true),
      set_config('app.login_user_id', ${asText(store.loginUserId)}, true)
  `;
}

function claimsFromAccessHeader(req) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  try {
    return verifyToken(token, 'access');
  } catch {
    return null;
  }
}

// Roles a signed token may carry. SERVICE / AUTH are never accepted from a
// token - they are only set server-side.
const JWT_ROLES = Object.freeze(Object.values(ROLES));

function storeFromJwt(payload) {
  const role = JWT_ROLES.includes(payload.role) ? payload.role : 'ANON';
  return {
    role,
    userId: payload.sub ?? '',
    farmerId: payload.farmerId ?? '',
    phone: payload.phone ?? '',
    loginUserId: '',
  };
}

/**
 * Opens an ALS scope for the rest of the request. Must run after
 * `express.json` so auth bodies are available, and before any Prisma call.
 */
export function rlsContext(req, _res, next) {
  const store = blankStore();
  const path = (req.originalUrl || req.path || '').split('?')[0];

  const payload = claimsFromAccessHeader(req);
  if (payload) Object.assign(store, storeFromJwt(payload));

  if (path === '/auth/otp/request' || path === '/auth/otp/verify') {
    store.role = 'AUTH';
    if (req.body?.phone) store.phone = req.body.phone;
  } else if (path === '/auth/admin/login') {
    store.role = 'AUTH';
    if (req.body?.userId) store.loginUserId = req.body.userId;
  } else if (path === '/auth/token/refresh' && req.body?.refreshToken) {
    try {
      const refresh = verifyToken(req.body.refreshToken, 'refresh');
      Object.assign(store, storeFromJwt(refresh));
    } catch {
      store.role = 'AUTH';
    }
  }

  als.run(store, () => next());
}

/**
 * After zod has normalised the body, copy phone / login id / refresh claims
 * into the ALS store so RLS policies see canonical values.
 */
export function bindRlsFromValidatedAuth(req, _res, next) {
  if (req.body?.phone) patchRlsContext({ role: 'AUTH', phone: req.body.phone });
  if (req.body?.userId) {
    patchRlsContext({ role: 'AUTH', loginUserId: req.body.userId });
  }
  if (req.body?.refreshToken) {
    try {
      const refresh = verifyToken(req.body.refreshToken, 'refresh');
      patchRlsContext(storeFromJwt(refresh));
    } catch {
      // The handler still returns 401; leave AUTH so we do not leak rows.
      patchRlsContext({ role: 'AUTH' });
    }
  }
  next();
}

export default { rlsContext, bindRlsFromValidatedAuth, getRlsStore, applyRls };
