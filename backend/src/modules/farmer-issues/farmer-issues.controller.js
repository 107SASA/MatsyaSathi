import { asyncHandler } from '../../lib/asyncHandler.js';
import * as issues from './farmer-issues.service.js';

export const create = asyncHandler(async (req, res) => {
  res.status(201).json(await issues.createIssue(req.user, req.body));
});

export const list = asyncHandler(async (req, res) => {
  res.json(await issues.listIssues(req.query));
});
