import { Router } from 'express';

import { validate } from '../../lib/validate.js';
import { authGuard, requireRole, requireAdmin } from '../../middleware/auth.js';
import { ROLES } from '../auth/tokens.js';
import {
  createEnquirySchema,
  listEnquiriesQuery,
  listMineQuery,
  enquiryIdParam,
  rateEnquirySchema,
  updateEnquirySchema,
} from './enquiries.validation.js';
import * as controller from './enquiries.controller.js';

const router = Router();

// Farmer taps "Enquire on WhatsApp" -> log an entry (farmerId from the JWT).
router.post(
  '/',
  authGuard,
  requireRole(ROLES.FARMER),
  validate(createEnquirySchema),
  controller.create,
);

// Farmer: own consultation history.
router.get(
  '/mine',
  authGuard,
  requireRole(ROLES.FARMER),
  validate(listMineQuery, 'query'),
  controller.listMine,
);

router.patch(
  '/:id/rating',
  authGuard,
  requireRole(ROLES.FARMER),
  validate(enquiryIdParam, 'params'),
  validate(rateEnquirySchema),
  controller.rate,
);

router.patch(
  '/:id',
  authGuard,
  requireAdmin,
  validate(enquiryIdParam, 'params'),
  validate(updateEnquirySchema),
  controller.update,
);

// Admin: list / filter by doctor / farmer / category / date range.
router.get(
  '/',
  authGuard,
  requireAdmin,
  validate(listEnquiriesQuery, 'query'),
  controller.list,
);

export default router;
