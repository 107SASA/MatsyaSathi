import { Router } from 'express';

import { validate, emptyBodySchema } from '../../lib/validate.js';
import { authGuard, optionalAuth, requireAdmin, requirePermission } from '../../middleware/auth.js';
import {
  listDoctorsQuery,
  doctorIdParam,
  createDoctorSchema,
  updateDoctorSchema,
} from './doctors.validation.js';
import * as controller from './doctors.controller.js';

const router = Router();

// --- Public: farmers only ever see isActive=true doctors -------------------
router.get('/', optionalAuth, validate(listDoctorsQuery, 'query'), controller.list);
router.get('/:id', optionalAuth, validate(doctorIdParam, 'params'), controller.detail);

// --- Admin --------------------------------------------------------------------
router.post(
  '/',
  authGuard,
  requireAdmin,
  requirePermission('doctors'),
  validate(createDoctorSchema),
  controller.create,
);

router.patch(
  '/:id',
  authGuard,
  requireAdmin,
  requirePermission('doctors'),
  validate(doctorIdParam, 'params'),
  validate(updateDoctorSchema),
  controller.update,
);

router.patch(
  '/:id/deactivate',
  authGuard,
  requireAdmin,
  requirePermission('doctors'),
  validate(doctorIdParam, 'params'),
  validate(emptyBodySchema),
  controller.deactivate,
);

router.patch(
  '/:id/activate',
  authGuard,
  requireAdmin,
  requirePermission('doctors'),
  validate(doctorIdParam, 'params'),
  validate(emptyBodySchema),
  controller.activate,
);

router.delete(
  '/:id',
  authGuard,
  requireAdmin,
  requirePermission('doctors'),
  validate(doctorIdParam, 'params'),
  controller.remove,
);

export default router;
