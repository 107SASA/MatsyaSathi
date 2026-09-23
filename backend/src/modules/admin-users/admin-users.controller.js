import { asyncHandler } from '../../lib/asyncHandler.js';
import { auditFromReq } from '../../lib/auditLog.js';
import * as adminUsers from './admin-users.service.js';

export const list = asyncHandler(async (req, res) => {
  res.json(await adminUsers.listAdminUsers(req.query));
});

export const create = asyncHandler(async (req, res) => {
  const row = await adminUsers.createAdminUser(req.user, req.body);
  await auditFromReq(req, {
    action: 'CREATE',
    entityType: 'AdminUser',
    entityId: row.id,
    summary: `role=${row.role}`,
  });
  res.status(201).json(row);
});

export const update = asyncHandler(async (req, res) => {
  const row = await adminUsers.updateAdminUser(req.user, req.params.id, req.body);
  await auditFromReq(req, {
    action: 'UPDATE',
    entityType: 'AdminUser',
    entityId: row.id,
    summary: req.body.password ? 'password_rotated' : `role=${row.role}`,
  });
  res.json(row);
});

export const remove = asyncHandler(async (req, res) => {
  await adminUsers.deleteAdminUser(req.params.id, req.user.id);
  await auditFromReq(req, { action: 'DELETE', entityType: 'AdminUser', entityId: req.params.id });
  res.status(204).end();
});
