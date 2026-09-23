import { prisma } from '../../db/prisma.js';
import { forbidden, notFound } from '../../lib/httpError.js';
import { toSkipTake, paginated } from '../../lib/pagination.js';
import { resolveFarmerFromToken } from '../farmers/farmers.service.js';
import { notifyAdmins } from '../admin-alerts/admin-alerts.service.js';

const withFarmer = {
  farmer: {
    select: {
      id: true,
      name: true,
      phone: true,
      village: true,
      district: true,
      state: true,
    },
  },
};

export async function createIssue(user, { message }) {
  const farmer = await resolveFarmerFromToken(user);
  if (!farmer) {
    throw notFound('No farmer profile yet. Complete onboarding first.');
  }
  if (farmer.blocked) {
    throw forbidden('This account has been blocked. Contact support.');
  }

  const issue = await prisma.farmerIssue.create({
    data: { farmerId: farmer.id, message },
    include: withFarmer,
  });

  await notifyAdmins({
    type: 'FARMER_ISSUE',
    title: `Reported issue from ${farmer.name}`,
    body: message.slice(0, 240),
    linkPath: '/alerts',
    entityId: issue.id,
  });

  return issue;
}

export async function listIssues({ page, pageSize }) {
  const [items, total] = await Promise.all([
    prisma.farmerIssue.findMany({
      include: withFarmer,
      orderBy: { createdAt: 'desc' },
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.farmerIssue.count(),
  ]);

  return paginated(items, total, { page, pageSize });
}
