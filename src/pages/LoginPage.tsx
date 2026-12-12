import React, { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Store,
  Truck,
} from 'lucide-react';
import { api, setAuthToken } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { AuthUser, UserRole } from '../types';

interface LoginPageProps {
  onLoginSuccess: (user: AuthUser) => void;
  onNavigateHome: () => void;
  onNavigateRegister: () => void;
  initialRole?: UserRole;
}

const DEMO_EMAIL_ROLE: Record<string, UserRole> = {
  'shopkeeper@demo.com': 'shopkeeper',
  'contractor@demo.com': 'supplier',
  'receiver@demo.com': 'receiver',
  'lakshmi.mill@demo.com': 'receiver',
  'balaji.godown@demo.com': 'receiver',
};

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  onNavigateHome,
  onNavigateRegister,
  initialRole = 'shopkeeper',
}) => {
  const { t } = useLanguage();
  const [role, setRole] = useState<UserRole>(initialRole);
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState(
    initialRole === 'receiver'
      ? 'receiver@demo.com'
      : initialRole === 'supplier'
        ? 'contractor@demo.com'
        : 'shopkeeper@demo.com'
  );
  const [password, setPassword] = useState('Demo@123');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectRole = (nextRole: UserRole) => {
    setRole(nextRole);
    setError(null);
    setNotice(null);
    setEmail(
      nextRole === 'shopkeeper'
        ? 'shopkeeper@demo.com'
        : nextRole === 'supplier'
          ? 'contractor@demo.com'
          : 'receiver@demo.com'
    );
    setPassword('Demo@123');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const normalizedIdentifier = email.trim();
      if (mode === 'forgot') {
        const res = await api.auth.forgotPassword({ identifier: normalizedIdentifier, new_password: newPassword });
        setNotice(res.message);
        setMode('login');
        setPassword(newPassword);
        setNewPassword('');
        return;
      }
      const matchedDemoRole = DEMO_EMAIL_ROLE[normalizedIdentifier.toLowerCase()];
      const effectiveRole = matchedDemoRole ?? role;
      if (matchedDemoRole && matchedDemoRole !== role) {
        setRole(matchedDemoRole);
      }
      const res = await api.auth.login({
        identifier: normalizedIdentifier,
        password: password.trim(),
        role: effectiveRole,
        remember_me: rememberMe,
      });
      setAuthToken(res.token, rememberMe);
      onLoginSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (demoRole: UserRole) => {
    const demoEmail =
      demoRole === 'shopkeeper'
        ? 'shopkeeper@demo.com'
        : demoRole === 'supplier'
          ? 'contractor@demo.com'
          : 'receiver@demo.com';
    setRole(demoRole);
    setEmail(demoEmail);
    setPassword('Demo@123');
    setError(null);
    setLoading(true);
    try {
      const res = await api.auth.login({ identifier: demoEmail, password: 'Demo@123', role: demoRole, remember_me: true });
      setAuthToken(res.token, true);
      onLoginSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' }}>
      <GlassPanel
        prism
        style={{
          width: 'min(440px, 100%)',
          padding: '28px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="lg-brand-orb" style={{ width: 34, height: 34 }} aria-hidden="true">
              <Activity size={17} />
            </div>
            <span style={{ fontWeight: 700, fontSize: 16 }}>VyapaarVoice AI</span>
          </div>

          <GlassButton type="button" size="sm" variant="glass" onClick={onNavigateHome}>
            <ArrowLeft size={14} /> {t('home')}
          </GlassButton>
        </div>

        <h1 className="lg-page-title">{mode === 'forgot' ? t('passwordSecurity') : t('login')}</h1>

        {mode === 'login' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
            <GlassButton
              type="button"
              size="sm"
              variant={role === 'shopkeeper' ? 'primary' : 'glass'}
              onClick={() => selectRole('shopkeeper')}
            >
              <Store size={13} /> {t('shopkeeper')}
            </GlassButton>
            <GlassButton
              type="button"
              size="sm"
              variant={role === 'supplier' ? 'primary' : 'glass'}
              onClick={() => selectRole('supplier')}
            >
              <Truck size={13} /> {t('supplierShort')}
            </GlassButton>
          </div>
        )}

        {error && <GlassBadge tone="rose">{error}</GlassBadge>}
        {notice && <GlassBadge tone="emerald">{notice}</GlassBadge>}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>
              {t('emailOrPhone')} *
            </label>
            <input
              type="text"
              className="lg-input"
              required
              placeholder="email@example.com or 98480xxxxx"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>
              {t('password')} *
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                className="lg-input"
                required
                minLength={6}
                placeholder="••••••"
                value={mode === 'forgot' ? newPassword : password}
                onChange={(e) => (mode === 'forgot' ? setNewPassword(e.target.value) : setPassword(e.target.value))}
                style={{ paddingRight: 42 }}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                style={{
                  position: 'absolute',
                  right: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  color: 'var(--text-muted)',
                  display: 'inline-flex',
                }}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {mode === 'login' && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                {t('rememberMe')}
              </label>
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setError(null);
                  setNotice(null);
                }}
                style={{ border: 'none', background: 'transparent', color: 'var(--primary-blue)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
              >
                {t('forgotPassword')}
              </button>
            </div>
          )}

          <GlassButton type="submit" variant="primary" disabled={loading}>
            {loading ? '...' : mode === 'forgot' ? t('save') : t('login')}
            <ArrowRight size={15} />
          </GlassButton>

          {mode === 'forgot' && (
            <GlassButton type="button" size="sm" variant="glass" onClick={() => setMode('login')}>
              {t('back')}
            </GlassButton>
          )}
        </form>

        {mode === 'login' && (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingTop: 4,
                  borderTop: '1px solid var(--glass-border, rgba(148,163,184,0.2))',
                }}
              >
                <span style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                  {t('demoLogins')}
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Password: <code style={{ fontWeight: 700 }}>Demo@123</code>
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                <GlassButton
                  type="button"
                  size="sm"
                  variant="glass"
                  data-demo-role="shopkeeper"
                  disabled={loading}
                  onClick={() => void handleDemoLogin('shopkeeper')}
                >
                  {t('shopkeeper')}
                </GlassButton>
                <GlassButton
                  type="button"
                  size="sm"
                  variant="glass"
                  data-demo-role="supplier"
                  disabled={loading}
                  onClick={() => void handleDemoLogin('supplier')}
                >
                  {t('supplierShort')}
                </GlassButton>
              </div>
            </div>

            <div style={{ textAlign: 'center', fontSize: 13.5, color: 'var(--text-muted)' }}>
              <button
                type="button"
                onClick={onNavigateRegister}
                style={{ border: 'none', background: 'transparent', color: 'var(--primary-blue)', fontWeight: 700, cursor: 'pointer', fontSize: 13.5 }}
              >
                {t('register')}
              </button>
            </div>
          </>
        )}
      </GlassPanel>
    </div>
  );
};
