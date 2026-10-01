import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import { registerJobHandler } from '../../lib/jobQueue.js';
import * as whatsappCloud from '../../lib/whatsappCloud.js';
import { handoffAfterAiFailure, runAiReply } from '../inbox/aiAgent.js';
import { checkHandoffSla } from '../inbox/handoff.js';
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
 */
export function createSendHandler({
  db = prisma,
  client = whatsappCloud,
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
    try {
      if (inWindow) {
        result = await client.sendText(waContactId, message.body);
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
      path: inWindow ? 'text' : 'template',
    });
  };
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
}

export default { JOB_TYPES, createSendHandler, registerWhatsAppJobs };
