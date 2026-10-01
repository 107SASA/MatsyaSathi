import { asyncHandler } from '../../lib/asyncHandler.js';
import * as inbox from './inbox.service.js';

export const list = asyncHandler(async (req, res) => {
  res.json(await inbox.listConversations(req.user.id, req.query));
});

export const agents = asyncHandler(async (_req, res) => {
  res.json(await inbox.listAgents());
});

export const getOne = asyncHandler(async (req, res) => {
  res.json(await inbox.getConversation(req.user.id, req.params.id));
});

export const messages = asyncHandler(async (req, res) => {
  res.json(await inbox.listMessages(req.params.id, req.query));
});

export const reply = asyncHandler(async (req, res) => {
  res.status(201).json(await inbox.reply(req.user.id, req.params.id, req.body));
});

export const assign = asyncHandler(async (req, res) => {
  res.json(await inbox.assign(req.user.id, req.params.id, req.body));
});

export const resolve = asyncHandler(async (req, res) => {
  res.json(await inbox.resolve(req.user.id, req.params.id));
});

export const read = asyncHandler(async (req, res) => {
  res.json(await inbox.markRead(req.user.id, req.params.id));
});

export const takeOver = asyncHandler(async (req, res) => {
  res.json(await inbox.takeOver(req.user.id, req.params.id));
});
