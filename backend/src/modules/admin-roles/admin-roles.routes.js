import { Router } from 'express';

import { validate, emptyBodySchema } from '../../lib/validate.js';
import { authGuard, requirePermission } from '../../middleware/auth.js';
import {
  createRoleSchema,
  updateRoleSchema,
  roleIdParam,
} from './admin-roles.validation.js';
import * as controller from './admin-roles.controller.js';

const router = Router();

router.use(authGuard, requirePermission('admin-users'));

router.get('/', controller.list);
router.post('/', validate(createRoleSchema), controller.create);
router.patch(
  '/:id',
  validate(roleIdParam, 'params'),
  validate(updateRoleSchema),
  controller.update,
);
router.delete(
  '/:id',
  validate(roleIdParam, 'params'),
  validate(emptyBodySchema),
  controller.remove,
);

export default router;
