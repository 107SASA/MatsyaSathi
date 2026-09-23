// Admin roles, mirroring the backend AdminRole enum + JWT `role` claim.
export const ROLES = Object.freeze({
  SUPER_ADMIN: 'SUPER_ADMIN',
  SUPPORT_STAFF: 'SUPPORT_STAFF',
});

// Sections that every admin can see.
export const ANY_ADMIN = [ROLES.SUPER_ADMIN, ROLES.SUPPORT_STAFF];

// Sections locked to super admins.
export const SUPER_ONLY = [ROLES.SUPER_ADMIN];
