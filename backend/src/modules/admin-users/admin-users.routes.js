import { Router } from 'express';

import { validate, emptyBodySchema } from '../../lib/validate.js';
import { authGuard, requirePermission } from '../../middleware/auth.js';
import {
  listAdminUsersQuery,
  adminUserIdParam,
  createAdminUserSchema,
  updateAdminUserSchema,
} from './admin-users.validation.js';
import * as controller from './admin-users.controller.js';

const router = Router();

// Invite / edit admins — Super Admin always; others only with Admin Management.
router.use(authGuard, requirePermission('admin-users'));

router.get('/', validate(listAdminUsersQuery, 'query'), controller.list);

router.post('/', validate(createAdminUserSchema), controller.create);

router.patch(
  '/:id',
  validate(adminUserIdParam, 'params'),
  validate(updateAdminUserSchema),
  controller.update,
);

router.delete(
  '/:id',
  validate(adminUserIdParam, 'params'),
  validate(emptyBodySchema),
  controller.remove,
);

export default router;
