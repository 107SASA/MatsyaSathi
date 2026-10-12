/**
 * Sidebar module keys an admin can be granted. Keep in sync with
 * backend/src/lib/adminPermissions.js and nav.js paths.
 */
export const ADMIN_MODULES = [
  { key: 'dashboard', label: 'Dashboard', description: 'Overview metrics, enquiry trends, and quick actions.' },
  { key: 'farmers', label: 'Farmer Management', description: 'Review farmer profiles and block or activate accounts.' },
  { key: 'doctors', label: 'Doctor Management', description: 'Onboard, edit, and hide veterinary specialists.' },
  { key: 'categories', label: 'Categories', description: 'Create and maintain consult / learning categories.' },
  { key: 'enquiries', label: 'Enquiries', description: 'View consultations and mark them resolved.' },
  { key: 'inbox', label: 'WhatsApp Inbox', description: 'Read and reply to farmer WhatsApp conversations.' },
  { key: 'broadcasts', label: 'WhatsApp Broadcast', description: 'Send approved WhatsApp templates to all or selected farmers.' },
  { key: 'tutorials', label: 'Learning Management', description: 'Publish and update farmer learning material.' },
  { key: 'notifications', label: 'Notification Center', description: 'Broadcast messages to farmers.' },
  { key: 'reports', label: 'Reports', description: 'Analytics, trends, and CSV / PDF export.' },
  { key: 'admin-users', label: 'Admin Management', description: 'Create admins and manage roles & sidebar access.' },
];

export const ALL_MODULE_KEYS = ADMIN_MODULES.map((m) => m.key);

/**
 * Sections switched off for everyone (sidebar, routes, role editor) without
 * touching stored role permissions, so re-enabling is a one-line change.
 * Enquiries: on hold until the product decision is made (2026-10-02).
 */
export const HIDDEN_MODULES = new Set(['enquiries']);

// Broadcasts cost money per message and can get the number flagged as spam,
// so they are granted per role rather than a staff default.
export const DEFAULT_STAFF_MODULES = ALL_MODULE_KEYS.filter(
  (k) => k !== 'reports' && k !== 'admin-users' && k !== 'broadcasts',
);

export function navModuleKey(path) {
  return path === '' || path == null ? 'dashboard' : path;
}

export function effectivePermissions(user) {
  if (!user) return [];
  if (user.role === 'SUPER_ADMIN' || user.roleProfile?.privilege === 'SUPER_ADMIN') {
    return [...ALL_MODULE_KEYS];
  }
  const stored = (user.permissions ?? []).filter((k) => ALL_MODULE_KEYS.includes(k));
  return stored.length ? stored : [...DEFAULT_STAFF_MODULES];
}

export function canAccess(user, moduleKey) {
  return !HIDDEN_MODULES.has(moduleKey) && effectivePermissions(user).includes(moduleKey);
}

export function firstAllowedPath(user) {
  const perms = new Set(effectivePermissions(user));
  const hit = ADMIN_MODULES.find((m) => perms.has(m.key) && !HIDDEN_MODULES.has(m.key));
  if (!hit) return '/';
  return hit.key === 'dashboard' ? '/' : `/${hit.key}`;
}
