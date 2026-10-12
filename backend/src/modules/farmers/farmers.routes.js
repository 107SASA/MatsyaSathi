import { Router } from 'express';

import { validate } from '../../lib/validate.js';
import { authGuard, requireRole, requireAdmin } from '../../middleware/auth.js';
import { ROLES } from '../auth/tokens.js';
import {
  createFarmerProfileSchema,
  updateFarmerProfileSchema,
  pushTokenSchema,
  listFarmersQuery,
  listFarmerContactsQuery,
  farmerIdParam,
  blockFarmerSchema,
} from './farmers.validation.js';
import * as controller from './farmers.controller.js';

const router = Router();

// --- Farmer self-service --------------------------------------------------
router.get('/me', authGuard, requireRole(ROLES.FARMER), controller.getMe);

router.post(
  '/me',
  authGuard,
  requireRole(ROLES.FARMER),
  validate(createFarmerProfileSchema),
  controller.createMe,
);

router.patch(
  '/me',
  authGuard,
  requireRole(ROLES.FARMER),
  validate(updateFarmerProfileSchema),
  controller.updateMe,
);

// Google Play requires an in-app way to delete the account.
router.delete('/me', authGuard, requireRole(ROLES.FARMER), controller.deleteMe);

router.patch(
  '/me/push-token',
  authGuard,
  requireRole(ROLES.FARMER),
  validate(pushTokenSchema),
  controller.setPushToken,
);

// --- Admin: list / search / inspect / block -------------------------------
router.get(
  '/',
  authGuard,
  requireAdmin,
  validate(listFarmersQuery, 'query'),
  controller.list,
);

// MUST stay above '/:id' — Express matches in order, and '/:id' would
// otherwise swallow '/contacts' and 404 as an unknown farmer.
router.get(
  '/contacts',
  authGuard,
  requireAdmin,
  validate(listFarmerContactsQuery, 'query'),
  controller.listContacts,
);

router.get(
  '/:id',
  authGuard,
  requireAdmin,
  validate(farmerIdParam, 'params'),
  controller.detail,
);

router.patch(
  '/:id/block',
  authGuard,
  requireAdmin,
  validate(farmerIdParam, 'params'),
  validate(blockFarmerSchema),
  controller.setBlocked,
);

router.delete(
  '/:id',
  authGuard,
  requireAdmin,
  validate(farmerIdParam, 'params'),
  controller.remove,
);

export default router;
