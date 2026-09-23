import { randomUUID } from 'node:crypto';

import { logger } from '../config/logger.js';

// Methods that can change server state and therefore must produce an audit line.
const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Only accept a caller-supplied request id if it looks sane, so it can't be used
// to inject newlines / huge strings into the logs.
const SAFE_ID = /^[A-Za-z0-9._-]{8,128}$/;

// Shapes we consider safe to log: Prisma cuid, uuid v4, and the pseudonymous
// `anon-<hex>` subject minted for not-yet-onboarded farmers. Anything else
// (e.g. a raw phone number or e-mail that leaked into the token subject) is
// dropped rather than logged.
const OPAQUE_ID =
  /^(c[a-z0-9]{20,31}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|anon-[0-9a-f]{8,32})$/i;

/**
 * Defence in depth: only ever put an opaque internal id in the logs.
 */
export function safeUserId(user) {
  const id = user?.id;
  return typeof id === 'string' && OPAQUE_ID.test(id) ? id : null;
}

/**
 * Attach a request id to every request (`req.id`) and echo it back on the
 * `X-Request-Id` response header. Downstream logs and the audit trail correlate
 * on this value.
 */
export function requestId(req, res, next) {
  const inbound = req.get('x-request-id');
  req.id = inbound && SAFE_ID.test(inbound) ? inbound : randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
}

/**
 * Structured audit log for every state-changing request. Emitted once, after the
 * response is sent, so it can record the final status code and duration.
 *
 * Privacy: we log the *internal* user id and role only — never the phone number,
 * e-mail address or request body. `userId` is read from the verified JWT
 * (`req.user`), which route guards populate before the handler runs.
 */
export function auditLog(req, res, next) {
  if (!STATE_CHANGING.has(req.method)) return next();

  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    logger.info('audit', {
      type: 'audit',
      requestId: req.id,
      method: req.method,
      // route path template if available (no ids), else the raw path
      route: req.route?.path
        ? `${req.baseUrl}${req.route.path}`
        : req.originalUrl.split('?')[0],
      status: res.statusCode,
      userId: safeUserId(req.user),
      role: req.user?.role ?? null,
      ip: req.ip,
      durationMs: Math.round(durationMs),
    });
  });

  next();
}

export default { requestId, auditLog };
