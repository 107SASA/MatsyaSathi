import { prisma } from '../../db/prisma.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const REPORT_TZ = 'Asia/Kolkata';

function daysAgo(n) {
  return new Date(Date.now() - n * DAY_MS);
}

function pad(n) {
  return String(n).padStart(2, '0');
}

/** Calendar parts in IST so IST registrations don't fall into the wrong UTC month. */
function zonedParts(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: REPORT_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return { y: get('year'), m: get('month'), d: get('day') };
}

function zonedDateKey(date) {
  const { y, m, d } = zonedParts(date);
  return `${y}-${m}-${d}`;
}

function zonedMonthKey(date) {
  const { y, m } = zonedParts(date);
  return `${y}-${m}`;
}

/** Dashboard headline counts — one round trip of parallel COUNTs. */
export async function getOverview() {
  const last30 = daysAgo(30);

  const [
    farmersTotal,
    farmersBlocked,
    farmersNew,
    importedTotal,
    importedNew,
    doctorsTotal,
    doctorsActive,
    categoriesTotal,
    enquiriesTotal,
    enquiriesRecent,
    tutorialsTotal,
    notificationsSent,
  ] = await Promise.all([
    prisma.farmer.count(),
    prisma.farmer.count({ where: { blocked: true } }),
    prisma.farmer.count({ where: { createdAt: { gte: last30 } } }),
    // Imported farmers not signed up yet count as registered too (same as
    // the Farmers page); converted rows are already counted as a Farmer.
    prisma.farmerContact.count({ where: { convertedFarmerId: null } }),
    prisma.farmerContact.count({ where: { convertedFarmerId: null, createdAt: { gte: last30 } } }),
    prisma.doctor.count(),
    prisma.doctor.count({ where: { isActive: true } }),
    prisma.category.count(),
    prisma.enquiry.count(),
    prisma.enquiry.count({ where: { createdAt: { gte: last30 } } }),
    prisma.tutorial.count(),
    prisma.notification.count({ where: { sentAt: { not: null } } }),
  ]);

  return {
    farmers: {
      total: farmersTotal + importedTotal,
      blocked: farmersBlocked,
      newLast30d: farmersNew + importedNew,
    },
    doctors: { total: doctorsTotal, active: doctorsActive },
    categories: { total: categoriesTotal },
    enquiries: { total: enquiriesTotal, last30d: enquiriesRecent },
    tutorials: { total: tutorialsTotal },
    notifications: { sent: notificationsSent },
  };
}

/** Enquiry counts grouped by category, optionally within a date range. */
export async function getEnquiriesByCategory({ from, to }) {
  const where = {};
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = from;
    if (to) where.createdAt.lte = to;
  }

  const grouped = await prisma.enquiry.groupBy({
    by: ['categoryId'],
    where,
    _count: { _all: true },
  });

  if (grouped.length === 0) return [];

  const ids = grouped.map((g) => g.categoryId).filter(Boolean);
  const categories = ids.length
    ? await prisma.category.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true, slug: true },
      })
    : [];
  const nameById = new Map(categories.map((c) => [c.id, c]));

  return grouped
    .map((g) => ({
      categoryId: g.categoryId ?? 'uncategorised',
      name: nameById.get(g.categoryId)?.name ?? 'General',
      slug: nameById.get(g.categoryId)?.slug ?? null,
      count: g._count._all,
    }))
    .sort((a, b) => b.count - a.count);
}

/** Daily enquiry volume for the last `days` days, zero-filled (IST calendar). */
export async function getEnquiriesTrend({ days }) {
  const since = daysAgo(days - 1);
  since.setHours(0, 0, 0, 0);

  const rows = await prisma.enquiry.findMany({
    where: { createdAt: { gte: since } },
    select: { createdAt: true },
  });

  const buckets = new Map();
  for (let i = 0; i < days; i += 1) {
    const d = new Date(since.getTime() + i * DAY_MS);
    buckets.set(zonedDateKey(d), 0);
  }
  for (const row of rows) {
    const key = zonedDateKey(row.createdAt);
    if (buckets.has(key)) buckets.set(key, buckets.get(key) + 1);
  }

  return [...buckets.entries()].map(([date, count]) => ({ date, count }));
}

/** Monthly new-farmer counts for the last `months` months, zero-filled (IST). */
export async function getFarmersTrend({ months }) {
  const now = zonedParts(new Date());
  let cursor = Number(now.y) * 12 + (Number(now.m) - 1) - (months - 1);
  const startY = Math.floor(cursor / 12);
  const startM = (cursor % 12) + 1;
  const since = new Date(Date.UTC(startY, startM - 1, 1));

  const rows = await prisma.farmer.findMany({
    where: { createdAt: { gte: since } },
    select: { createdAt: true },
  });

  const buckets = new Map();
  for (let i = 0; i < months; i += 1) {
    const y = Math.floor(cursor / 12);
    const m = (cursor % 12) + 1;
    buckets.set(`${y}-${pad(m)}`, 0);
    cursor += 1;
  }
  for (const row of rows) {
    const key = zonedMonthKey(row.createdAt);
    if (buckets.has(key)) buckets.set(key, buckets.get(key) + 1);
  }

  return [...buckets.entries()].map(([month, count]) => ({ month, count }));
}

/** Doctors ranked by number of enquiries. */
export async function getTopDoctors({ limit }) {
  const doctors = await prisma.doctor.findMany({
    select: {
      id: true,
      name: true,
      qualification: true,
      rating: true,
      isActive: true,
      _count: { select: { enquiries: true } },
      categories: { include: { category: { select: { name: true } } } },
    },
    orderBy: { enquiries: { _count: 'desc' } },
    take: limit,
  });

  return doctors.map((d) => ({
    id: d.id,
    name: d.name,
    qualification: d.qualification,
    rating: d.rating,
    isActive: d.isActive,
    enquiryCount: d._count.enquiries,
    categories: d.categories.map((dc) => dc.category.name),
  }));
}
