import crypto from 'node:crypto';

import { config } from '../config/env.js';
import { logger } from '../config/logger.js';
import { HttpError, serviceUnavailable, tooManyRequests } from './httpError.js';

const GRAPH_BASE_URL = 'https://graph.facebook.com';
const WA_TIMEOUT_MS = 12_000;

// Meta's 24h customer-service window: free-form messages are only allowed
// within 24h of the contact's last inbound message; after that only
// pre-approved templates may be sent.
export const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

// Graph error codes (error.code) that mean "slow down" rather than "broken".
// https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes
const RATE_LIMIT_CODES = new Set([4, 80007, 130429, 131048, 131056]);
// Token/app problems: 190 invalid or expired token, 200 "API access blocked"
// (Meta restricted the app), 10 permission denied.
const AUTH_CODES = new Set([10, 190, 200]);

function authMessage(code) {
  if (code === 200) {
    return 'Meta has blocked WhatsApp API access for this app. Check the Meta app / Business Manager for restrictions.';
  }
  if (code === 190) return 'The WhatsApp access token is invalid or expired.';
  return 'WhatsApp is not configured on this server';
}

// Re-engagement message: sent free-form outside the 24h window.
const OUTSIDE_WINDOW_CODE = 131047;

/** Digits the Cloud API expects as `to`: country code + number, no "+". */
export function toRecipient(waContactId) {
  return String(waContactId ?? '').replace(/\D/g, '');
}

export function isWithinServiceWindow(lastInboundAt, now = new Date()) {
  if (!lastInboundAt) return false;
  return now.getTime() - new Date(lastInboundAt).getTime() < SERVICE_WINDOW_MS;
}

/**
 * Check Meta's `X-Hub-Signature-256: sha256=<hex>` header against an
 * HMAC-SHA256 of the exact request bytes. Constant-time compare.
 */
export function verifyWebhookSignature(rawBody, header, appSecret = config.whatsapp.appSecret) {
  if (!appSecret || !Buffer.isBuffer(rawBody) || typeof header !== 'string') return false;
  const [scheme, hex] = header.split('=');
  if (scheme !== 'sha256' || !/^[0-9a-f]{64}$/i.test(hex ?? '')) return false;

  const expected = crypto.createHmac('sha256', appSecret).update(rawBody).digest();
  const received = Buffer.from(hex, 'hex');
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

/** Constant-time compare for the GET handshake's hub.verify_token. */
export function verifyToken(candidate, expected = config.whatsapp.verifyToken) {
  if (!expected || typeof candidate !== 'string') return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

/**
 * Send a free-form text message. Only valid inside the 24h service window.
 * @returns {Promise<{ waMessageId: string }>}
 */
export function sendText(waContactId, body) {
  return send('text', {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: toRecipient(waContactId),
    type: 'text',
    text: { body, preview_url: false },
  });
}

/**
 * Send a pre-approved template message (allowed at any time).
 * @param {{ name: string, language: string, components?: object[] }} template
 * @returns {Promise<{ waMessageId: string }>}
 */
export function sendTemplate(waContactId, { name, language, components = [] }) {
  return send('template', {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: toRecipient(waContactId),
    type: 'template',
    template: { name, language: { code: language }, components },
  });
}

const MEDIA_FIELD = Object.freeze({
  IMAGE: 'image',
  VIDEO: 'video',
  AUDIO: 'audio',
  DOCUMENT: 'document',
  STICKER: 'sticker',
});

/**
 * Send an attachment previously uploaded with `uploadMedia`. Captions are
 * supported on images, videos and documents; documents also carry a filename.
 * @param {{ type: keyof typeof MEDIA_FIELD, mediaId: string, caption?: string, fileName?: string }} media
 * @returns {Promise<{ waMessageId: string }>}
 */
export function sendMedia(waContactId, { type, mediaId, caption, fileName }) {
  const field = MEDIA_FIELD[type];
  const object = { id: mediaId };
  if (caption && type !== 'AUDIO' && type !== 'STICKER') object.caption = caption;
  if (type === 'DOCUMENT' && fileName) object.filename = fileName;
  return send(field, {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: toRecipient(waContactId),
    type: field,
    [field]: object,
  });
}

/**
 * Upload a file to Meta so it can be sent by id (media ids stay valid ~30 days).
 * @returns {Promise<string>} media id
 */
export async function uploadMedia({ buffer, mime, fileName }) {
  if (config.whatsapp.mode === 'mock') return `mock-media-${crypto.randomUUID()}`;
  const wa = requireWhatsAppConfig();
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mime);
  form.append('file', new Blob([buffer], { type: mime }), fileName || 'file');

  const res = await graphFetch(`${GRAPH_BASE_URL}/${wa.graphVersion}/${wa.phoneNumberId}/media`, {
    method: 'POST',
    headers: { authorization: `Bearer ${wa.accessToken}` },
    body: form,
    timeoutMs: 60_000,
    kind: 'media_upload',
  });
  const body = await res.json().catch(() => null);
  if (res.ok && body?.id) return String(body.id);
  throw graphFailure('media_upload', res.status, body);
}

/**
 * Download an inbound attachment: Graph returns a short-lived URL (~5 min)
 * that must be fetched with the same bearer token.
 * @returns {Promise<{ buffer: Buffer, mime: string, size: number }>}
 */
export async function downloadMedia(mediaId, { maxBytes }) {
  const wa = requireWhatsAppConfig();
  const metaRes = await graphFetch(`${GRAPH_BASE_URL}/${wa.graphVersion}/${encodeURIComponent(mediaId)}`, {
    headers: { authorization: `Bearer ${wa.accessToken}` },
    kind: 'media_info',
  });
  const info = await metaRes.json().catch(() => null);
  if (!metaRes.ok || !info?.url) throw graphFailure('media_info', metaRes.status, info);

  const size = Number(info.file_size) || 0;
  if (size > maxBytes) {
    throw providerError(new HttpError(413, 'Attachment is too large to store.'), { retryable: false });
  }

  const fileRes = await graphFetch(info.url, {
    headers: { authorization: `Bearer ${wa.accessToken}` },
    timeoutMs: 60_000,
    kind: 'media_download',
  });
  if (!fileRes.ok) throw graphFailure('media_download', fileRes.status, null);
  const buffer = Buffer.from(await fileRes.arrayBuffer());
  if (buffer.length > maxBytes) {
    throw providerError(new HttpError(413, 'Attachment is too large to store.'), { retryable: false });
  }
  return { buffer, mime: info.mime_type || 'application/octet-stream', size: buffer.length };
}

async function graphFetch(url, { timeoutMs = WA_TIMEOUT_MS, kind, ...init }) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    logger.error('whatsapp.network', { kind, message: err.message });
    throw providerError(serviceUnavailable('Unable to reach WhatsApp. Please try again.'), {
      retryable: true,
      reason: 'network',
    });
  }
}

/**
 * Map a failed Graph call that carries no recipient (media, templates, number
 * info) to a tagged error; Meta's error text is safe to log for these.
 * `exposeMetaMessage` passes Meta's explanation through to the admin (e.g.
 * why a template submission was refused).
 */
function graphFailure(
  kind,
  httpStatus,
  body,
  { rejectMessage = 'WhatsApp rejected the attachment.', exposeMetaMessage = false } = {},
) {
  const code = Number(body?.error?.code) || null;
  logger.error(`whatsapp.${kind}.failed`, {
    httpStatus,
    code,
    subcode: Number(body?.error?.error_subcode) || null,
    error: String(body?.error?.message ?? '').slice(0, 200) || null,
  });
  if (httpStatus === 401 || AUTH_CODES.has(code)) {
    return providerError(serviceUnavailable(authMessage(code)), { retryable: true, code, reason: 'auth' });
  }
  const rateLimited = httpStatus === 429 || RATE_LIMIT_CODES.has(code);
  if (rateLimited || httpStatus >= 500 || !httpStatus) {
    return providerError(serviceUnavailable('WhatsApp is temporarily unavailable. Please try again.'), {
      retryable: true,
      code,
      reason: rateLimited ? 'rate_limit' : 'unavailable',
    });
  }
  const metaText = exposeMetaMessage
    ? [body?.error?.error_user_title, body?.error?.error_user_msg ?? body?.error?.message]
        .filter(Boolean)
        .join(': ')
        .slice(0, 400)
    : '';
  return providerError(new HttpError(422, metaText ? `${rejectMessage} ${metaText}` : rejectMessage), {
    retryable: false,
    code,
    reason: 'rejected',
  });
}

async function send(kind, payload) {
  if (config.whatsapp.mode === 'mock') {
    // Mock is allowed until Meta credentials are available. Messages are logged
    // and not delivered to WhatsApp.
    const waMessageId = `wamid.mock.${crypto.randomUUID()}`;
    logger.info(`[WhatsApp:mock] ${kind} to ${payload.to}`, {
      waMessageId,
      text: payload.text?.body,
      template: payload.template?.name,
      media: payload[kind]?.id,
    });
    return { waMessageId };
  }

  const wa = requireWhatsAppConfig();
  const url = `${GRAPH_BASE_URL}/${wa.graphVersion}/${wa.phoneNumberId}/messages`;

  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${wa.accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(WA_TIMEOUT_MS),
    });
  } catch (err) {
    logger.error('whatsapp.network', { kind, message: err.message });
    throw providerError(
      serviceUnavailable('Unable to reach WhatsApp. Please try again.'),
      { retryable: true, reason: 'network' },
    );
  }

  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  const waMessageId = body?.messages?.[0]?.id;
  if (res.ok && waMessageId) {
    // wamid is Meta's opaque message id (not PII) - what their support needs.
    logger.info('whatsapp.send.ok', { kind, waMessageId });
    return { waMessageId: String(waMessageId) };
  }

  // Only log codes: Graph error messages can echo the recipient number.
  const code = Number(body?.error?.code) || null;
  const subcode = Number(body?.error?.error_subcode) || null;
  const httpStatus = res.status;

  if (httpStatus === 429 || RATE_LIMIT_CODES.has(code)) {
    logger.warn('whatsapp.send.rate_limited', { kind, httpStatus, code });
    throw providerError(
      tooManyRequests('WhatsApp rate limit reached. Try again shortly.'),
      { retryable: true, code, reason: 'rate_limit' },
    );
  }

  if (httpStatus === 401 || AUTH_CODES.has(code)) {
    logger.error('whatsapp.send.auth', { kind, httpStatus, code, subcode });
    throw providerError(serviceUnavailable(authMessage(code)), { retryable: true, code, reason: 'auth' });
  }

  if (code === OUTSIDE_WINDOW_CODE) {
    logger.warn('whatsapp.send.outside_window', { kind, httpStatus, code });
    throw providerError(
      new HttpError(422, 'Outside the 24h window - a template message is required.'),
      { retryable: false, code, reason: 'outside_window' },
    );
  }

  logger.error('whatsapp.send.failed', { kind, httpStatus, code, subcode });
  if (httpStatus >= 500 || !httpStatus) {
    throw providerError(
      serviceUnavailable('WhatsApp is temporarily unavailable. Please try again.'),
      { retryable: true, code, reason: 'unavailable' },
    );
  }
  throw providerError(
    new HttpError(422, 'WhatsApp rejected the message.'),
    { retryable: false, code, reason: 'rejected' },
  );
}

// ---------------------------------------------------------------------------
// Message templates (WhatsApp Business Account) and number health
// ---------------------------------------------------------------------------

const TEMPLATE_FIELDS = 'id,name,language,status,category,components,rejected_reason,parameter_format';
// Meta moved the daily limit from the number (`messaging_limit_tier`, now
// omitted) to the business portfolio (`whatsapp_business_manager_messaging_limit`).
const PHONE_FIELDS =
  'display_phone_number,verified_name,quality_rating,messaging_limit_tier,whatsapp_business_manager_messaging_limit,name_status';
const MAX_TEMPLATE_PAGES = 20;

/**
 * Every template on the business account, any status (APPROVED, PENDING,
 * REJECTED, PAUSED, DISABLED...), as raw Graph objects.
 * @returns {Promise<object[]>}
 */
export async function listTemplates() {
  if (config.whatsapp.mode === 'mock') return structuredClone(mockTemplates);
  const wa = requireBusinessAccountConfig();
  let url = `${GRAPH_BASE_URL}/${wa.graphVersion}/${wa.businessAccountId}/message_templates?fields=${TEMPLATE_FIELDS}&limit=100`;
  const templates = [];
  for (let page = 0; url && page < MAX_TEMPLATE_PAGES; page += 1) {
    const res = await graphFetch(url, {
      headers: { authorization: `Bearer ${wa.accessToken}` },
      kind: 'template_list',
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(body?.data)) {
      throw graphFailure('template_list', res.status, body, {
        rejectMessage: 'Could not load WhatsApp templates.',
        exposeMetaMessage: true,
      });
    }
    templates.push(...body.data);
    url = body.paging?.next ?? null;
  }
  return templates;
}

/**
 * Submit a template for Meta review. Review usually takes minutes (up to
 * 24-48h); the outcome then shows up in `listTemplates`.
 * @param {{ name: string, language: string, category: string, components: object[] }} definition
 * @returns {Promise<{ id: string, status: string, category: string }>}
 */
export async function createTemplate(definition) {
  if (config.whatsapp.mode === 'mock') {
    // Mock approves instantly so the whole broadcast flow can be tried locally.
    const created = {
      id: `mock-template-${crypto.randomUUID()}`,
      status: 'APPROVED',
      parameter_format: 'POSITIONAL',
      ...structuredClone(definition),
    };
    mockTemplates.push(created);
    logger.info('[WhatsApp:mock] template created', { name: definition.name });
    return { id: created.id, status: created.status, category: created.category };
  }
  const wa = requireBusinessAccountConfig();
  const res = await graphFetch(`${GRAPH_BASE_URL}/${wa.graphVersion}/${wa.businessAccountId}/message_templates`, {
    method: 'POST',
    headers: { authorization: `Bearer ${wa.accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify(definition),
    kind: 'template_create',
  });
  const body = await res.json().catch(() => null);
  if (res.ok && body?.id) {
    logger.info('whatsapp.template_create.ok', { name: definition.name, status: body.status });
    return { id: String(body.id), status: body.status, category: body.category };
  }
  throw graphFailure('template_create', res.status, body, {
    rejectMessage: 'Meta refused the template.',
    exposeMetaMessage: true,
  });
}

/** Delete a template (every language under that name). */
export async function deleteTemplate(name) {
  if (config.whatsapp.mode === 'mock') {
    for (let i = mockTemplates.length - 1; i >= 0; i -= 1) {
      if (mockTemplates[i].name === name) mockTemplates.splice(i, 1);
    }
    return;
  }
  const wa = requireBusinessAccountConfig();
  const res = await graphFetch(
    `${GRAPH_BASE_URL}/${wa.graphVersion}/${wa.businessAccountId}/message_templates?name=${encodeURIComponent(name)}`,
    { method: 'DELETE', headers: { authorization: `Bearer ${wa.accessToken}` }, kind: 'template_delete' },
  );
  const body = await res.json().catch(() => null);
  if (res.ok && body?.success !== false) return;
  throw graphFailure('template_delete', res.status, body, {
    rejectMessage: 'Meta refused to delete the template.',
    exposeMetaMessage: true,
  });
}

/**
 * Health of the sending number: Meta's quality rating (GREEN/YELLOW/RED) and
 * the daily business-initiated messaging limit tier (TIER_250, TIER_1K ...).
 */
export async function getPhoneNumberInfo() {
  if (config.whatsapp.mode === 'mock') {
    return {
      display_phone_number: 'mock number',
      verified_name: 'Matsya Sathi (mock)',
      quality_rating: 'GREEN',
      whatsapp_business_manager_messaging_limit: 'TIER_250',
      name_status: 'APPROVED',
    };
  }
  const wa = requireWhatsAppConfig();
  const res = await graphFetch(`${GRAPH_BASE_URL}/${wa.graphVersion}/${wa.phoneNumberId}?fields=${PHONE_FIELDS}`, {
    headers: { authorization: `Bearer ${wa.accessToken}` },
    kind: 'phone_info',
  });
  const body = await res.json().catch(() => null);
  if (res.ok && body) return body;
  throw graphFailure('phone_info', res.status, body, {
    rejectMessage: 'Could not read the WhatsApp number status.',
    exposeMetaMessage: true,
  });
}

// Mock-mode template store (per process) so the dashboard flow works offline.
const mockTemplates = [
  {
    id: 'mock-template-update',
    name: 'matsya_sathi_update',
    language: 'en',
    status: 'APPROVED',
    category: 'MARKETING',
    parameter_format: 'POSITIONAL',
    components: [
      { type: 'HEADER', format: 'TEXT', text: 'Matsya Sathi update' },
      {
        type: 'BODY',
        text: 'Namaste {{1}},\n\n{{2}}\n\nFor advice, reply to this message.',
        example: { body_text: [['Ramesh', 'Free pond water testing camp this Saturday.']] },
      },
      { type: 'FOOTER', text: 'Reply STOP to stop these updates' },
      { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Stop promotions' }] },
    ],
  },
  {
    id: 'mock-template-alert',
    name: 'disease_alert',
    language: 'en',
    status: 'APPROVED',
    category: 'UTILITY',
    parameter_format: 'POSITIONAL',
    components: [
      { type: 'HEADER', format: 'IMAGE', example: { header_handle: ['https://example.com/alert.jpg'] } },
      {
        type: 'BODY',
        text: 'Alert for farmers in {{1}}: {{2}}',
        example: { body_text: [['Nellore', 'White spot cases reported nearby.']] },
      },
    ],
  },
  {
    id: 'mock-template-pending',
    name: 'festival_offer',
    language: 'hi',
    status: 'PENDING',
    category: 'MARKETING',
    parameter_format: 'POSITIONAL',
    components: [{ type: 'BODY', text: 'Namaste {{1}}! Diwali offer on feed.' }],
  },
];

function requireWhatsAppConfig() {
  const { phoneNumberId, accessToken, graphVersion } = config.whatsapp;
  if (!phoneNumberId || !accessToken) {
    throw providerError(
      serviceUnavailable('WhatsApp is not configured on this server'),
      { retryable: false, reason: 'config' },
    );
  }
  return { phoneNumberId, accessToken, graphVersion };
}

function requireBusinessAccountConfig() {
  const { businessAccountId, accessToken, graphVersion } = config.whatsapp;
  if (!businessAccountId || !accessToken) {
    throw providerError(
      serviceUnavailable('WhatsApp templates need WHATSAPP_BUSINESS_ACCOUNT_ID and WHATSAPP_ACCESS_TOKEN on the server.'),
      { retryable: false, reason: 'config' },
    );
  }
  return { businessAccountId, accessToken, graphVersion };
}

/**
 * Tag an HttpError so the job runner knows whether a retry can help. `reason`
 * lets callers (e.g. the broadcast job) tell an expired token or rate limit
 * apart from one rejected recipient.
 * @param {Error} err
 * @param {{ retryable: boolean, code?: number|null, reason?: 'auth'|'config'|'rate_limit'|'outside_window'|'network'|'unavailable'|'rejected'|null }} tags
 */
function providerError(err, { retryable, code = null, reason = null }) {
  err.retryable = retryable;
  err.providerCode = code;
  err.reason = reason;
  return err;
}

export default {
  sendText,
  sendTemplate,
  listTemplates,
  createTemplate,
  deleteTemplate,
  getPhoneNumberInfo,
  sendMedia,
  uploadMedia,
  downloadMedia,
  verifyWebhookSignature,
  verifyToken,
  isWithinServiceWindow,
  toRecipient,
};
