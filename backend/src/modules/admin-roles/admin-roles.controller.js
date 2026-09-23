import { asyncHandler } from '../../lib/asyncHandler.js';
import { auditFromReq } from '../../lib/auditLog.js';
import * as roles from './admin-roles.service.js';

export const list = asyncHandler(async (_req, res) => {
  res.json(await roles.listRoles());
});

export const create = asyncHandler(async (req, res) => {
  const row = await roles.createRole(req.body);
  await auditFromReq(req, { action: 'CREATE', entityType: 'AdminRoleProfile', entityId: row.id });
  res.status(201).json(row);
});

export const update = asyncHandler(async (req, res) => {
  const row = await roles.updateRole(req.params.id, req.body);
  await auditFromReq(req, { action: 'UPDATE', entityType: 'AdminRoleProfile', entityId: row.id });
  res.json(row);
});

export const remove = asyncHandler(async (req, res) => {
  await roles.deleteRole(req.params.id);
  await auditFromReq(req, {
    action: 'DELETE',
    entityType: 'AdminRoleProfile',
    entityId: req.params.id,
  });
  res.status(204).end();
});
