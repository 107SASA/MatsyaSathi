import { Router } from 'express';

import { validate } from '../../lib/validate.js';
import { authGuard, requireAdmin, requirePermission } from '../../middleware/auth.js';
import {
  dateRangeQuery,
  enquiriesTrendQuery,
  farmersTrendQuery,
  topDoctorsQuery,
} from './reports.validation.js';
import * as controller from './reports.controller.js';

const router = Router();

// Aggregate reporting data. Overview + enquiry trend feed the dashboard for
// every admin; the remaining endpoints require the Reports module.
router.use(authGuard, requireAdmin);

// The dashboard home shows the overview and the enquiry trend too.
router.get('/overview', requirePermission('dashboard', 'reports'), controller.overview);

router.get(
  '/enquiries-trend',
  requirePermission('dashboard', 'reports'),
  validate(enquiriesTrendQuery, 'query'),
  controller.enquiriesTrend,
);

router.get(
  '/enquiries-by-category',
  requirePermission('reports'),
  validate(dateRangeQuery, 'query'),
  controller.enquiriesByCategory,
);

router.get(
  '/farmers-trend',
  requirePermission('reports'),
  validate(farmersTrendQuery, 'query'),
  controller.farmersTrend,
);

router.get(
  '/top-doctors',
  requirePermission('reports'),
  validate(topDoctorsQuery, 'query'),
  controller.topDoctors,
);

export default router;
