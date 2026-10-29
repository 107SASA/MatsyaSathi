import { PrismaClient } from '@prisma/client';

import { config } from '../config/env.js';
import { applyRls, getRlsStore, runNestedRls } from './rlsContext.js';

const globalForPrisma = globalThis;

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

function createClient() {
  const base =
    globalForPrisma.__matsyaPrismaBase ??
    new PrismaClient({
      log: config.isProduction ? ['warn', 'error'] : ['warn', 'error'],
    });

  if (!config.isProduction) {
    globalForPrisma.__matsyaPrismaBase = base;
  }

  // The "nested" flag is scoped to this transaction's async context (see
  // runNestedRls). Setting it on the shared request store made concurrent
  // queries of the same request (Promise.all) skip the RLS transaction and
  // run with no claims.
  async function runRlsTransaction(fn, options = {}) {
    const store = getRlsStore();
    return base.$transaction(async (tx) => {
      await applyRls(tx, store);
      return runNestedRls(store, () => fn(tx));
    }, { ...TX_OPTIONS, ...options });
  }

  // A single model call runs as a *batch* transaction [SET LOCAL claims,
  // query]: the engine sends BEGIN / set_config / query / COMMIT in one go,
  // so the pooled connection is held only for the SQL itself and each call
  // carries its own claims (safe under Promise.all). Explicit
  // prisma.$transaction(fn) keeps the interactive path above.
  const claims = (store) => base.$executeRaw`
    SELECT
      set_config('app.role', ${String(store.role || 'ANON')}, true),
      set_config('app.user_id', ${String(store.userId ?? '')}, true),
      set_config('app.farmer_id', ${String(store.farmerId ?? '')}, true),
      set_config('app.phone', ${String(store.phone ?? '')}, true),
      set_config('app.login_user_id', ${String(store.loginUserId ?? '')}, true)
  `;

  const extended = base.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          const store = getRlsStore();
          if (store.nested) return query(args);
          const [, result] = await base.$transaction([claims(store), query(args)]);
          return result;
        },
      },
    },
  });

  const origTx = extended.$transaction.bind(extended);

  extended.$transaction = (arg, options) => {
    const store = getRlsStore();
    if (store.nested) return origTx(arg, options);

    if (typeof arg === 'function') {
      return runRlsTransaction(arg, options);
    }

    if (Array.isArray(arg)) {
      const prev = store.nested;
      store.nested = true;
      return origTx(
        [
          extended.$executeRaw`
            SELECT
              set_config('app.role', ${store.role || 'ANON'}, true),
              set_config('app.user_id', ${store.userId || ''}, true),
              set_config('app.farmer_id', ${store.farmerId || ''}, true),
              set_config('app.phone', ${store.phone || ''}, true),
              set_config('app.login_user_id', ${store.loginUserId || ''}, true)
          `,
          ...arg,
        ],
        { ...TX_OPTIONS, ...options },
      ).finally(() => {
        store.nested = prev;
      });
    }

    return origTx(arg, options);
  };

  return extended;
}

export const prisma =
  globalForPrisma.__matsyaPrisma ?? createClient();

if (!config.isProduction) {
  globalForPrisma.__matsyaPrisma = prisma;
}

export default prisma;
