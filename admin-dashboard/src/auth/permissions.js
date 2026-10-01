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
  { key: 'tutorials', label: 'Learning Management', description: 'Publish and update farmer learning material.' },
  { key: 'notifications', label: 'Notification Center', description: 'Broadcast messages to farmers.' },
  { key: 'reports', label: 'Reports', description: 'Analytics, trends, and CSV / PDF export.' },
  { key: 'admin-users', label: 'Admin Management', description: 'Create admins and manage roles & sidebar access.' },
];

export const ALL_MODULE_KEYS = ADMIN_MODULES.map((m) => m.key);

export const DEFAULT_STAFF_MODULES = ALL_MODULE_KEYS.filter(
  (k) => k !== 'reports' && k !== 'admin-users',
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
  return effectivePermissions(user).includes(moduleKey);
}

export function firstAllowedPath(user) {
  const perms = new Set(effectivePermissions(user));
  const hit = ADMIN_MODULES.find((m) => perms.has(m.key));
  if (!hit) return '/';
  return hit.key === 'dashboard' ? '/' : `/${hit.key}`;
}
