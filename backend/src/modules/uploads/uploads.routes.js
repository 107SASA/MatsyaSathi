import { Router } from 'express';
import multer from 'multer';

import { config } from '../../config/env.js';
import { badRequest } from '../../lib/httpError.js';
import { authGuard, requireAdmin, requirePermission, requireRole } from '../../middleware/auth.js';
import { ROLES } from '../auth/tokens.js';
import * as controller from './uploads.controller.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.uploads.maxBytes, files: 1 },
});

// Multer's own errors (oversize, too many parts) reach next() without a
// `.status`, which the central errorHandler would treat as a 500 — surface
// them as 400s instead.
function singleImage(req, res, next) {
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

router.post(
  '/doctor-photo',
  authGuard,
  requireAdmin,
  requirePermission('doctors'),
  singleImage,
  controller.doctorPhoto,
);

router.post(
  '/tutorial-pdf',
  authGuard,
  requireAdmin,
  requirePermission('tutorials'),
  singleImage,
  controller.tutorialPdf,
);

router.post(
  '/farmer-photo',
  authGuard,
  requireRole(ROLES.FARMER),
  singleImage,
  controller.farmerPhoto,
);

export default router;
