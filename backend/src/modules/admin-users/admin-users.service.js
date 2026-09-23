import bcrypt from 'bcrypt';

import { prisma } from '../../db/prisma.js';
import { conflict, forbidden, notFound } from '../../lib/httpError.js';
import { toSkipTake, paginated } from '../../lib/pagination.js';
import { adminPublicSelect } from '../auth/auth.service.js';
import { effectivePermissions, normalizePermissions } from '../../lib/adminPermissions.js';
import { resolveRoleProfile } from '../admin-roles/admin-roles.service.js';

// Same work factor as auth.service.js — a DB leak must never expose credentials.
const SALT_ROUNDS = 12;

function toAdminRow(row) {
  if (!row) return row;
  return { ...row, permissions: effectivePermissions(row) };
}

async function countSuperAdmins() {
  return prisma.adminUser.count({ where: { role: 'SUPER_ADMIN' } });
}

/** Admin: list / search admin users. */
export async function listAdminUsers({ q, role, roleProfileId, page, pageSize }) {
  const where = {};
  if (role) where.role = role;
  if (roleProfileId) where.roleProfileId = roleProfileId;
  if (q) {
    where.OR = [
      { userId: { contains: q, mode: 'insensitive' } },
      { email: { contains: q, mode: 'insensitive' } },
      { name: { contains: q, mode: 'insensitive' } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.adminUser.findMany({
      where,
      select: adminPublicSelect,
      orderBy: { createdAt: 'desc' },
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.adminUser.count({ where }),
  ]);

  return paginated(items.map(toAdminRow), total, { page, pageSize });
}

/** Admin: create a new admin user. */
export async function createAdminUser(actor, { userId, password, role, name, permissions, roleProfileId }) {
  const profile = await resolveRoleProfile(roleProfileId, role ?? 'SUPPORT_STAFF');
  const nextRole = profile?.privilege ?? role ?? 'SUPPORT_STAFF';
  if (actor.role !== 'SUPER_ADMIN' && nextRole === 'SUPER_ADMIN') {
    throw forbidden('Only a super admin can create another super admin.');
  }
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  try {
    const row = await prisma.adminUser.create({
      data: {
        userId,
        passwordHash,
        role: nextRole,
        permissions: normalizePermissions(nextRole, profile?.permissions ?? permissions),
        roleProfileId: profile?.id ?? null,
        ...(name ? { name } : {}),
      },
      select: adminPublicSelect,
    });
    return toAdminRow(row);
  } catch (err) {
    if (err.code === 'P2002') {
      throw conflict('An admin with that user ID already exists.');
    }
    throw err;
  }
}

/** Admin: update an admin user's role, permissions and/or password. */
export async function updateAdminUser(actor, id, { role, password, permissions, roleProfileId }) {
  const existing = await prisma.adminUser.findUnique({ where: { id } });
  if (!existing) throw notFound('Admin user not found.');

  const profile =
    roleProfileId !== undefined
      ? await resolveRoleProfile(roleProfileId, role ?? existing.role)
      : null;
  const nextRole = profile?.privilege ?? role ?? existing.role;

  if (actor.role !== 'SUPER_ADMIN' && (nextRole === 'SUPER_ADMIN' || existing.role === 'SUPER_ADMIN')) {
    throw forbidden('Only a super admin can change a super admin account.');
  }

  // Block demoting the final super admin — the console must keep one.
  if (
    nextRole !== 'SUPER_ADMIN' &&
    existing.role === 'SUPER_ADMIN' &&
    (await countSuperAdmins()) <= 1
  ) {
    throw conflict('At least one super admin must remain.');
  }

  const data = {};
  if (nextRole !== existing.role) data.role = nextRole;
  if (password) data.passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  if (profile) {
    data.roleProfileId = profile.id;
    data.permissions = normalizePermissions(nextRole, profile.permissions);
  } else if (permissions !== undefined || role) {
    data.permissions = normalizePermissions(nextRole, permissions ?? existing.permissions);
  }

  return toAdminRow(
    await prisma.adminUser.update({ where: { id }, data, select: adminPublicSelect }),
  );
}

/** Admin: delete an admin user. Cannot delete yourself or the last super admin. */
export async function deleteAdminUser(id, actingUserId) {
  if (id === actingUserId) {
    throw forbidden('You cannot delete your own admin account.');
  }

  const existing = await prisma.adminUser.findUnique({ where: { id } });
  if (!existing) throw notFound('Admin user not found.');

  if (existing.role === 'SUPER_ADMIN' && (await countSuperAdmins()) <= 1) {
    throw conflict('At least one super admin must remain.');
  }

  try {
    await prisma.adminUser.delete({ where: { id } });
  } catch (err) {
    if (err.code === 'P2025') throw notFound('Admin user not found.');
    throw err;
  }
}
