import { z } from 'zod';

import { paginationFields } from '../../lib/pagination.js';

const gender = z.enum(['MALE', 'FEMALE', 'OTHER']);
const shortText = z.string().trim().min(1).max(120);
const positive = z.coerce.number().positive().max(1_000_000);
const photoUrl = z
  .union([z.string().trim().max(2000), z.literal(''), z.null()])
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;
    if (v === '' || v === null) return null;
    return v;
  })
  .refine((v) => v === undefined || v === null || /^https?:\/\/[^\s]+$/i.test(v), {
    message: 'photoUrl must be a valid URL (http/https)',
  });

// Full profile — used for farmer self-onboarding (POST /farmers/me).
// NOTE: phone is intentionally absent; it is taken from the verified JWT.
export const createFarmerProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    gender,
    state: shortText,
    district: shortText,
    village: shortText,
    species: shortText,
    pondSize: positive,
    stockingDensity: positive,
    photoUrl,
  })
  .strict();

// Partial profile — used for PATCH /farmers/me. phone / blocked cannot be set here.
export const updateFarmerProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    gender: gender.optional(),
    state: shortText.optional(),
    district: shortText.optional(),
    village: shortText.optional(),
    species: shortText.optional(),
    pondSize: positive.optional(),
    stockingDensity: positive.optional(),
    photoUrl,
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'provide at least one field to update',
  });

export const listFarmersQuery = z
  .object({
    // matches name / phone / village (case-insensitive contains)
    q: z.string().trim().min(1).max(80).optional(),
    state: z.string().trim().min(1).max(120).optional(),
    district: z.string().trim().min(1).max(120).optional(),
    blocked: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    ...paginationFields,
  })
  .strict();

// Combined list: registered farmers + roster entries not signed up yet.
export const listFarmerDirectoryQuery = z
  .object({
    q: z.string().trim().min(1).max(80).optional(),
    state: z.string().trim().min(1).max(120).optional(),
    blocked: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    // registered = app users only, pending = roster entries not signed up yet
    registration: z.enum(['registered', 'pending']).optional(),
    ...paginationFields,
  })
  .strict();

// Imported roster (FarmerContact) — people who have not registered yet.
export const listFarmerContactsQuery = z
  .object({
    // matches name / phone (case-insensitive contains)
    q: z.string().trim().min(1).max(80).optional(),
    source: z.string().trim().min(1).max(200).optional(),
    converted: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    ...paginationFields,
  })
  .strict();

export const pushTokenSchema = z
  .object({
    pushToken: z.union([z.string().trim().min(20).max(200), z.null()]),
  })
  .strict();

export const farmerIdParam = z.object({ id: z.string().min(1) }).strict();

export const blockFarmerSchema = z.object({ blocked: z.boolean() }).strict();

// POST /farmers/contacts/import (multipart: file + these text fields).
export const importRosterSchema = z
  .object({
    // Preview first: "true" only reports what would happen.
    dryRun: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
    source: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

// GET /farmers/export?type=all|farmers|contacts
export const exportFarmersQuery = z
  .object({ type: z.enum(['all', 'farmers', 'contacts']).default('farmers') })
  .strict();
