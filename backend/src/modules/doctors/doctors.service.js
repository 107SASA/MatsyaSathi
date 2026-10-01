import { randomBytes } from 'crypto';

import { prisma } from '../../db/prisma.js';
import { badRequest, conflict, notFound } from '../../lib/httpError.js';
import { toDirectImageUrl } from '../../lib/imageUrl.js';
import { toSkipTake, paginated } from '../../lib/pagination.js';

const withCategories = {
  categories: { include: { category: true }, orderBy: { category: { name: 'asc' } } },
};

/** Admin shape: every column, with the DoctorCategory join rows flattened. */
function serialize(doctor) {
  if (!doctor) return doctor;
  const { categories, photoUrl, ...rest } = doctor;
  return {
    ...rest,
    photoUrl: toDirectImageUrl(photoUrl),
    categories: (categories ?? []).map((dc) => dc.category),
  };
}

/**
 * Public shape for farmers / anonymous callers. An explicit allow-list, so a
 * new column is private until added here. Never phone or email: farmers reach
 * experts through the Matsya Sathi WhatsApp number.
 */
function serializePublic(doctor) {
  if (!doctor) return doctor;
  return {
    id: doctor.id,
    name: doctor.name,
    qualification: doctor.qualification,
    registrationNumber: doctor.registrationNumber,
    experienceYears: doctor.experienceYears,
    about: doctor.about,
    photoUrl: toDirectImageUrl(doctor.photoUrl),
    languages: doctor.languages,
    isActive: doctor.isActive,
    verificationStatus: doctor.verificationStatus,
    rating: doctor.rating,
    createdAt: doctor.createdAt,
    updatedAt: doctor.updatedAt,
    categories: (doctor.categories ?? []).map((dc) => ({
      id: dc.category.id,
      name: dc.category.name,
      slug: dc.category.slug,
    })),
  };
}

function withDirectPhoto(data) {
  if (!data || data.photoUrl === undefined) return data;
  return {
    ...data,
    photoUrl: data.photoUrl == null ? data.photoUrl : toDirectImageUrl(data.photoUrl),
  };
}

/** Throw 400 unless every id resolves to an existing category. */
async function assertCategoriesExist(categoryIds) {
  if (!categoryIds.length) return;
  const found = await prisma.category.count({
    where: { id: { in: categoryIds } },
  });
  if (found !== new Set(categoryIds).size) {
    throw badRequest('One or more categoryIds do not exist.');
  }
}

/**
 * Paginated list of doctors, optional search + category filter.
 *
 * `status` is an admin-only knob: omitted or 'active' → only active doctors
 * (the behaviour farmers rely on); 'inactive' → only deactivated; 'all' → both.
 * Non-admins (`full: false`) always get active doctors in the public shape, and
 * `q` does not match phone / email (no contact-detail probing).
 */
export async function listActiveDoctors({ q, category, status, page, pageSize }, { full = false } = {}) {
  const where = {};
  if (full && status === 'inactive') where.isActive = false;
  else if (!full || status !== 'all') where.isActive = true;

  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { qualification: { contains: q, mode: 'insensitive' } },
      ...(full
        ? [{ phone: { contains: q } }, { email: { contains: q, mode: 'insensitive' } }]
        : []),
    ];
  }

  if (category) {
    where.categories = {
      some: {
        category: { OR: [{ id: category }, { slug: category }] },
      },
    };
  }

  const [rows, total] = await Promise.all([
    prisma.doctor.findMany({
      where,
      include: withCategories,
      orderBy: [{ rating: 'desc' }, { name: 'asc' }],
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.doctor.count({ where }),
  ]);

  return paginated(rows.map(full ? serialize : serializePublic), total, { page, pageSize });
}

/** Public: a single ACTIVE doctor. Inactive doctors read as "not found". */
export async function getActiveDoctor(id, { full = false } = {}) {
  const doctor = await prisma.doctor.findFirst({
    where: { id, isActive: true },
    include: withCategories,
  });
  if (!doctor) throw notFound('Doctor not found.');
  return full ? serialize(doctor) : serializePublic(doctor);
}

/** Admin: create a doctor and attach categories. */
export async function createDoctor({ categoryIds, registrationNumber, ...data }) {
  await assertCategoriesExist(categoryIds);
  // The add-doctor form no longer collects a registration number. Prisma still
  // has a unique column for it, so we mint an internal id when none is sent.
  const reg = registrationNumber?.trim() || `MS-${randomBytes(6).toString('hex')}`;
  try {
    const doctor = await prisma.doctor.create({
      data: {
        ...withDirectPhoto(data),
        registrationNumber: reg,
        categories: { create: categoryIds.map((categoryId) => ({ categoryId })) },
      },
      include: withCategories,
    });
    return serialize(doctor);
  } catch (err) {
    if (err.code === 'P2002') {
      throw conflict('A doctor with those unique details already exists.');
    }
    throw err;
  }
}

/** Admin: update a doctor. When `categoryIds` is present the set is replaced. */
export async function updateDoctor(id, { categoryIds, ...data }) {
  if (categoryIds !== undefined) await assertCategoriesExist(categoryIds);

  try {
    const doctor = await prisma.$transaction(async (tx) => {
      if (categoryIds !== undefined) {
        await tx.doctorCategory.deleteMany({ where: { doctorId: id } });
        await tx.doctorCategory.createMany({
          data: categoryIds.map((categoryId) => ({ doctorId: id, categoryId })),
          skipDuplicates: true,
        });
      }
      return tx.doctor.update({
        where: { id },
        data: withDirectPhoto(data),
        include: withCategories,
      });
    });
    return serialize(doctor);
  } catch (err) {
    if (err.code === 'P2025') throw notFound('Doctor not found.');
    if (err.code === 'P2002') {
      throw conflict('A doctor with those unique details already exists.');
    }
    throw err;
  }
}

/** Admin: toggle a doctor's visibility to farmers. */
export async function setDoctorActive(id, isActive) {
  try {
    const doctor = await prisma.doctor.update({
      where: { id },
      data: { isActive },
      include: withCategories,
    });
    return serialize(doctor);
  } catch (err) {
    if (err.code === 'P2025') throw notFound('Doctor not found.');
    throw err;
  }
}

/** Admin: permanently delete a doctor and database-cascaded enquiries. */
export async function deleteDoctor(id) {
  try {
    await prisma.doctor.delete({ where: { id } });
  } catch (err) {
    if (err.code === 'P2025') throw notFound('Doctor not found.');
    throw err;
  }
}
