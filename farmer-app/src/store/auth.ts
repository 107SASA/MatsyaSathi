import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { secureStorage } from "../lib/secureStorage";

export type Gender = "MALE" | "FEMALE" | "OTHER";

/** Farmer profile as returned by the backend `GET /farmers/me`. */
export interface FarmerProfile {
  id: string;
  phone: string;
  name: string;
  gender: Gender;
  state: string;
  district: string;
  village: string;
  photoUrl?: string | null;
  species: string;
  pondSize: number;
  stockingDensity: number;
  blocked?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

interface AuthState {
  /** JWT access token — `null` until OTP verification succeeds. */
  token: string | null;
  refreshToken: string | null;
  /** Phone (E.164) captured at OTP verify; needed to attach the profile. */
  phone: string | null;
  profile: FarmerProfile | null;
  /** True once the persisted state has been read back from SecureStore. */
  hydrated: boolean;

  /** Store tokens from a successful `POST /auth/otp/verify`. */
  setSession: (s: {
    accessToken: string;
    refreshToken: string;
    phone: string;
    farmer?: Pick<FarmerProfile, "id" | "name" | "phone"> | null;
  }) => void;
  /** Replace just the access/refresh pair (after a silent refresh). */
  setTokens: (accessToken: string, refreshToken: string) => void;
  /** Store / replace the full farmer profile. */
  setProfile: (profile: FarmerProfile) => void;
  /** Clear everything and wipe the keychain entry. */
  signOut: () => void;

  _setHydrated: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      refreshToken: null,
      phone: null,
      profile: null,
      hydrated: false,

      setSession: ({ accessToken, refreshToken, phone, farmer }) =>
        set((s) => ({
          token: accessToken,
          refreshToken,
          phone,
          // keep an already-loaded full profile if the verify payload only has the stub
          profile: farmer && !s.profile ? { ...(s.profile ?? {}), ...farmer } as FarmerProfile : s.profile,
        })),
      setTokens: (accessToken, refreshToken) =>
        set({ token: accessToken, refreshToken }),
      setProfile: (profile) => set({ profile }),
      signOut: () =>
        set({ token: null, refreshToken: null, phone: null, profile: null }),

      _setHydrated: () => set({ hydrated: true }),
    }),
    {
      name: "matsya.farmer.auth",
      storage: createJSONStorage(() => secureStorage),
      partialize: (s) => ({
        token: s.token,
        refreshToken: s.refreshToken,
        phone: s.phone,
        profile: s.profile,
      }),
      onRehydrateStorage: () => (state) => state?._setHydrated(),
    },
  ),
);

/** A farmer is fully authenticated only with a token AND a completed profile. */
export const selectIsAuthenticated = (s: AuthState) =>
  Boolean(s.token) && Boolean(s.profile?.id);

/** Token present but onboarding (POST /farmers/me) not finished yet. */
export const selectNeedsProfileSetup = (s: AuthState) =>
  Boolean(s.token) && !s.profile?.id;
