import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { secureStorage } from "../lib/secureStorage";
import {
  translations,
  type AppLanguage,
  type TranslationKey,
} from "./translations";

interface LanguageState {
  language: AppLanguage;
  hydrated: boolean;
  setLanguage: (language: AppLanguage) => void;
  _setHydrated: () => void;
}

export const useLanguageStore = create<LanguageState>()(
  persist(
    (set) => ({
      language: "en",
      hydrated: false,
      setLanguage: (language) => set({ language }),
      _setHydrated: () => set({ hydrated: true }),
    }),
    {
      name: "matsya.farmer.language",
      storage: createJSONStorage(() => secureStorage),
      partialize: (s) => ({ language: s.language }),
      onRehydrateStorage: () => (state) => state?._setHydrated(),
    },
  ),
);

export function useT() {
  const language = useLanguageStore((s) => s.language);
  return (key: TranslationKey, vars?: Record<string, string | number>) => {
    const pack = translations[language] ?? translations.en;
    let text = pack[key] ?? translations.en[key] ?? key;
    if (vars) {
      for (const [name, value] of Object.entries(vars)) {
        text = text.split(`{${name}}`).join(String(value));
      }
    }
    return text;
  };
}

/**
 * Languages offered in the picker: India's most widely spoken languages, each
 * labelled in its own script (with the English name so anyone can find theirs).
 */
export const LANGUAGES: readonly { code: AppLanguage; native: string; english: string }[] = [
  { code: "en", native: "English", english: "English" },
  { code: "hi", native: "हिन्दी", english: "Hindi" },
  { code: "bn", native: "বাংলা", english: "Bengali" },
  { code: "te", native: "తెలుగు", english: "Telugu" },
  { code: "mr", native: "मराठी", english: "Marathi" },
  { code: "ta", native: "தமிழ்", english: "Tamil" },
  { code: "gu", native: "ગુજરાતી", english: "Gujarati" },
  { code: "kn", native: "ಕನ್ನಡ", english: "Kannada" },
  { code: "ml", native: "മലയാളം", english: "Malayalam" },
  { code: "or", native: "ଓଡ଼ିଆ", english: "Odia" },
  { code: "pa", native: "ਪੰਜਾਬੀ", english: "Punjabi" },
  { code: "as", native: "অসমীয়া", english: "Assamese" },
  { code: "ur", native: "اردو", english: "Urdu" },
];

export function languageLabel(language: AppLanguage) {
  return LANGUAGES.find((l) => l.code === language)?.native ?? "English";
}

export type { AppLanguage, TranslationKey };
