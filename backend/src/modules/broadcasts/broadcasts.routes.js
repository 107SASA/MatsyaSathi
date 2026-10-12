import { Router } from 'express';

import { validate, emptyBodySchema } from '../../lib/validate.js';
import { authGuard, requirePermission } from '../../middleware/auth.js';
import {
  listTemplatesQuery,
  createTemplateSchema,
  templateNameParam,
  audiencePreviewSchema,
  searchFarmersQuery,
  searchContactsQuery,
  listBroadcastsQuery,
  broadcastIdParam,
  listRecipientsQuery,
  createBroadcastSchema,
  testSendSchema,
} from './broadcasts.validation.js';
import * as controller from './broadcasts.controller.js';

// WhatsApp template broadcasts. Mounted at /whatsapp-broadcasts.
const router = Router();

router.use(authGuard, requirePermission('broadcasts'));

router.get('/account', controller.account);

router.get('/templates', validate(listTemplatesQuery, 'query'), controller.templates);
router.post('/templates', validate(createTemplateSchema), controller.createTemplate);
router.delete(
  '/templates/:name',
  validate(templateNameParam, 'params'),
  validate(emptyBodySchema),
  controller.deleteTemplate,
);

router.post('/audience-preview', validate(audiencePreviewSchema), controller.audiencePreview);
router.get('/farmers', validate(searchFarmersQuery, 'query'), controller.farmers);
router.get('/contact-sources', controller.contactSources);
router.get('/contacts', validate(searchContactsQuery, 'query'), controller.contacts);
router.post('/test', validate(testSendSchema), controller.test);

router.get('/', validate(listBroadcastsQuery, 'query'), controller.list);
router.post('/', validate(createBroadcastSchema), controller.create);
router.get('/:id', validate(broadcastIdParam, 'params'), controller.getOne);
router.get(
  '/:id/recipients',
  validate(broadcastIdParam, 'params'),
  validate(listRecipientsQuery, 'query'),
  controller.recipients,
);
router.post(
  '/:id/cancel',
  validate(broadcastIdParam, 'params'),
  validate(emptyBodySchema),
  controller.cancel,
);
router.post(
  '/:id/resume',
  validate(broadcastIdParam, 'params'),
  validate(emptyBodySchema),
  controller.resume,
);

export default router;
