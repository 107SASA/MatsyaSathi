import { ANY_ADMIN } from './auth/roles.js';
import { navModuleKey } from './auth/permissions.js';

/**
 * Single source of truth for the sidebar + route guards.
 * `path` is relative to the protected layout root ("/").
 * Access is decided by `module` (sidebar permission key), not a hardcoded role.
 * `layout: 'full'` renders the page edge-to-edge at viewport height (no
 * max-width container / padding) — for split-pane screens like the inbox.
 */
export const NAV_ITEMS = [
  { path: '', label: 'Dashboard', icon: 'dashboard', roles: ANY_ADMIN, module: 'dashboard', end: true },
  { path: 'farmers', label: 'Farmer Management', icon: 'person_apron', roles: ANY_ADMIN, module: 'farmers' },
  { path: 'doctors', label: 'Doctor Management', icon: 'medical_services', roles: ANY_ADMIN, module: 'doctors' },
  { path: 'categories', label: 'Categories', icon: 'category', roles: ANY_ADMIN, module: 'categories' },
  { path: 'enquiries', label: 'Enquiries', icon: 'contact_support', roles: ANY_ADMIN, module: 'enquiries' },
  { path: 'inbox', label: 'WhatsApp Inbox', icon: 'forum', roles: ANY_ADMIN, module: 'inbox', layout: 'full' },
  { path: 'broadcasts', label: 'WhatsApp Broadcast', icon: 'forward_to_inbox', roles: ANY_ADMIN, module: 'broadcasts' },
  { path: 'tutorials', label: 'Learning Management', icon: 'school', roles: ANY_ADMIN, module: 'tutorials' },
  { path: 'notifications', label: 'Notification Center', icon: 'campaign', roles: ANY_ADMIN, module: 'notifications' },
  { path: 'reports', label: 'Reports', icon: 'assessment', roles: ANY_ADMIN, module: 'reports' },
  { path: 'admin-users', label: 'Admin Management', icon: 'admin_panel_settings', roles: ANY_ADMIN, module: 'admin-users' },
];

export { navModuleKey };
