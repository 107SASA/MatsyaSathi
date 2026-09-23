import { z } from 'zod';

export const searchVillagesQuery = z
  .object({
    state: z.string().trim().min(2).max(80),
    district: z.string().trim().min(2).max(80),
    q: z.string().trim().min(1).max(80),
  })
  .strict();
