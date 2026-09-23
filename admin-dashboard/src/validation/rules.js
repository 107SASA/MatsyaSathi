/**
 * Tiny validation primitives — deliberately not zod. Each backend zod schema is
 * mirrored field-for-field in the sibling files so the modal forms fail the same
 * way the API does (the API stays the source of truth; this is just fast feedback).
 */

export const isBlank = (v) => v == null || String(v).trim() === '';

export function strLen(value, min, max, label) {
  const v = value == null ? '' : String(value).trim();
  if (min != null && v.length < min) {
    return min === 1 && v.length === 0
      ? `${label} is required`
      : `${label} must be at least ${min} characters`;
  }
  if (max != null && v.length > max) return `${label} must be at most ${max} characters`;
  return null;
}

export function required(value, label) {
  return isBlank(value) ? `${label} is required` : null;
}

const URL_RE = /^https?:\/\/[^\s]+$/i;
export function isUrl(value, label, max = 2000) {
  if (isBlank(value)) return null;
  const v = String(value).trim();
  if (!URL_RE.test(v)) return `${label} must be a valid URL (http/https)`;
  if (v.length > max) return `${label} must be at most ${max} characters`;
  return null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function isEmail(value, label = 'Email') {
  if (isBlank(value)) return `${label} is required`;
  return EMAIL_RE.test(String(value).trim()) ? null : `${label} must be a valid email address`;
}

const USER_ID_RE = /^[a-z][a-z0-9._-]{2,39}$/;
export function isUserId(value, label = 'User ID') {
  if (isBlank(value)) return `${label} is required`;
  const v = String(value).trim().toLowerCase();
  return USER_ID_RE.test(v)
    ? null
    : `${label} must start with a letter and be 3–40 characters (letters, numbers, . _ -)`;
}

export function optionalEmail(value, label = 'Email') {
  if (isBlank(value)) return null;
  return EMAIL_RE.test(String(value).trim()) ? null : `${label} must be a valid email address`;
}

export function isPhone(value, label = 'Phone') {
  const d = String(value ?? '').replace(/[\s-]/g, '');
  if (!d) return `${label} is required`;
  if (!/^\+?[1-9]\d{7,14}$/.test(d)) return `${label} must be a valid phone number`;
  return null;
}

const KEBAB_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function isKebab(value, label = 'Slug') {
  if (isBlank(value)) return null;
  return KEBAB_RE.test(String(value).trim()) ? null : `${label} must be lowercase, hyphen-separated`;
}

export function intInRange(value, min, max, label) {
  if (isBlank(value)) return `${label} is required`;
  const n = Number(value);
  if (!Number.isInteger(n)) return `${label} must be a whole number`;
  if (n < min || n > max) return `${label} must be between ${min} and ${max}`;
  return null;
}

export function numInRange(value, min, max, label) {
  if (isBlank(value)) return `${label} is required`;
  const n = Number(value);
  if (Number.isNaN(n)) return `${label} must be a number`;
  if (n <= min || n > max) return `${label} must be greater than ${min} and at most ${max}`;
  return null;
}

export function oneOf(value, options, label) {
  return options.includes(value) ? null : `${label} must be one of: ${options.join(', ')}`;
}

/** Drop null/undefined entries so `Object.keys(errors).length === 0` means valid. */
export function clean(errors) {
  return Object.fromEntries(Object.entries(errors).filter(([, v]) => v != null));
}
