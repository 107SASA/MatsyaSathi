import { apiFetch } from "../lib/api";
import type { FarmerProfile, Gender } from "../store/auth";

/** Body for POST /farmers/me — phone comes from the JWT, never the client. */
export interface CreateFarmerProfileBody {
  name: string;
  gender: Gender;
  state: string;
  district: string;
  village: string;
  species: string;
  pondSize: number;
  stockingDensity: number;
  photoUrl?: string | null;
}

export function getMyProfile() {
  return apiFetch<FarmerProfile>("/farmers/me");
}

export function createMyProfile(body: CreateFarmerProfileBody) {
  return apiFetch<FarmerProfile>("/farmers/me", { method: "POST", body });
}

export function updateMyProfile(
  body: Partial<CreateFarmerProfileBody> & { photoUrl?: string | null },
) {
  return apiFetch<FarmerProfile>("/farmers/me", { method: "PATCH", body });
}

/** Store or clear the Expo push token for this signed-in device. */
export function savePushToken(pushToken: string | null) {
  return apiFetch<{ ok: true }>("/farmers/me/push-token", {
    method: "PATCH",
    body: { pushToken },
  });
}

/**
 * Permanently delete this farmer's account and linked data (Google Play
 * requires an in-app path). The caller signs out afterwards.
 */
export function deleteMyAccount() {
  return apiFetch<void>("/farmers/me", { method: "DELETE" });
}
