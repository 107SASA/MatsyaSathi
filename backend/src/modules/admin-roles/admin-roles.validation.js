import { z } from 'zod';

const permissions = z.array(z.string().trim().min(1).max(40)).max(20);

export const createRoleSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    permissions: permissions.optional(),
  })
  .strict();

export const updateRoleSchema = z
  .object({
    name: z.string().trim().min(2).max(60).optional(),
    permissions: permissions.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'provide at least one field to update' });

export const roleIdParam = z.object({ id: z.string().min(1) }).strict();
