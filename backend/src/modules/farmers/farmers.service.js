import { Prisma } from '@prisma/client';

import { prisma } from '../../db/prisma.js';
import { runWithRlsContext } from '../../db/rlsContext.js';
import { logger } from '../../config/logger.js';
import {
  badRequest,
  conflict,
  forbidden,
  notFound,
} from '../../lib/httpError.js';
import { toDirectImageUrl } from '../../lib/imageUrl.js';
import { toSkipTake, paginated } from '../../lib/pagination.js';
import { notifyAdmins } from '../admin-alerts/admin-alerts.service.js';

function serializeFarmer(farmer) {
  if (!farmer) return farmer;
  const rest = { ...farmer };
  delete rest.pushToken;
  return {
    ...rest,
    photoUrl: toDirectImageUrl(farmer.photoUrl),
  };
}

function withPhoto(data) {
  if (!data || data.photoUrl === undefined) return data;
  return {
    ...data,
    photoUrl:
      data.photoUrl == null || data.photoUrl === ''
        ? null
        : toDirectImageUrl(data.photoUrl),
  };
}

/**
 * Resolve the Farmer row for the caller from their verified JWT claims — never
 * from a client-supplied id. Returns null when the farmer has not onboarded yet.
 */
export async function resolveFarmerFromToken(user) {
  if (user.farmerId) {
    return prisma.farmer.findUnique({ where: { id: user.farmerId } });
  }
  if (user.phone) {
    return prisma.farmer.findUnique({ where: { phone: user.phone } });
  }
  return null;
}

/** Farmer self-service: read own profile. */
export async function getOwnProfile(user) {
  const farmer = await resolveFarmerFromToken(user);
  if (!farmer) {
    throw notFound('No farmer profile yet. Complete onboarding first.');
  }
  return serializeFarmer(farmer);
}

/** Farmer self-service: create own profile after OTP login. */
export async function createOwnProfile(user, data) {
  if (!user.phone) {
    throw badRequest('Token has no phone claim; re-authenticate via OTP.');
  }

  const existing = await prisma.farmer.findUnique({
    where: { phone: user.phone },
  });
  if (existing) throw conflict('A profile already exists for this phone number.');

  const farmer = serializeFarmer(
    await prisma.farmer.create({
      data: { ...withPhoto(data), phone: user.phone },
    }),
  );

  // If this number came from an imported roster, mark it converted. updateMany
  // matches nothing for an organic signup, so this is a no-op then. Never let a
  // roster bookkeeping failure fail an onboarding that already succeeded.
  try {
    await prisma.farmerContact.updateMany({
      where: { phone: user.phone, convertedFarmerId: null },
      data: { convertedFarmerId: farmer.id, convertedAt: new Date() },
    });
  } catch (err) {
    logger.warn('farmer_contact.convert_failed', {
      farmerId: farmer.id,
      err: err.message,
    });
  }

  await notifyAdmins({
    type: 'FARMER_REGISTERED',
    title: `New farmer registered: ${farmer.name}`,
    body: `${farmer.name} from ${farmer.village}, ${farmer.district} (${farmer.state}) just completed onboarding.`,
    linkPath: '/farmers',
    entityId: farmer.id,
  });

  return farmer;
}

/** Farmer self-service: update own profile. Blocked farmers are read-only. */
export async function updateOwnProfile(user, data) {
  const farmer = await resolveFarmerFromToken(user);
  if (!farmer) {
    throw notFound('No farmer profile yet. Complete onboarding first.');
  }
  if (farmer.blocked) {
    throw forbidden('This account has been blocked. Contact support.');
  }

  return serializeFarmer(
    await prisma.farmer.update({ where: { id: farmer.id }, data: withPhoto(data) }),
  );
}

/** Farmer: store or clear the Expo push token for this device. */
export async function setOwnPushToken(user, pushToken) {
  const farmer = await resolveFarmerFromToken(user);
  if (!farmer) {
    throw notFound('No farmer profile yet. Complete onboarding first.');
  }
  if (farmer.blocked) {
    throw forbidden('This account has been blocked. Contact support.');
  }

  if (pushToken) {
    // The device moved to this farmer, so release the token from whoever had
    // it. That row belongs to another farmer, which this farmer's RLS claims
    // cannot see, so the release runs as SERVICE (scoped to this exact token).
    await runWithRlsContext({ role: 'SERVICE' }, async () => {
      await prisma.farmer.updateMany({
        where: { pushToken, NOT: { id: farmer.id } },
        data: { pushToken: null },
      });
    });
  }

  await prisma.farmer.update({
    where: { id: farmer.id },
    data: { pushToken },
  });
  return { ok: true };
}

/** Admin: list / search farmers. */
export async function listFarmers({ q, state, district, blocked, page, pageSize }) {
  const where = {};
  if (state) where.state = { equals: state, mode: 'insensitive' };
  if (district) where.district = { equals: district, mode: 'insensitive' };
  if (blocked !== undefined) where.blocked = blocked;
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q } },
      { village: { contains: q, mode: 'insensitive' } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.farmer.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.farmer.count({ where }),
  ]);

  return paginated(items.map(serializeFarmer), total, { page, pageSize });
}

/**
 * Admin: list / search the imported roster (FarmerContact) — people who have
 * been imported but have not necessarily registered. `convertedCount` rides
 * along on the envelope so the UI can show "N imported · M registered"
 * (same trick as listAdminAlerts' unreadCount).
 */
export async function listFarmerContacts({ q, source, converted, page, pageSize }) {
  const where = {};
  if (source) where.source = { equals: source, mode: 'insensitive' };
  if (converted !== undefined) {
    where.convertedFarmerId = converted ? { not: null } : null;
  }
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q } },
    ];
  }

  const [items, total, convertedCount] = await Promise.all([
    prisma.farmerContact.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { name: 'asc' }],
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.farmerContact.count({ where }),
    prisma.farmerContact.count({ where: { convertedFarmerId: { not: null } } }),
  ]);

  return { ...paginated(items, total, { page, pageSize }), convertedCount };
}

/** Escape LIKE wildcards so user input matches literally. */
const escapeLike = (v) => v.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Admin: one combined list of everyone on the Farmers page — registered app
 * users (Farmer) plus roster entries (FarmerContact) that have not signed up
 * yet. Converted roster rows are left out: that person is already in the list
 * as a Farmer. Each item carries `kind: 'farmer' | 'contact'`.
 *
 * Paging spans two tables, so the ordering is done in SQL (UNION ALL of ids),
 * then each page's rows are loaded through Prisma. Farmer-only filters
 * (state, blocked) drop roster rows, which have no such fields.
 */
export async function listFarmerDirectory({ q, state, blocked, registration, page, pageSize }) {
  const like = q ? `%${escapeLike(q)}%` : null;

  const fWhere = [Prisma.sql`TRUE`];
  if (state) fWhere.push(Prisma.sql`f."state" ILIKE ${escapeLike(state)}`);
  if (blocked !== undefined) fWhere.push(Prisma.sql`f."blocked" = ${blocked}`);
  if (like) {
    fWhere.push(Prisma.sql`(f."name" ILIKE ${like} OR f."phone" LIKE ${like} OR f."village" ILIKE ${like})`);
  }

  const cWhere = [Prisma.sql`c."convertedFarmerId" IS NULL`];
  if (like) cWhere.push(Prisma.sql`(c."name" ILIKE ${like} OR c."phone" LIKE ${like})`);

  const includeFarmers = registration !== 'pending';
  const includeContacts = registration !== 'registered' && !state && blocked === undefined;

  const parts = [];
  if (includeFarmers) {
    parts.push(Prisma.sql`SELECT 'farmer' AS "kind", f."id", f."createdAt" FROM "Farmer" f WHERE ${Prisma.join(fWhere, ' AND ')}`);
  }
  if (includeContacts) {
    parts.push(Prisma.sql`SELECT 'contact' AS "kind", c."id", c."createdAt" FROM "FarmerContact" c WHERE ${Prisma.join(cWhere, ' AND ')}`);
  }

  const { skip, take } = toSkipTake({ page, pageSize });

  // $queryRaw is not a model call, so run it inside an RLS transaction.
  const [rows, [{ total }], registeredCount, pendingCount] = await Promise.all([
    parts.length
      ? prisma.$transaction((tx) => tx.$queryRaw`
          SELECT "kind", "id" FROM (${Prisma.join(parts, ' UNION ALL ')}) u
          ORDER BY "createdAt" DESC, "id" ASC
          LIMIT ${take} OFFSET ${skip}`)
      : [],
    parts.length
      ? prisma.$transaction((tx) => tx.$queryRaw`
          SELECT COUNT(*)::int AS "total" FROM (${Prisma.join(parts, ' UNION ALL ')}) u`)
      : [{ total: 0 }],
    prisma.farmer.count(),
    prisma.farmerContact.count({ where: { convertedFarmerId: null } }),
  ]);

  const farmerIds = rows.filter((r) => r.kind === 'farmer').map((r) => r.id);
  const contactIds = rows.filter((r) => r.kind === 'contact').map((r) => r.id);
  const [farmers, contacts] = await Promise.all([
    farmerIds.length ? prisma.farmer.findMany({ where: { id: { in: farmerIds } } }) : [],
    contactIds.length ? prisma.farmerContact.findMany({ where: { id: { in: contactIds } } }) : [],
  ]);
  const byKey = new Map([
    ...farmers.map((f) => [`farmer:${f.id}`, { kind: 'farmer', ...serializeFarmer(f) }]),
    ...contacts.map((c) => [`contact:${c.id}`, { kind: 'contact', ...c }]),
  ]);
  const items = rows.map((r) => byKey.get(`${r.kind}:${r.id}`)).filter(Boolean);

  return { ...paginated(items, total, { page, pageSize }), registeredCount, pendingCount };
}

/** Admin: single farmer with enquiries, ratings given, and tutorials viewed. */
export async function getFarmerById(id) {
  const farmer = await prisma.farmer.findUnique({
    where: { id },
    include: {
      _count: { select: { enquiries: true, tutorialViews: true } },
      enquiries: {
        orderBy: { createdAt: 'desc' },
        take: 40,
        include: {
          doctor: {
            select: { id: true, name: true, photoUrl: true, qualification: true },
          },
          category: { select: { id: true, name: true } },
        },
      },
      tutorialViews: {
        orderBy: { viewedAt: 'desc' },
        take: 40,
        include: {
          tutorial: {
            select: {
              id: true,
              title: true,
              category: { select: { name: true } },
            },
          },
        },
      },
    },
  });
  if (!farmer) throw notFound('Farmer not found.');

  const { enquiries, tutorialViews, ...rest } = farmer;
  return {
    ...serializeFarmer(rest),
    enquiries: enquiries.map((e) => ({
      ...e,
      doctor: e.doctor
        ? { ...e.doctor, photoUrl: toDirectImageUrl(e.doctor.photoUrl) }
        : e.doctor,
    })),
    ratings: enquiries
      .filter((e) => e.rating != null)
      .map((e) => ({
        id: e.id,
        rating: e.rating,
        createdAt: e.createdAt,
        doctor: e.doctor
          ? { ...e.doctor, photoUrl: toDirectImageUrl(e.doctor.photoUrl) }
          : e.doctor,
        category: e.category,
      })),
    tutorialViews: tutorialViews.map((v) => ({
      tutorialId: v.tutorialId,
      viewedAt: v.viewedAt,
      title: v.tutorial?.title ?? 'Untitled lesson',
      categoryName: v.tutorial?.category?.name ?? null,
    })),
  };
}

/** Admin: block / unblock a farmer. */
export async function setFarmerBlocked(id, blocked) {
  try {
    const farmer = serializeFarmer(
      await prisma.farmer.update({ where: { id }, data: { blocked } }),
    );
    if (blocked) {
      await notifyAdmins({
        type: 'SYSTEM',
        title: `Farmer blocked: ${farmer.name}`,
        body: `${farmer.name} (${farmer.phone}) was blocked and can no longer use the app.`,
        linkPath: '/farmers',
        entityId: farmer.id,
      });
    }
    return farmer;
  } catch (err) {
    if (err.code === 'P2025') throw notFound('Farmer not found.');
    throw err;
  }
}

/** Admin: permanently delete a farmer and database-cascaded activity. */
export async function deleteFarmer(id) {
  try {
    await prisma.farmer.delete({ where: { id } });
  } catch (err) {
    if (err.code === 'P2025') throw notFound('Farmer not found.');
    throw err;
  }
}
