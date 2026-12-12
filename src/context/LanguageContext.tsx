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
  hasSelectedLanguage: boolean;
  languages: typeof ALL_15_LANGUAGES;
  t: (key: string) => string;
  tc: (cat: string) => string;
  formatNum: (n: number) => string;
  formatINR: (n: number) => string;
  setLanguage: (nextLang: UiLang) => Promise<void>;
  confirmLanguageChoice: (nextLang: UiLang) => Promise<void>;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { preferences, updatePreferencesImmediate } = useTheme();
  const [hasSelectedLanguage, setHasSelectedLanguage] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vv_lang_chosen') === '1' || Boolean(localStorage.getItem('vv_auth_token'));
    } catch {
      return false;
    }
  });
  const [localOverride, setLocalOverride] = useState<UiLang | null>(() => {
    try {
      const saved = localStorage.getItem('vv_ui_lang');
      return saved ? resolveUiLang(saved) : null;
    } catch {
      return null;
    }
  });

  const activeLang: UiLang =
    localOverride || (preferences?.ui_language ? resolveUiLang(preferences.ui_language) : 'en-IN');

  React.useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = activeLang;
      document.documentElement.dir = activeLang === 'ur' || activeLang === 'ks' ? 'rtl' : 'ltr';
    }
  }, [activeLang]);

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
        input_language: resolved,
      });
    },
    [updatePreferencesImmediate]
  );

  const confirmLanguageChoice = useCallback(
    async (nextLang: UiLang) => {
      const resolved = resolveUiLang(nextLang);
      setLocalOverride(resolved);
      setHasSelectedLanguage(true);
      try {
        localStorage.setItem('vv_ui_lang', resolved);
        localStorage.setItem('vv_lang_chosen', '1');
      } catch {
        // ignore storage restriction
      }
      await updatePreferencesImmediate({
        ui_language: resolved,
        default_language: resolved,
        spoken_language: resolved,
        input_language: resolved,
      });
    },
    [updatePreferencesImmediate]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang: activeLang,
      hasSelectedLanguage,
      languages: ALL_15_LANGUAGES,
      t: (key: string) => tLabel(key, activeLang),
      tc: (cat: string) => tCategory(cat, activeLang),
      formatNum: (n: number) => formatLocaleNumber(n, activeLang),
      formatINR: (n: number) => formatLocaleCurrency(n, activeLang),
      setLanguage,
      confirmLanguageChoice,
    }),
    [activeLang, hasSelectedLanguage, setLanguage, confirmLanguageChoice]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      lang: 'en-IN',
      hasSelectedLanguage: true,
      languages: ALL_15_LANGUAGES,
      t: (key: string) => tLabel(key, 'en-IN'),
      tc: (cat: string) => cat,
      formatNum: (n: number) => String(n),
      formatINR: (n: number) => `₹${n}`,
      setLanguage: async () => undefined,
      confirmLanguageChoice: async () => undefined,
    };
  }
  return ctx;
}
