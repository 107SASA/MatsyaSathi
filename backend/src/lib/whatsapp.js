/** Digits WhatsApp expects: country code + number, no "+". */
export function toWhatsAppDigits(phone) {
  const d = String(phone ?? '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length === 10) return `91${d}`;
  if (d.length === 11 && d.startsWith('0')) return `91${d.slice(1)}`;
  return d;
}

export function waMeLink(phone, text) {
  const digits = toWhatsAppDigits(phone);
  if (!digits) return null;
  const q = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${digits}${q}`;
}
