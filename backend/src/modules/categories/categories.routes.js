import { Router } from 'express';

import { validate, emptyBodySchema } from '../../lib/validate.js';
import { authGuard, requireAdmin, requirePermission } from '../../middleware/auth.js';
import {
  listCategoriesQuery,
  createCategorySchema,
  updateCategorySchema,
  categoryIdParam,
} from './categories.validation.js';
import * as controller from './categories.controller.js';

const router = Router();

// --- Public -----------------------------------------------------------------
router.get('/', validate(listCategoriesQuery, 'query'), controller.list);
router.get('/:id', validate(categoryIdParam, 'params'), controller.detail);

// --- Admin CRUD ------------------------------------------------------------
router.post(
  '/',
  authGuard,
  requireAdmin,
  requirePermission('categories'),
  validate(createCategorySchema),
  controller.create,
);

router.patch(
  '/:id',
  authGuard,
  requireAdmin,
  requirePermission('categories'),
  validate(categoryIdParam, 'params'),
  validate(updateCategorySchema),
  controller.update,
);

router.delete(
  '/:id',
  authGuard,
  requireAdmin,
  requirePermission('categories'),
  validate(categoryIdParam, 'params'),
  validate(emptyBodySchema),
  controller.remove,
);

export default router;
