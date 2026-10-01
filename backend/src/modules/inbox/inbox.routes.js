import { Router } from 'express';

import { validate, emptyBodySchema } from '../../lib/validate.js';
import { authGuard, requirePermission } from '../../middleware/auth.js';
import {
  listConversationsQuery,
  conversationIdParam,
  listMessagesQuery,
  replySchema,
  assignSchema,
} from './inbox.validation.js';
import * as controller from './inbox.controller.js';

const router = Router();

router.use(authGuard, requirePermission('inbox'));

router.get('/agents', controller.agents);

router.get('/conversations', validate(listConversationsQuery, 'query'), controller.list);
router.get('/conversations/:id', validate(conversationIdParam, 'params'), controller.getOne);
router.get(
  '/conversations/:id/messages',
  validate(conversationIdParam, 'params'),
  validate(listMessagesQuery, 'query'),
  controller.messages,
);
router.post(
  '/conversations/:id/messages',
  validate(conversationIdParam, 'params'),
  validate(replySchema),
  controller.reply,
);
router.post(
  '/conversations/:id/assign',
  validate(conversationIdParam, 'params'),
  validate(assignSchema),
  controller.assign,
);
router.post(
  '/conversations/:id/resolve',
  validate(conversationIdParam, 'params'),
  validate(emptyBodySchema),
  controller.resolve,
);
router.post(
  '/conversations/:id/take-over',
  validate(conversationIdParam, 'params'),
  validate(emptyBodySchema),
  controller.takeOver,
);
router.post(
  '/conversations/:id/read',
  validate(conversationIdParam, 'params'),
  validate(emptyBodySchema),
  controller.read,
);

export default router;
