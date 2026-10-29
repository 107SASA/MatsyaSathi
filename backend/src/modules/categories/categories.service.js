import { prisma } from '../../db/prisma.js';
import { conflict, notFound } from '../../lib/httpError.js';
import { toSkipTake, paginated } from '../../lib/pagination.js';

const withCounts = {
  _count: { select: { doctors: true, tutorials: true } },
};

/** Flatten Prisma's `_count` into plain `doctorCount` / `tutorialCount` fields. */
function serialize(category) {
  if (!category) return category;
  const { _count, ...rest } = category;
  return {
    ...rest,
    doctorCount: _count?.doctors ?? 0,
    tutorialCount: _count?.tutorials ?? 0,
  };
}

/** Public: list categories, optional name/slug search. */
export async function listCategories({ q, page, pageSize }) {
  const where = q
    ? {
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { slug: { contains: q, mode: 'insensitive' } },
        ],
      }
    : {};

  const [items, total] = await Promise.all([
    prisma.category.findMany({
      where,
      include: withCounts,
      orderBy: { name: 'asc' },
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.category.count({ where }),
  ]);

  return paginated(items.map(serialize), total, { page, pageSize });
}

/** Public: fetch one category by id. */
export async function getCategory(id) {
  const category = await prisma.category.findUnique({
    where: { id },
    include: withCounts,
  });
  if (!category) throw notFound('Category not found.');
  return serialize(category);
}

/** Admin: create a category. */
export async function createCategory({ name, slug }) {
  try {
    return await prisma.category.create({ data: { name, slug } });
  } catch (err) {
    if (err.code === 'P2002') {
      throw conflict('A category with that name or slug already exists.');
    }
    throw err;
  }
}

/** Admin: update a category. */
export async function updateCategory(id, data) {
  try {
    return await prisma.category.update({ where: { id }, data });
  } catch (err) {
    if (err.code === 'P2025') throw notFound('Category not found.');
    if (err.code === 'P2002') {
      throw conflict('A category with that name or slug already exists.');
    }
    throw err;
  }
}

/** Admin: delete a category. Blocked while doctors/tutorials/enquiries use it. */
export async function deleteCategory(id) {
  try {
    await prisma.category.delete({ where: { id } });
  } catch (err) {
    if (err.code === 'P2025') throw notFound('Category not found.');
    // PostgreSQL 18 reports ON DELETE RESTRICT as SQLSTATE 23001, which Prisma
    // does not map to P2003 (older versions used 23503 -> P2003).
    if (err.code === 'P2003' || /\b23001\b|violates RESTRICT setting/.test(err.message ?? '')) {
      throw conflict(
        'Category is still referenced by doctors, tutorials or enquiries.',
      );
    }
    throw err;
  }
}
