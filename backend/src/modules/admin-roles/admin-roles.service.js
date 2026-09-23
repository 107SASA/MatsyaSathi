import { prisma } from '../../db/prisma.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/httpError.js';
import { slugify } from '../../lib/slugify.js';
import {
  ALL_MODULE_KEYS,
  DEFAULT_STAFF_MODULES,
  normalizePermissions,
} from '../../lib/adminPermissions.js';

export const SYSTEM_SLUGS = Object.freeze({
  SUPER_ADMIN: 'super-admin',
  SUPPORT_STAFF: 'support-staff',
});

export function serializeRole(row, userCount = 0) {
  if (!row) return row;
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    isSystem: row.isSystem,
    privilege: row.privilege,
    permissions:
      row.privilege === 'SUPER_ADMIN' ? [...ALL_MODULE_KEYS] : (row.permissions ?? []),
    userCount: row._count?.users ?? userCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listRoles() {
  const rows = await prisma.adminRoleProfile.findMany({
    include: { _count: { select: { users: true } } },
    orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
  });
  return { items: rows.map((r) => serializeRole(r)) };
}

export async function getRole(id) {
  const row = await prisma.adminRoleProfile.findUnique({
    where: { id },
    include: { _count: { select: { users: true } } },
  });
  if (!row) throw notFound('Role not found.');
  return serializeRole(row);
}

export async function createRole({ name, permissions }) {
  const slug = slugify(name);
  if (!slug) throw badRequest('Provide a valid role name.');
  if (Object.values(SYSTEM_SLUGS).includes(slug)) {
    throw conflict('That name is reserved for a built-in role.');
  }
  try {
    const row = await prisma.adminRoleProfile.create({
      data: {
        name: name.trim(),
        slug,
        isSystem: false,
        privilege: 'SUPPORT_STAFF',
        permissions: normalizePermissions('SUPPORT_STAFF', permissions ?? DEFAULT_STAFF_MODULES),
      },
      include: { _count: { select: { users: true } } },
    });
    return serializeRole(row);
  } catch (err) {
    if (err.code === 'P2002') throw conflict('A role with that name already exists.');
    throw err;
  }
}

export async function updateRole(id, { name, permissions }) {
  const existing = await prisma.adminRoleProfile.findUnique({ where: { id } });
  if (!existing) throw notFound('Role not found.');

  const data = {};
  if (name && !existing.isSystem) {
    const slug = slugify(name);
    if (!slug) throw badRequest('Provide a valid role name.');
    data.name = name.trim();
    data.slug = slug;
  }
  if (permissions) {
    if (existing.privilege === 'SUPER_ADMIN') {
      data.permissions = [...ALL_MODULE_KEYS];
    } else {
      data.permissions = normalizePermissions('SUPPORT_STAFF', permissions);
    }
  }

  if (!Object.keys(data).length) throw badRequest('Provide at least one field to update.');

  let row;
  try {
    row = await prisma.adminRoleProfile.update({
      where: { id },
      data,
      include: { _count: { select: { users: true } } },
    });
  } catch (err) {
    if (err.code === 'P2002') throw conflict('A role with that name already exists.');
    throw err;
  }

  if (data.permissions) {
    await prisma.adminUser.updateMany({
      where: { roleProfileId: id },
      data: { permissions: data.permissions },
    });
  }

  return serializeRole(row);
}

export async function deleteRole(id) {
  const existing = await prisma.adminRoleProfile.findUnique({
    where: { id },
    include: { _count: { select: { users: true } } },
  });
  if (!existing) throw notFound('Role not found.');
  if (existing.isSystem) throw forbidden('Built-in roles cannot be deleted.');
  if (existing._count.users > 0) {
    throw conflict('Reassign users on this role before deleting it.');
  }
  await prisma.adminRoleProfile.delete({ where: { id } });
}

export async function resolveRoleProfile(roleProfileId, role) {
  if (roleProfileId) {
    const profile = await prisma.adminRoleProfile.findUnique({ where: { id: roleProfileId } });
    if (!profile) throw badRequest('roleProfileId does not exist.');
    return profile;
  }
  const slug = role === 'SUPER_ADMIN' ? SYSTEM_SLUGS.SUPER_ADMIN : SYSTEM_SLUGS.SUPPORT_STAFF;
  return prisma.adminRoleProfile.findUnique({ where: { slug } });
}
