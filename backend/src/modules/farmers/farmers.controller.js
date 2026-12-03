import { asyncHandler } from '../../lib/asyncHandler.js';
import { auditFromReq } from '../../lib/auditLog.js';
import * as farmers from './farmers.service.js';
import { deleteOwnAccount } from './accountDeletion.js';
import { exportCsv, importRoster } from './farmers.roster.js';
import { badRequest } from '../../lib/httpError.js';

// --- Farmer self-service (acting user always comes from req.user) ----------
export const getMe = asyncHandler(async (req, res) => {
  res.json(await farmers.getOwnProfile(req.user));
});

export const createMe = asyncHandler(async (req, res) => {
  const row = await farmers.createOwnProfile(req.user, req.body);
  await auditFromReq(req, { action: 'CREATE', entityType: 'Farmer', entityId: row.id });
  res.status(201).json(row);
});

export const updateMe = asyncHandler(async (req, res) => {
  const row = await farmers.updateOwnProfile(req.user, req.body);
  await auditFromReq(req, { action: 'UPDATE', entityType: 'Farmer', entityId: row.id });
  res.json(row);
});

export const deleteMe = asyncHandler(async (req, res) => {
  const { farmerId } = await deleteOwnAccount(req.user);
  await auditFromReq(req, { action: 'DELETE', entityType: 'Farmer', entityId: farmerId, summary: 'self-service account deletion' });
  res.status(204).end();
});

export const setPushToken = asyncHandler(async (req, res) => {
  res.json(await farmers.setOwnPushToken(req.user, req.body.pushToken));
});

// --- Admin ------------------------------------------------------------------
export const list = asyncHandler(async (req, res) => {
  res.json(await farmers.listFarmers(req.query));
});

export const listDirectory = asyncHandler(async (req, res) => {
  res.json(await farmers.listFarmerDirectory(req.query));
});

export const listContacts = asyncHandler(async (req, res) => {
  res.json(await farmers.listFarmerContacts(req.query));
});

export const detail = asyncHandler(async (req, res) => {
  res.json(await farmers.getFarmerById(req.params.id));
});

export const setBlocked = asyncHandler(async (req, res) => {
  const row = await farmers.setFarmerBlocked(req.params.id, req.body.blocked);
  await auditFromReq(req, {
    action: 'UPDATE',
    entityType: 'Farmer',
    entityId: row.id,
    summary: `blocked=${req.body.blocked}`,
  });
  res.json(row);
});

export const remove = asyncHandler(async (req, res) => {
  await farmers.deleteFarmer(req.params.id);
  await auditFromReq(req, { action: 'DELETE', entityType: 'Farmer', entityId: req.params.id });
  res.status(204).end();
});

// --- Admin: roster import / CSV export -----------------------------------
export const importContacts = asyncHandler(async (req, res) => {
  if (!req.file) throw badRequest('Attach a CSV file in the "file" field.');
  const source = req.body.source ?? `admin import ${new Date().toISOString().slice(0, 10)}`;
  const summary = await importRoster({ text: req.file.buffer.toString('utf8'), source, dryRun: req.body.dryRun });
  if (!summary.dryRun) {
    await auditFromReq(req, {
      action: 'CREATE',
      entityType: 'Farmer',
      summary: `farmer import: ${summary.created} added (${summary.toCreateFull} with full profile), ${summary.alreadyInList} already present, ${summary.skipped} skipped`,
    });
  }
  res.json(summary);
});

export const exportFarmers = asyncHandler(async (req, res) => {
  const { type } = req.query;
  const csv = await exportCsv(type);
  await auditFromReq(req, { action: 'EXPORT', entityType: { contacts: 'FarmerContact', all: 'Farmer+FarmerContact' }[type] ?? 'Farmer', summary: 'csv export' });
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="matsya-${type}-${stamp}.csv"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(csv);
});
