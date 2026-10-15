import crypto from 'node:crypto';

import { Router } from 'express';

import { config } from '../../config/env.js';
import * as controller from './site-visits.controller.js';

/**
 * Website visitor counter, called server-to-server by the Next.js site
 * (website/src/app/api/visits/route.ts), never by browsers:
 *   GET  /site-visits  -> { total }
 *   POST /site-visits  -> adds one visit, returns { total }
 *
 * Mounted before the per-IP rate limiters in app.js: every visitor's request
 * arrives from the website server's single IP. The shared X-Site-Key is what
 * keeps the public out; with SITE_VISITS_KEY unset the route is a plain 404.
 */
const router = Router();

function siteKey(req, res, next) {
  const expected = config.siteVisits.key;
  const given = req.get('x-site-key') || '';
  const ok =
    expected !== '' &&
    given.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return res.status(404).json({ error: { message: 'Not found' } });
  return next();
}

router.get('/', siteKey, controller.get);
router.post('/', siteKey, controller.add);

export default router;
