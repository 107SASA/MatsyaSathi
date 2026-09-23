import { asyncHandler } from '../../lib/asyncHandler.js';
import * as notifications from './notifications.service.js';

export const list = asyncHandler(async (req, res) => {
  res.json(await notifications.listNotifications(req.query));
});

export const create = asyncHandler(async (req, res) => {
  res.status(201).json(await notifications.createNotification(req.body));
});

export const update = asyncHandler(async (req, res) => {
  res.json(await notifications.updateNotification(req.params.id, req.body));
});

export const send = asyncHandler(async (req, res) => {
  res.json(await notifications.sendNotification(req.params.id));
});

export const remove = asyncHandler(async (req, res) => {
  await notifications.deleteNotification(req.params.id);
  res.status(204).end();
});

// --- Farmer-facing (in-app delivery) ---

export const mine = asyncHandler(async (req, res) => {
  res.json(await notifications.listMyNotifications(req.user, req.query));
});

export const markMineRead = asyncHandler(async (req, res) => {
  res.json(await notifications.markMyNotificationsRead(req.user, req.body.ids));
});
