import { Router } from 'express';

import { validate, emptyBodySchema } from '../../lib/validate.js';
import { authGuard, requireAdmin, requirePermission, requireRole } from '../../middleware/auth.js';
import { ROLES } from '../auth/tokens.js';
import {
  listNotificationsQuery,
  notificationIdParam,
  createNotificationSchema,
  updateNotificationSchema,
  listMyNotificationsQuery,
  markReadSchema,
} from './notifications.validation.js';
import * as controller from './notifications.controller.js';

const router = Router();

// ---------------------------------------------------------------------------
// Farmer-facing — in-app delivery. The app polls `/mine` on foreground for the
// unread badge; `/mine/read` acknowledges. Declared before the admin guard and
// before the `/:id` routes.
// ---------------------------------------------------------------------------
router.get(
  '/mine',
  authGuard,
  requireRole(ROLES.FARMER),
  validate(listMyNotificationsQuery, 'query'),
  controller.mine,
);

router.post(
  '/mine/read',
  authGuard,
  requireRole(ROLES.FARMER),
  validate(markReadSchema),
  controller.markMineRead,
);

// ---------------------------------------------------------------------------
// Admin — compose / broadcast / sent-history (SUPER_ADMIN + SUPPORT_STAFF).
// ---------------------------------------------------------------------------
router.use(authGuard, requireAdmin, requirePermission('notifications'));

router.get('/', validate(listNotificationsQuery, 'query'), controller.list);

router.post('/', validate(createNotificationSchema), controller.create);

router.patch(
  '/:id',
  validate(notificationIdParam, 'params'),
  validate(updateNotificationSchema),
  controller.update,
);

router.post(
  '/:id/send',
  validate(notificationIdParam, 'params'),
  validate(emptyBodySchema),
  controller.send,
);

router.delete(
  '/:id',
  validate(notificationIdParam, 'params'),
  validate(emptyBodySchema),
  controller.remove,
);

export default router;
