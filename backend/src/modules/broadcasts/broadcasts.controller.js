import { asyncHandler } from '../../lib/asyncHandler.js';
import { auditFromReq } from '../../lib/auditLog.js';
import * as broadcasts from './broadcasts.service.js';

export const account = asyncHandler(async (_req, res) => {
  res.json(await broadcasts.getAccountStatus());
});

export const templates = asyncHandler(async (req, res) => {
  res.json(await broadcasts.listTemplates({ refresh: req.query.refresh ?? false }));
});

export const createTemplate = asyncHandler(async (req, res) => {
  const created = await broadcasts.createTemplate(req.body);
  await auditFromReq(req, {
    action: 'CREATE',
    entityType: 'WhatsAppTemplate',
    entityId: created.id,
    summary: `${req.body.name} (${req.body.category})`,
  });
  res.status(201).json(created);
});

export const deleteTemplate = asyncHandler(async (req, res) => {
  await broadcasts.deleteTemplate(req.params.name);
  await auditFromReq(req, { action: 'DELETE', entityType: 'WhatsAppTemplate', summary: req.params.name });
  res.status(204).end();
});

export const audiencePreview = asyncHandler(async (req, res) => {
  res.json(await broadcasts.previewAudience(req.body));
});

export const contactSources = asyncHandler(async (_req, res) => {
  res.json(await broadcasts.listContactSources());
});

export const contacts = asyncHandler(async (req, res) => {
  res.json(await broadcasts.searchContacts(req.query));
});

export const farmers = asyncHandler(async (req, res) => {
  res.json(await broadcasts.searchFarmers(req.query));
});

export const list = asyncHandler(async (req, res) => {
  res.json(await broadcasts.listBroadcasts(req.query));
});

export const getOne = asyncHandler(async (req, res) => {
  res.json(await broadcasts.getBroadcast(req.params.id));
});

export const recipients = asyncHandler(async (req, res) => {
  res.json(await broadcasts.listRecipients(req.params.id, req.query));
});

export const create = asyncHandler(async (req, res) => {
  const created = await broadcasts.createBroadcast(req.user.id, req.body);
  await auditFromReq(req, {
    action: 'CREATE',
    entityType: 'WhatsAppBroadcast',
    entityId: created.id,
    summary: `${created.templateName} -> ${created.totalCount} recipients`,
  });
  res.status(201).json(created);
});

export const cancel = asyncHandler(async (req, res) => {
  const row = await broadcasts.cancelBroadcast(req.params.id);
  await auditFromReq(req, { action: 'CANCEL', entityType: 'WhatsAppBroadcast', entityId: row.id });
  res.json(row);
});

export const resume = asyncHandler(async (req, res) => {
  const row = await broadcasts.resumeBroadcast(req.params.id);
  await auditFromReq(req, { action: 'RESUME', entityType: 'WhatsAppBroadcast', entityId: row.id });
  res.json(row);
});

export const test = asyncHandler(async (req, res) => {
  res.json(await broadcasts.sendTest(req.body));
});
