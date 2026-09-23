/**
 * Push-notification delivery — DISABLED integration point.
 * =======================================================
 *
 * Stage 12 ships **in-app delivery only** (the farmer app polls
 * `GET /notifications/mine` on foreground and shows an unread badge). That path
 * has zero external dependencies and zero cost, and is the source of truth.
 *
 * `dispatchPush()` is called after every broadcast (`POST /notifications` with
 * `send:true`, and `POST /notifications/:id/send`) but is intentionally a no-op.
 * Wiring real push is a deliberate, later decision — do NOT add FCM credentials
 * now.
 *
 * ---------------------------------------------------------------------------
 * If/when real push is wanted (Firebase Cloud Messaging — free "Spark" plan):
 *
 *   1. Firebase console → create a project → add an Android app
 *      (`in.matsyasathi.farmer`). FCM send API is free on Spark; no card.
 *   2. Farmer app: add `expo-notifications`, register for a device token on
 *      login, and POST it to a new `PATCH /farmers/me/push-token` endpoint.
 *      Store it on `Farmer` (e.g. `pushToken String?`).
 *   3. Backend: add `FIREBASE_SERVICE_ACCOUNT_JSON` to `src/config/env.js`
 *      (never commit it — it is a secret; gitleaks will catch it) and install
 *      `firebase-admin`.
 *   4. Implement `dispatchPush()` below:
 *        - resolve recipient device tokens via `recipientWhere()` in the service
 *        - `admin.messaging().sendEachForMulticast({ tokens, notification })`
 *          in batches of 500
 *        - prune tokens that come back `messaging/registration-token-not-registered`
 *   5. Keep in-app delivery as-is — push is best-effort on top of it, never a
 *      replacement (a farmer may deny the OS permission).
 * ---------------------------------------------------------------------------
 */

import { logger } from '../../config/logger.js';

/**
 * Deliver a broadcast as a real push notification.
 *
 * @param {{ id: string, title: string, body: string, sentCount: number|null }} notification
 * @returns {Promise<void>}
 */
export async function dispatchPush(notification) {
  // No-op by design. In-app polling (`GET /notifications/mine`) is the delivery
  // channel for Stage 12. See the file header to enable FCM later.
  logger.debug('notifications.push.skipped', {
    id: notification.id,
    reason: 'fcm-disabled',
  });
}

export default { dispatchPush };
