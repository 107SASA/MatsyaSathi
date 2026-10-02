import { Router } from 'express';
import multer from 'multer';

import { badRequest } from '../../lib/httpError.js';
import { validate, emptyBodySchema } from '../../lib/validate.js';
import { ATTACHMENT_MAX_BYTES } from '../../lib/whatsappMedia.js';
import { authGuard, requirePermission } from '../../middleware/auth.js';
import {
  listConversationsQuery,
  conversationIdParam,
  listMessagesQuery,
  replySchema,
  attachmentSchema,
  messageIdParam,
  assignSchema,
} from './inbox.validation.js';
import * as controller from './inbox.controller.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ATTACHMENT_MAX_BYTES, files: 1 },
});

function singleFile(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(badRequest(`File exceeds the ${ATTACHMENT_MAX_BYTES / (1024 * 1024)} MB limit.`));
      }
      return next(badRequest(err.message));
    }
    return next(err);
  });
}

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
  '/conversations/:id/attachments',
  validate(conversationIdParam, 'params'),
  singleFile,
  validate(attachmentSchema),
  controller.sendAttachment,
);
router.get('/messages/:messageId/media', validate(messageIdParam, 'params'), controller.media);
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
