import { Router } from 'express';
import multer from 'multer';

import { config } from '../../config/env.js';
import { validate } from '../../lib/validate.js';
import { badRequest } from '../../lib/httpError.js';
import { authGuard, requireRole, requireAdmin, requirePermission } from '../../middleware/auth.js';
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

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.uploads.maxBytes, files: 1 },
});

function singleFile(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(
          badRequest(
            `File exceeds the ${Math.floor(config.uploads.maxBytes / (1024 * 1024))} MB limit.`,
          ),
        );
      }
      return next(badRequest(err.message));
    }
    return next(err);
  });
}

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

router.post(
  '/:id/prescription',
  authGuard,
  requireAdmin,
  requirePermission('enquiries'),
  validate(enquiryIdParam, 'params'),
  singleFile,
  controller.prescription,
);

router.patch(
  '/:id',
  authGuard,
  requireAdmin,
  requirePermission('enquiries'),
  validate(enquiryIdParam, 'params'),
  validate(updateEnquirySchema),
  controller.update,
);

// Admin: list / filter by doctor / farmer / category / date range.
router.get(
  '/',
  authGuard,
  requireAdmin,
  requirePermission('enquiries'),
  validate(listEnquiriesQuery, 'query'),
  controller.list,
);

export default router;
