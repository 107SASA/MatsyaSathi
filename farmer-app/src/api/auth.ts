import { apiFetch } from "../lib/api";

export interface VerifyOtpResponse {
  tokenType: "Bearer";
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
  farmer: { id: string; name: string; phone: string } | null;
  registered: boolean;
  /** Name from the imported farmer roster, when this number is on it. */
  prefillName?: string | null;
}

/** POST /auth/otp/request — always 200 `{ message }` (no account enumeration). */
export function requestOtp(phone: string) {
  return apiFetch<{ message: string }>("/auth/otp/request", {
    method: "POST",
    auth: false,
    body: { phone },
  });
}

/** POST /auth/otp/verify — 400 on a wrong/expired code. */
export function verifyOtp(phone: string, code: string) {
  return apiFetch<VerifyOtpResponse>("/auth/otp/verify", {
    method: "POST",
    auth: false,
    body: { phone, code },
  });
}
