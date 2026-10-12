import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import { enqueue } from '../../lib/jobQueue.js';
import * as whatsappCloud from '../../lib/whatsappCloud.js';
import {
  BROADCAST_PAUSE_CODES,
  MARKETING_OPT_OUT_CODE,
  describeWhatsAppError,
} from '../../lib/whatsappErrors.js';
import { notifyAdmins } from '../admin-alerts/admin-alerts.service.js';
import { JOB_TYPES } from '../webhooks/jobTypes.js';
import { dailySendQuota, findTemplate } from './broadcasts.service.js';
import { buildComponents } from './broadcasts.templates.js';

// Each `broadcast.dispatch` job sends one small chunk and re-enqueues itself,
// so a 5,000-farmer broadcast never holds up inbox replies or AI answers
// queued behind it on the same job table.
export const CHUNK_SIZE = 40;
const CONCURRENCY = 4;
const MAX_RECIPIENT_ATTEMPTS = 3;
const NEXT_CHUNK_DELAY_MS = 500;
const BACKOFF_DELAY_MS = 30_000;
// A SENDING row this old belongs to a worker that died mid-send.
const STALE_SENDING_MS = 10 * 60 * 1000;
// Broadcasts are capped at creation to what is left of Meta's daily limit;
// this is the safety net when several broadcasts overlap.
const DAILY_LIMIT_SHARE = 1;
const LIMIT_WAIT_MS = 30 * 60 * 1000;

const CONTACT_SELECT = { name: true, whatsappOptOutAt: true };

const FARMER_SELECT = {
  name: true,
  district: true,
  state: true,
  village: true,
  blocked: true,
  whatsappOptOutAt: true,
};

async function runPool(items, size, worker) {
  let next = 0;
  const lanes = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await worker(item);
    }
  });
  await Promise.all(lanes);
}

/**
 * Build the `broadcast.dispatch` handler. Dependencies are injectable for tests.
 * Never sends a recipient twice: a row is claimed (QUEUED -> SENDING) with a
 * conditional update before the Graph call.
 */
export function createBroadcastDispatchHandler({
  db = prisma,
  client = whatsappCloud,
  loadTemplate = findTemplate,
  schedule = enqueue,
  alert = notifyAdmins,
  quota = dailySendQuota,
  now = () => new Date(),
} = {}) {
  async function pause(broadcast, reason) {
    const { count } = await db.whatsAppBroadcast.updateMany({
      where: { id: broadcast.id, status: 'SENDING' },
      data: { status: 'PAUSED', lastError: reason },
    });
    if (!count) return;
    logger.warn('whatsapp.broadcast.paused', { broadcastId: broadcast.id, reason });
    await alert({
      type: 'SYSTEM',
      title: 'WhatsApp broadcast paused',
      body: `"${broadcast.name}": ${reason}`,
      linkPath: `/broadcasts?tab=history&b=${broadcast.id}`,
      entityId: broadcast.id,
    });
  }

  async function finish(broadcast) {
    const at = now();
    await db.whatsAppBroadcastRecipient.updateMany({
      where: { broadcastId: broadcast.id, status: 'SENDING', updatedAt: { lt: new Date(at.getTime() - STALE_SENDING_MS) } },
      data: { status: 'FAILED', error: 'Interrupted while sending; delivery unknown (not retried to avoid a duplicate).' },
    });
    const inFlight = await db.whatsAppBroadcastRecipient.count({
      where: { broadcastId: broadcast.id, status: 'SENDING' },
    });
    if (inFlight) {
      // Another worker may still be mid-send; look again shortly.
      await schedule(JOB_TYPES.BROADCAST_DISPATCH, { broadcastId: broadcast.id }, new Date(at.getTime() + BACKOFF_DELAY_MS));
      return;
    }
    await db.whatsAppBroadcast.updateMany({
      where: { id: broadcast.id, status: 'SENDING' },
      data: { status: 'COMPLETED', completedAt: at },
    });
    logger.info('whatsapp.broadcast.completed', { broadcastId: broadcast.id });
  }

  return async function dispatchBroadcast({ broadcastId }) {
    const broadcast = await db.whatsAppBroadcast.findUnique({ where: { id: broadcastId } });
    if (!broadcast || broadcast.status !== 'SENDING') return;

    // Meta can pause or disable a template mid-campaign (low quality).
    const template = await loadTemplate(broadcast.templateName, broadcast.templateLanguage);
    if (!template || template.status !== 'APPROVED') {
      await pause(
        broadcast,
        template
          ? `Template "${broadcast.templateName}" is now ${template.status} in WhatsApp Manager.`
          : `Template "${broadcast.templateName}" (${broadcast.templateLanguage}) no longer exists.`,
      );
      return;
    }

    // Pace to Meta's daily limit instead of letting the excess fail.
    let take = CHUNK_SIZE;
    const { limit, used } = await quota(now());
    if (limit != null) {
      const room = Math.floor(limit * DAILY_LIMIT_SHARE) - used;
      if (room <= 0) {
        const pending = await db.whatsAppBroadcastRecipient.count({ where: { broadcastId, status: 'QUEUED' } });
        if (!pending) {
          await finish(broadcast);
          return;
        }
        await db.whatsAppBroadcast.updateMany({
          where: { id: broadcastId, status: 'SENDING' },
          data: {
            lastError: `Waiting: WhatsApp's daily limit (${limit.toLocaleString('en-IN')} people / 24h) is used up. Sending continues automatically.`,
          },
        });
        await schedule(JOB_TYPES.BROADCAST_DISPATCH, { broadcastId }, new Date(now().getTime() + LIMIT_WAIT_MS));
        return;
      }
      take = Math.min(CHUNK_SIZE, room);
    }

    const rows = await db.whatsAppBroadcastRecipient.findMany({
      where: { broadcastId, status: 'QUEUED' },
      orderBy: { id: 'asc' },
      take,
      include: { farmer: { select: FARMER_SELECT }, contact: { select: CONTACT_SELECT } },
    });
    if (!rows.length) {
      await finish(broadcast);
      return;
    }
    if (broadcast.lastError) {
      await db.whatsAppBroadcast.updateMany({ where: { id: broadcastId, status: 'SENDING' }, data: { lastError: null } });
    }

    let pauseReason = null;
    let backoff = false;
    const setRow = (id, data) => db.whatsAppBroadcastRecipient.update({ where: { id }, data });

    await runPool(rows, CONCURRENCY, async (row) => {
      if (pauseReason) return;
      const { count } = await db.whatsAppBroadcastRecipient.updateMany({
        where: { id: row.id, status: 'QUEUED' },
        data: { status: 'SENDING', attempts: { increment: 1 } },
      });
      if (!count) return;

      // Opted out or blocked after the broadcast was created.
      if (row.farmer?.blocked) {
        await setRow(row.id, { status: 'SKIPPED', error: 'Farmer account is blocked' });
        return;
      }
      if (row.farmer?.whatsappOptOutAt || row.contact?.whatsappOptOutAt) {
        await setRow(row.id, { status: 'SKIPPED', error: 'Opted out of WhatsApp updates' });
        return;
      }
      // Imported contacts only have a name; other farmer fields use the fallback.
      const person = row.farmer ?? (row.contact ? { name: row.contact.name } : null);

      try {
        const { waMessageId } = await client.sendTemplate(row.phone, {
          name: template.name,
          language: template.language,
          components: buildComponents(template, broadcast.variables, person),
        });
        await setRow(row.id, { status: 'SENT', waMessageId, sentAt: now(), errorCode: null, error: null });
      } catch (err) {
        const code = err.providerCode ?? null;
        if (err.reason === 'auth' || err.reason === 'config' || BROADCAST_PAUSE_CODES.has(code)) {
          // Not this farmer's fault: put the row back and stop the campaign.
          pauseReason = describeWhatsAppError(code) ?? err.message;
          await setRow(row.id, { status: 'QUEUED', attempts: row.attempts });
          return;
        }
        if (err.retryable) {
          backoff = true;
          const attempts = row.attempts + 1;
          await setRow(
            row.id,
            attempts >= MAX_RECIPIENT_ATTEMPTS
              ? { status: 'FAILED', errorCode: code, error: describeWhatsAppError(code) ?? err.message }
              : { status: 'QUEUED' },
          );
          return;
        }
        if (code === MARKETING_OPT_OUT_CODE && row.farmerId) {
          await db.farmer.update({ where: { id: row.farmerId }, data: { whatsappOptOutAt: now() } });
        }
        if (code === MARKETING_OPT_OUT_CODE && row.contactId) {
          await db.farmerContact.update({ where: { id: row.contactId }, data: { whatsappOptOutAt: now() } });
        }
        await setRow(row.id, {
          status: 'FAILED',
          errorCode: code,
          error: describeWhatsAppError(code) ?? err.message,
        });
      }
    });

    if (pauseReason) {
      await pause(broadcast, pauseReason);
      return;
    }
    const delay = backoff ? BACKOFF_DELAY_MS : NEXT_CHUNK_DELAY_MS;
    await schedule(JOB_TYPES.BROADCAST_DISPATCH, { broadcastId }, new Date(now().getTime() + delay));
  };
}

export default { createBroadcastDispatchHandler, CHUNK_SIZE };
