import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../db/prisma.js';
import { HttpError, badRequest, conflict, notFound } from '../../lib/httpError.js';
import { enqueue } from '../../lib/jobQueue.js';
import { toSkipTake, paginated } from '../../lib/pagination.js';
import * as whatsappCloud from '../../lib/whatsappCloud.js';
import { describeWhatsAppError } from '../../lib/whatsappErrors.js';
import { JOB_TYPES } from '../webhooks/jobTypes.js';
import {
  buildComponents,
  buildTemplateDefinition,
  describeTemplate,
  renderPreview,
  toWhatsAppNumber,
  validateVariables,
} from './broadcasts.templates.js';

// One broadcast is capped well above any realistic farmer count; Meta's own
// daily messaging limit (see getAccountStatus) is usually the tighter bound.
const MAX_RECIPIENTS = 50_000;
const INSERT_CHUNK = 1_000;
const TEMPLATE_CACHE_MS = 60_000;

// Meta tier -> unique users the business may start conversations with per
// rolling 24h. TIER_UNLIMITED is the only tier mapped to null.
const TIER_LIMITS = Object.freeze({
  TIER_50: 50,
  TIER_250: 250,
  TIER_1K: 1_000,
  TIER_2K: 2_000,
  TIER_10K: 10_000,
  TIER_100K: 100_000,
  TIER_UNLIMITED: null,
});

// Used for test sends to a number that is not a registered farmer.
const SAMPLE_FARMER = Object.freeze({
  name: 'Farmer',
  district: 'Nellore',
  state: 'Andhra Pradesh',
  village: 'Kavali',
});

/**
 * Graph failures are 503s, whose message the error handler hides in
 * production. Re-raise them as 424 so the admin sees what Meta said.
 */
function forAdmin(err) {
  if (err instanceof HttpError && err.status >= 500 && err.reason) {
    const mapped = new HttpError(424, err.message);
    mapped.reason = err.reason;
    return mapped;
  }
  return err;
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

let templateCache = { at: 0, items: null };

/** Templates from Meta (cached briefly; `refresh` forces a reload). */
export async function getTemplates({ refresh = false } = {}) {
  const fresh = templateCache.items && Date.now() - templateCache.at < TEMPLATE_CACHE_MS;
  if (!refresh && fresh) return templateCache.items;
  let raw;
  try {
    raw = await whatsappCloud.listTemplates();
  } catch (err) {
    throw forAdmin(err);
  }
  const items = raw
    .map(describeTemplate)
    .sort((a, b) => a.name.localeCompare(b.name) || a.language.localeCompare(b.language));
  templateCache = { at: Date.now(), items };
  return items;
}

export async function findTemplate(name, language, { refresh = false } = {}) {
  const items = await getTemplates({ refresh });
  return items.find((t) => t.name === name && t.language === language) ?? null;
}

async function requireSendableTemplate(name, language) {
  const template = await findTemplate(name, language, { refresh: true });
  if (!template) throw badRequest(`templateName: "${name}" (${language}) was not found in WhatsApp Manager`);
  if (template.status !== 'APPROVED') {
    throw badRequest(`templateName: "${name}" is ${template.status}; only APPROVED templates can be sent`);
  }
  if (!template.supported) throw badRequest(`templateName: ${template.unsupportedReason}`);
  return template;
}

export async function listTemplates({ refresh }) {
  return { items: await getTemplates({ refresh }) };
}

export async function createTemplate(input) {
  const definition = buildTemplateDefinition(input);
  try {
    const created = await whatsappCloud.createTemplate(definition);
    templateCache = { at: 0, items: null };
    return created;
  } catch (err) {
    throw forAdmin(err);
  }
}

export async function deleteTemplate(name) {
  const inUse = await prisma.whatsAppBroadcast.count({ where: { templateName: name, status: { in: ['SENDING', 'PAUSED'] } } });
  if (inUse) throw conflict('A broadcast using this template is still sending or paused. Cancel it first.');
  try {
    await whatsappCloud.deleteTemplate(name);
  } catch (err) {
    throw forAdmin(err);
  }
  templateCache = { at: 0, items: null };
}

// ---------------------------------------------------------------------------
// Account health
// ---------------------------------------------------------------------------

export async function getAccountStatus() {
  const base = {
    mode: config.whatsapp.mode,
    businessAccountConfigured: config.whatsapp.mode === 'mock' || Boolean(config.whatsapp.businessAccountId),
    marketingGapHours: config.whatsapp.broadcastMinGapMs / 3_600_000,
  };
  try {
    const info = await whatsappCloud.getPhoneNumberInfo();
    const tier = info.whatsapp_business_manager_messaging_limit ?? info.messaging_limit_tier ?? null;
    return {
      ...base,
      phoneNumber: {
        displayPhoneNumber: info.display_phone_number ?? null,
        verifiedName: info.verified_name ?? null,
        qualityRating: info.quality_rating ?? null,
        messagingLimitTier: tier,
        dailyLimit: tier && tier in TIER_LIMITS ? TIER_LIMITS[tier] : null,
      },
      error: null,
    };
  } catch (err) {
    return { ...base, phoneNumber: null, error: err.message };
  }
}

// ---------------------------------------------------------------------------
// Daily messaging limit (pacing)
// ---------------------------------------------------------------------------

const LIMIT_CACHE_MS = 10 * 60 * 1000;
let limitCache = { at: 0, limit: undefined };

/** Meta's daily cap on new conversations, cached; null = unlimited or unknown. */
async function getDailyLimit() {
  if (limitCache.limit !== undefined && Date.now() - limitCache.at < LIMIT_CACHE_MS) return limitCache.limit;
  try {
    const info = await whatsappCloud.getPhoneNumberInfo();
    const tier = info.whatsapp_business_manager_messaging_limit ?? info.messaging_limit_tier ?? null;
    limitCache = { at: Date.now(), limit: tier && tier in TIER_LIMITS ? TIER_LIMITS[tier] : null };
  } catch (err) {
    logger.warn('whatsapp.broadcast.limit_unavailable', { err: err.message });
    // Keep the last known value; with none, do not block sending.
    if (limitCache.limit === undefined) return null;
  }
  return limitCache.limit;
}

/**
 * How many more people broadcasts may start conversations with right now:
 * Meta's limit minus the distinct numbers broadcasts reached in the last 24h.
 * @returns {Promise<{ limit: number|null, used: number }>}
 */
export async function dailySendQuota(now = new Date()) {
  const limit = await getDailyLimit();
  if (limit == null) return { limit: null, used: 0 };
  const sent = await prisma.whatsAppBroadcastRecipient.findMany({
    where: { sentAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) } },
    select: { phone: true },
    distinct: ['phone'],
  });
  return { limit, used: sent.length };
}

// ---------------------------------------------------------------------------
// Audience
// ---------------------------------------------------------------------------

/** Registered farmers an audience covers (blocked accounts never included). */
function farmerWhere({ audience, state, district, farmerIds }) {
  if (audience === 'IMPORTED') return null;
  if (audience === 'SELECTED' && !farmerIds?.length) return null;
  const where = { blocked: false };
  if (audience === 'SEGMENT') {
    where.state = { equals: state, mode: 'insensitive' };
    if (district) where.district = { equals: district, mode: 'insensitive' };
  }
  if (audience === 'SELECTED') where.id = { in: farmerIds ?? [] };
  return where;
}

/**
 * Pre-registered (imported roster) rows an audience covers: only contacts who
 * never registered (a registered one is reached as a farmer). They have no
 * location, so location segments never include them; a hand-picked list
 * includes exactly the contacts chosen.
 */
function contactWhere({ audience, includeContacts, contactSource, contactIds }) {
  if (audience === 'SELECTED') return contactIds?.length ? { id: { in: contactIds } } : null;
  if (audience === 'IMPORTED') return { convertedFarmerId: null, ...(contactSource ? { source: contactSource } : {}) };
  if (audience === 'ALL' && includeContacts) return { convertedFarmerId: null };
  return null;
}

const gapApplies = (category) => category === 'MARKETING' && config.whatsapp.broadcastMinGapMs > 0;
const gapHours = () => config.whatsapp.broadcastMinGapMs / 3_600_000;

/** Phones that got a MARKETING broadcast inside the anti-spam gap. */
async function recentlyMarketedPhones(now = new Date()) {
  const rows = await prisma.whatsAppBroadcastRecipient.findMany({
    where: {
      sentAt: { gte: new Date(now.getTime() - config.whatsapp.broadcastMinGapMs) },
      broadcast: { templateCategory: 'MARKETING' },
    },
    select: { phone: true },
    distinct: ['phone'],
  });
  return new Set(rows.map((r) => r.phone));
}

/**
 * Everyone a selection reaches, as recipient rows: farmers first, then
 * imported contacts, de-duplicated by WhatsApp number. Opted-out people are
 * counted and left out; invalid numbers are counted and dropped; people inside
 * the marketing gap become SKIPPED rows so the history says why.
 */
/** Numbers a template was already delivered to (sent, delivered or read). */
async function phonesThatReceived(templateName) {
  const rows = await prisma.whatsAppBroadcastRecipient.findMany({
    where: { status: { in: ['SENT', 'DELIVERED', 'READ'] }, broadcast: { templateName } },
    select: { phone: true },
    distinct: ['phone'],
  });
  return new Set(rows.map((r) => r.phone));
}

/**
 * `batch` = { size, templateName }: send to the next `size` people who have not
 * received this template yet. Lets a list bigger than the daily limit go out
 * over several days without anyone getting the message twice.
 */
async function resolveAudience(selection, templateCategory, batch = null) {
  const fWhere = farmerWhere(selection);
  const cWhere = contactWhere(selection);
  const [farmers, contacts, recent, received] = await Promise.all([
    fWhere
      ? prisma.farmer.findMany({ where: fWhere, select: { id: true, phone: true, whatsappOptOutAt: true }, orderBy: { id: 'asc' } })
      : [],
    cWhere
      ? prisma.farmerContact.findMany({ where: cWhere, select: { id: true, phone: true, whatsappOptOutAt: true }, orderBy: { id: 'asc' } })
      : [],
    gapApplies(templateCategory) ? recentlyMarketedPhones() : new Set(),
    batch ? phonesThatReceived(batch.templateName) : new Set(),
  ]);

  const rows = [];
  const seen = new Set();
  const counts = {
    matched: 0,
    farmers: 0,
    contacts: 0,
    optedOut: 0,
    recentlyMessaged: 0,
    invalidPhone: 0,
    alreadyReceived: 0,
    later: 0,
  };
  const people = [
    ...farmers.map((f) => ({ ...f, key: 'farmerId' })),
    ...contacts.map((c) => ({ ...c, key: 'contactId' })),
  ];
  for (const person of people) {
    const phone = toWhatsAppNumber(person.phone);
    if (phone && seen.has(phone)) continue;
    counts.matched += 1;
    if (!phone) {
      counts.invalidPhone += 1;
      continue;
    }
    seen.add(phone);
    if (person.whatsappOptOutAt) {
      counts.optedOut += 1;
      continue;
    }
    if (received.has(phone)) {
      counts.alreadyReceived += 1;
      continue;
    }
    if (batch && counts.farmers + counts.contacts >= batch.size) {
      // Beyond today's batch: left for the next "send to the next N".
      counts.later += 1;
      continue;
    }
    if (recent.has(phone)) {
      counts.recentlyMessaged += 1;
      rows.push({
        [person.key]: person.id,
        phone,
        status: 'SKIPPED',
        error: `Already got a marketing broadcast in the last ${gapHours()}h`,
      });
      continue;
    }
    counts[person.key === 'farmerId' ? 'farmers' : 'contacts'] += 1;
    rows.push({ [person.key]: person.id, phone, status: 'QUEUED' });
  }
  return { rows, counts: { ...counts, eligible: counts.farmers + counts.contacts } };
}

/** Today's room under Meta's daily limit; null when unlimited/unknown. */
async function dailyRemaining() {
  const { limit, used } = await dailySendQuota();
  return { dailyLimit: limit, dailyRemaining: limit == null ? null : Math.max(limit - used, 0) };
}

export async function previewAudience({ templateCategory, templateName, batchSize, ...selection }) {
  const batch = batchSize && templateName ? { size: batchSize, templateName } : null;
  const [{ counts }, room] = await Promise.all([
    resolveAudience(selection, templateCategory, batch),
    dailyRemaining(),
  ]);
  return { ...counts, ...room };
}

/** Import batches (FarmerContact.source) with how many unregistered contacts each has. */
export async function listContactSources() {
  const groups = await prisma.farmerContact.groupBy({
    by: ['source'],
    where: { convertedFarmerId: null },
    _count: { _all: true },
  });
  const total = groups.reduce((n, g) => n + g._count._all, 0);
  const items = groups
    .filter((g) => g.source)
    .map((g) => ({ source: g.source, count: g._count._all }))
    .sort((a, b) => b.count - a.count);
  return { total, items };
}

/** Picker for hand-picked pre-registered farmers (unregistered FarmerContact rows). */
export async function searchContacts({ q, source, page, pageSize }) {
  const where = { convertedFarmerId: null };
  if (source) where.source = source;
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q.replace(/[\s-]/g, '') } },
    ];
  }
  const [rows, total] = await Promise.all([
    prisma.farmerContact.findMany({
      where,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, phone: true, source: true, whatsappOptOutAt: true },
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.farmerContact.count({ where }),
  ]);
  const items = rows.map(({ whatsappOptOutAt, ...c }) => ({ ...c, optedOut: Boolean(whatsappOptOutAt) }));
  return paginated(items, total, { page, pageSize });
}

/** Farmer picker for "Selected farmers" (only the broadcast permission needed). */
export async function searchFarmers({ q, state, district, page, pageSize }) {
  const where = { blocked: false };
  if (state) where.state = { equals: state, mode: 'insensitive' };
  if (district) where.district = { equals: district, mode: 'insensitive' };
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q.replace(/[\s-]/g, '') } },
      { village: { contains: q, mode: 'insensitive' } },
    ];
  }
  const [rows, total] = await Promise.all([
    prisma.farmer.findMany({
      where,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, phone: true, district: true, state: true, village: true, whatsappOptOutAt: true },
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.farmer.count({ where }),
  ]);
  const items = rows.map(({ whatsappOptOutAt, ...f }) => ({ ...f, optedOut: Boolean(whatsappOptOutAt) }));
  return paginated(items, total, { page, pageSize });
}

// ---------------------------------------------------------------------------
// Broadcasts
// ---------------------------------------------------------------------------

const EMPTY_STATS = Object.freeze({ total: 0, queued: 0, sent: 0, delivered: 0, read: 0, failed: 0, skipped: 0 });

async function statsFor(ids) {
  const stats = new Map(ids.map((id) => [id, { ...EMPTY_STATS }]));
  if (!ids.length) return stats;
  const groups = await prisma.whatsAppBroadcastRecipient.groupBy({
    by: ['broadcastId', 'status'],
    where: { broadcastId: { in: ids } },
    _count: { _all: true },
  });
  for (const { broadcastId, status, _count } of groups) {
    const s = stats.get(broadcastId);
    const n = _count._all;
    s.total += n;
    if (status === 'QUEUED' || status === 'SENDING') s.queued += n;
    // "sent" = accepted by WhatsApp; delivered / read are subsets of it.
    if (status === 'SENT' || status === 'DELIVERED' || status === 'READ') s.sent += n;
    if (status === 'DELIVERED' || status === 'READ') s.delivered += n;
    if (status === 'READ') s.read += n;
    if (status === 'FAILED') s.failed += n;
    if (status === 'SKIPPED') s.skipped += n;
  }
  return stats;
}

const BROADCAST_INCLUDE = { createdBy: { select: { id: true, name: true, userId: true } } };

function serializeBroadcast(row, stats) {
  return {
    id: row.id,
    name: row.name,
    templateName: row.templateName,
    templateLanguage: row.templateLanguage,
    templateCategory: row.templateCategory,
    variables: row.variables,
    preview: row.preview,
    audience: row.audience,
    includeContacts: row.includeContacts,
    contactSource: row.contactSource,
    state: row.state,
    district: row.district,
    status: row.status,
    totalCount: row.totalCount,
    lastError: row.lastError,
    createdBy: row.createdBy ?? null,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
    stats: stats ?? { ...EMPTY_STATS },
  };
}

export async function listBroadcasts({ status, page, pageSize }) {
  const where = status ? { status } : {};
  const [rows, total] = await Promise.all([
    prisma.whatsAppBroadcast.findMany({
      where,
      include: BROADCAST_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.whatsAppBroadcast.count({ where }),
  ]);
  const stats = await statsFor(rows.map((r) => r.id));
  return paginated(rows.map((r) => serializeBroadcast(r, stats.get(r.id))), total, { page, pageSize });
}

export async function getBroadcast(id) {
  const row = await prisma.whatsAppBroadcast.findUnique({ where: { id }, include: BROADCAST_INCLUDE });
  if (!row) throw notFound('Broadcast not found.');
  const stats = await statsFor([id]);
  return serializeBroadcast(row, stats.get(id));
}

const RECIPIENT_FILTERS = Object.freeze({
  queued: ['QUEUED', 'SENDING'],
  sent: ['SENT', 'DELIVERED', 'READ'],
  delivered: ['DELIVERED'],
  read: ['READ'],
  failed: ['FAILED'],
  skipped: ['SKIPPED'],
});

export async function listRecipients(id, { status, page, pageSize }) {
  const exists = await prisma.whatsAppBroadcast.findUnique({ where: { id }, select: { id: true } });
  if (!exists) throw notFound('Broadcast not found.');
  const where = { broadcastId: id, ...(status ? { status: { in: RECIPIENT_FILTERS[status] } } : {}) };
  const [rows, total] = await Promise.all([
    prisma.whatsAppBroadcastRecipient.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      include: {
        farmer: { select: { id: true, name: true, district: true, state: true } },
        contact: { select: { id: true, name: true, source: true } },
      },
      ...toSkipTake({ page, pageSize }),
    }),
    prisma.whatsAppBroadcastRecipient.count({ where }),
  ]);
  const items = rows.map((r) => ({
    id: r.id,
    farmer: r.farmer ?? null,
    // Imported roster contact (never registered in the app).
    contact: r.contact ?? null,
    phone: `+${r.phone}`,
    status: r.status,
    errorCode: r.errorCode,
    error: r.error ?? describeWhatsAppError(r.errorCode),
    sentAt: r.sentAt,
    updatedAt: r.updatedAt,
  }));
  return paginated(items, total, { page, pageSize });
}

/** Snapshot the audience into recipient rows and start the dispatch job. */
export async function createBroadcast(adminId, input) {
  const template = await requireSendableTemplate(input.templateName, input.templateLanguage);
  validateVariables(template, input.variables);

  const selection = {
    audience: input.audience,
    state: input.state,
    district: input.district,
    farmerIds: input.farmerIds,
    contactIds: input.contactIds,
    includeContacts: input.includeContacts,
    contactSource: input.contactSource,
  };
  const batch = input.batchSize ? { size: input.batchSize, templateName: template.name } : null;
  const [{ rows, counts }, room] = await Promise.all([
    resolveAudience(selection, template.category, batch),
    dailyRemaining(),
  ]);
  const { invalidPhone } = counts;
  const queued = counts.eligible;
  if (!queued) {
    throw badRequest(
      'audience: nobody can receive this broadcast (none matched, or all have opted out, were messaged recently or already got this template).',
    );
  }
  // Meta's daily cap on new conversations: never queue more than is left today.
  if (room.dailyRemaining != null && queued > room.dailyRemaining) {
    throw badRequest(
      `audience: ${queued.toLocaleString('en-IN')} people selected, but WhatsApp allows only ${room.dailyRemaining.toLocaleString('en-IN')} more today (limit ${room.dailyLimit.toLocaleString('en-IN')} per 24h). Send to the next ${room.dailyRemaining.toLocaleString('en-IN')} instead.`,
    );
  }
  if (rows.length > MAX_RECIPIENTS) {
    throw badRequest(`audience: a broadcast can reach at most ${MAX_RECIPIENTS} people; narrow the selection.`);
  }

  const id = await prisma.$transaction(
    async (tx) => {
      const broadcast = await tx.whatsAppBroadcast.create({
        data: {
          name: input.name,
          templateName: template.name,
          templateLanguage: template.language,
          templateCategory: template.category,
          variables: input.variables,
          preview: renderPreview(template, input.variables),
          audience: input.audience,
          includeContacts: input.audience === 'ALL' && Boolean(input.includeContacts),
          contactSource: input.audience === 'IMPORTED' ? (input.contactSource ?? null) : null,
          state: input.audience === 'SEGMENT' ? input.state : null,
          district: input.audience === 'SEGMENT' ? (input.district ?? null) : null,
          totalCount: rows.length,
          createdById: adminId,
        },
        select: { id: true },
      });
      for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
        await tx.whatsAppBroadcastRecipient.createMany({
          data: rows.slice(i, i + INSERT_CHUNK).map((r) => ({ ...r, broadcastId: broadcast.id })),
          skipDuplicates: true,
        });
      }
      await enqueue(JOB_TYPES.BROADCAST_DISPATCH, { broadcastId: broadcast.id }, new Date(), { client: tx });
      return broadcast.id;
    },
    { timeout: 60_000 },
  );

  logger.info('whatsapp.broadcast.created', { broadcastId: id, queued, total: rows.length, invalidPhone });
  return { ...(await getBroadcast(id)), invalidPhone };
}

export async function cancelBroadcast(id) {
  const { count } = await prisma.whatsAppBroadcast.updateMany({
    where: { id, status: { in: ['SENDING', 'PAUSED'] } },
    data: { status: 'CANCELLED', completedAt: new Date() },
  });
  if (!count) {
    const exists = await prisma.whatsAppBroadcast.findUnique({ where: { id }, select: { status: true } });
    if (!exists) throw notFound('Broadcast not found.');
    throw conflict(`This broadcast is already ${exists.status.toLowerCase()}.`);
  }
  await prisma.whatsAppBroadcastRecipient.updateMany({
    where: { broadcastId: id, status: 'QUEUED' },
    data: { status: 'SKIPPED', error: 'Broadcast cancelled' },
  });
  return getBroadcast(id);
}

export async function resumeBroadcast(id) {
  const broadcast = await prisma.whatsAppBroadcast.findUnique({ where: { id } });
  if (!broadcast) throw notFound('Broadcast not found.');
  if (broadcast.status !== 'PAUSED') throw conflict('Only a paused broadcast can be resumed.');
  await requireSendableTemplate(broadcast.templateName, broadcast.templateLanguage);

  await prisma.$transaction(async (tx) => {
    await tx.whatsAppBroadcast.update({ where: { id }, data: { status: 'SENDING', lastError: null } });
    await enqueue(JOB_TYPES.BROADCAST_DISPATCH, { broadcastId: id }, new Date(), { client: tx });
  });
  return getBroadcast(id);
}

/** Send the filled template to one number so the admin can check it on a phone. */
export async function sendTest({ templateName, templateLanguage, variables, phone }) {
  const template = await requireSendableTemplate(templateName, templateLanguage);
  validateVariables(template, variables);
  const to = toWhatsAppNumber(phone);
  if (!to) throw badRequest('phone: enter a valid mobile number');

  const farmer = await prisma.farmer.findFirst({
    where: { phone: { in: [phone, `+${to}`, to, to.slice(2)] } },
    select: { name: true, district: true, state: true, village: true },
  });
  try {
    const { waMessageId } = await whatsappCloud.sendTemplate(to, {
      name: template.name,
      language: template.language,
      components: buildComponents(template, variables, farmer ?? SAMPLE_FARMER),
    });
    return { waMessageId, mode: config.whatsapp.mode };
  } catch (err) {
    const reason = describeWhatsAppError(err.providerCode);
    if (reason && err instanceof HttpError && err.status === 422) err.message = `${err.message} ${reason}`;
    throw forAdmin(err);
  }
}
