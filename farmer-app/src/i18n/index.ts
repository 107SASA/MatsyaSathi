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

export function languageLabel(language: AppLanguage) {
  if (language === "hi") return translations.hi.langHi;
  if (language === "bn") return translations.bn.langBn;
  return translations.en.langEn;
}

export type { AppLanguage, TranslationKey };
