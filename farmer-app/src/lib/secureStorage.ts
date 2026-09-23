import * as SecureStore from "expo-secure-store";
import type { StateStorage } from "zustand/middleware";

/**
 * expo-secure-store adapter for Zustand's `persist` middleware.
 *
 * Tokens and profile live in the device keychain / keystore — NEVER AsyncStorage,
 * which is plain-text on disk. SecureStore values are capped at ~2 KB, which is
 * plenty for a JWT + a small farmer profile.
 */
export const secureStorage: StateStorage = {
  getItem: async (name) => {
    try {
      return await SecureStore.getItemAsync(name);
    } catch {
      return null;
    }
  },
  setItem: async (name, value) => {
    try {
      await SecureStore.setItemAsync(name, value, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED,
      });
    } catch {
      // best-effort; a failed write just means the user re-authenticates later
    }
  },
  removeItem: async (name) => {
    try {
      await SecureStore.deleteItemAsync(name);
    } catch {
      // ignore
    }
  },
};
