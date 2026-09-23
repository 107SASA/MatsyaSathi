import { z } from 'zod';

import { paginationFields } from '../../lib/pagination.js';

const id = z.string().min(1);

const languages = z
  .array(z.string().trim().min(1).max(40))
  .max(20)
  .transform((arr) => [...new Set(arr)]);

const url = z.string().trim().url().max(2000);
const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^\+?[1-9]\d{7,14}$/, 'phone must be a valid phone number'));
const email = z.string().trim().email().max(160);
const verificationStatus = z.enum(['PENDING', 'VERIFIED', 'REJECTED']);

export const listDoctorsQuery = z
  .object({
    q: z.string().trim().min(1).max(80).optional(),
    // Accepts a category id or a category slug.
    category: z.string().trim().min(1).max(80).optional(),
    // Admin filter: 'active' (default when omitted) keeps the public behaviour;
    // 'inactive' / 'all' let the back office see deactivated doctors.
    status: z.enum(['active', 'inactive', 'all']).optional(),
    ...paginationFields,
  })
  .strict();

export const doctorIdParam = z.object({ id }).strict();

export const createDoctorSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    qualification: z.string().trim().min(2).max(160),
    registrationNumber: z.string().trim().min(2).max(80).optional(),
    experienceYears: z.coerce.number().int().min(0).max(80),
    about: z.string().trim().max(4000).optional(),
    photoUrl: url.optional(),
    phone,
    email: email.optional(),
    verificationStatus: verificationStatus.optional(),
    languages: languages.optional().default([]),
    categoryIds: z.array(id).max(30).optional().default([]),
  })
  .strict();

export const updateDoctorSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    qualification: z.string().trim().min(2).max(160).optional(),
    registrationNumber: z.string().trim().min(2).max(80).optional(),
    experienceYears: z.coerce.number().int().min(0).max(80).optional(),
    about: z.string().trim().max(4000).nullable().optional(),
    photoUrl: url.nullable().optional(),
    phone: phone.optional(),
    email: email.nullable().optional(),
    verificationStatus: verificationStatus.optional(),
    languages: languages.optional(),
    isActive: z.boolean().optional(),
    categoryIds: z.array(id).max(30).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'provide at least one field to update',
  });
