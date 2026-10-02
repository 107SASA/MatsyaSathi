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
    });
  }
}

/** Map a failed Graph media call to a tagged error (codes only in logs). */
function graphFailure(kind, httpStatus, body) {
  const code = Number(body?.error?.code) || null;
  // Media calls carry no recipient, so Meta's error text is safe to log here.
  logger.error(`whatsapp.${kind}.failed`, {
    httpStatus,
    code,
    subcode: Number(body?.error?.error_subcode) || null,
    error: String(body?.error?.message ?? '').slice(0, 200) || null,
  });
  if (httpStatus === 401 || AUTH_CODES.has(code)) {
    return providerError(serviceUnavailable(authMessage(code)), { retryable: true, code });
  }
  const retryable = httpStatus === 429 || httpStatus >= 500 || !httpStatus || RATE_LIMIT_CODES.has(code);
  return providerError(
    retryable
      ? serviceUnavailable('WhatsApp is temporarily unavailable. Please try again.')
      : new HttpError(422, 'WhatsApp rejected the attachment.'),
    { retryable, code },
  );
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
      { retryable: true },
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
      { retryable: true, code },
    );
  }

  if (httpStatus === 401 || AUTH_CODES.has(code)) {
    logger.error('whatsapp.send.auth', { kind, httpStatus, code, subcode });
    throw providerError(serviceUnavailable(authMessage(code)), { retryable: true, code });
  }

  if (code === OUTSIDE_WINDOW_CODE) {
    logger.warn('whatsapp.send.outside_window', { kind, httpStatus, code });
    throw providerError(
      new HttpError(422, 'Outside the 24h window - a template message is required.'),
      { retryable: false, code },
    );
  }

  logger.error('whatsapp.send.failed', { kind, httpStatus, code, subcode });
  if (httpStatus >= 500 || !httpStatus) {
    throw providerError(
      serviceUnavailable('WhatsApp is temporarily unavailable. Please try again.'),
      { retryable: true, code },
    );
  }
  throw providerError(
    new HttpError(422, 'WhatsApp rejected the message.'),
    { retryable: false, code },
  );
}

function requireWhatsAppConfig() {
  const { phoneNumberId, accessToken, graphVersion } = config.whatsapp;
  if (!phoneNumberId || !accessToken) {
    throw providerError(
      serviceUnavailable('WhatsApp is not configured on this server'),
      { retryable: false },
    );
  }
  return { phoneNumberId, accessToken, graphVersion };
}

/** Tag an HttpError so the job runner knows whether a retry can help. */
function providerError(err, { retryable, code = null }) {
  err.retryable = retryable;
  err.providerCode = code;
  return err;
}

export default {
  sendText,
  sendTemplate,
  sendMedia,
  uploadMedia,
  downloadMedia,
  verifyWebhookSignature,
  verifyToken,
  isWithinServiceWindow,
  toRecipient,
};
