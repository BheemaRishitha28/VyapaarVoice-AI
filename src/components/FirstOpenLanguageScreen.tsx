import React, { useState } from 'react';
import { Activity, ArrowRight, Check, Globe, Moon, Sun } from 'lucide-react';
import { GlassButton, GlassPanel } from './GlassUI';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import type { UiLang } from '../i18n/labels';

export const FirstOpenLanguageScreen: React.FC = () => {
  const { lang, languages, t, setLanguage, confirmLanguageChoice } = useLanguage();
  const { resolvedTheme, updatePreferencesImmediate } = useTheme();
  const [selected, setSelected] = useState<UiLang>(lang);
  const [busy, setBusy] = useState(false);

  const handleSelect = (code: UiLang) => {
    setSelected(code);
    void setLanguage(code);
  };

  const handleContinue = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await confirmLanguageChoice(selected);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="first-open-language-screen"
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px',
      }}
    >
      <GlassPanel
        prism
        style={{
          width: 'min(760px, 100%)',
          padding: '28px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="lg-brand-orb" style={{ width: 38, height: 38 }} aria-hidden="true">
              <Activity size={18} />
            </div>
            <span style={{ fontWeight: 700, fontSize: 16 }}>VyapaarVoice AI</span>
          </div>

          <GlassButton
            type="button"
            size="icon"
            variant="glass"
            className="pub-theme-icon-btn"
            aria-label={resolvedTheme === 'dark' ? t('lightMode') : t('darkMode')}
            onClick={() => void updatePreferencesImmediate({ theme_mode: resolvedTheme === 'dark' ? 'light' : 'dark' })}
          >
            {resolvedTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </GlassButton>
        </div>

        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 16,
              background: 'var(--surface-info)',
              color: 'var(--primary-blue)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Globe size={22} />
          </div>
          <h1 className="lg-page-title" style={{ fontSize: 'clamp(1.35rem, 2.5vw, 1.85rem)' }}>
            {t('welcomeToVyapaar')}
          </h1>
          <p style={{ fontSize: 15, color: 'var(--text-slate)', fontWeight: 500 }}>
            {t('choosePreferredLanguage')}
          </p>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(135px, 1fr))',
            gap: 10,
          }}
        >
          {languages.map((item) => {
            const isActive = selected === item.code;
            return (
              <button
                key={item.code}
                type="button"
                data-lang-option={item.code}
                onClick={() => handleSelect(item.code)}
                className="lg-subpanel"
                style={{
                  padding: '12px 12px',
                  cursor: 'pointer',
                  textAlign: 'left',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  minHeight: 68,
                  border: isActive ? '2px solid var(--primary-blue)' : undefined,
                  background: isActive ? 'var(--surface-info)' : undefined,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-navy)' }}>{item.nativeName}</span>
                  {isActive && <Check size={15} color="var(--primary-blue)" />}
                </div>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{item.name}</span>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <GlassButton
            type="button"
            variant="primary"
            data-testid="first-open-continue"
            disabled={busy}
            onClick={() => void handleContinue()}
            style={{ minWidth: 168 }}
          >
            {t('continueBtn')} <ArrowRight size={15} />
          </GlassButton>
        </div>
      </GlassPanel>
    </div>
  );
};
