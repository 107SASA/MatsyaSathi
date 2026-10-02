import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import { enqueue } from '../../lib/jobQueue.js';
import { JOB_TYPES } from './jobTypes.js';

// Meta status callback -> our MessageStatus.
const STATUS_MAP = Object.freeze({
  sent: 'SENT',
  delivered: 'DELIVERED',
  read: 'READ',
  failed: 'FAILED',
});

// Callbacks can arrive out of order; only ever move a message forward.
const ADVANCES_FROM = Object.freeze({
  SENT: ['QUEUED'],
  DELIVERED: ['QUEUED', 'SENT'],
  READ: ['QUEUED', 'SENT', 'DELIVERED'],
  FAILED: ['QUEUED', 'SENT'],
});

/**
 * Handle a verified WhatsApp Cloud API webhook payload. The caller must have
 * already checked the signature and switched the RLS context to SERVICE.
 */
export async function processWhatsAppWebhook(body) {
  if (body?.object !== 'whatsapp_business_account') return;

  for (const entry of body.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      if (change?.field !== 'messages') continue;
      const value = change.value ?? {};

      // Ignore events for another number on the same Meta app.
      const ourNumberId = config.whatsapp.phoneNumberId;
      if (ourNumberId && value.metadata?.phone_number_id !== ourNumberId) continue;

      for (const message of value.messages ?? []) {
        await recordInbound(message);
      }
      for (const status of value.statuses ?? []) {
        await applyStatus(status);
      }
    }
  }
}

/** Human-readable body for any inbound message type. */
function bodyOf(message) {
  const type = message.type ?? 'unknown';
  switch (type) {
    case 'text':
      return message.text?.body ?? '';
    case 'button':
      return message.button?.text ?? '[button]';
    case 'interactive':
      return (
        message.interactive?.button_reply?.title ??
        message.interactive?.list_reply?.title ??
        '[interactive]'
      );
    case 'image':
    case 'video':
    case 'document':
    case 'audio':
    case 'sticker':
      // Attachments: the caption is the text; the file itself is in media fields.
      return message[type]?.caption ?? '';
    case 'location': {
      const { name, address, latitude, longitude } = message.location ?? {};
      const parts = [name, address, latitude != null ? `📍 ${latitude}, ${longitude}` : null];
      return parts.filter(Boolean).join('\n') || '[location]';
    }
    default:
      return `[${type}]`;
  }
}

const MEDIA_TYPES = Object.freeze({
  image: 'IMAGE',
  video: 'VIDEO',
  audio: 'AUDIO',
  document: 'DOCUMENT',
  sticker: 'STICKER',
});

/** Attachment columns for an inbound media message, else {}. */
function mediaOf(message) {
  const mediaType = MEDIA_TYPES[message.type];
  const media = mediaType ? message[message.type] : null;
  if (!media?.id) return {};
  return {
    mediaType,
    waMediaId: String(media.id),
    mediaMime: media.mime_type ? String(media.mime_type) : null,
    mediaFileName: media.filename ? String(media.filename).slice(0, 255) : null,
  };
}

/** Farmer.phone is stored as entered, so try the common Indian spellings. */
function phoneCandidates(digits) {
  const candidates = new Set([`+${digits}`, digits]);
  if (digits.startsWith('91') && digits.length === 12) {
    const local = digits.slice(2);
    candidates.add(local);
    candidates.add(`0${local}`);
  }
  return [...candidates];
}

async function recordInbound(message) {
  const digits = String(message?.from ?? '').replace(/\D/g, '');
  const waMessageId = message?.id ? String(message.id) : '';
  if (!digits || !waMessageId) return;

  const waContactId = `+${digits}`;
  const seconds = Number(message.timestamp);
  const at = Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : new Date();

  const inbound = await prisma.$transaction(async (tx) => {
    const farmer = await tx.farmer.findFirst({
      where: { phone: { in: phoneCandidates(digits) } },
      select: { id: true },
    });

    const conversation = await tx.conversation.upsert({
      where: { waContactId },
      create: { waContactId, farmerId: farmer?.id ?? null },
      update: farmer ? { farmerId: farmer.id } : {},
      select: { id: true, status: true, assignedToId: true },
    });

    // ON CONFLICT DO NOTHING on waMessageId: Meta retries deliveries, and a
    // unique-violation exception would abort this transaction.
    const [created] = await tx.message.createManyAndReturn({
      data: [
        {
          conversationId: conversation.id,
          direction: 'INBOUND',
          author: 'FARMER',
          body: bodyOf(message),
          ...mediaOf(message),
          waMessageId,
          status: 'DELIVERED',
          createdAt: at,
        },
      ],
      skipDuplicates: true,
      select: { id: true },
    });

    if (!created) {
      logger.info('whatsapp.webhook.duplicate', { waMessageId });
      return null;
    }

    const updated = await tx.conversation.update({
      where: { id: conversation.id },
      select: { status: true },
      data: {
        lastInboundAt: at,
        lastMessageAt: at,
        unreadCount: { increment: 1 },
        // A new message reopens a resolved thread: back to its assigned
        // agent if it has one (the AI stays off), else the bot picks it up.
        ...(conversation.status === 'RESOLVED'
          ? { status: conversation.assignedToId ? 'HUMAN' : 'BOT' }
          : {}),
      },
    });

    logger.info('whatsapp.webhook.inbound', {
      waMessageId,
      conversationId: conversation.id,
      messageId: created.id,
      type: message.type,
    });
    return {
      conversationId: conversation.id,
      messageId: created.id,
      status: updated.status,
      farmerId: farmer?.id ?? null,
      hasMedia: Boolean(mediaOf(message).waMediaId),
    };
  });

  // Meta's download links expire within minutes: copy the file right away.
  if (inbound?.hasMedia) {
    await enqueue(JOB_TYPES.MEDIA_FETCH, { messageId: inbound.messageId }).catch((err) => {
      logger.warn('whatsapp.media_fetch.enqueue_failed', {
        messageId: inbound.messageId,
        err: err.message,
      });
    });
  }

  if (inbound?.farmerId) {
    await linkRecentEnquiries(inbound.farmerId, inbound.conversationId).catch((err) => {
      logger.warn('whatsapp.enquiry_link.failed', {
        conversationId: inbound.conversationId,
        err: err.message,
      });
    });
  }

  // Outside the ingest transaction and never throwing: the farmer's message is
  // already stored, and a failed enqueue only means no AI reply this time.
  if (inbound?.status === 'BOT' && config.whatsapp.aiMode === 'live') {
    await enqueue(JOB_TYPES.AI_REPLY, {
      conversationId: inbound.conversationId,
      messageId: inbound.messageId,
    }).catch((err) => {
      logger.warn('whatsapp.ai_reply.enqueue_failed', {
        conversationId: inbound.conversationId,
        err: err.message,
      });
    });
  }
}

// The app logs an Enquiry, then opens WhatsApp to the company number; the
// farmer's first message usually lands within minutes.
const ENQUIRY_LINK_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Attach the farmer's recent unlinked enquiries to this conversation. */
async function linkRecentEnquiries(farmerId, conversationId) {
  const { count } = await prisma.enquiry.updateMany({
    where: {
      farmerId,
      conversationId: null,
      createdAt: { gte: new Date(Date.now() - ENQUIRY_LINK_WINDOW_MS) },
    },
    data: { conversationId },
  });
  if (count) logger.info('whatsapp.enquiry_linked', { conversationId, count });
}

async function applyStatus(status) {
  const next = STATUS_MAP[status?.status];
  const waMessageId = status?.id ? String(status.id) : '';
  if (!next || !waMessageId) return;

  const { count } = await prisma.message.updateMany({
    where: { waMessageId, status: { in: ADVANCES_FROM[next] } },
    data: { status: next },
  });

  if (next === 'FAILED') {
    logger.warn('whatsapp.status.failed', {
      waMessageId,
      code: status.errors?.[0]?.code ?? null,
    });
  } else {
    logger.info('whatsapp.status', { waMessageId, status: next, updated: count });
  }
}

export default { processWhatsAppWebhook };
