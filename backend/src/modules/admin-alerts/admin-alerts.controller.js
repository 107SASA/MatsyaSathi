import { asyncHandler } from '../../lib/asyncHandler.js';
import * as alerts from './admin-alerts.service.js';

export const list = asyncHandler(async (req, res) => {
  res.json(await alerts.listAdminAlerts(req.user.id, req.query));
});

export const unread = asyncHandler(async (req, res) => {
  res.json(await alerts.unreadCount(req.user.id));
});

export const readOne = asyncHandler(async (req, res) => {
  res.json(await alerts.markRead(req.user.id, req.params.id));
});

export const readAll = asyncHandler(async (req, res) => {
  res.json(await alerts.markAllRead(req.user.id));
});
