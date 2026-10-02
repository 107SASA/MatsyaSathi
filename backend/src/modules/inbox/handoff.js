import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import { enqueue } from '../../lib/jobQueue.js';
import { notifyAdmins } from '../admin-alerts/admin-alerts.service.js';
import { JOB_TYPES } from '../webhooks/jobTypes.js';

// Sent to the farmer when the handoff is triggered without a model reply.
// Keyed by reply language (see detectReplyLanguage in aiAgent.js).
export const ACK_TEXTS = Object.freeze({
  // Keyword request for a person, AI refusal or failure.
  handoff: {
    latin: 'Thank you. A Matsya Sathi team member will reply to you here soon.',
    hindi: 'धन्यवाद। Matsya Sathi टीम का एक सदस्य जल्द ही यहाँ आपको जवाब देगा।',
    bengali: 'ধন্যবাদ। Matsya Sathi দলের একজন সদস্য শীঘ্রই এখানে আপনাকে উত্তর দেবেন।',
  },
  // The AI could not answer (bad/expired API key, no credits, provider down).
  failure: {
    latin: 'Thank you, we have received your message. A Matsya Sathi team member will look into it and reply to you here soon.',
    hindi: 'धन्यवाद, हमें आपका संदेश मिल गया है। Matsya Sathi टीम का एक सदस्य इसे देखकर जल्द ही यहाँ आपको जवाब देगा।',
    bengali: 'ধন্যবাদ, আমরা আপনার বার্তাটি পেয়েছি। Matsya Sathi দলের একজন সদস্য এটি দেখে শীঘ্রই এখানে আপনাকে উত্তর দেবেন।',
  },
  // The farmer sent a photo, video, voice note or document.
  media: {
    latin: 'Thank you, we have received your file. A Matsya Sathi team member will look into it and reply to you here soon.',
    hindi: 'धन्यवाद, हमें आपकी फ़ाइल मिल गई है। Matsya Sathi टीम का एक सदस्य इसे देखकर जल्द ही यहाँ आपको जवाब देगा।',
    bengali: 'ধন্যবাদ, আমরা আপনার ফাইলটি পেয়েছি। Matsya Sathi দলের একজন সদস্য এটি দেখে শীঘ্রই এখানে আপনাকে উত্তর দেবেন।',
  },
});

/** One language when known, else all three (farmer has written no text yet). */
export function ackText(kind, language) {
  const texts = ACK_TEXTS[kind];
  return texts[language] ?? [texts.latin, texts.hindi, texts.bengali].join('\n');
}

// Used when the farmer's language is unknown (e.g. the AI job died).
export const HANDOFF_ACK_TEXT = ackText('handoff', null);

const inboxLink = (conversationId) => `/inbox?c=${conversationId}`;

/**
 * Move a BOT conversation to HANDOFF_REQUESTED, alert admins, and schedule the
 * SLA check. No-op (returns false) unless the conversation is still BOT, so a
 * human who already took over is never overridden.
 *
 * @param {string} conversationId
 * @param {{ reason: string, source: 'keyword'|'media'|'ai_tool'|'ai_refusal'|'ai_failure', ackFarmer?: boolean, ackBody?: string }} opts
 */
export async function requestHandoff(
  conversationId,
  { reason, source, ackFarmer = false, ackBody = HANDOFF_ACK_TEXT },
) {
  const now = new Date();

  const moved = await prisma.$transaction(async (tx) => {
    const { count } = await tx.conversation.updateMany({
      where: { id: conversationId, status: 'BOT' },
      data: { status: 'HANDOFF_REQUESTED', handoffRequestedAt: now },
    });
    if (!count) return false;

    if (ackFarmer) {
      const ack = await tx.message.create({
        data: {
          conversationId,
          direction: 'OUTBOUND',
          author: 'SYSTEM',
          body: ackBody,
          status: 'QUEUED',
          createdAt: now,
        },
        select: { id: true },
      });
      await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: now } });
      await enqueue(JOB_TYPES.SEND, { messageId: ack.id }, now, { client: tx });
    }

    await enqueue(
      JOB_TYPES.HANDOFF_SLA,
      { conversationId, handoffRequestedAt: now.toISOString() },
      new Date(now.getTime() + config.whatsapp.handoffSlaMs),
      { client: tx },
    );
    return true;
  });

  if (!moved) return false;

  // notifyAdmins never throws; a missed alert must not undo the handoff.
  await notifyAdmins({
    type: 'WHATSAPP_HANDOFF',
    title: 'A farmer needs a WhatsApp agent',
    body: reason,
    linkPath: inboxLink(conversationId),
    entityId: conversationId,
  });
  logger.info('whatsapp.handoff.requested', { conversationId, source });
  return true;
}

/**
 * HANDOFF_SLA job: alert again if nobody has answered since the handoff.
 * Stale jobs (a newer handoff, or the thread was resolved) do nothing.
 */
export async function checkHandoffSla({ conversationId, handoffRequestedAt }) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { status: true, handoffRequestedAt: true },
  });
  if (!conversation || conversation.status === 'RESOLVED') return;
  if (conversation.handoffRequestedAt?.toISOString() !== handoffRequestedAt) return;

  const agentReplies = await prisma.message.count({
    where: { conversationId, author: 'AGENT', createdAt: { gt: new Date(handoffRequestedAt) } },
  });
  if (agentReplies) return;

  const minutes = Math.round(config.whatsapp.handoffSlaMs / 60_000);
  await notifyAdmins({
    type: 'WHATSAPP_HANDOFF',
    title: `WhatsApp handoff unanswered for ${minutes} min`,
    body: 'A farmer was handed to the team and has not had a reply yet.',
    linkPath: inboxLink(conversationId),
    entityId: conversationId,
  });
  logger.warn('whatsapp.handoff.sla_breached', { conversationId, minutes });
}

export default { requestHandoff, checkHandoffSla, HANDOFF_ACK_TEXT, ACK_TEXTS, ackText };
