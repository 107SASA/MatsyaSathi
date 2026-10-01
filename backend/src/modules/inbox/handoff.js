import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import { enqueue } from '../../lib/jobQueue.js';
import { notifyAdmins } from '../admin-alerts/admin-alerts.service.js';
import { JOB_TYPES } from '../webhooks/jobTypes.js';

// Sent to the farmer when the handoff is triggered without a model reply
// (keyword request, AI failure). The farmer's language is unknown here.
export const HANDOFF_ACK_TEXT = [
  'Thank you. A Matsya Sathi team member will reply to you here soon.',
  'धन्यवाद। Matsya Sathi टीम का एक सदस्य जल्द ही यहाँ आपको जवाब देगा।',
  'ধন্যবাদ। Matsya Sathi দলের একজন সদস্য শীঘ্রই এখানে আপনাকে উত্তর দেবেন।',
].join('\n');

const inboxLink = (conversationId) => `/inbox?c=${conversationId}`;

/**
 * Move a BOT conversation to HANDOFF_REQUESTED, alert admins, and schedule the
 * SLA check. No-op (returns false) unless the conversation is still BOT, so a
 * human who already took over is never overridden.
 *
 * @param {string} conversationId
 * @param {{ reason: string, source: 'keyword'|'ai_tool'|'ai_refusal'|'ai_failure', ackFarmer?: boolean }} opts
 */
export async function requestHandoff(conversationId, { reason, source, ackFarmer = false }) {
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
          body: HANDOFF_ACK_TEXT,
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

export default { requestHandoff, checkHandoffSla, HANDOFF_ACK_TEXT };
