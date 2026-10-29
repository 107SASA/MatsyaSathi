import { prisma } from '../../db/prisma.js';
import { logger } from '../../config/logger.js';
import { badRequest, notFound } from '../../lib/httpError.js';
import { toSkipTake, paginated } from '../../lib/pagination.js';
import { notifyFarmers } from '../notifications/notifications.service.js';
import { notifyAdmins } from '../admin-alerts/admin-alerts.service.js';
import { resolveFarmerFromToken } from '../farmers/farmers.service.js';


const withRelated = {
  category: { select: { id: true, name: true, slug: true } },
  resources: { orderBy: { sortOrder: 'asc' } },
};

function normalizeResources(data) {
  if (Array.isArray(data.resources) && data.resources.length > 0) {
    return data.resources.map((r, i) => ({
      title: r.title?.trim() || null,
      youtubeUrl: r.youtubeUrl || null,
      pdfUrl: r.pdfUrl || null,
      sortOrder: i,
    }));
  }
  if (data.youtubeUrl || data.pdfUrl) {
    return [
      {
        title: null,
        youtubeUrl: data.youtubeUrl || null,
        pdfUrl: data.pdfUrl || null,
        sortOrder: 0,
      },
    ];
  }
  return [];
}

function primaryUrls(resources) {
  return {
    youtubeUrl: resources.find((r) => r.youtubeUrl)?.youtubeUrl ?? null,
    pdfUrl: resources.find((r) => r.pdfUrl)?.pdfUrl ?? null,
  };
}

function shapeTutorial(tutorial) {
  if (!tutorial) return tutorial;
  const resources = tutorial.resources ?? [];
  const urls = primaryUrls(resources);
  return {
    ...tutorial,
    youtubeUrl: urls.youtubeUrl ?? tutorial.youtubeUrl,
    pdfUrl: urls.pdfUrl ?? tutorial.pdfUrl,
    resources,
  };
}

async function assertCategoryExists(categoryId) {
  const found = await prisma.category.findUnique({ where: { id: categoryId } });
  if (!found) throw badRequest('categoryId does not exist.');
}

/** Public: search tutorials by title keyword + category (id or slug). */
export async function listTutorials({ q, category, page, pageSize }) {
  const where = {};
  if (q) where.title = { contains: q, mode: 'insensitive' };
  if (category) {
    where.category = { OR: [{ id: category }, { slug: category }] };
  }

  const [items, total] = await Promise.all([
    prisma.tutorial.findMany({
      where,
      include: withRelated,
      orderBy: { createdAt: 'desc' },
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.tutorial.count({ where }),
  ]);

  return paginated(items.map(shapeTutorial), total, { page, pageSize });
}

/** Public: one tutorial. */
export async function getTutorial(id) {
  const tutorial = await prisma.tutorial.findUnique({
    where: { id },
    include: withRelated,
  });
  if (!tutorial) throw notFound('Tutorial not found.');
  return shapeTutorial(tutorial);
}

/** Farmer: record that they opened a lesson. First open increments `views`. */
export async function recordTutorialView(user, tutorialId) {
  const farmer = await resolveFarmerFromToken(user);
  if (!farmer) {
    throw notFound('No farmer profile yet. Complete onboarding first.');
  }

  const tutorial = await prisma.tutorial.findUnique({ where: { id: tutorialId } });
  if (!tutorial) throw notFound('Tutorial not found.');

  const existing = await prisma.tutorialView.findUnique({
    where: { farmerId_tutorialId: { farmerId: farmer.id, tutorialId } },
  });

  if (existing) {
    await prisma.tutorialView.update({
      where: { farmerId_tutorialId: { farmerId: farmer.id, tutorialId } },
      data: { viewedAt: new Date() },
    });
    return { ok: true, views: tutorial.views };
  }

  try {
    const [, updated] = await prisma.$transaction([
      prisma.tutorialView.create({ data: { farmerId: farmer.id, tutorialId } }),
      prisma.tutorial.update({
        where: { id: tutorialId },
        data: { views: { increment: 1 } },
        select: { views: true },
      }),
    ]);
    return { ok: true, views: updated.views };
  } catch (err) {
    // The same farmer opened the lesson twice at once: the other request
    // already counted this view (the whole batch rolled back here).
    if (err.code !== 'P2002') throw err;
    const current = await prisma.tutorial.findUnique({ where: { id: tutorialId }, select: { views: true } });
    return { ok: true, views: current?.views ?? tutorial.views };
  }
}

function kindLabel(resources) {
  const n = resources.length;
  if (n > 1) return 'course';
  if (resources[0]?.youtubeUrl) return 'video';
  if (resources[0]?.pdfUrl) return 'PDF';
  return 'lesson';
}

/** Admin: create a standalone resource or a course with several lessons. */
export async function createTutorial(data) {
  await assertCategoryExists(data.categoryId);
  const resources = normalizeResources(data);
  if (!resources.length) throw badRequest('Provide at least one video or PDF resource.');

  const urls = primaryUrls(resources);
  const tutorial = await prisma.tutorial.create({
    data: {
      title: data.title,
      categoryId: data.categoryId,
      youtubeUrl: urls.youtubeUrl,
      pdfUrl: urls.pdfUrl,
      resources: { create: resources },
    },
    include: withRelated,
  });

  const shaped = shapeTutorial(tutorial);
  const kind = kindLabel(resources);
  await notifyFarmers({
    title: `New ${kind}: ${tutorial.title}`,
    body: `${tutorial.title} is now available in ${tutorial.category.name}. Open Learning to view it.`,
  }).catch((err) => {
    logger.warn('tutorials.notify_farmers_failed', { id: tutorial.id, err: err.message });
  });
  await notifyAdmins({
    type: 'LEARNING_UPLOADED',
    title: `Learning material uploaded: ${tutorial.title}`,
    body:
      kind === 'course'
        ? `A course with ${resources.length} lessons in ${tutorial.category.name} is now live.`
        : `${kind === 'PDF' ? 'A PDF' : kind === 'video' ? 'A video' : 'A lesson'} in ${tutorial.category.name} is now live.`,
    linkPath: '/tutorials',
    entityId: tutorial.id,
  });
  return shaped;
}

/** Admin: update. Passing `resources` replaces the full lesson list. */
export async function updateTutorial(id, data) {
  if (data.categoryId) await assertCategoryExists(data.categoryId);

  const existing = await prisma.tutorial.findUnique({ where: { id } });
  if (!existing) throw notFound('Tutorial not found.');

  const { resources: incoming, ...fields } = data;
  const resources = incoming ? normalizeResources({ resources: incoming }) : null;
  const urls = resources ? primaryUrls(resources) : null;

  try {
    if (resources) {
      await prisma.$transaction([
        prisma.tutorialResource.deleteMany({ where: { tutorialId: id } }),
        prisma.tutorial.update({
          where: { id },
          data: {
            ...fields,
            youtubeUrl: urls.youtubeUrl,
            pdfUrl: urls.pdfUrl,
          },
        }),
        prisma.tutorialResource.createMany({
          data: resources.map((r) => ({ ...r, tutorialId: id })),
        }),
      ]);
    } else {
      await prisma.tutorial.update({ where: { id }, data: fields });
    }
    return getTutorial(id);
  } catch (err) {
    if (err.code === 'P2025') throw notFound('Tutorial not found.');
    throw err;
  }
}

/** Admin: delete. */
export async function deleteTutorial(id) {
  try {
    await prisma.tutorial.delete({ where: { id } });
  } catch (err) {
    if (err.code === 'P2025') throw notFound('Tutorial not found.');
    throw err;
  }
}
