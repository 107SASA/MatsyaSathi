import { z } from 'zod';

import { paginationFields } from '../../lib/pagination.js';

export const CONVERSATION_STATUSES = /** @type {const} */ ([
  'BOT',
  'HANDOFF_REQUESTED',
  'HUMAN',
  'RESOLVED',
]);

// WhatsApp caps a text message body at 4096 characters.
const WA_TEXT_MAX = 4096;

export const listConversationsQuery = z
  .object({
    status: z.enum(CONVERSATION_STATUSES).optional(),
    // "me", "unassigned", or an AdminUser id.
    assignee: z.string().trim().min(1).max(64).optional(),
    q: z.string().trim().max(100).optional(),
    ...paginationFields,
  })
  .strict();

export const conversationIdParam = z.object({ id: z.string().min(1).max(64) }).strict();

export const listMessagesQuery = z
  .object({
    // Id of the oldest message already loaded; returns messages before it.
    before: z.string().min(1).max(64).optional(),
    limit: z.coerce.number().int().positive().max(100).default(30),
  })
  .strict();

export const replySchema = z
  .object({
    body: z.string().trim().min(1, 'Message cannot be empty').max(WA_TEXT_MAX),
  })
  .strict();

export const assignSchema = z
  .object({
    // null unassigns.
    adminId: z.string().min(1).max(64).nullable(),
  })
  .strict();
