import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
  ALL_15_LANGUAGES,
  formatLocaleCurrency,
  formatLocaleNumber,
  resolveUiLang,
  tCategory,
  tLabel,
  type UiLang,
} from '../i18n/labels';
import { useTheme } from './ThemeContext';

interface LanguageContextValue {
  lang: UiLang;
  languages: typeof ALL_15_LANGUAGES;
  t: (key: string) => string;
  tc: (cat: string) => string;
  formatNum: (n: number) => string;
  formatINR: (n: number) => string;
  setLanguage: (nextLang: UiLang) => Promise<void>;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { preferences, updatePreferencesImmediate } = useTheme();
  const [localOverride, setLocalOverride] = useState<UiLang>(() => {
    try {
      return resolveUiLang(localStorage.getItem('vv_ui_lang') || undefined);
    } catch {
      return 'en-IN';
    }
  });

  const activeLang: UiLang = preferences?.ui_language
    ? resolveUiLang(preferences.ui_language)
    : localOverride;

  const setLanguage = useCallback(
    async (nextLang: UiLang) => {
      const resolved = resolveUiLang(nextLang);
      setLocalOverride(resolved);
      try {
        localStorage.setItem('vv_ui_lang', resolved);
      } catch {
        // ignore storage restriction
      }
      await updatePreferencesImmediate({
        ui_language: resolved,
        default_language: resolved,
        spoken_language: resolved,
      });
    },
    [updatePreferencesImmediate]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang: activeLang,
      languages: ALL_15_LANGUAGES,
      t: (key: string) => tLabel(key, activeLang),
      tc: (cat: string) => tCategory(cat, activeLang),
      formatNum: (n: number) => formatLocaleNumber(n, activeLang),
      formatINR: (n: number) => formatLocaleCurrency(n, activeLang),
      setLanguage,
    }),
    [activeLang, setLanguage]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      lang: 'en-IN',
      languages: ALL_15_LANGUAGES,
      t: (key: string) => tLabel(key, 'en-IN'),
      tc: (cat: string) => cat,
      formatNum: (n: number) => String(n),
      formatINR: (n: number) => `₹${n}`,
      setLanguage: async () => undefined,
    };
  }
  return ctx;
}
