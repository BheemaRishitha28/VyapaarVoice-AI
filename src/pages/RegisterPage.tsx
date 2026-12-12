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
import type { AuthUser, SupportedLanguage, UserRole } from '../types';

interface RegisterPageProps {
  onCompleteOnboarding: (user: AuthUser) => void;
  onNavigateHome: () => void;
  onNavigateLogin: () => void;
}

export const RegisterPage: React.FC<RegisterPageProps> = ({
  onCompleteOnboarding,
  onNavigateHome,
  onNavigateLogin,
}) => {
  const { lang, t, languages, setLanguage } = useLanguage();
  const [step, setStep] = useState<'account' | 'shop'>('account');
  const [role, setRole] = useState<UserRole>('shopkeeper');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Dedicated Step 2 Shop / Business Onboarding State
  const [createdUser, setCreatedUser] = useState<AuthUser | null>(null);
  const [shopName, setShopName] = useState('');
  const [shopType, setShopType] = useState('Kirana & General Store');
  const [shopAddress, setShopAddress] = useState('');
  const [city, setCity] = useState('Vijayawada');
  const [district, setDistrict] = useState('NTR District');
  const [stateName, setStateName] = useState('Andhra Pradesh');
  const [pinCode, setPinCode] = useState('520001');
  const [gstin, setGstin] = useState('');
  const [fssaiLicence, setFssaiLicence] = useState('');
  const [businessHours, setBusinessHours] = useState('7:00 AM - 9:30 PM');
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage['code']>(lang as SupportedLanguage['code']);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.auth.signup({
        email: email.trim(),
        password,
        role,
        display_name: displayName.trim() || email.split('@')[0],
        org_name:
          role === 'shopkeeper'
            ? shopName.trim() || `${displayName.trim() || 'Sri'} Kirana`
            : shopName.trim() || `${displayName.trim() || 'Sri'} Wholesale Traders`,
        phone: phone.trim() || undefined,
        preferred_language: lang,
        remember_me: true,
      });
      setAuthToken(res.token, true);
      if (role === 'shopkeeper') {
        try { localStorage.setItem('vv_just_signed_up', '1'); } catch { /* ignore */ }
      }
      setCreatedUser(res.user);
      setStep('shop');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handleFinishOnboarding = async (skip = false) => {
    if (!createdUser) return;
    if (!skip && (shopName.trim() || shopAddress.trim() || city.trim() || selectedLang !== lang)) {
      setLoading(true);
      try {
        await api.updateSettings({
          ...(shopName.trim() ? { shop_name: shopName.trim() } : {}),
          ...(shopAddress.trim() ? { shop_location: `${shopAddress.trim()}${city ? `, ${city}` : ''}` } : {}),
          ui_language: selectedLang,
          default_language: selectedLang,
          spoken_language: selectedLang,
        });
        if (role === 'shopkeeper' && shopName.trim()) {
          await api.createBranch({
            branch_name: shopName.trim(),
            shop_type: shopType,
            address_line: shopAddress.trim(),
            city,
            district,
            state: stateName,
            pin_code: pinCode,
            phone,
            gstin,
            fssai_licence: fssaiLicence,
            business_hours: businessHours,
          }).catch(() => undefined);
        }
        await setLanguage(selectedLang as Parameters<typeof setLanguage>[0]);
      } catch {
        // user can always edit in Settings -> Shop Information
      } finally {
        setLoading(false);
      }
    }
    onCompleteOnboarding({
      ...createdUser,
      org_name: shopName.trim() || createdUser.org_name,
    });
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

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <h1 className="lg-page-title">
            {step === 'account'
              ? role === 'shopkeeper'
                ? 'Shop Registration'
                : t('register')
              : role === 'shopkeeper'
                ? t('shopSetup')
                : t('godownSetup')}
          </h1>
          <GlassBadge tone="blue">{step === 'account' ? 'Step 1 / 2' : 'Step 2 / 2'}</GlassBadge>
        </div>

        {error && <GlassBadge tone="rose">{error}</GlassBadge>}

        {step === 'account' ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              <GlassButton type="button" size="sm" variant={role === 'shopkeeper' ? 'primary' : 'glass'} onClick={() => setRole('shopkeeper')}>
                <Store size={13} /> {t('shopkeeper')}
              </GlassButton>
              <GlassButton type="button" size="sm" variant={role === 'supplier' ? 'primary' : 'glass'} onClick={() => setRole('supplier')}>
                <Truck size={13} /> Supplier
              </GlassButton>
            </div>

            <form onSubmit={handleRegister} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('fullName')} *</label>
                <input className="lg-input" required placeholder={t('fullName')} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
              </div>

              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                  {role === 'shopkeeper' ? 'Shop Name *' : 'Business / Godown Name *'}
                </label>
                <input
                  className="lg-input"
                  required
                  placeholder={role === 'shopkeeper' ? 'e.g. Sri Lakshmi Kirana' : 'e.g. Sri Traders Godown'}
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                />
              </div>

              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('emailLabel')} *</label>
                <input type="email" className="lg-input" required placeholder="email@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>

              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('phoneNumber')}</label>
                <input className="lg-input" placeholder={t('phoneNumber')} value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>

              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('password')} *</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    className="lg-input"
                    required
                    minLength={6}
                    placeholder={t('minPasswordHint')}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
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

              <GlassButton type="submit" variant="primary" disabled={loading}>
                {loading ? '...' : t('register')} <ArrowRight size={15} />
              </GlassButton>
            </form>

            <div style={{ textAlign: 'center', fontSize: 13.5, color: 'var(--text-muted)' }}>
              <button
                type="button"
                onClick={onNavigateLogin}
                style={{ border: 'none', background: 'transparent', color: 'var(--primary-blue)', fontWeight: 700, cursor: 'pointer', fontSize: 13.5 }}
              >
                {t('login')}
              </button>
            </div>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleFinishOnboarding(false);
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div>
              <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                {role === 'shopkeeper' ? t('shopInfo') : t('godownSetup')}
              </label>
              <input
                className="lg-input"
                placeholder={role === 'shopkeeper' ? 'Sri Lakshmi Kirana' : 'Sri Traders Godown'}
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
              />
            </div>

            <div>
              <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('address')}</label>
              <input
                className="lg-input"
                placeholder={t('address')}
                value={shopAddress}
                onChange={(e) => setShopAddress(e.target.value)}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
              <input className="lg-input" placeholder="City / Town" value={city} onChange={(e) => setCity(e.target.value)} />
              <input className="lg-input" placeholder="PIN Code" value={pinCode} onChange={(e) => setPinCode(e.target.value)} />
              <input className="lg-input" placeholder="District" value={district} onChange={(e) => setDistrict(e.target.value)} />
              <input className="lg-input" placeholder="State" value={stateName} onChange={(e) => setStateName(e.target.value)} />
              <input className="lg-input" placeholder="GSTIN (Optional)" value={gstin} onChange={(e) => setGstin(e.target.value)} />
              <input className="lg-input" placeholder="FSSAI (Optional)" value={fssaiLicence} onChange={(e) => setFssaiLicence(e.target.value)} />
            </div>

            {role === 'shopkeeper' ? (
              <input className="lg-input" placeholder="Shop Type (e.g. Kirana & General Store)" value={shopType} onChange={(e) => setShopType(e.target.value)} />
            ) : (
              <input className="lg-input" placeholder="Business Type (Contractor / Wholesaler / Distributor)" value={shopType} onChange={(e) => setShopType(e.target.value)} />
            )}

            <input className="lg-input" placeholder="Operating Hours" value={businessHours} onChange={(e) => setBusinessHours(e.target.value)} />

            <div>
              <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('languageSetting')}</label>
              <select className="lg-select" value={selectedLang} onChange={(e) => setSelectedLang(e.target.value as SupportedLanguage['code'])}>
                {languages.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeName} — {l.name}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <GlassButton type="button" variant="glass" style={{ flex: 1 }} onClick={() => void handleFinishOnboarding(true)}>
                {t('skip')}
              </GlassButton>
              <GlassButton type="submit" variant="primary" style={{ flex: 2 }} disabled={loading}>
                {t('continueBtn')} <ArrowRight size={15} />
              </GlassButton>
            </div>
          </form>
        )}
      </GlassPanel>
    </div>
  );
};
