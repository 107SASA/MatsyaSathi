import { z } from 'zod';

export const dateRangeQuery = z
  .object({
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .strict()
  .refine((v) => !(v.from && v.to) || v.from <= v.to, {
    message: '`from` must be on or before `to`',
    path: ['from'],
  });

export const enquiriesTrendQuery = z
  .object({
    days: z.coerce.number().int().min(1).max(365).default(30),
  })
  .strict();

export const farmersTrendQuery = z
  .object({
    months: z.coerce.number().int().min(1).max(24).default(6),
  })
  .strict();

export const topDoctorsQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict();
