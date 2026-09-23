import { asyncHandler } from '../../lib/asyncHandler.js';
import * as geo from './geo.service.js';
import * as weather from './weather.service.js';

export const villages = asyncHandler(async (req, res) => {
  res.json(await geo.searchVillages(req.query));
});

export const mineWeather = asyncHandler(async (req, res) => {
  res.json(await weather.weatherForFarmer(req.user));
});
