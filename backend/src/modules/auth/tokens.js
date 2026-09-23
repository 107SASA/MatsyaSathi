import jwt from 'jsonwebtoken';

import { config } from '../../config/env.js';

// Roles that can appear in a token payload.
export const ROLES = Object.freeze({
  FARMER: 'FARMER',
  SUPER_ADMIN: 'SUPER_ADMIN',
  SUPPORT_STAFF: 'SUPPORT_STAFF',
});

// Roles that count as "admin" for back-office routes.
export const ADMIN_ROLES = Object.freeze([
  ROLES.SUPER_ADMIN,
  ROLES.SUPPORT_STAFF,
]);

const ISSUER = 'matsya-sathi';

/**
 * Sign an access + refresh token pair.
 *
 * @param {object} claims           - e.g. { sub, role, phone, farmerId }
 * @returns {{ accessToken: string, refreshToken: string, tokenType: 'Bearer', expiresIn: string }}
 */
export function issueTokenPair(claims) {
  const base = { ...claims, iss: ISSUER };

  const accessToken = jwt.sign({ ...base, typ: 'access' }, config.jwt.secret, {
    expiresIn: config.jwt.accessExpiresIn,
  });

  const refreshToken = jwt.sign({ ...base, typ: 'refresh' }, config.jwt.secret, {
    expiresIn: config.jwt.refreshExpiresIn,
  });

  return {
    tokenType: 'Bearer',
    accessToken,
    refreshToken,
    expiresIn: config.jwt.accessExpiresIn,
  };
}

/**
 * Verify a token and assert its `typ`. Throws on invalid/expired tokens.
 *
 * @param {string} token
 * @param {'access'|'refresh'} expectedTyp
 */
export function verifyToken(token, expectedTyp = 'access') {
  const payload = jwt.verify(token, config.jwt.secret, { issuer: ISSUER });
  if (payload.typ !== expectedTyp) {
    throw new jwt.JsonWebTokenError(`expected ${expectedTyp} token`);
  }
  return payload;
}
