import { prisma } from '../../db/prisma.js';
import { runWithRlsContext } from '../../db/rlsContext.js';
import { logger } from '../../config/logger.js';
import { notFound } from '../../lib/httpError.js';
import { toSkipTake, paginated } from '../../lib/pagination.js';

/**
 * Fire-and-forget helper used by farmer / enquiry / tutorial flows. Failures
 * are logged and never bubble up — a missed inbox row must not block the
 * originating action.
 */
export async function notifyAdmins({ type, title, body, linkPath = null, entityId = null }) {
  try {
    // Written as SERVICE: alerts are server-generated (often during a farmer's
    // request), and a farmer may insert but not read AdminAlert under RLS,
    // which fails INSERT ... RETURNING.
    return await runWithRlsContext({ role: 'SERVICE' }, async () =>
      prisma.adminAlert.create({
        data: { type, title, body, linkPath, entityId },
      }),
    );
  } catch (err) {
    logger.warn('admin_alerts.create_failed', { type, err: err.message });
    return null;
  }
}

function serialize(row, adminId) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    linkPath: row.linkPath,
    entityId: row.entityId,
    createdAt: row.createdAt,
    read: Array.isArray(row.reads) ? row.reads.some((r) => r.adminId === adminId) : false,
  };
}

/** Admin: paginated inbox, newest first. */
export async function listAdminAlerts(adminId, { type, unread, page, pageSize }) {
  const where = {};
  if (type) where.type = type;
  if (unread) {
    where.reads = { none: { adminId } };
  }

  const unreadWhere = { reads: { none: { adminId } } };

  const [items, total, unreadCount] = await Promise.all([
    prisma.adminAlert.findMany({
      where,
      include: { reads: { where: { adminId } } },
      orderBy: { createdAt: 'desc' },
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.adminAlert.count({ where }),
    prisma.adminAlert.count({ where: unreadWhere }),
  ]);

  return {
    ...paginated(
      items.map((row) => serialize(row, adminId)),
      total,
      { page, pageSize },
    ),
    unreadCount,
  };
}

export async function unreadCount(adminId) {
  const count = await prisma.adminAlert.count({
    where: { reads: { none: { adminId } } },
  });
  return { unreadCount: count };
}

export async function markRead(adminId, id) {
  const alert = await prisma.adminAlert.findUnique({ where: { id } });
  if (!alert) throw notFound('Alert not found.');

  await prisma.adminAlertRead.upsert({
    where: { alertId_adminId: { alertId: id, adminId } },
    update: { readAt: new Date() },
    create: { alertId: id, adminId },
  });

  return serialize({ ...alert, reads: [{ adminId }] }, adminId);
}

export async function markAllRead(adminId) {
  const unread = await prisma.adminAlert.findMany({
    where: { reads: { none: { adminId } } },
    select: { id: true },
  });

  if (unread.length) {
    await prisma.adminAlertRead.createMany({
      data: unread.map((a) => ({ alertId: a.id, adminId })),
      skipDuplicates: true,
    });
  }

  return { marked: unread.length };
}
