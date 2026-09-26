import type { NavigatorScreenParams } from "@react-navigation/native";

/** Unauthenticated flow — a single stack (Splash → Welcome → Login → OTP → setup). */
export type AuthStackParamList = {
  Splash: undefined;
  Welcome: undefined;
  Login: undefined;
  OtpVerify: { phone: string };
  /** `prefillName` comes from the imported roster when the number is on it. */
  ProfileSetupStep1: { prefillName?: string | null } | undefined;
  ProfileSetupStep2: {
    name: string;
    gender: "MALE" | "FEMALE" | "OTHER";
    state: string;
    district: string;
    village: string;
  };
};

/** Per-tab stacks (each owns its detail screens). */
export type HomeStackParamList = {
  Home: undefined;
};

export type LearningStackParamList = {
  Learning: undefined;
  VideoCourses: undefined;
  VideoDetail: { id: string };
};

export type ConsultStackParamList = {
  Consult: undefined;
  DoctorProfile: { id: string };
  WhatsAppPreview: { doctorId: string; categoryId?: string };
};

export type ProfileStackParamList = {
  Profile: undefined;
  EditProfile: undefined;
  ConsultationHistory: undefined;
  SavedLessons: undefined;
  HelpSupport: undefined;
};

/** Authenticated shell — bottom tabs. */
export type AppTabParamList = {
  HomeTab: NavigatorScreenParams<HomeStackParamList>;
  LearningTab: NavigatorScreenParams<LearningStackParamList>;
  ConsultTab: NavigatorScreenParams<ConsultStackParamList>;
  ProfileTab: NavigatorScreenParams<ProfileStackParamList>;
};

/** Root switch between the two worlds. */
export type RootStackParamList = {
  Auth: NavigatorScreenParams<AuthStackParamList>;
  App: NavigatorScreenParams<AppTabParamList>;
  /** Notification centre — reachable from the app-bar bell on any tab. */
  Notifications: undefined;
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
