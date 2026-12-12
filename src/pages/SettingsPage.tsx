import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  CreditCard,
  Download,
  Globe,
  HelpCircle,
  Info,
  KeyRound,
  Lock,
  LogOut,
  MessageCircle,
  Mic,
  Monitor,
  Moon,
  Package,
  Palette,
  RotateCcw,
  Save,
  Shield,
  ShoppingBag,
  Sliders,
  Store,
  Sun,
  Trash2,
  Truck,
  User,
  Volume2,
} from 'lucide-react';
import { api } from '../api/client';
import { listAudioDevices, LiveAudioEngine } from '../audio/liveAudio';
import {
  ErrorStateCard,
  GlassBadge,
  GlassButton,
  GlassPanel,
  SettingRow,
  SkeletonBlock,
  StatusDot,
  ToggleSwitch,
} from '../components/GlassUI';
import { WhatsAppSection } from '../components/WhatsAppSection';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import type { AppPreferences, SettingsPayload } from '../types';

type SettingsSectionId =
  | 'personal'
  | 'shop'
  | 'password'
  | 'security'
  | 'language'
  | 'appearance'
  | 'notifications'
  | 'voice'
  | 'whatsapp'
  | 'payments_cfg'
  | 'biz_inventory'
  | 'biz_threshold'
  | 'biz_supplier'
  | 'biz_sales'
  | 'help'
  | 'faq'
  | 'support'
  | 'about'
  | 'privacy';

interface SettingsPageProps {
  onSettingsUpdated: () => void;
  onReopenLanguageOnboarding?: () => void;
  onLogout?: () => void;
  authEmail?: string;
  authRole?: string;
  ownerDisplayName?: string;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  onSettingsUpdated,
  onLogout,
  authEmail,
  authRole,
  ownerDisplayName,
}) => {
  const { preferences: livePreferences, updatePreferencesImmediate } = useTheme();
  const { lang: uiLang, languages: allLanguages, t, setLanguage } = useLanguage();
  const [payload, setPayload] = useState<SettingsPayload | null>(null);
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('personal');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteConfirmPhrase, setDeleteConfirmPhrase] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Change password state
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  // Devices
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);
  const [speakers, setSpeakers] = useState<MediaDeviceInfo[]>([]);
  const [sinkSupported, setSinkSupported] = useState(false);
  const previewPlayerRef = useRef<LiveAudioEngine | null>(null);

  const loadSettings = async () => {
    try {
      const res = await api.getSettings();
      setPayload(res);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings');
    }
  };

  useEffect(() => {
    void loadSettings();
    void listAudioDevices().then((d) => {
      setMicrophones(d.microphones);
      setSpeakers(d.speakers);
      setSinkSupported(d.sinkSelectionSupported);
    });
    return () => {
      if (previewPlayerRef.current) void previewPlayerRef.current.stop();
    };
  }, []);

  useEffect(() => {
    if (!livePreferences) return;
    setPayload((prev) =>
      prev
        ? {
            ...prev,
            settings: {
              ...prev.settings,
              theme_mode: livePreferences.theme_mode,
              accent_colour: livePreferences.accent_colour,
              text_size: livePreferences.text_size,
              animations_enabled: livePreferences.animations_enabled,
              voice_name: livePreferences.voice_name,
              default_language: livePreferences.default_language,
              ui_language: livePreferences.ui_language,
              input_language: livePreferences.input_language,
              spoken_language: livePreferences.spoken_language,
            },
          }
        : prev
    );
  }, [
    livePreferences?.theme_mode,
    livePreferences?.accent_colour,
    livePreferences?.text_size,
    livePreferences?.animations_enabled,
    livePreferences?.voice_name,
    livePreferences?.default_language,
    livePreferences?.ui_language,
    livePreferences?.input_language,
    livePreferences?.spoken_language,
  ]);

  const updateField = <K extends keyof AppPreferences>(key: K, value: AppPreferences[K]) => {
    setPayload((prev) =>
      prev ? { ...prev, settings: { ...prev.settings, [key]: value } } : prev
    );
  };

  const applyImmediatePatch = (patch: Partial<AppPreferences>, message?: string) => {
    setPayload((prev) =>
      prev ? { ...prev, settings: { ...prev.settings, ...patch } } : prev
    );
    void updatePreferencesImmediate(patch).then(() => {
      if (message) setSaveMessage(message);
    });
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!payload) return;
    setSaving(true);
    setSaveMessage(null);
    setError(null);
    try {
      await api.updateSettings(payload.settings);
      await loadSettings();
      onSettingsUpdated();
      setSaveMessage('Settings saved cleanly.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaveMessage(null);
    setPwBusy(true);
    try {
      const res = await api.auth.changePassword({ current_password: curPw, new_password: newPw });
      setSaveMessage(res.message);
      setCurPw('');
      setNewPw('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change password');
    } finally {
      setPwBusy(false);
    }
  };

  const handlePreviewVoice = async (voiceName: string) => {
    setPreviewingVoice(voiceName);
    setError(null);
    try {
      if (!previewPlayerRef.current) previewPlayerRef.current = new LiveAudioEngine();
      if (payload?.settings.preferred_speaker_id) {
        void previewPlayerRef.current.setSinkId(payload.settings.preferred_speaker_id);
      }
      previewPlayerRef.current.warmUp();
      const targetSpokenLang = payload?.settings.spoken_language || payload?.settings.default_language || 'te-IN';
      const res = await api.previewVoice(voiceName, undefined, targetSpokenLang);
      if (res.audioBase64) {
        previewPlayerRef.current.clearPlayback();
        previewPlayerRef.current.playPcm24k(res.audioBase64);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice preview temporarily unavailable.');
    } finally {
      setPreviewingVoice(null);
    }
  };

  const handleExport = async () => {
    const data = await api.exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vyapaarvoice-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearHistory = async () => {
    await api.clearPrivacyData('history');
    setSaveMessage('Conversation history cleared.');
    onSettingsUpdated();
  };

  const handleClearBusinessData = async () => {
    setError(null);
    try {
      await api.clearPrivacyData('business_data', deleteConfirmPhrase);
      setShowDeleteConfirm(false);
      setDeleteConfirmPhrase('');
      setSaveMessage('Orders, activity logs, and history cleared.');
      onSettingsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear business data');
    }
  };

  const openSection = (sec: SettingsSectionId) => {
    setActiveSection(sec);
    setMobileDetailOpen(true);
    setError(null);
    setSaveMessage(null);
  };

  if (!payload && !error) {
    return (
      <GlassPanel style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <SkeletonBlock width={180} height={28} />
        <SkeletonBlock height={58} />
        <SkeletonBlock height={58} />
        <SkeletonBlock height={58} />
      </GlassPanel>
    );
  }

  if (error && !payload) {
    return <ErrorStateCard message={error} onRetry={() => void loadSettings()} />;
  }

  const s = payload!.settings;

  const SECTION_TITLE: Record<SettingsSectionId, string> = {
    personal: t('personalInfo'),
    shop: authRole !== 'shopkeeper' ? t('godownInfo') : t('shopInfo'),
    password: t('passwordSecurity'),
    security: 'Security & Data Export',
    language: t('languageSetting'),
    appearance: t('appearanceSetting'),
    notifications: t('notificationsSetting'),
    voice: t('voicePrefsSetting'),
    whatsapp: t('whatsappIntegration'),
    payments_cfg: t('paymentSettings'),
    biz_inventory: t('inventoryPrefs'),
    biz_threshold: t('lowStockThreshold'),
    biz_supplier: t('supplierPrefs'),
    biz_sales: t('salesPrefs'),
    help: t('helpFaq'),
    faq: t('helpFaq'),
    support: t('contactSupport'),
    about: t('aboutApp'),
    privacy: t('privacyPolicy'),
  };

  const renderDetailContent = () => {
    if (activeSection === 'personal') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Owner / User Name</label>
            <input className="lg-input" value={s.owner_name} onChange={(e) => updateField('owner_name', e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Account Email</label>
            <input type="email" className="lg-input" value={authEmail || s.account_email} onChange={(e) => updateField('account_email', e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Mobile Number</label>
            <input className="lg-input" value={s.owner_phone} onChange={(e) => updateField('owner_phone', e.target.value)} />
          </div>
          <GlassButton type="button" variant="primary" disabled={saving} onClick={() => void handleSave()}>
            <Save size={15} /> {saving ? 'Saving...' : 'Save Personal Info'}
          </GlassButton>
        </div>
      );
    }

    if (activeSection === 'shop') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Shop Name</label>
            <input className="lg-input" value={s.shop_name} onChange={(e) => updateField('shop_name', e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Shop Location</label>
            <input className="lg-input" value={s.shop_location} onChange={(e) => updateField('shop_location', e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Store Category</label>
            <input className="lg-input" value={s.business_category} onChange={(e) => updateField('business_category', e.target.value)} />
          </div>
          <GlassButton type="button" variant="primary" disabled={saving} onClick={() => void handleSave()}>
            <Save size={15} /> {saving ? 'Saving...' : 'Save Shop Information'}
          </GlassButton>
        </div>
      );
    }

    if (activeSection === 'password') {
      return (
        <form onSubmit={handlePasswordChange} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Current Password</label>
            <input type="password" required className="lg-input" value={curPw} onChange={(e) => setCurPw(e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>New Password (min 6 characters)</label>
            <input type="password" required minLength={6} className="lg-input" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
          </div>
          <GlassButton type="submit" variant="primary" disabled={pwBusy}>
            <KeyRound size={15} /> {pwBusy ? 'Updating...' : 'Update Password'}
          </GlassButton>
        </form>
      );
    }

    if (activeSection === 'security') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="lg-subpanel" style={{ padding: 14 }}>
            <div style={{ fontWeight: 700, fontSize: 13.5 }}>Session &amp; Role Isolation</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
              Signed in as <strong>{authEmail || s.account_email}</strong> ({authRole || 'shopkeeper'}). Passwords use bcrypt hashing and all endpoints enforce strict role permissions.
            </div>
          </div>

          <SettingRow
            icon={Shield}
            label="Save Voice Conversation History"
            subtitle="Retain transcript history in local SQLite database"
            rightElement={
              <ToggleSwitch
                label="Save Voice Conversation History"
                checked={s.save_conversation_history !== 'false'}
                onChange={(val) => applyImmediatePatch({ save_conversation_history: val ? 'true' : 'false' }, 'Privacy preference updated.')}
              />
            }
          />

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <GlassButton type="button" size="sm" variant="secondary" onClick={() => void handleExport()}>
              <Download size={14} /> Export JSON Backup
            </GlassButton>
            <GlassButton type="button" size="sm" variant="glass" onClick={() => void handleClearHistory()}>
              Clear Voice History
            </GlassButton>
            <GlassButton type="button" size="sm" variant="danger" onClick={() => setShowDeleteConfirm((v) => !v)}>
              <Trash2 size={14} /> Clear Business Data
            </GlassButton>
          </div>

          {showDeleteConfirm && (
            <div className="lg-subpanel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 600 }}>Type <code>DELETE MY DATA</code> to clear orders &amp; logs:</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input className="lg-input" placeholder="DELETE MY DATA" value={deleteConfirmPhrase} onChange={(e) => setDeleteConfirmPhrase(e.target.value)} />
                <GlassButton type="button" size="sm" variant="danger" onClick={() => void handleClearBusinessData()}>
                  Confirm
                </GlassButton>
              </div>
            </div>
          )}
        </div>
      );
    }

    if (activeSection === 'language') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted)' }}>
            {t('languageSetting')} ({allLanguages.length})
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 8 }}>
            {allLanguages.map((langItem) => {
              const selected = (uiLang || s.ui_language || 'en-IN') === langItem.code;
              return (
                <button
                  key={langItem.code}
                  type="button"
                  data-lang-option={langItem.code}
                  onClick={() => {
                    setPayload((prev) =>
                      prev
                        ? {
                            ...prev,
                            settings: {
                              ...prev.settings,
                              ui_language: langItem.code,
                              spoken_language: langItem.code,
                              default_language: langItem.code,
                            },
                          }
                        : prev
                    );
                    void setLanguage(langItem.code).then(() => {
                      setSaveMessage(`${t('languageSetting')}: ${langItem.nativeName} — ${langItem.name}`);
                      onSettingsUpdated();
                    });
                  }}
                  className="lg-setting-row"
                  style={{
                    borderColor: selected ? 'var(--primary-blue)' : undefined,
                    background: selected ? 'var(--surface-info)' : undefined,
                  }}
                >
                  <div style={{ textAlign: 'left' }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{langItem.nativeName}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{langItem.name}</div>
                  </div>
                  {selected && <CheckCircle2 size={18} color="var(--primary-blue)" />}
                </button>
              );
            })}
          </div>

          <SettingRow
            icon={Globe}
            label="Auto-Detect Spoken Language"
            rightElement={
              <ToggleSwitch
                label="Auto-Detect Spoken Language"
                checked={s.auto_language_detect !== 'false'}
                onChange={(val) => applyImmediatePatch({ auto_language_detect: val ? 'true' : 'false' }, 'Language detection updated.')}
              />
            }
          />
        </div>
      );
    }

    if (activeSection === 'appearance') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted)' }}>{t('appearanceSetting')}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              { id: 'light' as const, icon: Sun, title: t('lightMode'), sub: 'Warm off-white & soft green canvas' },
              { id: 'dark' as const, icon: Moon, title: t('darkMode'), sub: 'Deep forest charcoal Liquid Glass' },
              { id: 'system' as const, icon: Monitor, title: t('systemDefault'), sub: 'OS default' },
            ].map((mode) => {
              const Icon = mode.icon;
              const active = s.theme_mode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => applyImmediatePatch({ theme_mode: mode.id }, `Theme changed to ${mode.title}.`)}
                  className="lg-setting-row"
                  style={{
                    borderColor: active ? 'var(--primary-blue)' : undefined,
                    background: active ? 'var(--surface-info)' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Icon size={18} color="var(--primary-blue)" />
                    <div style={{ textAlign: 'left' }}>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>{mode.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{mode.sub}</div>
                    </div>
                  </div>
                  {active && <CheckCircle2 size={18} color="var(--primary-blue)" />}
                </button>
              );
            })}
          </div>

          <div>
            <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>Text Size</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(['compact', 'normal', 'large'] as const).map((sz) => (
                <GlassButton
                  key={sz}
                  type="button"
                  size="sm"
                  variant={s.text_size === sz ? 'primary' : 'glass'}
                  onClick={() => applyImmediatePatch({ text_size: sz }, `Text size updated to ${sz}.`)}
                >
                  {sz.charAt(0).toUpperCase() + sz.slice(1)}
                </GlassButton>
              ))}
            </div>
          </div>

          <GlassButton
            type="button"
            size="sm"
            variant="glass"
            onClick={() => applyImmediatePatch({ theme_mode: 'light', accent_colour: 'blue', text_size: 'normal' }, 'Restored appearance defaults.')}
          >
            <RotateCcw size={13} /> Restore Defaults
          </GlassButton>
        </div>
      );
    }

    if (activeSection === 'notifications') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {(
            [
              ['low_stock_alerts_enabled', 'Low Stock Alerts', 'Notify immediately when items drop below minimum stock'],
              ['demand_forecast_alerts_enabled', 'Demand Forecast Alerts', 'Alert when predicted demand exceeds remaining stock'],
              ['purchase_updates_enabled', 'Order Updates', 'Real-time updates when godowns accept, dispatch or deliver'],
              ['daily_summary_enabled', 'Daily Business Summary', 'Daily summary of store sales, low stock & pending dues'],
              ['out_of_stock_alerts_enabled', 'Out-of-Stock Alerts', 'High-priority notice when an item reaches 0 quantity'],
            ] as const
          ).map(([key, title, sub]) => (
            <SettingRow
              key={key}
              icon={Bell}
              label={title}
              subtitle={sub}
              rightElement={
                <ToggleSwitch
                  label={title}
                  checked={s[key] !== 'false'}
                  onChange={(val) => applyImmediatePatch({ [key]: val ? 'true' : 'false' }, `${title} ${val ? 'enabled' : 'disabled'}.`)}
                />
              }
            />
          ))}
        </div>
      );
    }

    if (activeSection === 'voice') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <SettingRow
            icon={Volume2}
            label="Voice Output"
            subtitle="Speak AI responses aloud via Gemini Live / audio player"
            rightElement={
              <ToggleSwitch
                label="Voice Output"
                checked={s.voice_output_enabled !== 'false'}
                onChange={(val) => applyImmediatePatch({ voice_output_enabled: val ? 'true' : 'false' }, 'Voice output setting saved.')}
              />
            }
          />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Preferred Spoken Language</label>
              <select
                className="lg-select"
                value={s.spoken_language || s.default_language || 'te-IN'}
                onChange={(e) => applyImmediatePatch({ spoken_language: e.target.value, default_language: e.target.value }, 'Spoken language saved.')}
              >
                {payload!.languages.map((l) => (
                  <option key={l.code} value={l.code}>{l.name} ({l.nativeName})</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Speech Speed</label>
              <select
                className="lg-select"
                value={s.speaking_speed}
                onChange={(e) => applyImmediatePatch({ speaking_speed: e.target.value }, 'Speech speed saved.')}
              >
                <option value="Slow">Slower</option>
                <option value="Normal">Normal</option>
                <option value="Fast">Faster</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Microphone Device</label>
              <select
                className="lg-select"
                value={s.preferred_mic_id || ''}
                onChange={(e) => applyImmediatePatch({ preferred_mic_id: e.target.value }, 'Microphone preference saved.')}
              >
                <option value="">System Default Mic</option>
                {microphones.map((m, idx) => (
                  <option key={m.deviceId || idx} value={m.deviceId}>{m.label || `Mic ${idx + 1}`}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Speaker Output</label>
              <select
                className="lg-select"
                disabled={!sinkSupported && speakers.length === 0}
                value={s.preferred_speaker_id || ''}
                onChange={(e) => applyImmediatePatch({ preferred_speaker_id: e.target.value }, 'Speaker preference saved.')}
              >
                <option value="">System Default Speaker</option>
                {speakers.map((sp, idx) => (
                  <option key={sp.deviceId || idx} value={sp.deviceId}>{sp.label || `Speaker ${idx + 1}`}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>Assistant Voice &amp; Audio Preview</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 8 }}>
              {payload!.voices.map((v) => {
                const selected = s.voice_name === v.name;
                return (
                  <div
                    key={v.name}
                    className="lg-subpanel"
                    style={{
                      padding: '10px 12px',
                      borderColor: selected ? 'var(--primary-blue)' : undefined,
                      background: selected ? 'var(--surface-info)' : undefined,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <button
                        type="button"
                        onClick={() => applyImmediatePatch({ voice_name: v.name }, `Voice switched to ${v.name}.`)}
                        style={{ border: 'none', background: 'transparent', fontWeight: 700, cursor: 'pointer', padding: 0, color: selected ? 'var(--primary-blue)' : 'var(--text-navy)' }}
                      >
                        {v.name}
                      </button>
                      <button
                        type="button"
                        disabled={previewingVoice === v.name || payload!.assistantService.status !== 'available'}
                        onClick={() => void handlePreviewVoice(v.name)}
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--primary-blue)', fontSize: 11.5, fontWeight: 600 }}
                      >
                        {previewingVoice === v.name ? '...' : 'Hear'}
                      </button>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{v.tone}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    if (activeSection === 'whatsapp') {
      return <WhatsAppSection />;
    }

    if (activeSection === 'payments_cfg') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
              {t('upiId')} ({authRole === 'supplier' ? t('contractor') : authRole === 'receiver' ? t('receiver') : t('shopkeeper')})
            </label>
            <input
              className="lg-input"
              value={authRole !== 'shopkeeper' ? ((s as unknown as Record<string, string>).receiver_upi_id || 'sritraders@upi') : ((s as unknown as Record<string, string>).store_upi_id || 'srilakshmikirana@upi')}
              onChange={(e) =>
                applyImmediatePatch(
                  { [authRole !== 'shopkeeper' ? 'receiver_upi_id' : 'store_upi_id']: e.target.value } as Partial<AppPreferences>,
                  'UPI ID updated.'
                )
              }
            />
          </div>
          <GlassPanel subtle style={{ padding: 12, fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <strong>Payment Gateway Security</strong>
            <span>UPI links start as Pending until verified by the Receiver or server gateway webhook (`RAZORPAY_WEBHOOK_SECRET`).</span>
          </GlassPanel>
        </div>
      );
    }

    if (activeSection === 'biz_inventory') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Currency</label>
              <select className="lg-select" value={s.currency} onChange={(e) => updateField('currency', e.target.value)}>
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>Default Measurement Unit</label>
              <select className="lg-select" value={s.default_unit} onChange={(e) => updateField('default_unit', e.target.value)}>
                <option value="kg">kg</option>
                <option value="packets">packets</option>
                <option value="L">L</option>
                <option value="pcs">pcs</option>
              </select>
            </div>
          </div>
          <GlassButton type="button" variant="primary" disabled={saving} onClick={() => void handleSave()}>
            <Save size={15} /> Save Inventory Preferences
          </GlassButton>
        </div>
      );
    }

    if (activeSection === 'biz_threshold') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 }}>
              Default Minimum Safety Stock Level (new items)
            </label>
            <input
              type="number"
              min={1}
              className="lg-input"
              value={s.default_min_stock_threshold || '10'}
              onChange={(e) => updateField('default_min_stock_threshold', e.target.value)}
            />
          </div>
          <GlassButton type="button" variant="primary" disabled={saving} onClick={() => void handleSave()}>
            <Save size={15} /> Save Threshold Preference
          </GlassButton>
        </div>
      );
    }

    if (activeSection === 'biz_supplier') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {[
            { id: 'balanced', title: 'Balanced (Price + Lead Time)' },
            { id: 'cheapest', title: 'Lowest Wholesale Price First' },
            { id: 'fastest', title: 'Fastest Dispatch Speed First' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => applyImmediatePatch({ supplier_preference_mode: opt.id }, `Supplier priority saved: ${opt.title}.`)}
              className="lg-setting-row"
              style={{
                borderColor: (s.supplier_preference_mode || 'balanced') === opt.id ? 'var(--primary-blue)' : undefined,
                background: (s.supplier_preference_mode || 'balanced') === opt.id ? 'var(--surface-info)' : undefined,
              }}
            >
              <span style={{ fontWeight: 600, fontSize: 14 }}>{opt.title}</span>
              {(s.supplier_preference_mode || 'balanced') === opt.id && <CheckCircle2 size={18} color="var(--primary-blue)" />}
            </button>
          ))}
        </div>
      );
    }

    if (activeSection === 'biz_sales') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <SettingRow
            icon={ShoppingBag}
            label="Require Sale Confirmation"
            subtitle="Voice Quick Sales always ask before deducting SQLite stock"
            rightElement={<GlassBadge tone="emerald">Always Enforced</GlassBadge>}
          />
          <SettingRow
            icon={Sliders}
            label="Allow Over-Stock Sale Override by Default"
            subtitle="Allow manual override if physical shelf count differs from recorded stock"
            rightElement={
              <ToggleSwitch
                label="Allow Over-Stock Sale Override"
                checked={s.sales_allow_override === 'true'}
                onChange={(val) => applyImmediatePatch({ sales_allow_override: val ? 'true' : 'false' }, 'Sales preference saved.')}
              />
            }
          />
        </div>
      );
    }

    if (activeSection === 'help' || activeSection === 'faq') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5, lineHeight: 1.6 }}>
          <div className="lg-subpanel" style={{ padding: 14 }}>
            <strong>1. Check &amp; Order by Voice:</strong> Say &ldquo;Rice stock entha undi? Low unte 20 kg order cheyyi&rdquo; and confirm with &ldquo;Avunu&rdquo;.
          </div>
          <div className="lg-subpanel" style={{ padding: 14 }}>
            <strong>2. Quick Sale Entry:</strong> Go to Sales or say &ldquo;5 Parle-G packets and 2 kg sugar sold&rdquo; — confirm before stock updates.
          </div>
          <div className="lg-subpanel" style={{ padding: 14 }}>
            <strong>3. Smart Demand Forecasting:</strong> Select 7, 14, or 30 days to inspect predicted demand and click Prepare Reorder.
          </div>
          <div className="lg-subpanel" style={{ padding: 14 }}>
            <strong>FAQ — Why does Forecasting show &ldquo;Not enough sales data to generate a reliable forecast&rdquo;?</strong>
            <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>
              VyapaarVoice never invents sales numbers. Items without logged customer sales show this notice until sales are recorded.
            </div>
          </div>
          <div className="lg-subpanel" style={{ padding: 14 }}>
            <strong>FAQ — Are purchase orders sent automatically?</strong>
            <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>
              No. Orders always remain in draft/awaiting confirmation until you explicitly confirm them.
            </div>
          </div>
        </div>
      );
    }

    if (activeSection === 'support') {
      return (
        <div className="lg-subpanel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13.5 }}>
          <strong>Team VoxNova Support</strong>
          <span>Email: support@vyapaarvoice.in</span>
          <span>Phone / WhatsApp: +91 98480 22334</span>
          <span style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>Response window: Mon–Sat, 9:00 AM – 7:00 PM IST</span>
        </div>
      );
    }

    if (activeSection === 'about') {
      return (
        <div className="lg-subpanel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13.5 }}>
          <strong>VyapaarVoice AI v2.0 — Speak • Automate • Grow</strong>
          <span style={{ color: 'var(--text-muted)' }}>Built by Team VoxNova (PS 02: Voice-Driven Agentic Workflow Automation).</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <StatusDot color={payload!.assistantService.status === 'available' ? '#10b981' : '#f59e0b'} />
            <span>AI Voice Assistant Status: <strong>{payload!.assistantService.label}</strong></span>
          </div>
        </div>
      );
    }

    return (
      <div className="lg-subpanel" style={{ padding: 16, fontSize: 13.5, lineHeight: 1.6 }}>
        <strong>Privacy Policy Summary</strong>
        <p style={{ color: 'var(--text-muted)', marginTop: 6 }}>
          Store inventory, sales logs, khata entries, and transcripts are stored locally inside SQLite on your server. API keys stay strictly on the backend and 4-digit delivery OTPs are redacted from activity logs.
        </p>
      </div>
    );
  };

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Mobile Header or Desktop Heading */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {mobileDetailOpen && (
            <GlassButton
              type="button"
              size="sm"
              variant="glass"
              className="lg-settings-mobile-back"
              onClick={() => setMobileDetailOpen(false)}
            >
              <ArrowLeft size={15} /> Back
            </GlassButton>
          )}
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>
            {mobileDetailOpen ? SECTION_TITLE[activeSection] : t('settings')}
          </h1>
        </div>
        <GlassBadge tone={payload!.assistantService.status === 'available' ? 'emerald' : 'amber'}>
          <StatusDot color={payload!.assistantService.status === 'available' ? '#10b981' : '#f59e0b'} />
          AI: {payload!.assistantService.label}
        </GlassBadge>
      </div>

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {saveMessage && (
        <GlassBadge tone="emerald">
          <CheckCircle2 size={14} /> {saveMessage}
        </GlassBadge>
      )}

      <div className={`lg-settings-layout ${mobileDetailOpen ? 'show-detail-mobile' : 'show-list-mobile'}`}>
        <div className="lg-settings-master">
          <GlassPanel prism style={{ padding: 16, display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              className="lg-brand-orb"
              style={{ width: 48, height: 48, borderRadius: 16, fontSize: 18, fontWeight: 700, flexShrink: 0 }}
            >
              {(ownerDisplayName || s.owner_name || 'V').charAt(0).toUpperCase()}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{ownerDisplayName || s.owner_name}</div>
              <div style={{ fontSize: 13, color: 'var(--text-slate)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {s.shop_name}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {authEmail || s.account_email}
              </div>
            </div>
          </GlassPanel>

          {/* Group 1: ACCOUNT */}
          <GlassPanel style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div className="lg-settings-group-label">{t('accountGroup')}</div>
            <SettingRow icon={User} label={t('personalInfo')} rightText={ownerDisplayName || s.owner_name} active={activeSection === 'personal'} onClick={() => openSection('personal')} />
            <SettingRow icon={Store} label={t('shopInfo')} rightText={s.shop_name} active={activeSection === 'shop'} onClick={() => openSection('shop')} />
            <SettingRow icon={KeyRound} label={t('passwordSecurity')} active={activeSection === 'password'} onClick={() => openSection('password')} />
            <SettingRow icon={Shield} label="Data Backup & Reset" active={activeSection === 'security'} onClick={() => openSection('security')} />
          </GlassPanel>

          {/* Group 2: PREFERENCES */}
          <GlassPanel style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div className="lg-settings-group-label">{t('preferencesGroup')}</div>
            <SettingRow
              icon={Globe}
              label={t('languageSetting')}
              rightText={allLanguages.find((l) => l.code === uiLang)?.nativeName || uiLang}
              active={activeSection === 'language'}
              onClick={() => openSection('language')}
            />
            <SettingRow icon={Palette} label={t('appearanceSetting')} rightText={s.theme_mode} active={activeSection === 'appearance'} onClick={() => openSection('appearance')} />
            <SettingRow icon={Bell} label={t('notificationsSetting')} active={activeSection === 'notifications'} onClick={() => openSection('notifications')} />
            <SettingRow icon={Mic} label={t('voicePrefsSetting')} rightText={s.voice_name} active={activeSection === 'voice'} onClick={() => openSection('voice')} />
            <SettingRow icon={MessageCircle} label={t('whatsappIntegration')} active={activeSection === 'whatsapp'} onClick={() => openSection('whatsapp')} />
            <SettingRow icon={CreditCard} label={t('paymentSettings')} active={activeSection === 'payments_cfg'} onClick={() => openSection('payments_cfg')} />
          </GlassPanel>

          {/* Group 3: BUSINESS SETTINGS */}
          <GlassPanel style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div className="lg-settings-group-label">{t('businessSettingsGroup')}</div>
            <SettingRow icon={Package} label={t('inventoryPrefs')} rightText={s.default_unit} active={activeSection === 'biz_inventory'} onClick={() => openSection('biz_inventory')} />
            <SettingRow icon={Sliders} label={t('lowStockThreshold')} rightText={s.default_min_stock_threshold || '10'} active={activeSection === 'biz_threshold'} onClick={() => openSection('biz_threshold')} />
            <SettingRow icon={Truck} label={t('supplierPrefs')} rightText={s.supplier_preference_mode || 'balanced'} active={activeSection === 'biz_supplier'} onClick={() => openSection('biz_supplier')} />
            <SettingRow icon={ShoppingBag} label={t('salesPrefs')} active={activeSection === 'biz_sales'} onClick={() => openSection('biz_sales')} />
          </GlassPanel>

          {/* Group 4: SUPPORT */}
          <GlassPanel style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div className="lg-settings-group-label">{t('supportGroup')}</div>
            <SettingRow icon={HelpCircle} label={t('helpFaq')} active={activeSection === 'help'} onClick={() => openSection('help')} />
            <SettingRow icon={MessageCircle} label={t('contactSupport')} active={activeSection === 'support'} onClick={() => openSection('support')} />
            <SettingRow icon={Lock} label={t('privacyPolicy')} active={activeSection === 'privacy'} onClick={() => openSection('privacy')} />
            <SettingRow icon={Info} label={t('aboutApp')} active={activeSection === 'about'} onClick={() => openSection('about')} />
          </GlassPanel>

          {/* Group 5: SIGN OUT (ONLY inside Settings!) */}
          {onLogout && (
            <GlassPanel style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div className="lg-settings-group-label">{t('signOutGroup')}</div>
              <SettingRow
                icon={LogOut}
                label={t('signOut')}
                danger
                onClick={onLogout}
              />
            </GlassPanel>
          )}
        </div>

        {/* RIGHT COLUMN / MOBILE FULL-SCREEN DETAIL SUBPAGE */}
        <div className="lg-settings-detail">
          <GlassPanel style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700 }}>{SECTION_TITLE[activeSection]}</h2>
            {renderDetailContent()}
          </GlassPanel>
        </div>
      </div>
    </div>
  );
};
