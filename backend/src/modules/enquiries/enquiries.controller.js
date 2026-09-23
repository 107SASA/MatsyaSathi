import { asyncHandler } from '../../lib/asyncHandler.js';
import * as enquiries from './enquiries.service.js';

export const create = asyncHandler(async (req, res) => {
  res.status(201).json(await enquiries.createEnquiry(req.user, req.body));
});

export const list = asyncHandler(async (req, res) => {
  res.json(await enquiries.listEnquiries(req.query));
});

export const listMine = asyncHandler(async (req, res) => {
  res.json(await enquiries.listMyEnquiries(req.user, req.query));
});

export const rate = asyncHandler(async (req, res) => {
  res.json(await enquiries.rateEnquiry(req.user, req.params.id, req.body.rating));
});

export const update = asyncHandler(async (req, res) => {
  res.json(await enquiries.updateEnquiry(req.params.id, req.body));
});
