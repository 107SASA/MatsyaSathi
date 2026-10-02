import { Linking } from "react-native";

/**
 * Stage 11 — free WhatsApp enquiry hand-off.
 *
 * We log the enquiry to `POST /enquiries` first (done by the caller), then open a
 * `whatsapp://` / `wa.me` deep link to the Matsya Sathi support number
 * (`SUPPORT_WHATSAPP`) with a pre-filled, URL-encoded message. The backend's
 * WhatsApp inbox (AI assistant + team) picks it up and links it to the
 * enquiry. Doctors' own numbers are never exposed to the app.
 */

export interface EnquiryContext {
  doctorName: string;
  categoryName: string;
  farmerName: string;
  village: string;
  district: string;
  state: string;
  species: string;
}

/**
 * The pre-filled WhatsApp message (also shown in the preview card). It goes to
 * the Matsya Sathi number, so it names the expert and topic up front — that is
 * the context the assistant and the team work from.
 */
export function composeEnquiryMessage(c: EnquiryContext): string {
  const doctor = /^dr\.?\s/i.test(c.doctorName)
    ? c.doctorName
    : `Dr. ${c.doctorName}`;
  const place = [c.village, c.district, c.state].filter(Boolean).join(", ");

  return [
    `Hello Matsya Sathi, I'd like advice from ${doctor} about ${c.categoryName}.`,
    ``,
    `• Expert: ${doctor}`,
    `• Topic: ${c.categoryName}`,
    `• Farmer: ${c.farmerName}`,
    `• Location: ${place}`,
    `• Species: ${c.species}`,
    ``,
    `My problem: `,
  ].join("\n");
}

/**
 * Pre-filled Help & Support message. The opening line is what the WhatsApp
 * assistant recognises as an app support request — keep it stable.
 */
export function composeSupportMessage(
  problem: string,
  farmer?: { name: string; village: string; district: string; state: string } | null,
): string {
  const lines = ["Hello Matsya Sathi, I need help with the Matsya Sathi farmer app.", ""];
  if (farmer) {
    const place = [farmer.village, farmer.district, farmer.state].filter(Boolean).join(", ");
    lines.push(`• Farmer: ${farmer.name}`);
    if (place) lines.push(`• Location: ${place}`);
    lines.push("");
  }
  lines.push(`My problem: ${problem.trim()}`);
  return lines.join("\n");
}

export type WhatsAppOutcome =
  | { status: "opened" }
  | { status: "no-number" }
  | { status: "not-installed"; number: string; displayNumber: string };

/** Digits WhatsApp expects: country code + number, no "+". */
export function toWhatsAppDigits(phone?: string | null): string {
  const d = String(phone ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (d.length === 10) return `91${d}`;
  if (d.length === 11 && d.startsWith("0")) return `91${d.slice(1)}`;
  return d;
}

/** "+91 98123 45678" for display in the fallback card. */
export function formatWhatsAppNumber(digits: string): string {
  const d = digits.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) {
    return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  }
  if (d.length > 4) return `+${d.slice(0, d.length - 10)} ${d.slice(-10)}`;
  return `+${d}`;
}

/**
 * Open WhatsApp with the message pre-filled, via the official `whatsapp://send`
 * deep link (handled by both WhatsApp and WhatsApp Business).
 *
 * `Linking.openURL` rejects when no app can handle the scheme — on Android that
 * fires even under API 30+ package-visibility rules (`startActivity` throws
 * `ActivityNotFoundException`), so we don't need `<queries>` or, on iOS,
 * `LSApplicationQueriesSchemes` just to detect "not installed". On rejection we
 * hand back the number so the screen can show the save-it-manually fallback.
 */
export async function openWhatsAppEnquiry(
  message: string,
  phone?: string | null,
): Promise<WhatsAppOutcome> {
  const number = toWhatsAppDigits(phone);
  if (!number) return { status: "no-number" };

  const text = encodeURIComponent(message);
  try {
    await Linking.openURL(`whatsapp://send?phone=${number}&text=${text}`);
    return { status: "opened" };
  } catch {
    return {
      status: "not-installed",
      number,
      displayNumber: formatWhatsAppNumber(number),
    };
  }
}

/** wa.me link for the fallback card's "Try in browser" affordance. */
export function waMeLink(message: string, phone?: string | null): string {
  const number = toWhatsAppDigits(phone);
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
