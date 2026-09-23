import { z } from 'zod';

// Accept digits with an optional leading "+", tolerate spaces/dashes on input
// and normalise them away. 8-15 digits covers international E.164 numbers.
const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .pipe(
    z
      .string()
      .regex(/^\+?[1-9]\d{7,14}$/, 'phone must be a valid phone number'),
  );

// `.strict()` on every schema so unknown / unexpected fields are rejected
// with a 400 instead of being silently ignored.
export const otpRequestSchema = z
  .object({
    phone,
  })
  .strict();

export const otpVerifySchema = z
  .object({
    phone,
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'code must be 6 digits'),
  })
  .strict();

export const adminUserId = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z][a-z0-9._-]{2,39}$/,
    'userId must start with a letter and be 3–40 characters (letters, numbers, . _ -)',
  );

export const adminLoginSchema = z
  .object({
    userId: adminUserId,
    password: z.string().min(1, 'password is required'),
  })
  .strict();

export const refreshSchema = z
  .object({
    refreshToken: z.string().min(1, 'refreshToken is required'),
  })
  .strict();

export const updateAdminProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .max(80)
      .optional()
      .transform((v) => (v === undefined ? undefined : v === '' ? null : v))
      .refine((v) => v === undefined || v === null || v.length >= 2, {
        message: 'name must be at least 2 characters',
      }),
    language: z.enum(['en', 'hi', 'te']).optional(),
    emailNotifications: z.boolean().optional(),
    pushNotifications: z.boolean().optional(),
    smsAlerts: z.boolean().optional(),
    darkMode: z.boolean().optional(),
    autoRefresh: z.boolean().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'provide at least one field to update',
  });

export const changeAdminPasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'currentPassword is required'),
    newPassword: z
      .string()
      .min(8, 'newPassword must be at least 8 characters')
      .max(200),
  })
  .strict();
