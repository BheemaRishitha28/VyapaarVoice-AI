import React, { useMemo, useState } from 'react';
import { Check, Globe, Search } from 'lucide-react';
import { api } from '../api/client';
import type { SupportedLanguage } from '../types';
import { GlassBadge, GlassButton, GlassPanel } from './GlassUI';

interface LanguageOnboardingModalProps {
  languages: SupportedLanguage[];
  currentLanguage?: string;
  onComplete: (chosenLanguage: string) => void;
}

const FEATURED_CODES = ['te-IN', 'en-IN', 'hi-IN', 'ta-IN', 'kn', 'ml'];

export const LanguageOnboardingModal: React.FC<LanguageOnboardingModalProps> = ({
  languages,
  currentLanguage = 'te-IN',
  onComplete,
}) => {
  const [selected, setSelected] = useState(currentLanguage || 'te-IN');
  const [filter, setFilter] = useState('');
  const [saving, setSaving] = useState(false);

  const orderedLanguages = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = q
      ? languages.filter((l) => `${l.name} ${l.nativeName} ${l.code}`.toLowerCase().includes(q))
      : languages;
    return [...list].sort((a, b) => {
      const ia = FEATURED_CODES.indexOf(a.code);
      const ib = FEATURED_CODES.indexOf(b.code);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [languages, filter]);

  const finishSetup = async (langCode: string) => {
    setSaving(true);
    try {
      await api.updateSettings({
        default_language: langCode,
        spoken_language: langCode,
        input_language: langCode,
        onboarding_completed: 'true',
      });
      localStorage.setItem('vv_onboarding_done', '1');
      onComplete(langCode);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Choose your default language"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 18,
      }}
    >
      <GlassPanel
        prism
        style={{
          width: 'min(640px, 100%)',
          maxHeight: '88vh',
          overflowY: 'auto',
          padding: 26,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 14,
                background: 'linear-gradient(135deg, var(--primary-blue), var(--secondary-violet))',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Globe size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: 21, fontWeight: 700 }}>Welcome to VyapaarVoice AI</h2>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                Choose your default voice & shop assistant language (you can change UI, input & spoken output separately anytime in Settings).
              </p>
            </div>
          </div>
        </div>

        <div style={{ position: 'relative' }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            className="lg-input lg-input-pill"
            placeholder="Filter Telugu, Hindi, English, Tamil, Kannada..."
            style={{ paddingLeft: 38, paddingTop: 9, paddingBottom: 9, fontSize: 13.5 }}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
          {orderedLanguages.map((lang) => {
            const active = selected === lang.code;
            const isTelugu = lang.code === 'te-IN';
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => setSelected(lang.code)}
                className="lg-subpanel"
                style={{
                  padding: '12px 14px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  borderColor: active ? 'var(--primary-blue)' : undefined,
                  background: active ? 'var(--surface-info)' : undefined,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 700, fontSize: 14 }}>{lang.nativeName}</span>
                  {active ? (
                    <Check size={15} color="var(--primary-blue)" />
                  ) : isTelugu ? (
                    <GlassBadge tone="cyan" style={{ padding: '1px 6px', fontSize: 10 }}>Recommended</GlassBadge>
                  ) : null}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-slate)' }}>{lang.name}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {lang.speechMode === 'native_live' ? 'Native Live Audio' : 'Gemini TTS Fallback'}
                </div>
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingTop: 4 }}>
          <GlassButton
            type="button"
            variant="glass"
            disabled={saving}
            onClick={() => void finishSetup('en-IN')}
          >
            Skip (Use English India)
          </GlassButton>
          <GlassButton
            type="button"
            variant="primary"
            disabled={saving}
            onClick={() => void finishSetup(selected)}
          >
            {saving ? 'Saving...' : `Continue with ${languages.find((l) => l.code === selected)?.name || selected}`}
          </GlassButton>
        </div>
      </GlassPanel>
    </div>
  );
};
