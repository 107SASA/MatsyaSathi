/**
 * Sidebar modules an admin can be granted. Keys match admin-dashboard nav paths
 * (`''` → `dashboard`, `admin-users`, `reports`, …).
 */
export const ADMIN_MODULES = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    description: 'Overview metrics, enquiry trends, and quick actions.',
  },
  {
    key: 'farmers',
    label: 'Farmer Management',
    description: 'Review farmer profiles and block or activate accounts.',
  },
  {
    key: 'doctors',
    label: 'Doctor Management',
    description: 'Onboard, edit, and hide veterinary specialists.',
  },
  {
    key: 'categories',
    label: 'Categories',
    description: 'Create and maintain consult / learning categories.',
  },
  {
    key: 'enquiries',
    label: 'Enquiries',
    description: 'View consultations and mark them resolved.',
  },
  {
    key: 'inbox',
    label: 'WhatsApp Inbox',
    description: 'Read and reply to farmer WhatsApp conversations.',
  },
  {
    key: 'broadcasts',
    label: 'WhatsApp Broadcast',
    description: 'Send approved WhatsApp templates to all or selected farmers.',
  },
  {
    key: 'tutorials',
    label: 'Learning Management',
    description: 'Publish and update farmer learning material.',
  },
  {
    key: 'notifications',
    label: 'Notification Center',
    description: 'Broadcast messages to farmers.',
  },
  {
    key: 'reports',
    label: 'Reports',
    description: 'Analytics, trends, and CSV / PDF export.',
  },
  {
    key: 'admin-users',
    label: 'Admin Management',
    description: 'Invite admins and manage roles & sidebar access.',
  },
];

export const ALL_MODULE_KEYS = ADMIN_MODULES.map((m) => m.key);

// Broadcasts cost money per message and can get the number flagged as spam,
// so they are opt-in per role rather than a staff default.
export const DEFAULT_STAFF_MODULES = ALL_MODULE_KEYS.filter(
  (k) => k !== 'reports' && k !== 'admin-users' && k !== 'broadcasts',
);

export function sanitizePermissions(permissions = []) {
  const allowed = new Set(ALL_MODULE_KEYS);
  return [...new Set((permissions ?? []).filter((k) => allowed.has(k)))];
}

/** Super Admin always has every module. Others inherit the assigned role profile. */
export function effectivePermissions(admin) {
  if (!admin) return [];
  if (admin.role === 'SUPER_ADMIN' || admin.roleProfile?.privilege === 'SUPER_ADMIN') {
    return [...ALL_MODULE_KEYS];
  }
  const fromProfile = sanitizePermissions(admin.roleProfile?.permissions);
  if (fromProfile.length) return fromProfile;
  const stored = sanitizePermissions(admin.permissions);
  return stored.length ? stored : [...DEFAULT_STAFF_MODULES];
}

export function normalizePermissions(role, permissions) {
  if (role === 'SUPER_ADMIN') return [...ALL_MODULE_KEYS];
  const stored = sanitizePermissions(permissions);
  return stored.length ? stored : [...DEFAULT_STAFF_MODULES];
}

export function hasModule(adminOrUser, moduleKey) {
  if (!adminOrUser) return false;
  if (adminOrUser.role === 'SUPER_ADMIN') return true;
  return effectivePermissions(adminOrUser).includes(moduleKey);
}
