// Meta WhatsApp Cloud API error codes that matter for broadcasts, as short
// admin-facing reasons. Codes come from send responses and from `failed`
// status webhooks.
// https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes

const REASONS = Object.freeze({
  368: 'The WhatsApp account is temporarily blocked for policy violations.',
  130429: 'Meta throughput limit reached.',
  130472: "Not delivered: the farmer's number is in a Meta experiment group.",
  131026: 'Undeliverable: the number may not be on WhatsApp or the app is outdated.',
  131031: 'The WhatsApp business account is locked.',
  131042: 'Meta billing problem: check the payment method in WhatsApp Manager.',
  131047: "Outside the 24h window (a template is required).",
  131048: 'Spam rate limit: too many messages were blocked or reported.',
  131049: 'Not delivered by Meta to protect the user experience (per-user marketing limit). Try again later.',
  131050: 'The farmer has stopped receiving marketing messages.',
  131051: 'Unsupported message type.',
  131053: 'Meta could not download the header media. Check the link is public.',
  131056: 'Too many messages to this farmer in a short time.',
  132000: 'Variable count does not match the approved template.',
  132001: 'The template does not exist in this language.',
  132005: 'Filled-in template text is too long.',
  132007: 'Template content breaks WhatsApp policy.',
  132012: 'A variable has the wrong format for the template.',
  132015: 'The template is paused by Meta because of low quality.',
  132016: 'The template is disabled by Meta.',
});

/**
 * Codes that will fail for every remaining recipient: stop the broadcast and
 * let an admin fix the cause instead of burning through the list.
 */
export const BROADCAST_PAUSE_CODES = new Set([10, 190, 200, 368, 131031, 131042, 131048, 132000, 132001, 132012, 132015, 132016]);

/** Meta's "user stopped marketing messages" (they tapped Stop promotions). */
export const MARKETING_OPT_OUT_CODE = 131050;

export function describeWhatsAppError(code) {
  if (code == null) return null;
  return REASONS[code] ?? `WhatsApp error ${code}.`;
}

export default { describeWhatsAppError, BROADCAST_PAUSE_CODES, MARKETING_OPT_OUT_CODE };
