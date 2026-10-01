import { Router } from 'express';

import * as controller from './webhooks.controller.js';

// No authGuard: Meta authenticates with the verify token (GET) and the
// X-Hub-Signature-256 HMAC (POST). Rate limiters skip /webhooks.
const router = Router();

router.get('/whatsapp', controller.verifyWhatsApp);
router.post('/whatsapp', controller.receiveWhatsApp);

export default router;
