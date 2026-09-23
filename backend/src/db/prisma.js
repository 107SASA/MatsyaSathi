import { PrismaClient } from '@prisma/client';

import { config } from '../config/env.js';
import { applyRls, getRlsStore } from './rlsContext.js';

const globalForPrisma = globalThis;

const TX_OPTIONS = { timeout: 20_000, maxWait: 10_000 };

function delegateName(model) {
  return model.charAt(0).toLowerCase() + model.slice(1);
}

function createClient() {
  const base =
    globalForPrisma.__matsyaPrismaBase ??
    new PrismaClient({
      log: config.isProduction ? ['warn', 'error'] : ['warn', 'error'],
    });

  if (!config.isProduction) {
    globalForPrisma.__matsyaPrismaBase = base;
  }

  async function runRlsTransaction(fn, options = {}) {
    const store = getRlsStore();
    const prev = store.nested;
    store.nested = true;
    try {
      return await base.$transaction(async (tx) => {
        await applyRls(tx, store);
        return fn(tx);
      }, { ...TX_OPTIONS, ...options });
    } finally {
      store.nested = prev;
    }
  }

  const extended = base.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const store = getRlsStore();
          if (store.nested) return query(args);
          return runRlsTransaction((tx) => {
            const delegate = tx[delegateName(model)];
            return delegate[operation](args);
          });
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
