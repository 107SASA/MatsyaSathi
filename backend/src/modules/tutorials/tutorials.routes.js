import { Router } from 'express';

import { validate, emptyBodySchema } from '../../lib/validate.js';
import { authGuard, requireAdmin, requirePermission, requireRole } from '../../middleware/auth.js';
import { ROLES } from '../auth/tokens.js';
import {
  listTutorialsQuery,
  tutorialIdParam,
  createTutorialSchema,
  updateTutorialSchema,
} from './tutorials.validation.js';
import * as controller from './tutorials.controller.js';

const router = Router();

// --- Public ---------------------------------------------------------------
router.get('/', validate(listTutorialsQuery, 'query'), controller.list);
router.get('/:id', validate(tutorialIdParam, 'params'), controller.detail);
router.post(
  '/:id/view',
  authGuard,
  requireRole(ROLES.FARMER),
  validate(tutorialIdParam, 'params'),
  validate(emptyBodySchema),
  controller.recordView,
);

// --- Admin CRUD ----------------------------------------------------------
router.post(
  '/',
  authGuard,
  requireAdmin,
  requirePermission('tutorials'),
  validate(createTutorialSchema),
  controller.create,
);

router.patch(
  '/:id',
  authGuard,
  requireAdmin,
  requirePermission('tutorials'),
  validate(tutorialIdParam, 'params'),
  validate(updateTutorialSchema),
  controller.update,
);

router.delete(
  '/:id',
  authGuard,
  requireAdmin,
  requirePermission('tutorials'),
  validate(tutorialIdParam, 'params'),
  validate(emptyBodySchema),
  controller.remove,
);

export default router;
