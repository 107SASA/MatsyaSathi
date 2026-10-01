import { logger } from '../../config/logger.js';
import { patchRlsContext } from '../../db/rlsContext.js';
import { asyncHandler } from '../../lib/asyncHandler.js';
import { forbidden, unauthorized } from '../../lib/httpError.js';
import { verifyToken, verifyWebhookSignature } from '../../lib/whatsappCloud.js';
import * as webhooks from './webhooks.service.js';

// GET /webhooks/whatsapp - Meta's subscription handshake.
export function verifyWhatsApp(req, res, next) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && typeof challenge === 'string' && verifyToken(token)) {
    return res.status(200).type('text/plain').send(challenge);
  }
  logger.warn('whatsapp.webhook.verify_rejected', { requestId: req.id });
  return next(forbidden('Webhook verification failed'));
}

// POST /webhooks/whatsapp - inbound messages + delivery status callbacks.
export const receiveWhatsApp = asyncHandler(async (req, res) => {
  if (!verifyWebhookSignature(req.rawBody, req.get('x-hub-signature-256'))) {
    logger.warn('whatsapp.webhook.bad_signature', { requestId: req.id });
    throw unauthorized('Invalid webhook signature');
  }

  // Authenticated as Meta, not a user: act as the back-office service. Done
  // here (not in rlsContext.js) so it only applies after the HMAC check.
  patchRlsContext({ role: 'SERVICE', userId: '', farmerId: '', phone: '', loginUserId: '' });

  await webhooks.processWhatsAppWebhook(req.body);
  res.sendStatus(200);
});
