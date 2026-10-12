import { z } from 'zod';

import { paginationFields } from '../../lib/pagination.js';
import { VARIABLE_SOURCES } from './broadcasts.templates.js';

const geo = z.string().trim().min(2).max(80);
const templateName = z
  .string()
  .trim()
  .regex(/^[a-z0-9_]{1,512}$/, 'use lowercase letters, numbers and underscores only');
// Meta language codes: "en", "hi", "en_US" ...
const language = z
  .string()
  .trim()
  .regex(/^[a-z]{2,3}(_[A-Z]{2})?$/, 'must be a WhatsApp language code like en, hi or en_US');

// slot key ("body.1", "header.media", "button.0") -> how it is filled.
const variables = z
  .record(
    z.string().regex(/^(header|body|button)\.[A-Za-z0-9_]{1,64}$/),
    z
      .object({
        source: z.enum(VARIABLE_SOURCES),
        // Fixed text, or the fallback when a farmer field is empty.
        value: z.string().trim().max(1024).default(''),
      })
      .strict(),
  )
  .refine((v) => Object.keys(v).length <= 40, 'too many variables')
  .default({});

const audienceFields = {
  // IMPORTED = roster contacts (FarmerContact) who never registered.
  audience: z.enum(['ALL', 'SEGMENT', 'SELECTED', 'IMPORTED']),
  state: geo.optional(),
  district: geo.optional(),
  farmerIds: z.array(z.string().min(1).max(64)).max(5_000).optional(),
  // SELECTED only: hand-picked pre-registered farmers (FarmerContact ids).
  contactIds: z.array(z.string().min(1).max(64)).max(5_000).optional(),
  // ALL only: also reach unregistered imported contacts.
  includeContacts: z.boolean().optional(),
  // IMPORTED only: one import batch (FarmerContact.source).
  contactSource: z.string().trim().min(1).max(200).optional(),
  // Send to the next N people who have not received this template yet.
  batchSize: z.number().int().positive().max(100_000).optional(),
};

function audienceRules(v, ctx) {
  if (v.audience === 'SEGMENT' && !v.state) {
    ctx.addIssue({ code: 'custom', path: ['state'], message: 'state is required for a location segment' });
  }
  if (v.district && !v.state) {
    ctx.addIssue({ code: 'custom', path: ['state'], message: 'state is required when district is set' });
  }
  if (v.audience === 'SELECTED' && !v.farmerIds?.length && !v.contactIds?.length) {
    ctx.addIssue({ code: 'custom', path: ['farmerIds'], message: 'select at least one farmer' });
  }
  if (v.contactIds?.length && v.audience !== 'SELECTED') {
    ctx.addIssue({ code: 'custom', path: ['contactIds'], message: 'only allowed with audience SELECTED' });
  }
  if (v.includeContacts && v.audience !== 'ALL') {
    ctx.addIssue({ code: 'custom', path: ['includeContacts'], message: 'only allowed with audience ALL' });
  }
  if (v.contactSource && v.audience !== 'IMPORTED') {
    ctx.addIssue({ code: 'custom', path: ['contactSource'], message: 'only allowed with audience IMPORTED' });
  }
}

export const listTemplatesQuery = z
  .object({ refresh: z.enum(['true', 'false']).transform((v) => v === 'true').optional() })
  .strict();

export const createTemplateSchema = z
  .object({
    name: templateName,
    language,
    // AUTHENTICATION templates are for OTPs and cannot be broadcast.
    category: z.enum(['MARKETING', 'UTILITY']),
    headerText: z.string().trim().max(60).optional(),
    headerExample: z.string().trim().max(60).optional(),
    body: z.string().trim().min(1).max(1024),
    bodyExamples: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
    footer: z.string().trim().max(60).optional(),
    quickReplies: z.array(z.string().trim().min(1).max(25)).max(3).default([]),
  })
  .strict();

export const templateNameParam = z.object({ name: templateName }).strict();

export const audiencePreviewSchema = z
  .object({
    ...audienceFields,
    templateCategory: z.string().trim().max(32).optional(),
    // Needed with batchSize to skip people who already got this template.
    templateName: z.string().trim().max(512).optional(),
  })
  .strict()
  .superRefine(audienceRules);

export const searchFarmersQuery = z
  .object({
    q: z.string().trim().min(1).max(80).optional(),
    state: geo.optional(),
    district: geo.optional(),
    ...paginationFields,
  })
  .strict();

export const searchContactsQuery = z
  .object({
    q: z.string().trim().min(1).max(80).optional(),
    source: z.string().trim().min(1).max(200).optional(),
    ...paginationFields,
  })
  .strict();

export const listBroadcastsQuery = z
  .object({
    status: z.enum(['SENDING', 'PAUSED', 'COMPLETED', 'CANCELLED']).optional(),
    ...paginationFields,
  })
  .strict();

export const broadcastIdParam = z.object({ id: z.string().min(1).max(64) }).strict();

export const listRecipientsQuery = z
  .object({
    status: z.enum(['queued', 'sent', 'delivered', 'read', 'failed', 'skipped']).optional(),
    ...paginationFields,
  })
  .strict();

export const createBroadcastSchema = z
  .object({
    name: z.string().trim().min(2, 'name is too short').max(120),
    templateName,
    templateLanguage: language,
    variables,
    ...audienceFields,
  })
  .strict()
  .superRefine(audienceRules);

export const testSendSchema = z
  .object({
    templateName,
    templateLanguage: language,
    variables,
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9][0-9\s-]{7,18}$/, 'phone must be a valid phone number'),
  })
  .strict();
