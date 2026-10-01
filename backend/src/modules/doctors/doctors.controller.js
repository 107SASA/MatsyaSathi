import { asyncHandler } from '../../lib/asyncHandler.js';
import { auditFromReq } from '../../lib/auditLog.js';
import { ADMIN_ROLES } from '../auth/tokens.js';
import * as doctors from './doctors.service.js';

// Public routes run `optionalAuth`: admins (the dashboard) get every field,
// everyone else the public allow-list.
const isAdmin = (req) => ADMIN_ROLES.includes(req.user?.role);

export const list = asyncHandler(async (req, res) => {
  res.json(await doctors.listActiveDoctors(req.query, { full: isAdmin(req) }));
});

export const detail = asyncHandler(async (req, res) => {
  res.json(await doctors.getActiveDoctor(req.params.id, { full: isAdmin(req) }));
});

export const create = asyncHandler(async (req, res) => {
  const row = await doctors.createDoctor(req.body);
  await auditFromReq(req, { action: 'CREATE', entityType: 'Doctor', entityId: row.id });
  res.status(201).json(row);
});

export const update = asyncHandler(async (req, res) => {
  const row = await doctors.updateDoctor(req.params.id, req.body);
  await auditFromReq(req, { action: 'UPDATE', entityType: 'Doctor', entityId: row.id });
  res.json(row);
});

export const deactivate = asyncHandler(async (req, res) => {
  const row = await doctors.setDoctorActive(req.params.id, false);
  await auditFromReq(req, {
    action: 'UPDATE',
    entityType: 'Doctor',
    entityId: row.id,
    summary: 'isActive=false',
  });
  res.json(row);
});

export const activate = asyncHandler(async (req, res) => {
  const row = await doctors.setDoctorActive(req.params.id, true);
  await auditFromReq(req, {
    action: 'UPDATE',
    entityType: 'Doctor',
    entityId: row.id,
    summary: 'isActive=true',
  });
  res.json(row);
});

export const remove = asyncHandler(async (req, res) => {
  await doctors.deleteDoctor(req.params.id);
  await auditFromReq(req, { action: 'DELETE', entityType: 'Doctor', entityId: req.params.id });
  res.status(204).end();
});
