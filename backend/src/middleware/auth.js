import { verifyToken, ADMIN_ROLES } from '../modules/auth/tokens.js';
import { unauthorized, forbidden } from '../lib/httpError.js';
import { prisma } from '../db/prisma.js';
import { effectivePermissions } from '../lib/adminPermissions.js';

/**
 * authGuard — require a valid `Authorization: Bearer <accessToken>` header.
 * On success attaches `req.user = { id, role, phone?, farmerId?, userId?, email?, permissions? }`.
 */
export function authGuard(req, _res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next(unauthorized('Missing or malformed Authorization header.'));
  }

  let payload;
  try {
    payload = verifyToken(token, 'access');
  } catch {
    return next(unauthorized('Invalid or expired token.'));
  }

  req.user = {
    id: payload.sub,
    role: payload.role,
    phone: payload.phone,
    farmerId: payload.farmerId ?? null,
    userId: payload.userId,
    email: payload.email,
  };

  if (!ADMIN_ROLES.includes(payload.role)) return next();

  prisma.adminUser
    .findUnique({
      where: { id: payload.sub },
      select: {
        role: true,
        userId: true,
        email: true,
        permissions: true,
        roleProfile: { select: { privilege: true, permissions: true } },
      },
    })
    .then((admin) => {
      if (!admin) return next(unauthorized('Admin account no longer exists.'));
      req.user.role = admin.role;
      req.user.userId = admin.userId;
      req.user.email = admin.email;
      req.user.permissions = effectivePermissions(admin);
      next();
    })
    .catch(next);
}

/**
 * requireRole(...roles) — allow the request only if `req.user.role` is one of
 * the listed roles. Must be mounted after `authGuard`.
 *
 *   router.get('/admin/x', authGuard, requireRole('SUPER_ADMIN'), handler)
 */
export function requireRole(...roles) {
  const allowed = new Set(roles.flat());
  return (req, _res, next) => {
    if (!req.user) {
      return next(unauthorized('Authentication required.'));
    }
    if (!allowed.has(req.user.role)) {
      return next(forbidden('You do not have access to this resource.'));
    }
    return next();
  };
}

/**
 * optionalAuth — for public routes whose response depends on who asks. No
 * Authorization header → anonymous. A header that is present but invalid or
 * expired still 401s (so clients refresh instead of silently getting the
 * public view).
 */
export function optionalAuth(req, res, next) {
  if (!req.get('authorization')) return next();
  return authGuard(req, res, next);
}

/**
 * requireAdmin — shorthand for `requireRole(...ADMIN_ROLES)`. Must be mounted
 * after `authGuard`.
 */
export const requireAdmin = requireRole(...ADMIN_ROLES);

/**
 * requirePermission(...keys) — admin must hold at least one of the sidebar
 * module keys. Super Admin always passes. Must be mounted after `authGuard`.
 */
export function requirePermission(...moduleKeys) {
  const needed = moduleKeys.flat();
  return (req, _res, next) => {
    if (!req.user) {
      return next(unauthorized('Authentication required.'));
    }
    if (!ADMIN_ROLES.includes(req.user.role)) {
      return next(forbidden('You do not have access to this resource.'));
    }
    if (req.user.role === 'SUPER_ADMIN') return next();
    const perms = new Set(req.user.permissions ?? []);
    if (needed.some((key) => perms.has(key))) return next();
    return next(forbidden('You do not have access to this resource.'));
  };
}

export default { authGuard, optionalAuth, requireRole, requireAdmin, requirePermission };
