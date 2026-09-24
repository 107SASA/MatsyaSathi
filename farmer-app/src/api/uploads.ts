import { File, UploadType } from "expo-file-system";

import { API_BASE_URL } from "../config";
import { ApiError } from "../lib/api";
import { useAuthStore } from "../store/auth";

export interface UploadPhotoResult {
  url: string;
}

/** A device photo picked with expo-image-picker. */
export interface PickedFile {
  uri: string;
  name: string;
  type: string;
}

/**
 * Upload a device photo to the farmer's profile-photo endpoint.
 *
 * Uses expo-file-system's native multipart upload (not fetch + FormData) —
 * React Native's fetch has known reliability issues sending FormData file
 * parts under the New Architecture, surfacing as an opaque "Network request
 * failed" even though plain JSON requests work fine.
 */
export async function uploadFarmerPhoto(file: PickedFile): Promise<UploadPhotoResult> {
  const token = useAuthStore.getState().token;
  const headers: Record<string, string> = { accept: "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;

  let result;
  try {
    result = await new File(file.uri).upload(`${API_BASE_URL}/uploads/farmer-photo`, {
      uploadType: UploadType.MULTIPART,
      fieldName: "file",
      mimeType: file.type,
      headers,
    });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
  }

  let payload: any = null;
  try {
    payload = JSON.parse(result.body);
  } catch {
    /* empty / non-json body */
  }

  if (result.status < 200 || result.status >= 300) {
    throw new ApiError(
      payload?.error?.message || `Upload failed (${result.status})`,
      result.status,
      payload?.error?.requestId,
    );
  }

  return payload as UploadPhotoResult;
}
