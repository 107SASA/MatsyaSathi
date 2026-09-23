import { prisma } from '../../db/prisma.js';
import { logger } from '../../config/logger.js';
import { conflict, notFound } from '../../lib/httpError.js';
import { toSkipTake, paginated } from '../../lib/pagination.js';
import { resolveFarmerFromToken } from '../farmers/farmers.service.js';
import { dispatchPush } from './notifications.push.js';

// ---------------------------------------------------------------------------
// Targeting helpers
// ---------------------------------------------------------------------------

/**
 * Prisma `where` selecting the Farmer rows a notification targets. Returns null
 * when the notification is aimed only at doctors (the farmer app has no doctor
 * recipients).
 */
function recipientWhere({ audience, state, district }) {
  if (audience === 'DOCTORS') return null;
  const where = { blocked: false };
  if (state) where.state = { equals: state, mode: 'insensitive' };
  if (district) where.district = { equals: district, mode: 'insensitive' };
  return where;
}

/**
 * Prisma `where` for the notifications that belong in one farmer's in-app feed:
 * broadcast (sentAt set), not older than the farmer's account, aimed at farmers
 * (or everyone), and matching the farmer's state / district when the broadcast
 * is geo-targeted.
 */
function feedWhere(farmer) {
  return {
    sentAt: { not: null, gte: farmer.createdAt },
    audience: { in: ['ALL', 'FARMERS'] },
    AND: [
      { OR: [{ state: null }, { state: { equals: farmer.state, mode: 'insensitive' } }] },
      { OR: [{ district: null }, { district: { equals: farmer.district, mode: 'insensitive' } }] },
    ],
  };
}

/**
 * Stamp a notification as sent: record how many farmers matched (the sent-history
 * log) and fire the disabled push hook.
 */
async function broadcast(notification) {
  const rw = recipientWhere(notification);
  const sentCount = rw ? await prisma.farmer.count({ where: rw }) : 0;

  const updated = await prisma.notification.update({
    where: { id: notification.id },
    data: { sentCount },
  });

  // DISABLED integration point — no-op until a project enables FCM. See
  // notifications.push.js.
  await dispatchPush(updated).catch((err) => {
    logger.warn('notifications.push.dispatch_failed', {
      id: notification.id,
      err: err.message,
    });
  });

  return updated;
}

/** Used when a new lesson / PDF is published. */
export async function notifyFarmers({ title, body }) {
  return createNotification({
    title,
    body,
    audience: 'FARMERS',
    send: true,
  });
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------

/** Admin: list / filter broadcast notifications (the sent-history log). */
export async function listNotifications({ q, audience, status, page, pageSize }) {
  const where = {};
  if (audience) where.audience = audience;
  if (status === 'sent') where.sentAt = { not: null };
  if (status === 'draft') where.sentAt = null;
  if (q) where.title = { contains: q, mode: 'insensitive' };

  const [items, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: status === 'sent' ? { sentAt: 'desc' } : { createdAt: 'desc' },
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.notification.count({ where }),
  ]);

  return paginated(items, total, { page, pageSize });
}

/** Admin: create a notification, optionally broadcasting it immediately. */
export async function createNotification({ title, body, audience, state, district, send }) {
  const notification = await prisma.notification.create({
    data: {
      title,
      body,
      audience,
      state: state ?? null,
      district: district ?? null,
      sentAt: send ? new Date() : null,
    },
  });
  return send ? broadcast(notification) : notification;
}

/** Admin: edit a notification that has not been sent yet. */
export async function updateNotification(id, data) {
  const existing = await prisma.notification.findUnique({ where: { id } });
  if (!existing) throw notFound('Notification not found.');
  if (existing.sentAt) {
    throw conflict('This notification has already been sent and cannot be edited.');
  }
  return prisma.notification.update({ where: { id }, data });
}

/** Admin: broadcast a draft notification. */
export async function sendNotification(id) {
  const existing = await prisma.notification.findUnique({ where: { id } });
  if (!existing) throw notFound('Notification not found.');
  if (existing.sentAt) {
    throw conflict('This notification has already been sent.');
  }
  const sent = await prisma.notification.update({
    where: { id },
    data: { sentAt: new Date() },
  });
  return broadcast(sent);
}

/** Admin: delete a notification. */
export async function deleteNotification(id) {
  try {
    await prisma.notification.delete({ where: { id } });
  } catch (err) {
    if (err.code === 'P2025') throw notFound('Notification not found.');
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Farmer-facing — in-app delivery
// ---------------------------------------------------------------------------

/**
 * Farmer: the notifications in this farmer's feed, newest first, plus the count
 * still unread. The app polls this on foreground for the unread badge.
 */
export async function listMyNotifications(user, { page, pageSize }) {
  const farmer = await resolveFarmerFromToken(user);
  if (!farmer) {
    throw notFound('No farmer profile yet. Complete onboarding first.');
  }

  const where = feedWhere(farmer);

  const [rows, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { sentAt: 'desc' },
      ...toSkipTake({ page, pageSize }),
      include: {
        reads: { where: { farmerId: farmer.id }, select: { readAt: true } },
      },
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({
      where: { ...where, reads: { none: { farmerId: farmer.id } } },
    }),
  ]);

  const items = rows.map(({ reads, sentCount, ...n }) => ({
    ...n,
    readAt: reads[0]?.readAt ?? null,
  }));

  return { ...paginated(items, total, { page, pageSize }), unreadCount };
}

/**
 * Farmer: mark notifications read. With no ids, the whole feed is marked read.
 * Returns the resulting unread count.
 */
export async function markMyNotificationsRead(user, ids) {
  const farmer = await resolveFarmerFromToken(user);
  if (!farmer) {
    throw notFound('No farmer profile yet. Complete onboarding first.');
  }

  const where = feedWhere(farmer);
  if (ids?.length) where.id = { in: ids };

  // Only ack notifications that are actually in the farmer's feed.
  const matches = await prisma.notification.findMany({
    where,
    select: { id: true },
  });

  if (matches.length) {
    await prisma.notificationRead.createMany({
      data: matches.map((m) => ({ notificationId: m.id, farmerId: farmer.id })),
      skipDuplicates: true,
    });
  }

  const unreadCount = await prisma.notification.count({
    where: { ...feedWhere(farmer), reads: { none: { farmerId: farmer.id } } },
  });

  return { unreadCount };
}
