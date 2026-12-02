import { Router } from 'express';
import multer from 'multer';

import { badRequest } from '../../lib/httpError.js';
import { validate } from '../../lib/validate.js';
import { authGuard, requireRole, requireAdmin, requirePermission } from '../../middleware/auth.js';
import { ROLES } from '../auth/tokens.js';
import {
  createFarmerProfileSchema,
  updateFarmerProfileSchema,
  pushTokenSchema,
  listFarmersQuery,
  listFarmerContactsQuery,
  listFarmerDirectoryQuery,
  farmerIdParam,
  blockFarmerSchema,
  importRosterSchema,
  exportFarmersQuery,
} from './farmers.validation.js';
import * as controller from './farmers.controller.js';

const CSV_MAX_BYTES = 2 * 1024 * 1024; // ~50k roster rows

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: CSV_MAX_BYTES, files: 1, fields: 5 },
  fileFilter: (_req, file, cb) => {
    // CSV only: .xlsx parsing would need the `xlsx` package, which has
    // unfixed advisories and must not read files uploaded over the web.
    if (/\.csv$/i.test(file.originalname)) return cb(null, true);
    return cb(badRequest('Upload a .csv file (in Excel: File → Save As → CSV UTF-8).'));
  },
});

function csvUpload(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      return next(badRequest(err.code === 'LIMIT_FILE_SIZE' ? 'File exceeds the 2 MB limit.' : err.message));
    }
    return next(err);
  });
}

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
// Also read by the dashboard home (recent farmers) and the enquiries farmer picker.
router.get(
  '/',
  authGuard,
  requireAdmin,
  requirePermission('farmers', 'dashboard', 'enquiries'),
  validate(listFarmersQuery, 'query'),
  controller.list,
);

// Full CSV export of farmer personal data: Super Admin only. Above '/:id'.
router.get(
  '/export',
  authGuard,
  requireRole(ROLES.SUPER_ADMIN),
  validate(exportFarmersQuery, 'query'),
  controller.exportFarmers,
);

// Roster CSV import (preview with dryRun=true, then confirm). Add-only.
router.post(
  '/contacts/import',
  authGuard,
  requireAdmin,
  requirePermission('farmers'),
  csvUpload,
  validate(importRosterSchema),
  controller.importContacts,
);

// Combined list for the Farmers page. Above '/:id'.
router.get(
  '/directory',
  authGuard,
  requireAdmin,
  requirePermission('farmers'),
  validate(listFarmerDirectoryQuery, 'query'),
  controller.listDirectory,
);

// MUST stay above '/:id' — Express matches in order, and '/:id' would
// otherwise swallow '/contacts' and 404 as an unknown farmer.
router.get(
  '/contacts',
  authGuard,
  requireAdmin,
  requirePermission('farmers'),
  validate(listFarmerContactsQuery, 'query'),
  controller.listContacts,
);

router.get(
  '/:id',
  authGuard,
  requireAdmin,
  requirePermission('farmers'),
  validate(farmerIdParam, 'params'),
  controller.detail,
);

router.patch(
  '/:id/block',
  authGuard,
  requireAdmin,
  requirePermission('farmers'),
  validate(farmerIdParam, 'params'),
  validate(blockFarmerSchema),
  controller.setBlocked,
);

router.delete(
  '/:id',
  authGuard,
  requireAdmin,
  requirePermission('farmers'),
  validate(farmerIdParam, 'params'),
  controller.remove,
);

export default router;
