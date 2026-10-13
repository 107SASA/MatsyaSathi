import crypto from 'node:crypto';

import bcrypt from 'bcrypt';

import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { serviceUnavailable, tooManyRequests } from '../../lib/httpError.js';

export const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_SALT_ROUNDS = 12;
const MC_COUNTRY_CODE = '91';
const MC_OTP_LENGTH = '6';
const MC_TIMEOUT_MS = 12_000;

/** Cryptographically-strong 6-digit code, zero-padded ("000123" is valid). */
export function generateCode() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/** The app-store review number (exact E.164 match; see REVIEW_LOGIN_PHONE). */
export function isReviewLogin(phone, reviewLogin = config.reviewLogin) {
  return reviewLogin.enabled && String(phone).replace(/[\s-]/g, '') === reviewLogin.phone;
}

/**
 * Strip a leading +91 / 91 so Message Central receives a 10-digit mobileNumber
 * with countryCode=91 as required by VerifyNow.
 */
export function toIndiaMobileNumber(phone) {
  const digits = String(phone).replace(/\D/g, '');
  if (digits.startsWith(MC_COUNTRY_CODE) && digits.length > 10) {
    return digits.slice(MC_COUNTRY_CODE.length);
  }
  return digits;
}

/**
 * Issue an OTP for a phone number.
 *
 * mock: generate locally, log the code, return a bcrypt hash.
 * sms:  Message Central VerifyNow generates + delivers the SMS and returns a
 *       verificationId. The frontend still only sees `{ message }`; the id is
 *       stored server-side on OtpCode.
 *
 * @param {string} phone E.164-ish phone number
 * @returns {Promise<{ codeHash: string|null, verificationId: string|null, expiresAt: Date }>}
 */
export async function issueOtp(phone) {
  if (isReviewLogin(phone)) {
    // Store-review account: fixed code, no SMS. The code is never logged.
    logger.info('otp.review_login.issued');
    return {
      codeHash: await bcrypt.hash(config.reviewLogin.otp, OTP_SALT_ROUNDS),
      verificationId: null,
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
    };
  }

  if (config.otpMode === 'mock') {
    const code = generateCode();
    // Dev/test only - src/config/env.js refuses to boot with OTP_MODE=mock when
    // NODE_ENV=production, so real OTP codes are never written to prod logs.
    logger.info(`[OTP:mock] code for ${phone} is ${code} (valid 5 minutes)`);
    // eslint-disable-next-line no-console
    console.log(`\n  ┌─ OTP (mock) ────────────────────────────────\n  │  phone: ${phone}\n  │  code:  ${code}\n  │  ttl:   5 minutes\n  └─────────────────────────────────────────────\n`);
    return {
      codeHash: await bcrypt.hash(code, OTP_SALT_ROUNDS),
      verificationId: null,
      expiresAt: new Date(Date.now() + OTP_TTL_MS),
    };
  }

  return sendViaMessageCentral(phone);
}

/**
 * Confirm a user-entered code against the outstanding OtpCode row.
 * @returns {Promise<{ ok: boolean, reason: 'ok'|'wrong'|'expired' }>}
 */
export async function confirmOtp(record, code) {
  if (record.verificationId) {
    return validateViaMessageCentral(record.verificationId, code);
  }
  if (!record.codeHash) {
    return { ok: false, reason: 'expired' };
  }
  const ok = await bcrypt.compare(code, record.codeHash);
  return { ok, reason: ok ? 'ok' : 'wrong' };
}

async function sendViaMessageCentral(phone) {
  const mc = requireMessageCentralConfig();
  const mobileNumber = toIndiaMobileNumber(phone);
  const url = new URL(`${mc.baseUrl}/verification/v3/send`);
  url.searchParams.set('countryCode', MC_COUNTRY_CODE);
  url.searchParams.set('flowType', 'SMS');
  url.searchParams.set('mobileNumber', mobileNumber);
  url.searchParams.set('otpLength', MC_OTP_LENGTH);
  url.searchParams.set('customerId', mc.customerId);

  const { httpStatus, body } = await mcRequest(url, 'POST');
  const responseCode = mcResponseCode(body, httpStatus);
  const data = body?.data && typeof body.data === 'object' ? body.data : {};
  const verificationId = stringifyId(data.verificationId ?? data.verficationId);

  if (responseCode === 409 && verificationId) {
    logger.warn('otp.messagecentral.send.duplicate', { responseCode, verificationId });
    return {
      codeHash: null,
      verificationId,
      expiresAt: expiryFromTimeout(data.timeout),
    };
  }

  if (responseCode === 506 || responseCode === 409) {
    throw tooManyRequests(
      'An OTP was already sent. Please wait a minute before requesting another.',
    );
  }

  if (responseCode === 800) {
    throw tooManyRequests(
      'Too many OTP requests for this number. Try again in a few minutes.',
    );
  }

  if (httpStatus === 401 || responseCode === 501) {
    logger.error('otp.messagecentral.send.auth', { responseCode, httpStatus });
    throw serviceUnavailable('SMS delivery is not configured on this server');
  }

  if (responseCode !== 200 || !verificationId) {
    logger.error('otp.messagecentral.send.failed', {
      responseCode,
      httpStatus,
      verificationId,
    });
    throw serviceUnavailable('Unable to send OTP right now. Please try again.');
  }

  // verificationId is the provider's opaque transaction id (not PII) — it is
  // what their support team needs to trace a message that was accepted here
  // but never delivered to the handset.
  logger.info('otp.messagecentral.send.ok', { verificationId });
  return {
    codeHash: null,
    verificationId,
    expiresAt: expiryFromTimeout(data.timeout),
  };
}

async function validateViaMessageCentral(verificationId, code) {
  const mc = requireMessageCentralConfig();
  const url = new URL(`${mc.baseUrl}/verification/v3/validateOtp`);
  url.searchParams.set('verificationId', verificationId);
  url.searchParams.set('code', code);

  const { httpStatus, body } = await mcRequest(url, 'GET');
  const responseCode = mcResponseCode(body, httpStatus);
  const data = body?.data && typeof body.data === 'object' ? body.data : {};
  const status = String(data.verificationStatus || '').toUpperCase();

  if (status === 'VERIFICATION_COMPLETED' && (responseCode === 200 || !responseCode)) {
    return { ok: true, reason: 'ok' };
  }

  if (responseCode === 702) {
    return { ok: false, reason: 'wrong' };
  }

  if (responseCode === 505 || responseCode === 705 || responseCode === 703) {
    return { ok: false, reason: 'expired' };
  }

  if (responseCode === 700) {
    return { ok: false, reason: 'wrong' };
  }

  if (responseCode === 800) {
    throw tooManyRequests(
      'Too many verification attempts. Try again in a few minutes.',
    );
  }

  if (httpStatus === 401 || responseCode === 501) {
    logger.error('otp.messagecentral.verify.auth', { responseCode, httpStatus });
    throw serviceUnavailable('Unable to verify OTP right now. Please try again.');
  }

  logger.error('otp.messagecentral.verify.failed', { responseCode, httpStatus });
  throw serviceUnavailable('Unable to verify OTP right now. Please try again.');
}

function requireMessageCentralConfig() {
  const { customerId, authToken, baseUrl } = config.messageCentral;
  if (!customerId || !authToken) {
    throw serviceUnavailable('SMS delivery is not configured on this server');
  }
  return { customerId, authToken, baseUrl };
}

async function mcRequest(url, method) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: {
        accept: '*/*',
        authToken: config.messageCentral.authToken,
      },
      signal: AbortSignal.timeout(MC_TIMEOUT_MS),
    });
  } catch (err) {
    logger.error('otp.messagecentral.network', { message: err.message });
    throw serviceUnavailable('Unable to reach the SMS provider. Please try again.');
  }

  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { httpStatus: res.status, body };
}

function mcResponseCode(body, httpStatus) {
  const raw = body?.data?.responseCode ?? body?.responseCode ?? httpStatus;
  const n = Number(raw);
  return Number.isFinite(n) ? n : httpStatus;
}

function stringifyId(value) {
  if (value === null || value === undefined || value === '') return null;
  return String(value);
}

function expiryFromTimeout(timeout) {
  const seconds = Number(timeout);
  const ttlMs =
    Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : OTP_TTL_MS;
  return new Date(Date.now() + ttlMs);
}
