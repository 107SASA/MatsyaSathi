// Job type names for the WhatsApp pipeline. A leaf module so the webhook,
// inbox, and job-registration files can all import it without cycles.
export const JOB_TYPES = Object.freeze({
  // Deliver an OUTBOUND Message row (payload: { messageId }).
  SEND: 'whatsapp.send',
  // Let the AI agent answer a BOT conversation (payload: { conversationId, messageId }).
  AI_REPLY: 'whatsapp.ai_reply',
  // Alert admins if a handoff sat unanswered (payload: { conversationId, handoffRequestedAt }).
  HANDOFF_SLA: 'whatsapp.handoff_sla',
  // Copy an inbound attachment from Meta into our private bucket (payload: { messageId }).
  MEDIA_FETCH: 'whatsapp.media_fetch',
  // Send the next chunk of a template broadcast (payload: { broadcastId }).
  BROADCAST_DISPATCH: 'whatsapp.broadcast_dispatch',
});

export default JOB_TYPES;
