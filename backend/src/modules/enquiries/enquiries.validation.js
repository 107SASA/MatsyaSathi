import { z } from 'zod';

import { paginationFields } from '../../lib/pagination.js';

const id = z.string().min(1);
const optionalId = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  id.optional(),
);

// POST /enquiries — logged when a farmer taps "Enquire on WhatsApp", BEFORE the
// app opens the free wa.me deep link. farmerId is NEVER accepted from the client;
// it comes from the verified JWT. `messagePreview` is the pre-filled WhatsApp
// text (doctor name + category + farmer name/location/species), capped generously
// so the whole enquiry is captured for the admin dashboard.
export const createEnquirySchema = z
  .object({
    doctorId: id,
    categoryId: optionalId,
    messagePreview: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .default('Enquire on WhatsApp'),
  })
  .strict();

export const listEnquiriesQuery = z
  .object({
    q: z.string().trim().min(1).optional(),
    doctorId: optionalId,
    farmerId: optionalId,
    categoryId: optionalId,
    status: z.enum(['PENDING', 'RESOLVED']).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    ...paginationFields,
  })
  .strict()
  .refine((v) => !(v.from && v.to) || v.from <= v.to, {
    message: '`from` must be on or before `to`',
    path: ['from'],
  });

export const enquiryIdParam = z.object({ id }).strict();

export const listMineQuery = z.object({ ...paginationFields }).strict();

export const rateEnquirySchema = z
  .object({
    rating: z.coerce.number().int().min(1).max(5),
  })
  .strict();

export const updateEnquirySchema = z
  .object({
    status: z.enum(['PENDING', 'RESOLVED']).optional(),
    doctorId: id.optional(),
  })
  .strict()
  .refine((v) => v.status !== undefined || v.doctorId !== undefined, {
    message: 'Provide status and/or doctorId',
  });
