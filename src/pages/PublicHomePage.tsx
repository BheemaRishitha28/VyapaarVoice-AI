import React, { useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  CreditCard,
  Menu,
  Mic,
  Moon,
  Package,
  ShoppingBag,
  Sun,
  TrendingUp,
  Truck,
  X,
} from 'lucide-react';
import { GlassButton, GlassPanel } from '../components/GlassUI';
import { VoiceOrb } from '../components/VoiceOrb';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import type { VoiceState } from '../types';

interface PublicHomePageProps {
  onNavigateLogin: () => void;
  onNavigateRegister: () => void;
}

const DEMO_STATES: Array<{ state: VoiceState; key: string; sample: string }> = [
  { state: 'idle', key: 'ready', sample: '"Rice stock entha undi?"' },
  { state: 'listening', key: 'listening', sample: '"5 Parle-G & 2 kg sugar sold"' },
  { state: 'processing', key: 'thinking', sample: 'Checking inventory...' },
  { state: 'speaking', key: 'speaking', sample: '"6 kg left. Sri Traders — 20 kg?"' },
];

const FEATURE_CARDS = [
  { icon: Mic, key: 'voice', bg: '#fef3c7', color: '#d97706' },
  { icon: Package, key: 'inventory', bg: '#ede9fe', color: '#6366f1' },
  { icon: CreditCard, key: 'payments', bg: '#dbeafe', color: '#2563eb' },
  { icon: Truck, key: 'rec_dispatch', bg: '#ccfbf1', color: '#0d9488' },
];

const WORKFLOW_STEPS = [
  { num: '01', key: 'voice' },
  { num: '02', key: 'inventory' },
  { num: '03', key: 'purchases' },
  { num: '04', key: 'rec_dispatch' },
  { num: '05', key: 'payments' },
];

export const PublicHomePage: React.FC<PublicHomePageProps> = ({
  onNavigateLogin,
  onNavigateRegister,
}) => {
  const { t } = useLanguage();
  const { resolvedTheme, updatePreferencesImmediate } = useTheme();
  const [stepIdx, setStepIdx] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const current = DEMO_STATES[stepIdx] || DEMO_STATES[0];

  const triggerOrbPreview = () => {
    setStepIdx(1);
    window.setTimeout(() => setStepIdx(2), 950);
    window.setTimeout(() => setStepIdx(3), 1900);
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', gap: 28, padding: '18px 16px 36px' }}>
      {/* Floating Frosted Pill Header (Matching Uploaded Design) */}
      <header style={{ width: 'min(1160px, 100%)', margin: '0 auto', position: 'sticky', top: 14, zIndex: 45 }}>
        <GlassPanel
          style={{
            padding: '10px 18px',
            borderRadius: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <a href="/" onClick={(e) => e.preventDefault()} style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', color: 'inherit' }}>
            <div className="lg-brand-orb" style={{ width: 34, height: 34 }} aria-hidden="true">
              <Activity size={17} />
            </div>
            <span style={{ fontWeight: 700, fontSize: 15.5 }}>VyapaarVoice AI</span>
          </a>

          <nav className="pub-nav-links" aria-label="Primary Navigation">
            <button type="button" className="pub-nav-link active">
              {t('home')}
            </button>
            <button
              type="button"
              className="pub-nav-link"
              onClick={() => document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' })}
            >
              {t('features')}
            </button>
            <button
              type="button"
              className="pub-nav-link"
              onClick={() => document.getElementById('workflow')?.scrollIntoView({ behavior: 'smooth' })}
            >
              {t('orders')}
            </button>
            <button type="button" className="pub-nav-link" onClick={onNavigateLogin}>
              {t('login')}
            </button>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <GlassButton
              type="button"
              size="icon"
              variant="glass"
              className="pub-theme-icon-btn"
              data-testid="home-theme-toggle"
              aria-label={resolvedTheme === 'dark' ? t('lightMode') : t('darkMode')}
              title={resolvedTheme === 'dark' ? t('lightMode') : t('darkMode')}
              onClick={() => void updatePreferencesImmediate({ theme_mode: resolvedTheme === 'dark' ? 'light' : 'dark' })}
            >
              {resolvedTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </GlassButton>
            <GlassButton type="button" size="sm" variant="primary" className="pub-desktop-cta" onClick={onNavigateRegister}>
              {t('getStarted')} <ArrowUpRight size={14} />
            </GlassButton>
            <GlassButton
              type="button"
              size="sm"
              variant="glass"
              className="pub-mobile-menu-btn"
              aria-label="Menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
            </GlassButton>
          </div>
        </GlassPanel>

        {mobileMenuOpen && (
          <GlassPanel style={{ marginTop: 8, padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <GlassButton
              variant="glass"
              size="sm"
              onClick={() => {
                setMobileMenuOpen(false);
                document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' });
              }}
            >
              {t('features')}
            </GlassButton>
            <GlassButton variant="glass" size="sm" onClick={onNavigateLogin}>
              {t('login')}
            </GlassButton>
            <GlassButton variant="primary" size="sm" onClick={onNavigateRegister}>
              {t('getStarted')} <ArrowUpRight size={14} />
            </GlassButton>
          </GlassPanel>
        )}
      </header>

      <main style={{ width: 'min(1160px, 100%)', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 28, flex: 1 }}>
        {/* Hero Container */}
        <GlassPanel
          prism
          style={{
            padding: '38px 32px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
            alignItems: 'center',
            gap: 32,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              VyapaarVoice AI
            </span>

            <h1 style={{ fontSize: 'clamp(2rem, 3.8vw, 3rem)', fontWeight: 800, lineHeight: 1.08 }}>
              <span>{t('shopkeeper')} &amp; {t('receiver')}</span>
              <br />
              <span className="hero-gradient-text">{t('heroHeadline')}</span>
            </h1>

            <p style={{ fontSize: 15, color: 'var(--text-slate)', lineHeight: 1.6, maxWidth: 480 }}>
              {t('heroSubheading')}
            </p>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <GlassButton variant="primary" onClick={onNavigateRegister}>
                {t('getStarted')} <ArrowUpRight size={15} />
              </GlassButton>
              <GlassButton variant="glass" onClick={onNavigateLogin}>
                {t('login')}
              </GlassButton>
            </div>

            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', paddingTop: 10, fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted)' }}>
              <span>15 {t('languageSetting')}</span>
              <span>·</span>
              <span>{t('voice')}</span>
              <span>·</span>
              <span>{t('payments')}</span>
              <span>·</span>
              <span>{t('whatsappIntegration')}</span>
            </div>
          </div>

          {/* Right Column Framed Visual Showcase (Matching Uploaded Reference) */}
          <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <GlassPanel
              className="lg-subpanel"
              style={{
                padding: 24,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 14,
              }}
            >
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
                {DEMO_STATES.map((st, idx) => (
                  <button
                    key={st.state}
                    type="button"
                    onClick={() => setStepIdx(idx)}
                    className={`lg-segmented-btn ${stepIdx === idx ? 'active' : ''}`}
                    style={{ padding: '5px 12px', fontSize: 12 }}
                  >
                    {t(st.key)}
                  </button>
                ))}
              </div>

              <VoiceOrb
                state={current.state}
                label={t(current.key)}
                audioLevel={current.state === 'listening' ? 0.65 : current.state === 'speaking' ? 0.8 : 0.14}
                size="md"
                onClick={triggerOrbPreview}
              />

              <div className="lg-subpanel" style={{ width: '100%', padding: '10px 14px', textAlign: 'center', fontSize: 13.5, fontWeight: 600 }}>
                {current.sample}
              </div>
            </GlassPanel>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
              <GlassPanel className="lg-subpanel" style={{ padding: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{t('inventory')}</div>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>212+ {t('products')}</div>
                </div>
                <Package size={18} color="var(--primary-blue)" />
              </GlassPanel>
              <GlassPanel className="lg-subpanel" style={{ padding: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{t('forecasting')}</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--metric-emerald)' }}>7 / 14 / 30d</div>
                </div>
                <TrendingUp size={18} color="var(--metric-emerald)" />
              </GlassPanel>
            </div>
          </div>
        </GlassPanel>

        {/* 4-Card Feature Grid (Clean Icon Tiles + Arrow matching Photo) */}
        <section id="features" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="lg-section-title">{t('features')}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            {FEATURE_CARDS.map((f) => {
              const Icon = f.icon;
              return (
                <GlassPanel key={f.key} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 12,
                      background: f.bg,
                      color: f.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon size={18} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 700, fontSize: 15 }}>{t(f.key)}</span>
                    <ArrowUpRight size={15} color="var(--text-muted)" />
                  </div>
                </GlassPanel>
              );
            })}
          </div>
        </section>

        {/* 5-Step Workflow Row (Matching Numbered Process Cards in Photo) */}
        <section id="workflow" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="lg-section-title">{t('orders')} &amp; {t('sales')}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
            {WORKFLOW_STEPS.map((st) => (
              <GlassPanel key={st.num} style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary-blue)' }}>{st.num}</span>
                <span style={{ fontWeight: 700, fontSize: 14 }}>{t(st.key)}</span>
              </GlassPanel>
            ))}
          </div>
        </section>
      </main>

      <footer style={{ width: 'min(1160px, 100%)', margin: '0 auto', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, fontSize: 12.5, color: 'var(--text-muted)', paddingTop: 14, borderTop: '1px solid var(--glass-border-outer)' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <ShoppingBag size={14} /> VyapaarVoice AI
        </span>
        <span>Team VoxNova</span>
      </footer>
    </div>
  );
};
