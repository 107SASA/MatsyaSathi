import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import { randomUUID } from 'node:crypto';

import { registerJobHandler } from '../../lib/jobQueue.js';
import * as spaces from '../../lib/spaces.js';
import * as whatsappCloud from '../../lib/whatsappCloud.js';
import { extensionForMime, INBOUND_MAX_BYTES } from '../../lib/whatsappMedia.js';
import { handoffAfterAiFailure, runAiReply } from '../inbox/aiAgent.js';
import { checkHandoffSla } from '../inbox/handoff.js';
import { createBroadcastDispatchHandler } from '../broadcasts/broadcasts.jobs.js';
import { JOB_TYPES } from './jobTypes.js';

export { JOB_TYPES };

// Template parameters may not contain newlines/tabs or >4 consecutive spaces.
const TEMPLATE_PARAM_MAX = 1024;
function toTemplateParam(text) {
  return String(text).replace(/\s+/g, ' ').trim().slice(0, TEMPLATE_PARAM_MAX);
}

function permanent(message) {
  const err = new Error(message);
  err.retryable = false;
  return err;
}

/**
 * Build the `whatsapp.send` handler. Dependencies are injectable for tests.
 * Free-form text when the contact wrote in within 24h, else the configured
 * approved template with the message text as its {{1}} parameter.
 * Attachments are uploaded to Meta and sent by media id - only inside the
 * 24h window (templates carry text only).
 */
export function createSendHandler({
  db = prisma,
  client = whatsappCloud,
  storage = spaces,
  now = () => new Date(),
  template = config.whatsapp.template,
} = {}) {
  return async function sendWhatsAppMessage({ messageId }) {
    const message = await db.message.findUnique({
      where: { id: messageId },
      include: { conversation: { select: { waContactId: true, lastInboundAt: true } } },
    });
    if (!message) {
      logger.warn('whatsapp.send.missing', { messageId });
      return;
    }
    // Idempotent: a reclaimed/retried job must not send twice.
    if (message.direction !== 'OUTBOUND' || message.status !== 'QUEUED') return;

    const { waContactId, lastInboundAt } = message.conversation;
    const inWindow = whatsappCloud.isWithinServiceWindow(lastInboundAt, now());

    let result;
    let path;
    try {
      if (message.mediaType) {
        if (!inWindow) {
          throw permanent("Attachments can only be sent within 24h of the farmer's last message");
        }
        const buffer = await storage.getObjectBuffer(message.mediaKey);
        const mediaId = await client.uploadMedia({
          buffer,
          mime: message.mediaMime,
          fileName: message.mediaFileName,
        });
        result = await client.sendMedia(waContactId, {
          type: message.mediaType,
          mediaId,
          caption: message.body,
          fileName: message.mediaFileName,
        });
        path = 'media';
      } else if (inWindow) {
        result = await client.sendText(waContactId, message.body);
        path = 'text';
      } else {
        if (!template?.name) {
          throw permanent('Outside the 24h window and WHATSAPP_TEMPLATE_NAME is not set');
        }
        result = await client.sendTemplate(waContactId, {
          name: template.name,
          language: template.language,
          components: [
            { type: 'body', parameters: [{ type: 'text', text: toTemplateParam(message.body) }] },
          ],
        });
        path = 'template';
      }
    } catch (err) {
      if (err.retryable === false) await markFailed(db, messageId);
      throw err;
    }

    await db.message.update({
      where: { id: messageId },
      data: { status: 'SENT', waMessageId: result.waMessageId },
    });
    logger.info('whatsapp.send.recorded', {
      messageId,
      waMessageId: result.waMessageId,
      path,
    });
  };
}

/**
 * `whatsapp.media_fetch`: copy a farmer's attachment from Meta into the
 * private bucket. Meta's download URLs expire, so this runs right after ingest.
 */
export function createMediaFetchHandler({ db = prisma, client = whatsappCloud, storage = spaces } = {}) {
  return async function fetchWhatsAppMedia({ messageId }) {
    const message = await db.message.findUnique({
      where: { id: messageId },
      select: { id: true, waMediaId: true, mediaKey: true, mediaFailed: true },
    });
    if (!message?.waMediaId || message.mediaKey || message.mediaFailed) return;

    if (config.whatsapp.mode === 'mock') {
      logger.info('whatsapp.media_fetch.mock_skipped', { messageId });
      return;
    }

    const { buffer, mime, size } = await client.downloadMedia(message.waMediaId, {
      maxBytes: INBOUND_MAX_BYTES,
    });
    const objectKey = `whatsapp/inbound/${randomUUID()}.${extensionForMime(mime)}`;
    await storage.uploadPrivateObject({ buffer, objectKey, mime });
    await db.message.update({
      where: { id: messageId },
      data: { mediaKey: objectKey, mediaMime: mime, mediaSize: size },
    });
    logger.info('whatsapp.media_fetch.stored', { messageId, size });
  };
}

function markMediaFailed(messageId) {
  return prisma.message.updateMany({
    where: { id: messageId, mediaKey: null },
    data: { mediaFailed: true },
  });
}

async function markFailed(db, messageId) {
  await db.message.updateMany({
    where: { id: messageId, status: 'QUEUED' },
    data: { status: 'FAILED' },
  });
}

export function registerWhatsAppJobs() {
  registerJobHandler(JOB_TYPES.SEND, createSendHandler(), {
    // Retries exhausted: surface the failure on the message itself.
    onDead: ({ messageId }) => markFailed(prisma, messageId),
  });

  registerJobHandler(JOB_TYPES.AI_REPLY, runAiReply, {
    // A chat reply goes stale fast: one retry, then hand the farmer to a human.
    maxAttempts: 2,
    onDead: handoffAfterAiFailure,
  });

  registerJobHandler(JOB_TYPES.HANDOFF_SLA, checkHandoffSla);

  registerJobHandler(JOB_TYPES.MEDIA_FETCH, createMediaFetchHandler(), {
    // Too large, deleted on the phone, or Meta kept failing: show it as unavailable.
    onDead: ({ messageId }) => markMediaFailed(messageId),
  });

  // Failures here are DB/template-lookup errors: the job retries with backoff
  // and resumes from the first still-QUEUED recipient.
  registerJobHandler(JOB_TYPES.BROADCAST_DISPATCH, createBroadcastDispatchHandler());
}

export default { JOB_TYPES, createSendHandler, createMediaFetchHandler, registerWhatsAppJobs };
