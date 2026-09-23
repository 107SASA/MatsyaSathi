import { Router } from 'express';

import { validate } from '../../lib/validate.js';
import { authGuard, requireRole, requireAdmin } from '../../middleware/auth.js';
import { otpRequestLimiter, otpVerifyLimiter } from '../../middleware/rateLimit.js';
import { bindRlsFromValidatedAuth } from '../../db/rlsContext.js';
import {
  otpRequestSchema,
  otpVerifySchema,
  adminLoginSchema,
  refreshSchema,
  updateAdminProfileSchema,
  changeAdminPasswordSchema,
} from './auth.validation.js';
import * as controller from './auth.controller.js';

const router = Router();

// --- Farmer OTP login ------------------------------------------------------
router.post(
  '/otp/request',
  validate(otpRequestSchema),
  bindRlsFromValidatedAuth,
  otpRequestLimiter, // per-phone: 5 / 15 min
  controller.requestOtp,
);

router.post(
  '/otp/verify',
  validate(otpVerifySchema),
  bindRlsFromValidatedAuth,
  otpVerifyLimiter,
  controller.verifyOtp,
);

// --- Admin password login -------------------------------------------------
router.post(
  '/admin/login',
  validate(adminLoginSchema),
  bindRlsFromValidatedAuth,
  controller.adminLogin,
);

// --- Token refresh ------------------------------------------------------------
router.post(
  '/token/refresh',
  validate(refreshSchema),
  bindRlsFromValidatedAuth,
  controller.refresh,
);

// --- Protected -------------------------------------------------------------
// `GET /auth/me` works for any authenticated caller.
router.get('/me', authGuard, controller.me);

router.patch(
  '/admin/profile',
  authGuard,
  requireAdmin,
  validate(updateAdminProfileSchema),
  controller.updateAdminProfile,
);

router.post(
  '/admin/password',
  authGuard,
  requireAdmin,
  validate(changeAdminPasswordSchema),
  controller.changeAdminPassword,
);

// `GET /auth/admin/ping` additionally requires an admin role (RBAC demo).
router.get(
  '/admin/ping',
  authGuard,
  requireRole('SUPER_ADMIN', 'SUPPORT_STAFF'),
  (req, res) => res.json({ ok: true, role: req.user.role }),
);

export default router;
