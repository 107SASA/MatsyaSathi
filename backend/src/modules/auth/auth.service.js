import crypto from 'node:crypto';

import bcrypt from 'bcrypt';

import { prisma } from '../../db/prisma.js';
import { logger } from '../../config/logger.js';
import { badRequest, unauthorized } from '../../lib/httpError.js';
import {
  confirmOtp,
  generateCode,
  issueOtp,
  OTP_TTL_MS,
} from './otpProvider.js';
import { issueTokenPair, ROLES, ADMIN_ROLES } from './tokens.js';
import { effectivePermissions } from '../../lib/adminPermissions.js';

export const roleProfileSelect = {
  id: true,
  name: true,
  slug: true,
  isSystem: true,
  privilege: true,
  permissions: true,
};

export const adminPublicSelect = {
  id: true,
  userId: true,
  email: true,
  name: true,
  role: true,
  language: true,
  emailNotifications: true,
  pushNotifications: true,
  smsAlerts: true,
  darkMode: true,
  autoRefresh: true,
  permissions: true,
  roleProfileId: true,
  roleProfile: { select: roleProfileSelect },
  createdAt: true,
  updatedAt: true,
};

function toPublicAdmin(admin) {
  if (!admin) return null;
  return {
    id: admin.id,
    userId: admin.userId,
    email: admin.email ?? null,
    name: admin.name ?? null,
    role: admin.role,
    language: admin.language ?? 'en',
    emailNotifications: admin.emailNotifications ?? true,
    pushNotifications: admin.pushNotifications ?? true,
    smsAlerts: admin.smsAlerts ?? false,
    darkMode: admin.darkMode ?? false,
    autoRefresh: admin.autoRefresh ?? true,
    permissions: effectivePermissions(admin),
    roleProfileId: admin.roleProfileId ?? admin.roleProfile?.id ?? null,
    roleProfile: admin.roleProfile
      ? {
          id: admin.roleProfile.id,
          name: admin.roleProfile.name,
          slug: admin.roleProfile.slug,
          isSystem: admin.roleProfile.isSystem,
          privilege: admin.roleProfile.privilege,
        }
      : null,
    createdAt: admin.createdAt,
    updatedAt: admin.updatedAt,
  };
}

// bcrypt work factor. Prompt requires >= 12 for admin passwords; we use the
// same factor for OTP hashes so a DB leak never exposes live codes.
const SALT_ROUNDS = 12;

const MAX_VERIFY_ATTEMPTS = 5; // per issued code

/**
 * POST /auth/otp/request — issue an OTP for a phone number.
 * mock: local 6-digit code. sms: Message Central VerifyNow send API.
 * The verificationId (sms) is stored server-side; the HTTP contract is unchanged
 * (`{ message }` only) so the farmer app does not need the provider id.
 */
export async function requestOtp(phone) {
  // Call the provider first so a failed/rate-limited send does not consume the
  // previous still-valid code.
  const issued = await issueOtp(phone);

  // One transaction, serialised per number, so parallel requests can't leave
  // several live codes behind (retire old + store new is atomic).
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`otp:${phone}`}))`;
    await tx.otpCode.updateMany({
      where: { phone, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    await tx.otpCode.create({
      data: {
        phone,
        codeHash: issued.codeHash,
        verificationId: issued.verificationId,
        expiresAt: issued.expiresAt,
      },
    });
  });

  return { message: 'If the number is valid, an OTP has been sent.' };
}

/**
 * POST /auth/otp/verify — check a code and, on success, issue a token pair with
 * the FARMER role. A farmer profile may not exist yet (created during
 * onboarding); the token still carries the phone so onboarding can attach it.
 */
export async function verifyOtp(phone, code) {
  const record = await prisma.otpCode.findFirst({
    where: { phone, consumedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) {
    throw badRequest('Invalid or expired code. Request a new one.');
  }

  if (record.attempts >= MAX_VERIFY_ATTEMPTS) {
    await prisma.otpCode.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    });
    throw badRequest('Too many incorrect attempts. Request a new code.');
  }

  const result = await confirmOtp(record, code);
  if (result.reason === 'expired') {
    await prisma.otpCode.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    });
    throw badRequest('Invalid or expired code. Request a new one.');
  }
  if (!result.ok) {
    await prisma.otpCode.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    throw badRequest('Incorrect code.');
  }

  // Consume the code so it cannot be replayed.
  await prisma.otpCode.update({
    where: { id: record.id },
    data: { consumedAt: new Date() },
  });

  const farmer = await prisma.farmer.findUnique({ where: { phone } });

  // Not onboarded yet? If this number came from an imported roster we already
  // know their name — hand it back so onboarding can pre-fill it. Never gates
  // registration: an unknown number just gets a null and onboards as usual.
  let prefillName = null;
  if (!farmer) {
    const contact = await prisma.farmerContact.findUnique({
      where: { phone },
      select: { name: true },
    });
    prefillName = contact?.name ?? null;
  }

  // For a not-yet-onboarded farmer there is no row id yet. Use a stable,
  // non-reversible pseudonymous id as the token subject so logs / audit lines
  // never contain the raw phone number. `phone` stays as its own claim (used
  // only server-side to attach the profile during onboarding).
  const anonSub = `anon-${crypto
    .createHash('sha256')
    .update(phone)
    .digest('hex')
    .slice(0, 16)}`;

  const tokens = issueTokenPair({
    sub: farmer?.id ?? anonSub,
    role: ROLES.FARMER,
    phone,
    farmerId: farmer?.id ?? null,
  });

  // Auth-event log: farmer id only when known; the phone number is not logged.
  logger.info('auth.otp_verify.ok', {
    farmerId: farmer?.id ?? null,
    registered: Boolean(farmer),
  });

  return {
    ...tokens,
    farmer: farmer
      ? { id: farmer.id, name: farmer.name, phone: farmer.phone }
      : null,
    registered: Boolean(farmer),
    prefillName,
  };
}

/**
 * POST /auth/admin/login — userId + bcrypt password check for an AdminUser.
 */
export async function adminLogin(userId, password) {
  const admin = await prisma.adminUser.findUnique({ where: { userId } });

  // Compare against a dummy hash when the user is missing so response time
  // does not reveal whether the userId exists.
  const hash =
    admin?.passwordHash ??
    '$2b$12$0000000000000000000000000000000000000000000000000000a';
  const ok = await bcrypt.compare(password, hash);

  if (!admin || !ok) {
    logger.warn('auth.admin_login.failed', { outcome: 'invalid_credentials' });
    throw unauthorized('Invalid user ID or password.');
  }

  const tokens = issueTokenPair({
    sub: admin.id,
    role: admin.role, // SUPER_ADMIN | SUPPORT_STAFF
    userId: admin.userId,
    email: admin.email ?? undefined,
    permissions: effectivePermissions(admin),
  });

  logger.info('auth.admin_login.ok', { userId: admin.id, role: admin.role });

  return { ...tokens, admin: toPublicAdmin(admin) };
}

/** Load the signed-in admin's profile (never the password hash). */
export async function getAdminMe(id) {
  const admin = await prisma.adminUser.findUnique({
    where: { id },
    select: adminPublicSelect,
  });
  if (!admin) throw unauthorized('Admin account no longer exists.');
  return toPublicAdmin(admin);
}

/** Self-service: name + console preferences. */
export async function updateAdminProfile(id, data) {
  const existing = await prisma.adminUser.findUnique({ where: { id } });
  if (!existing) throw unauthorized('Admin account no longer exists.');

  return toPublicAdmin(
    await prisma.adminUser.update({
      where: { id },
      data,
      select: adminPublicSelect,
    }),
  );
}

/** Self-service: verify the current password, then set a new hash. */
export async function changeAdminPassword(id, currentPassword, newPassword) {
  const admin = await prisma.adminUser.findUnique({ where: { id } });
  if (!admin) throw unauthorized('Admin account no longer exists.');

  const ok = await bcrypt.compare(currentPassword, admin.passwordHash);
  if (!ok) throw badRequest('Current password is incorrect.');

  await prisma.adminUser.update({
    where: { id },
    data: { passwordHash: await bcrypt.hash(newPassword, SALT_ROUNDS) },
  });

  logger.info('auth.admin_password.changed', { userId: id });
  return { ok: true };
}

/**
 * POST /auth/token/refresh — swap a valid refresh token for a fresh pair.
 */
export async function refreshTokens(payload) {
  if (ADMIN_ROLES.includes(payload.role)) {
    const admin = await prisma.adminUser.findUnique({ where: { id: payload.sub } });
    if (!admin) throw unauthorized('Admin account no longer exists.');
    return issueTokenPair({
      sub: admin.id,
      role: admin.role,
      userId: admin.userId,
      email: admin.email ?? undefined,
      permissions: effectivePermissions(admin),
    });
  }

  // A farmer whose account was deleted (by an admin, or self-service) must not
  // keep minting 30-day sessions. Tokens issued before onboarding carry no
  // farmerId and are unaffected; blocked farmers keep their read-only access.
  if (payload.role === ROLES.FARMER && payload.farmerId) {
    const farmer = await prisma.farmer.findUnique({ where: { id: payload.farmerId }, select: { id: true } });
    if (!farmer) throw unauthorized('This account no longer exists. Please sign in again.');
  }

  const claims = {
    sub: payload.sub,
    role: payload.role,
  };
  if (payload.phone) claims.phone = payload.phone;
  if (payload.farmerId) claims.farmerId = payload.farmerId;
  if (payload.userId) claims.userId = payload.userId;
  if (payload.email) claims.email = payload.email;

  return issueTokenPair(claims);
}

/**
 * Best-effort cleanup of expired/consumed codes. Safe to call periodically or
 * opportunistically; not required for correctness.
 */
export async function purgeStaleOtps() {
  const { count } = await prisma.otpCode.deleteMany({
    where: {
      OR: [
        { expiresAt: { lt: new Date() } },
        { consumedAt: { not: null } },
      ],
    },
  });
  if (count) logger.debug(`purged ${count} stale OTP rows`);
  return count;
}

export const _internals = { generateCode, SALT_ROUNDS, OTP_TTL_MS, MAX_VERIFY_ATTEMPTS };
