import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { AppPreferences, HealthStatus, ThemeMode } from '../types';

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return mode === 'dark' ? 'dark' : 'light';
}

export function applyAppearanceToDOM(prefs: Partial<AppPreferences> | null | undefined): 'light' | 'dark' {
  const root = document.documentElement;
  const mode = (prefs?.theme_mode || root.dataset.theme || 'light') as ThemeMode;
  const resolved = resolveTheme(mode);

  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
  if (prefs?.accent_colour) root.dataset.accent = prefs.accent_colour;
  if (prefs?.text_size) root.dataset.textSize = prefs.text_size;
  if (prefs?.animations_enabled !== undefined) {
    root.dataset.animations = prefs.animations_enabled === 'false' ? 'off' : 'on';
  }

  try {
    if (prefs?.theme_mode) localStorage.setItem('vv_theme_pref', prefs.theme_mode);
    if (prefs?.accent_colour) localStorage.setItem('vv_accent', prefs.accent_colour);
    if (prefs?.text_size) localStorage.setItem('vv_text_size', prefs.text_size);
    if (prefs?.animations_enabled !== undefined) {
      localStorage.setItem('vv_animations', prefs.animations_enabled === 'false' ? 'off' : 'on');
    }
  } catch {
    // ignore storage quota / private-mode errors
  }

  return resolved;
}

interface ThemeContextValue {
  health: HealthStatus | null;
  preferences: AppPreferences | null;
  resolvedTheme: 'light' | 'dark';
  refreshPreferences: () => Promise<void>;
  updatePreferencesImmediate: (patch: Partial<AppPreferences>) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [preferences, setPreferences] = useState<AppPreferences | null>(null);
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() => {
    const initial = (document.documentElement.dataset.theme as 'light' | 'dark') || 'light';
    return initial === 'dark' ? 'dark' : 'light';
  });

  const refreshPreferences = useCallback(async () => {
    try {
      const res = await api.health();
      setHealth(res);
      if (res.preferences) {
        setPreferences(res.preferences);
        const hasAuth = Boolean(localStorage.getItem('vv_auth_token'));
        const localTheme = localStorage.getItem('vv_theme_pref') as ThemeMode | null;
        if (hasAuth || !localTheme) {
          setResolvedTheme(applyAppearanceToDOM(res.preferences));
        } else {
          setResolvedTheme(
            applyAppearanceToDOM({
              ...res.preferences,
              theme_mode: localTheme,
            })
          );
        }
      }
    } catch {
      setHealth(null);
    }
  }, []);

  useEffect(() => {
    void refreshPreferences();
  }, [refreshPreferences]);

  useEffect(() => {
    if (preferences?.theme_mode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = () => {
      setResolvedTheme(applyAppearanceToDOM(preferences));
    };
    mq.addEventListener('change', onSystemChange);
    return () => mq.removeEventListener('change', onSystemChange);
  }, [preferences]);

  const updatePreferencesImmediate = useCallback(async (patch: Partial<AppPreferences>) => {
    // Apply immediately to DOM + state for instant visual feedback
    setResolvedTheme(applyAppearanceToDOM(patch));
    setPreferences((prev) => (prev ? { ...prev, ...patch } : prev));

    if (localStorage.getItem('vv_auth_token')) {
      try {
        const updated = await api.updateSettings(patch);
        if (updated.settings) {
          setPreferences(updated.settings);
          setResolvedTheme(applyAppearanceToDOM(updated.settings));
        }
      } catch {
        // keep optimistic UI state and let caller surface errors if needed
      }
    }
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        health,
        preferences,
        resolvedTheme,
        refreshPreferences,
        updatePreferencesImmediate,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
