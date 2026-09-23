import { z } from 'zod';

import { paginationFields } from '../../lib/pagination.js';
import { slugify } from '../../lib/slugify.js';

const name = z.string().trim().min(2, 'name is too short').max(80);
const slug = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must be kebab-case');

export const listCategoriesQuery = z
  .object({
    q: z.string().trim().min(1).max(80).optional(),
    ...paginationFields,
  })
  .strict();

export const createCategorySchema = z
  .object({
    name,
    slug: slug.optional(),
  })
  .strict()
  .transform((v) => ({ name: v.name, slug: v.slug ?? slugify(v.name) }));

export const updateCategorySchema = z
  .object({
    name: name.optional(),
    slug: slug.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'provide at least one field to update',
  });

export const categoryIdParam = z.object({ id: z.string().min(1) }).strict();
