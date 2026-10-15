import { asyncHandler } from '../../lib/asyncHandler.js';
import * as visits from './site-visits.service.js';

const send = (res, total) => res.set('Cache-Control', 'no-store').json({ total });

export const get = asyncHandler(async (_req, res) => send(res, await visits.getVisits()));

export const add = asyncHandler(async (_req, res) => send(res, await visits.addVisit()));
