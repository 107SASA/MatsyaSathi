import { Router } from 'express';

import { validate, emptyBodySchema } from '../../lib/validate.js';
import { authGuard, requireAdmin } from '../../middleware/auth.js';
import {
  listAdminAlertsQuery,
  adminAlertIdParam,
} from './admin-alerts.validation.js';
import * as controller from './admin-alerts.controller.js';

const router = Router();

router.use(authGuard, requireAdmin);

router.get('/', validate(listAdminAlertsQuery, 'query'), controller.list);

router.get('/unread-count', controller.unread);

router.post('/read-all', validate(emptyBodySchema), controller.readAll);

router.post(
  '/:id/read',
  validate(adminAlertIdParam, 'params'),
  controller.readOne,
);

export default router;
