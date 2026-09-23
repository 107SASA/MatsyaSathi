import { asyncHandler } from '../../lib/asyncHandler.js';
import { auditFromReq } from '../../lib/auditLog.js';
import * as categories from './categories.service.js';

export const list = asyncHandler(async (req, res) => {
  res.json(await categories.listCategories(req.query));
});

export const detail = asyncHandler(async (req, res) => {
  res.json(await categories.getCategory(req.params.id));
});

export const create = asyncHandler(async (req, res) => {
  const row = await categories.createCategory(req.body);
  await auditFromReq(req, { action: 'CREATE', entityType: 'Category', entityId: row.id });
  res.status(201).json(row);
});

export const update = asyncHandler(async (req, res) => {
  const row = await categories.updateCategory(req.params.id, req.body);
  await auditFromReq(req, { action: 'UPDATE', entityType: 'Category', entityId: row.id });
  res.json(row);
});

export const remove = asyncHandler(async (req, res) => {
  await categories.deleteCategory(req.params.id);
  await auditFromReq(req, { action: 'DELETE', entityType: 'Category', entityId: req.params.id });
  res.status(204).end();
});
