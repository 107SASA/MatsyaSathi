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

async function send(kind, payload) {
  if (config.whatsapp.mode === 'mock') {
    // Mock is allowed until Meta credentials are available. Messages are logged
    // and not delivered to WhatsApp.
    const waMessageId = `wamid.mock.${crypto.randomUUID()}`;
    logger.info(`[WhatsApp:mock] ${kind} to ${payload.to}`, {
      waMessageId,
      text: payload.text?.body,
      template: payload.template?.name,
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

  if (httpStatus === 401 || code === 190) {
    logger.error('whatsapp.send.auth', { kind, httpStatus, code, subcode });
    throw providerError(
      serviceUnavailable('WhatsApp is not configured on this server'),
      { retryable: true, code },
    );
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
  verifyWebhookSignature,
  verifyToken,
  isWithinServiceWindow,
  toRecipient,
};
