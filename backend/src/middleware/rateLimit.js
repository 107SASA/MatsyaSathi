import rateLimit from 'express-rate-limit';

import { config } from '../config/env.js';
import { SlidingWindowStore } from './slidingWindowStore.js';

const json = (message) => ({ error: { message } });

const windowMs = 15 * 60 * 1000;

function slidingStore(prefix) {
  return new SlidingWindowStore({
    prefix,
    url: config.upstash.url,
    token: config.upstash.token,
  });
}

const sliding = {
  windowMs,
  standardHeaders: true,
  legacyHeaders: false,
};

// Applied to every request except health / CORS preflight.
export const globalLimiter = rateLimit({
  ...sliding,
  max: 300,
  store: slidingStore('global:'),
  skip: (req) => req.path === '/health' || req.method === 'OPTIONS',
  message: json('Too many requests, please try again later.'),
});

// Stricter limiter for authentication routes (login, OTP, refresh, etc.).
export const authLimiter = rateLimit({
  ...sliding,
  max: 20,
  store: slidingStore('auth:'),
  message: json('Too many authentication attempts, please try again later.'),
});

// Sliding window on POST/PUT/PATCH/DELETE outside /auth (auth has its own cap).
export const mutationLimiter = rateLimit({
  ...sliding,
  max: 60,
  store: slidingStore('mut:'),
  skip: (req) =>
    req.method === 'OPTIONS' ||
    req.path === '/health' ||
    req.originalUrl.startsWith('/auth') ||
    !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method),
  message: json('Too many changes, please try again later.'),
});

// OTP requests are throttled per phone number: max 5 per 15 minutes.
// Mount AFTER the body has been validated/normalised so `req.body.phone` is the
// canonical form; falls back to IP if the phone is somehow absent.
export const otpRequestLimiter = rateLimit({
  ...sliding,
  max: 5,
  store: slidingStore('otp:'),
  keyGenerator: (req) => `otp:${req.body?.phone ?? req.ip}`,
  message: json(
    'Too many OTP requests for this number. Try again in a few minutes.',
  ),
});

// OTP verification is throttled per phone so brute-force of the 6-digit code
// cannot run unbounded even before the per-code attempt cap.
export const otpVerifyLimiter = rateLimit({
  ...sliding,
  max: 10,
  store: slidingStore('otp-verify:'),
  keyGenerator: (req) => `otp-verify:${req.body?.phone ?? req.ip}`,
  message: json(
    'Too many verification attempts. Try again in a few minutes.',
  ),
});
