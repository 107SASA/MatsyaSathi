import { asyncHandler } from '../../lib/asyncHandler.js';
import { auditFromReq } from '../../lib/auditLog.js';
import { verifyToken, ADMIN_ROLES } from './tokens.js';
import { unauthorized } from '../../lib/httpError.js';
import * as authService from './auth.service.js';

export const requestOtp = asyncHandler(async (req, res) => {
  const result = await authService.requestOtp(req.body.phone);
  res.status(200).json(result);
});

export const verifyOtp = asyncHandler(async (req, res) => {
  const result = await authService.verifyOtp(req.body.phone, req.body.code);
  res.status(200).json(result);
});

export const adminLogin = asyncHandler(async (req, res) => {
  const result = await authService.adminLogin(req.body.userId, req.body.password);
  res.status(200).json(result);
});

export const refresh = asyncHandler(async (req, res) => {
  let payload;
  try {
    payload = verifyToken(req.body.refreshToken, 'refresh');
  } catch {
    throw unauthorized('Invalid or expired refresh token.');
  }
  const tokens = await authService.refreshTokens(payload);
  res.status(200).json(tokens);
});

// Returns JWT claims for farmers; full profile (name, prefs) for admins.
export const me = asyncHandler(async (req, res) => {
  if (ADMIN_ROLES.includes(req.user.role)) {
    res.json({ user: await authService.getAdminMe(req.user.id) });
    return;
  }
  res.json({ user: req.user });
});

export const updateAdminProfile = asyncHandler(async (req, res) => {
  const user = await authService.updateAdminProfile(req.user.id, req.body);
  await auditFromReq(req, {
    action: 'UPDATE',
    entityType: 'AdminUser',
    entityId: req.user.id,
    summary: 'profile',
  });
  res.json({ user });
});

export const changeAdminPassword = asyncHandler(async (req, res) => {
  const result = await authService.changeAdminPassword(
    req.user.id,
    req.body.currentPassword,
    req.body.newPassword,
  );
  await auditFromReq(req, {
    action: 'UPDATE',
    entityType: 'AdminUser',
    entityId: req.user.id,
    summary: 'password_changed',
  });
  res.json(result);
});
