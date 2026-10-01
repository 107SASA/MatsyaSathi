import { Platform } from "react-native";
import Constants from "expo-constants";
import { isRunningInExpoGo } from "expo";
import { savePushToken } from "../api/farmers";

/**
 * Expo Go (SDK 53+) has no remote-notification native module. Importing
 * `expo-notifications` there aborts the Android process, so the app closes
 * as soon as it opens. Push is only loaded in a dev or store build.
 */
export function pushNativeAvailable() {
  return Platform.OS !== "web" && !isRunningInExpoGo();
}

/**
 * Register this device for push notifications that arrive even when the app
 * is closed. A development or store build with FCM credentials on the EAS
 * project is required. Failures are swallowed so login still works.
 */
export async function syncPushToken(): Promise<void> {
  if (!pushNativeAvailable()) return;
  try {
    const Device = await import("expo-device");
    const Notifications = await import("expo-notifications");
    if (!Device.isDevice) return;

    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== "granted") {
      const asked = await Notifications.requestPermissionsAsync();
      status = asked.status;
    }
    if (status !== "granted") return;

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Matsya Sathi",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;
    if (!projectId) return;

    const token = (
      await Notifications.getExpoPushTokenAsync({ projectId })
    ).data;
    if (token) await savePushToken(token);
  } catch {
    // Missing native module, Expo Go, or denied permission.
  }
}

export async function clearPushToken(): Promise<void> {
  try {
    await savePushToken(null);
  } catch {
    // Sign-out should still proceed if the API is unreachable.
  }
}
