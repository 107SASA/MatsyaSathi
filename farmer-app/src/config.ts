import Constants from "expo-constants";
import { Platform } from "react-native";

/**
 * Resolve the backend base URL (Stage 4/5 API, default port 4000).
 *
 * Priority:
 *   1. EXPO_PUBLIC_API_URL — set this for staging / production builds.
 *   2. The Metro dev-server host with port 4000 — so a phone running Expo Go
 *      reaches the laptop's backend over LAN with no manual config.
 *   3. Platform localhost fallback (Android emulator uses 10.0.2.2).
 */
function resolveApiBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");

  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants as { manifest?: { debuggerHost?: string } }).manifest?.debuggerHost;
  const devHost = hostUri?.split(":")[0];
  if (devHost && devHost !== "localhost" && devHost !== "127.0.0.1") {
    return `http://${devHost}:4000`;
  }

  return Platform.OS === "android"
    ? "http://10.0.2.2:4000"
    : "http://localhost:4000";
}

export const API_BASE_URL = resolveApiBaseUrl();

/**
 * Official Matsya Sathi WhatsApp number for consultation enquiries — E.164 digits
 * only, no "+" (e.g. "919812345678"). Never hard-code it in a screen: it comes
 * from `expo.extra.supportWhatsApp` in app.json, overridable per build with the
 * EXPO_PUBLIC_SUPPORT_WHATSAPP env var. It is the WhatsApp Cloud API line the
 * backend AI agent answers; the app only opens a wa.me / whatsapp:// deep link.
 */
function resolveSupportWhatsApp(): string {
  const raw =
    process.env.EXPO_PUBLIC_SUPPORT_WHATSAPP ||
    (Constants.expoConfig?.extra?.supportWhatsApp as string | undefined) ||
    "";
  return raw.replace(/[^\d]/g, "");
}

export const SUPPORT_WHATSAPP = resolveSupportWhatsApp();
