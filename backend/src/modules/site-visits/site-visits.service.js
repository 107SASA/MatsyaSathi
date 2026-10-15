import { prisma } from '../../db/prisma.js';
import { runWithRlsContext } from '../../db/rlsContext.js';

// The one counter the website uses. The migration creates its row.
export const WEBSITE_VISITS = 'website-visits';

// SiteCounter is SERVICE-only under RLS; these are the only two operations.
const asService = (fn) => runWithRlsContext({ role: 'SERVICE' }, fn);

export function getVisits() {
  return asService(async () => {
    const row = await prisma.siteCounter.findUnique({ where: { key: WEBSITE_VISITS } });
    return row?.value ?? 0;
  });
}

export function addVisit() {
  return asService(async () => {
    const row = await prisma.siteCounter.upsert({
      where: { key: WEBSITE_VISITS },
      create: { key: WEBSITE_VISITS, value: 1 },
      update: { value: { increment: 1 } },
    });
    return row.value;
  });
}
