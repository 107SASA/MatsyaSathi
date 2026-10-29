import { prisma } from '../db/prisma.js';
import { runWithRlsContext } from '../db/rlsContext.js';
import { logger } from '../config/logger.js';
import { safeUserId } from '../middleware/requestContext.js';

/**
 * Persist a CUD row to `AuditLog`. Never include passwords, OTP codes, phone
 * numbers or e-mail — `summary` is an allow-listed short label only.
 *
 * Failures are logged and do not roll back the originating mutation; the
 * HTTP `type:"audit"` line in winston is the fallback trail.
 */
export async function recordAudit({
  actorId = null,
  actorRole = null,
  action,
  entityType,
  entityId = null,
  summary = null,
  requestId = null,
  ip = null,
}) {
  try {
    // Written as SERVICE: audit rows are server-generated, and under RLS a
    // farmer may insert but not read AuditLog, which fails INSERT ... RETURNING.
    await runWithRlsContext({ role: 'SERVICE' }, async () => {
      await prisma.auditLog.create({
        data: {
          actorId,
          actorRole,
          action,
          entityType,
          entityId,
          summary,
          requestId,
          ip,
        },
      });
    });
  } catch (err) {
    logger.error('audit_log.insert_failed', {
      action,
      entityType,
      entityId,
      requestId,
      err: err.message,
    });
  }
}

export function auditFromReq(req, { action, entityType, entityId = null, summary = null }) {
  return recordAudit({
    actorId: safeUserId(req.user),
    actorRole: req.user?.role ?? null,
    action,
    entityType,
    entityId,
    summary,
    requestId: req.id ?? null,
    ip: req.ip ?? null,
  });
}

export default { recordAudit, auditFromReq };
