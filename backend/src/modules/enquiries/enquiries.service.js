import { prisma } from '../../db/prisma.js';
import { runWithRlsContext } from '../../db/rlsContext.js';
import { badRequest, forbidden, notFound } from '../../lib/httpError.js';
import { toDirectImageUrl } from '../../lib/imageUrl.js';
import { toSkipTake, paginated } from '../../lib/pagination.js';
import { resolveFarmerFromToken } from '../farmers/farmers.service.js';
import { notifyAdmins } from '../admin-alerts/admin-alerts.service.js';
import { pushToFarmer } from '../notifications/notifications.push.js';
import { logger } from '../../config/logger.js';

const listInclude = {
  farmer: {
    select: {
      id: true,
      name: true,
      phone: true,
      village: true,
      district: true,
      state: true,
      species: true,
      pondSize: true,
      photoUrl: true,
    },
  },
  doctor: {
    select: {
      id: true,
      name: true,
      photoUrl: true,
      qualification: true,
      rating: true,
      phone: true,
      updatedAt: true,
    },
  },
  category: { select: { id: true, name: true, slug: true } },
};

function serialize(row) {
  if (!row) return row;
  return {
    ...row,
    farmer: row.farmer
      ? { ...row.farmer, photoUrl: toDirectImageUrl(row.farmer.photoUrl) }
      : row.farmer,
    doctor: row.doctor
      ? { ...row.doctor, photoUrl: toDirectImageUrl(row.doctor.photoUrl) }
      : row.doctor,
  };
}

async function resolveCategoryId(doctor, categoryId) {
  if (categoryId) {
    const category = await prisma.category.findUnique({ where: { id: categoryId } });
    if (!category) throw badRequest('categoryId does not exist.');
    if (
      doctor.categories.length &&
      !doctor.categories.some((c) => c.categoryId === categoryId)
    ) {
      throw badRequest('This doctor is not listed under that category.');
    }
    return categoryId;
  }
  if (doctor.categories[0]) return doctor.categories[0].categoryId;
  const general = await prisma.category.upsert({
    where: { slug: 'general' },
    update: {},
    create: { name: 'General', slug: 'general' },
  });
  return general.id;
}

/**
 * Create an enquiry log entry. The farmer is resolved from the verified token,
 * never from the request body.
 */
export async function createEnquiry(user, { doctorId, categoryId, messagePreview }) {
  const farmer = await resolveFarmerFromToken(user);
  if (!farmer) {
    throw notFound('No farmer profile yet. Complete onboarding first.');
  }
  if (farmer.blocked) {
    throw forbidden('This account has been blocked. Contact support.');
  }

  const doctor = await prisma.doctor.findUnique({
    where: { id: doctorId },
    include: { categories: { select: { categoryId: true } } },
  });

  if (!doctor || !doctor.isActive) throw notFound('Doctor not found.');

  const resolvedCategoryId = await resolveCategoryId(doctor, categoryId);

  const enquiry = serialize(
    await prisma.enquiry.create({
      data: {
        farmerId: farmer.id,
        doctorId,
        categoryId: resolvedCategoryId,
        messagePreview,
      },
      include: listInclude,
    }),
  );

  await notifyAdmins({
    type: 'CONSULTATION',
    title: `New consultation from ${farmer.name}`,
    body: `${farmer.name} started a consultation with ${doctor.name}${
      messagePreview ? `: ${messagePreview.slice(0, 160)}` : '.'
    }`,
    linkPath: '/enquiries',
    entityId: enquiry.id,
  });

  return enquiry;
}

/** Admin: list / filter enquiries by doctor, farmer, category, status and date. */
export async function listEnquiries({
  q,
  doctorId,
  farmerId,
  categoryId,
  status,
  from,
  to,
  page,
  pageSize,
}) {
  const where = {};
  if (doctorId) where.doctorId = doctorId;
  if (farmerId) where.farmerId = farmerId;
  if (categoryId) where.categoryId = categoryId;
  if (status) where.status = status;
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = from;
    if (to) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      where.createdAt.lte = end;
    }
  }
  if (q) {
    where.OR = [
      { farmer: { name: { contains: q, mode: 'insensitive' } } },
      { farmer: { phone: { contains: q } } },
      { farmer: { village: { contains: q, mode: 'insensitive' } } },
      { doctor: { name: { contains: q, mode: 'insensitive' } } },
      { messagePreview: { contains: q, mode: 'insensitive' } },
    ];
  }

  const pendingWhere = { ...where };
  delete pendingWhere.status;

  const [items, total, pendingCount] = await Promise.all([
    prisma.enquiry.findMany({
      where,
      include: listInclude,
      orderBy: { createdAt: 'desc' },
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.enquiry.count({ where }),
    prisma.enquiry.count({ where: { ...pendingWhere, status: 'PENDING' } }),
  ]);

  return {
    ...paginated(items.map(serialize), total, { page, pageSize }),
    pendingCount,
  };
}

/** Farmer: their own consultation log, newest first. */
export async function listMyEnquiries(user, { page, pageSize }) {
  const farmer = await resolveFarmerFromToken(user);
  if (!farmer) {
    throw notFound('No farmer profile yet. Complete onboarding first.');
  }

  const where = { farmerId: farmer.id };
  // The caller is this farmer — skip their own profile row so the history
  // payload stays small. Never the doctor's phone: farmers reach experts only
  // through the Matsya Sathi WhatsApp number.
  const { phone: _phone, ...doctorSelect } = listInclude.doctor.select;
  const mineInclude = {
    doctor: { select: doctorSelect },
    category: listInclude.category,
  };
  const [items, total] = await Promise.all([
    prisma.enquiry.findMany({
      where,
      include: mineInclude,
      orderBy: { createdAt: 'desc' },
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.enquiry.count({ where }),
  ]);

  return paginated(items.map(serialize), total, { page, pageSize });
}

// Runs as SERVICE: the average spans every farmer's ratings and the Doctor row
// is admin-writable, neither of which the rating farmer's RLS claims allow.
async function refreshDoctorRating(doctorId) {
  await runWithRlsContext({ role: 'SERVICE' }, async () => {
    const agg = await prisma.enquiry.aggregate({
      where: { doctorId, rating: { not: null } },
      _avg: { rating: true },
    });
    await prisma.doctor.update({
      where: { id: doctorId },
      data: { rating: agg._avg.rating ?? 0 },
    });
  });
}

/** Farmer: rate a consultation they logged (1–5). Recalculates the doctor's average. */
export async function rateEnquiry(user, id, rating) {
  const farmer = await resolveFarmerFromToken(user);
  if (!farmer) {
    throw notFound('No farmer profile yet. Complete onboarding first.');
  }

  const enquiry = await prisma.enquiry.findFirst({
    where: { id, farmerId: farmer.id },
  });
  if (!enquiry) throw notFound('Enquiry not found.');

  const updated = await prisma.enquiry.update({
    where: { id },
    data: { rating },
    include: listInclude,
  });
  await refreshDoctorRating(enquiry.doctorId);

  const row = serialize(updated);
  await notifyAdmins({
    type: 'ENQUIRY_UPDATED',
    title: `Enquiry rated by ${row.farmer?.name ?? 'a farmer'}`,
    body: `${row.farmer?.name ?? 'Farmer'} rated ${row.doctor?.name ?? 'the doctor'} ${rating}/5.`,
    linkPath: '/enquiries',
    entityId: row.id,
  });
  return row;
}

/** Admin: mark resolved / reopen, or reassign the doctor. */
export async function updateEnquiry(id, { status, doctorId }) {
  const existing = await prisma.enquiry.findUnique({ where: { id } });
  if (!existing) throw notFound('Enquiry not found.');

  const data = {};
  if (status) {
    data.status = status;
    data.resolvedAt = status === 'RESOLVED' ? new Date() : null;
  }
  if (doctorId && doctorId !== existing.doctorId) {
    const doctor = await prisma.doctor.findUnique({ where: { id: doctorId } });
    if (!doctor) throw badRequest('doctorId does not exist.');
    data.doctorId = doctorId;
  }

  const row = serialize(
    await prisma.enquiry.update({
      where: { id },
      data,
      include: listInclude,
    }),
  );

  const who = row.farmer?.name ?? 'a farmer';
  const bits = [];
  if (status) bits.push(`status is now ${status.toLowerCase()}`);
  if (data.doctorId) bits.push(`reassigned to ${row.doctor?.name ?? 'another doctor'}`);
  await notifyAdmins({
    type: 'ENQUIRY_UPDATED',
    title: `Enquiry updated for ${who}`,
    body: bits.length
      ? `${who}'s enquiry ${bits.join(' and ')}.`
      : `${who}'s enquiry was updated.`,
    linkPath: '/enquiries',
    entityId: row.id,
  });

  return row;
}

/** Admin: attach a prescription file (already uploaded to the bucket). */
export async function attachPrescription(id, { url, fileName }) {
  const existing = await prisma.enquiry.findUnique({ where: { id } });
  if (!existing) throw notFound('Enquiry not found.');

  const row = serialize(
    await prisma.enquiry.update({
      where: { id },
      data: {
        prescriptionUrl: url,
        prescriptionFileName: fileName,
        prescribedAt: new Date(),
      },
      include: listInclude,
    }),
  );

  const who = row.farmer?.name ?? 'the farmer';
  await notifyAdmins({
    type: 'ENQUIRY_UPDATED',
    title: `Prescription added for ${who}`,
    body: `A prescription was uploaded on ${who}'s consultation with ${row.doctor?.name ?? 'the expert'}.`,
    linkPath: '/enquiries',
    entityId: row.id,
  });

  pushToFarmer(existing.farmerId, {
    title: 'Prescription ready',
    body: 'Your aqua expert added a prescription. Open Consultation History to view it.',
    data: { enquiryId: id, type: 'prescription' },
  }).catch((err) => {
    logger.warn('enquiries.prescription.push_failed', { id, err: err.message });
  });

  return row;
}
