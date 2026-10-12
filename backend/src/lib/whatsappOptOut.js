// Farmer replies that opt out of (or back into) WhatsApp broadcasts. Meta
// requires an easy way to stop business-initiated messages; honouring STOP
// also protects the number's quality rating (blocks and reports lower it).
// Only an exact, whole-message match counts, so "stop feeding?" is a question.

const STOP = new Set([
  'stop',
  'stop all',
  'unsubscribe',
  'stop promotions',
  'stop updates',
  'band',
  'band karo',
  'बंद',
  'बंद करो',
  'বন্ধ',
  'বন্ধ করুন',
]);

const START = new Set([
  'start',
  'subscribe',
  'resume promotions',
  'start updates',
  'shuru',
  'शुरू',
  'शुरू करो',
  'চালু',
  'চালু করুন',
]);

/** 'stop' | 'start' | null for an inbound text / button reply. */
export function optOutIntent(text) {
  const normalized = String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/[.!।]+$/u, '')
    .replace(/\s+/g, ' ');
  if (STOP.has(normalized)) return 'stop';
  if (START.has(normalized)) return 'start';
  return null;
}

export const OPT_OUT_ACK = Object.freeze({
  stop: [
    'You will no longer get Matsya Sathi updates on WhatsApp. Reply START any time to get them again. You can still message us for help.',
    'अब आपको WhatsApp पर Matsya Sathi के अपडेट नहीं मिलेंगे। दोबारा पाने के लिए START लिखें। मदद के लिए आप हमें कभी भी संदेश भेज सकते हैं।',
  ].join('\n\n'),
  start: [
    'You will get Matsya Sathi updates on WhatsApp again. Reply STOP any time to unsubscribe.',
    'अब आपको WhatsApp पर फिर से Matsya Sathi के अपडेट मिलेंगे। बंद करने के लिए STOP लिखें।',
  ].join('\n\n'),
});

export default { optOutIntent, OPT_OUT_ACK };
