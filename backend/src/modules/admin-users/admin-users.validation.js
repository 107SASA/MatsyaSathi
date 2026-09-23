import { z } from 'zod';

import { paginationFields } from '../../lib/pagination.js';
import { adminUserId } from '../auth/auth.validation.js';

const role = z.enum(['SUPER_ADMIN', 'SUPPORT_STAFF']);
// Admin passwords: minimum 8 characters (mirrored in the dashboard form).
const password = z.string().min(8, 'password must be at least 8 characters').max(200);
const permissions = z.array(z.string().trim().min(1).max(40)).max(20).optional();
const roleProfileId = z.string().trim().min(1).optional();

export const listAdminUsersQuery = z
  .object({
    q: z.string().trim().min(1).max(120).optional(),
    role: role.optional(),
    roleProfileId: z.string().trim().min(1).optional(),
    ...paginationFields,
  })
  .strict();

export const adminUserIdParam = z.object({ id: z.string().min(1) }).strict();

export const createAdminUserSchema = z
  .object({
    userId: adminUserId,
    password,
    role: role.default('SUPPORT_STAFF'),
    name: z.string().trim().min(2).max(80).optional(),
    permissions,
    roleProfileId,
  })
  .strict();

export const updateAdminUserSchema = z
  .object({
    role: role.optional(),
    password: password.optional(),
    permissions,
    roleProfileId,
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'provide at least one field to update',
  });
