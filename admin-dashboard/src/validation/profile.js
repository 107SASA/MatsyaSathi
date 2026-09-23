import { clean, required, strLen } from './rules.js';

export function validateProfileName(name) {
  const v = name == null ? '' : String(name).trim();
  if (!v) return { name: 'Name is required' };
  return clean({ name: strLen(v, 2, 80, 'Name') });
}

export function validatePasswordChange({ currentPassword, newPassword, confirmPassword }) {
  return clean({
    currentPassword: required(currentPassword, 'Current password'),
    newPassword: strLen(newPassword, 8, 200, 'New password'),
    confirmPassword:
      confirmPassword !== newPassword
        ? 'Passwords do not match'
        : strLen(confirmPassword, 8, 200, 'Confirm password'),
  });
}

export const LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English (US)' },
];
