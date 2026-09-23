import { clean, isUserId, strLen } from './rules.js';

export function validateAdminUser(values, { mode = 'create' } = {}) {
  const errors = {
    roleProfileId: values.roleProfileId ? undefined : 'Role is required',
  };
  if (mode === 'create') {
    errors.userId = isUserId(values.userId);
    errors.password = strLen(values.password, 8, 200, 'Password');
  } else if (values.password) {
    errors.password = strLen(values.password, 8, 200, 'Password');
  }
  return clean(errors);
}

export function validateRole(values) {
  return clean({
    name: strLen(values.name, 2, 60, 'Role name'),
  });
}
