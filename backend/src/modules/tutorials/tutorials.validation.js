import { z } from 'zod';

import { paginationFields } from '../../lib/pagination.js';

const id = z.string().min(1);
const url = z.string().trim().url().max(2000);
const optionalTitle = z.string().trim().max(200).optional();

const resourceSchema = z
  .object({
    title: optionalTitle,
    youtubeUrl: url.optional(),
    pdfUrl: url.optional(),
  })
  .strict()
  .refine((v) => v.youtubeUrl || v.pdfUrl, {
    message: 'each resource needs a YouTube URL or a PDF URL',
    path: ['youtubeUrl'],
  });

export const listTutorialsQuery = z
  .object({
    // keyword match against the title
    q: z.string().trim().min(1).max(80).optional(),
    // category id or slug
    category: z.string().trim().min(1).max(80).optional(),
    ...paginationFields,
  })
  .strict();

export const tutorialIdParam = z.object({ id }).strict();

function hasAnyResource(v) {
  if (Array.isArray(v.resources) && v.resources.length > 0) return true;
  return Boolean(v.youtubeUrl || v.pdfUrl);
}

export const createTutorialSchema = z
  .object({
    title: z.string().trim().min(2).max(200),
    categoryId: id,
    youtubeUrl: url.optional(),
    pdfUrl: url.optional(),
    resources: z.array(resourceSchema).max(30).optional(),
  })
  .strict()
  .refine(hasAnyResource, {
    message: 'provide at least one video or PDF resource',
    path: ['youtubeUrl'],
  });

export const updateTutorialSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    categoryId: id.optional(),
    youtubeUrl: url.nullable().optional(),
    pdfUrl: url.nullable().optional(),
    resources: z.array(resourceSchema).min(1).max(30).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'provide at least one field to update',
  });
