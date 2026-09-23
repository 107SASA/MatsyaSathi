import { z } from 'zod';

import { paginationFields } from '../../lib/pagination.js';

export const createFarmerIssueSchema = z
  .object({
    message: z.string().trim().min(10, 'message must be at least 10 characters').max(2000),
  })
  .strict();

export const listFarmerIssuesQuery = z
  .object({
    ...paginationFields,
  })
  .strict();
