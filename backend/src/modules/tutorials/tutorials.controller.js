import { asyncHandler } from '../../lib/asyncHandler.js';
import { auditFromReq } from '../../lib/auditLog.js';
import * as tutorials from './tutorials.service.js';

export const list = asyncHandler(async (req, res) => {
  res.json(await tutorials.listTutorials(req.query));
});

export const detail = asyncHandler(async (req, res) => {
  res.json(await tutorials.getTutorial(req.params.id));
});

export const create = asyncHandler(async (req, res) => {
  const row = await tutorials.createTutorial(req.body);
  await auditFromReq(req, { action: 'CREATE', entityType: 'Tutorial', entityId: row.id });
  res.status(201).json(row);
});

export const update = asyncHandler(async (req, res) => {
  const row = await tutorials.updateTutorial(req.params.id, req.body);
  await auditFromReq(req, { action: 'UPDATE', entityType: 'Tutorial', entityId: row.id });
  res.json(row);
});

export const remove = asyncHandler(async (req, res) => {
  await tutorials.deleteTutorial(req.params.id);
  await auditFromReq(req, { action: 'DELETE', entityType: 'Tutorial', entityId: req.params.id });
  res.status(204).end();
});

export const recordView = asyncHandler(async (req, res) => {
  res.json(await tutorials.recordTutorialView(req.user, req.params.id));
});
