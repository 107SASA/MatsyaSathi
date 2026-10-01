/**
 * Push delivery for farmer devices.
 * =================================
 *
 * In-app polling (`GET /notifications/mine`) stays the source of truth. This
 * module adds a real notification that still arrives when the app is closed
 * or in the background.
 *
 * The farmer app registers an Expo push token (`ExponentPushToken[...]`) and
 * stores it on `Farmer.pushToken`. Expo's push service relays that token to
 * FCM (Android) and APNs (iOS). Sending does not need a Firebase secret in
 * this API.
 *
 * Closed-app delivery only works from a development or store build, not from
 * Expo Go. Android also needs an FCM service account uploaded to the EAS
 * project (`eas credentials`). Until that build exists, tokens are simply
 * absent and this function no-ops.
 */

import { prisma } from '../../db/prisma.js';
import { logger } from '../../config/logger.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const CHUNK = 100;

function isExpoToken(token) {
  return typeof token === 'string' && /^ExponentPushToken\[.+\]$/.test(token);
}

function farmerWhere(notification) {
  if (notification.audience === 'DOCTORS') return null;
  const where = { blocked: false, pushToken: { not: null } };
  if (notification.state) where.state = { equals: notification.state, mode: 'insensitive' };
  if (notification.district) {
    where.district = { equals: notification.district, mode: 'insensitive' };
  }
  return where;
}

async function postExpo(messages) {
  const res = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(messages),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Expo push HTTP ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`);
  }
  const payload = await res.json();
  return Array.isArray(payload?.data) ? payload.data : [];
}

async function pruneDeadTokens(messages, tickets) {
  const dead = [];
  tickets.forEach((ticket, i) => {
    if (ticket?.status === 'error' && ticket?.details?.error === 'DeviceNotRegistered') {
      const token = messages[i]?.to;
      if (token) dead.push(token);
    }
  });
  if (!dead.length) return;
  await prisma.farmer.updateMany({
    where: { pushToken: { in: dead } },
    data: { pushToken: null },
  });
  logger.info('notifications.push.pruned', { count: dead.length });
}

async function sendMessages(messages) {
  for (let i = 0; i < messages.length; i += CHUNK) {
    const chunk = messages.slice(i, i + CHUNK);
    const tickets = await postExpo(chunk);
    await pruneDeadTokens(chunk, tickets);
  }
}

function messageFor(token, { title, body, data }) {
  return {
    to: token,
    sound: 'default',
    title,
    body,
    channelId: 'default',
    priority: 'high',
    data: data ?? {},
  };
}

/**
 * Deliver a broadcast as a push notification to every matching farmer device.
 *
 * @param {{ id: string, title: string, body: string, audience?: string, state?: string|null, district?: string|null }} notification
 */
export async function dispatchPush(notification) {
  const where = farmerWhere(notification);
  if (!where) {
    logger.debug('notifications.push.skipped', { id: notification.id, reason: 'no-farmer-audience' });
    return;
  }

  const farmers = await prisma.farmer.findMany({
    where,
    select: { pushToken: true },
  });
  const messages = farmers
    .map((f) => f.pushToken)
    .filter(isExpoToken)
    .map((token) =>
      messageFor(token, {
        title: notification.title,
        body: notification.body,
        data: { notificationId: notification.id },
      }),
    );

  if (!messages.length) {
    logger.debug('notifications.push.skipped', { id: notification.id, reason: 'no-tokens' });
    return;
  }

  await sendMessages(messages);
  logger.info('notifications.push.sent', { id: notification.id, count: messages.length });
}

/** One farmer — used when a prescription (or similar) is added for them. */
export async function pushToFarmer(farmerId, { title, body, data }) {
  const farmer = await prisma.farmer.findUnique({
    where: { id: farmerId },
    select: { pushToken: true, blocked: true },
  });
  if (!farmer || farmer.blocked || !isExpoToken(farmer.pushToken)) return;
  await sendMessages([messageFor(farmer.pushToken, { title, body, data })]);
}

export default { dispatchPush, pushToFarmer };
