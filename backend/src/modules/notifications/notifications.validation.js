import { z } from 'zod';

import { paginationFields } from '../../lib/pagination.js';

const audience = z.enum(['ALL', 'FARMERS', 'DOCTORS']);
const title = z.string().trim().min(2, 'title is too short').max(120);
const body = z.string().trim().min(1).max(2000);
// Geo-targeting values are matched against Farmer.state / Farmer.district.
const geo = z.string().trim().min(2).max(80);

export const listNotificationsQuery = z
  .object({
    q: z.string().trim().min(1).max(80).optional(),
    audience: audience.optional(),
    status: z.enum(['sent', 'draft']).optional(),
    ...paginationFields,
  })
  .strict();

export const notificationIdParam = z.object({ id: z.string().min(1) }).strict();

export const createNotificationSchema = z
  .object({
    title,
    body,
    // SOW: push notifications go to farmers only (all, or segmented by location).
    audience: z.enum(['FARMERS']).default('FARMERS'),
    // Optional geo-targeting. `district` requires `state` (a bare district is
    // ambiguous across the country).
    state: geo.optional(),
    district: geo.optional(),
    // When true (the default) the notification is broadcast immediately.
    send: z.boolean().default(true),
  })
  .strict()
  .refine((v) => !v.district || v.state, {
    path: ['state'],
    message: 'state is required when district is set',
  });

export const updateNotificationSchema = z
  .object({
    title: title.optional(),
    body: body.optional(),
    audience: z.enum(['FARMERS']).optional(),
    // `null` clears a geo filter; a string narrows it.
    state: geo.nullable().optional(),
    district: geo.nullable().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'provide at least one field to update',
  });

// --- Farmer-facing (in-app delivery) ---

export const listMyNotificationsQuery = z.object({ ...paginationFields }).strict();

export const markReadSchema = z
  .object({
    // Omit `ids` (or send []) to mark every notification in the farmer's feed as
    // read; otherwise only the listed ids are marked.
    ids: z.array(z.string().min(1)).max(500).optional(),
  })
  .strict();
