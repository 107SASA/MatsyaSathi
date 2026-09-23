import { asyncHandler } from '../../lib/asyncHandler.js';
import * as reports from './reports.service.js';

export const overview = asyncHandler(async (_req, res) => {
  res.json(await reports.getOverview());
});

export const enquiriesByCategory = asyncHandler(async (req, res) => {
  res.json(await reports.getEnquiriesByCategory(req.query));
});

export const enquiriesTrend = asyncHandler(async (req, res) => {
  res.json(await reports.getEnquiriesTrend(req.query));
});

export const farmersTrend = asyncHandler(async (req, res) => {
  res.json(await reports.getFarmersTrend(req.query));
});

export const topDoctors = asyncHandler(async (req, res) => {
  res.json(await reports.getTopDoctors(req.query));
});
