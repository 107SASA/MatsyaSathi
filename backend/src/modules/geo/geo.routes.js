import { Router } from 'express';

import { validate } from '../../lib/validate.js';
import { authGuard, requireRole } from '../../middleware/auth.js';
import { ROLES } from '../auth/tokens.js';
import { searchVillagesQuery } from './geo.validation.js';
import * as controller from './geo.controller.js';

const router = Router();

router.get(
  '/villages',
  authGuard,
  requireRole(ROLES.FARMER),
  validate(searchVillagesQuery, 'query'),
  controller.villages,
);

router.get('/weather', authGuard, requireRole(ROLES.FARMER), controller.mineWeather);

export default router;
