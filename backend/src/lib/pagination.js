import { z } from 'zod';

/**
 * Reusable page/pageSize query fields. Spread into a `z.object({ ... })` for any
 * list endpoint:
 *
 *   const listQuery = z.object({ ...paginationFields, q: z.string().optional() });
 *
 * `page` is 1-based. `pageSize` is capped at 100 to bound query cost.
 */
export const paginationFields = {
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
};

/** Convert parsed { page, pageSize } into Prisma `skip` / `take`. */
export const toSkipTake = ({ page, pageSize }) => ({
  skip: (page - 1) * pageSize,
  take: pageSize,
});

/** Standard list envelope so every collection response looks the same. */
export const paginated = (items, total, { page, pageSize }) => ({
  items,
  page,
  pageSize,
  total,
  totalPages: Math.max(1, Math.ceil(total / pageSize)),
});

export default { paginationFields, toSkipTake, paginated };
