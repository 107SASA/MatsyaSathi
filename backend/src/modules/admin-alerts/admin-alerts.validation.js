import { z } from 'zod';

import { paginationFields } from '../../lib/pagination.js';

export const ADMIN_ALERT_TYPES = /** @type {const} */ ([
  'CONSULTATION',
  'FARMER_REGISTERED',
  'ENQUIRY_UPDATED',
  'LEARNING_UPLOADED',
  'FARMER_ISSUE',
  'SYSTEM',
  'WHATSAPP_HANDOFF',
]);

export const listAdminAlertsQuery = z
  .object({
    type: z
      .enum([
        'CONSULTATION',
        'FARMER_REGISTERED',
        'ENQUIRY_UPDATED',
        'LEARNING_UPLOADED',
        'FARMER_ISSUE',
        'SYSTEM',
        'WHATSAPP_HANDOFF',
      ])
      .optional(),
    unread: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === 'true')),
    ...paginationFields,
  })
  .strict();

export const adminAlertIdParam = z.object({ id: z.string().min(1) }).strict();
