import { Router } from 'express';

import { validate } from '../../lib/validate.js';
import { authGuard, requireRole, requireAdmin } from '../../middleware/auth.js';
import { ROLES } from '../auth/tokens.js';
import {
  createFarmerIssueSchema,
  listFarmerIssuesQuery,
} from './farmer-issues.validation.js';
import * as controller from './farmer-issues.controller.js';

const router = Router();

router.post(
  '/',
  authGuard,
  requireRole(ROLES.FARMER),
  validate(createFarmerIssueSchema),
  controller.create,
);

router.get(
  '/',
  authGuard,
  requireAdmin,
  validate(listFarmerIssuesQuery, 'query'),
  controller.list,
);

export default router;
