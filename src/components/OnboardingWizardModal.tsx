import React, { useEffect, useState } from 'react';
import { CheckCircle2, Mic, Package, Search, Store, Truck, Upload, X } from 'lucide-react';
import { api } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import type { ContractorSummary, InventoryItem, NavTab } from '../types';
import { GlassBadge, GlassButton, GlassPanel } from './GlassUI';

interface OnboardingWizardModalProps {
  onClose: () => void;
  onDataChanged: () => void;
  onNavigate: (tab: NavTab) => void;
}

export const OnboardingWizardModal: React.FC<OnboardingWizardModalProps> = ({
  onClose,
  onDataChanged,
  onNavigate,
}) => {
  const { t, formatINR } = useLanguage();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [shopName, setShopName] = useState('');
  const [shopLocation, setShopLocation] = useState('');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogItems, setCatalogItems] = useState<InventoryItem[]>([]);
  const [openQtyMap, setOpenQtyMap] = useState<Record<string, string>>({});
  const [voiceLine, setVoiceLine] = useState('');
  const [contractors, setContractors] = useState<ContractorSummary[]>([]);
  const [progress, setProgress] = useState({
    shopProfileCompleted: false,
    ownerAddedProducts: 0,
    totalInventoryItems: 0,
    suppliersAvailable: 0,
    connectionsCount: 0,
  });
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadWizardData = () => {
    void api.onboardingProgress().then(setProgress).catch(() => undefined);
    void api.getSettings().then((res) => {
      setShopName(String(res.settings.shop_name || ''));
      setShopLocation(String(res.settings.shop_location || ''));
    }).catch(() => undefined);
    void api.inventory({ search: catalogSearch }).then((res) => setCatalogItems(res.items.slice(0, 12))).catch(() => undefined);
    void api.marketplaceContractors().then((res) => setContractors(res.contractors.slice(0, 6))).catch(() => undefined);
  };

  useEffect(() => {
    loadWizardData();
  }, [catalogSearch]);

  const saveStepProgress = async (nextStep: 1 | 2 | 3 | 4, completed = false) => {
    await api.saveOnboardingProgress({ step: nextStep, completed }).catch(() => undefined);
  };

  const handleSaveShopProfile = async () => {
    setBusy(true);
    try {
      await api.updateSettings({ shop_name: shopName.trim(), shop_location: shopLocation.trim() });
      setBanner(`${t('shopInfo')} ${t('save')}`);
      setStep(2);
      await saveStepProgress(2);
    } finally {
      setBusy(false);
    }
  };

  const handleAddConfirmedStock = async (item: InventoryItem) => {
    const qty = Number(openQtyMap[item.id] || 0);
    if (!Number.isFinite(qty) || qty <= 0) {
      setBanner(t('quantity'));
      return;
    }
    setBusy(true);
    try {
      await api.updateInventoryItem(item.id, { quantity: Number(item.quantity) + qty });
      setBanner(`${item.brand} ${item.name}: +${qty} ${item.unit}`);
      onDataChanged();
      loadWizardData();
    } finally {
      setBusy(false);
    }
  };

  const handleVoiceQuickAdd = async () => {
    if (!voiceLine.trim()) return;
    setBusy(true);
    try {
      const { draft } = await api.parseVoiceProduct(voiceLine.trim());
      if (draft.name) {
        await api.addInventoryItem({
          name: draft.name,
          brand: draft.brand || 'Generic',
          category: draft.category || 'Grocery',
          pack_size: draft.pack_size || '1 unit',
          unit: draft.unit || 'packets',
          quantity: Math.max(1, Number(draft.quantity || 10)),
          min_stock: 5,
          purchase_price: draft.purchase_price ?? undefined,
          selling_price: draft.selling_price ?? undefined,
        });
        setBanner(`${draft.brand} ${draft.name} (${draft.quantity})`);
        setVoiceLine('');
        onDataChanged();
        loadWizardData();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleConnect = async (supId: string) => {
    setBusy(true);
    try {
      await api.requestConnection({ supplier_id: supId, notes: 'Shop onboarding connection' });
      setBanner(t('connectSupplier'));
      loadWizardData();
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async () => {
    setBusy(true);
    try {
      await saveStepProgress(4, true);
      localStorage.setItem('vv_onboarding_done', '1');
      onDataChanged();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 85,
        background: 'rgba(15, 23, 42, 0.56)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <GlassPanel
        prism
        style={{
          width: 'min(760px, 100%)',
          maxHeight: '88vh',
          overflowY: 'auto',
          padding: 24,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <h2 className="lg-section-title">{t('onboardingTitle')}</h2>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <GlassBadge tone="blue">{step} / 4</GlassBadge>
            <GlassButton size="icon" variant="glass" aria-label={t('close')} onClick={onClose} style={{ width: 32, height: 32 }}>
              <X size={15} />
            </GlassButton>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
          {([1, 2, 3, 4] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStep(s)}
              className={`lg-segmented-btn ${step === s ? 'active' : ''}`}
              style={{ fontSize: 12 }}
            >
              {s}. {s === 1 ? t('shopInfo') : s === 2 ? t('addProduct') : s === 3 ? t('suppliers') : t('confirm')}
            </button>
          ))}
        </div>

        {banner && <GlassBadge tone="emerald">{banner}</GlassBadge>}

        {step === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Store size={17} color="var(--primary-blue)" />
              <strong>{t('shopInfo')}</strong>
            </div>
            <input className="lg-input" placeholder={t('shopInfo')} value={shopName} onChange={(e) => setShopName(e.target.value)} />
            <input className="lg-input" placeholder={t('address')} value={shopLocation} onChange={(e) => setShopLocation(e.target.value)} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <GlassButton variant="glass" onClick={onClose}>{t('skip')}</GlassButton>
              <GlassButton variant="primary" disabled={busy} onClick={() => void handleSaveShopProfile()}>{t('continueBtn')}</GlassButton>
            </div>
          </div>
        )}

        {step === 2 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Package size={16} color="var(--primary-blue)" /> {t('commonCatalog')}
              </strong>
              <GlassButton size="sm" variant="glass" onClick={() => { onClose(); onNavigate('inventory'); }}>
                <Upload size={13} /> {t('importProducts')}
              </GlassButton>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="lg-input"
                placeholder='"Add Parle-G 20 rupees packets, 50 packets opening stock"'
                value={voiceLine}
                onChange={(e) => setVoiceLine(e.target.value)}
              />
              <GlassButton size="sm" variant="secondary" disabled={busy} onClick={() => void handleVoiceQuickAdd()}>
                <Mic size={14} /> {t('addStock')}
              </GlassButton>
            </div>

            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                className="lg-input"
                style={{ paddingLeft: 34 }}
                placeholder={t('searchPlaceholder')}
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 230, overflowY: 'auto' }}>
              {catalogItems.map((it) => (
                <div key={it.id} className="lg-subpanel" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{it.brand} {it.name}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {it.pack_size} · {formatINR(Number(it.selling_price || 0))} · {t('quantity')}: {it.quantity} {it.unit}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="number"
                      min={1}
                      className="lg-input"
                      style={{ width: 72, padding: '6px 8px' }}
                      placeholder={t('quantity')}
                      value={openQtyMap[it.id] || ''}
                      onChange={(e) => setOpenQtyMap((m) => ({ ...m, [it.id]: e.target.value }))}
                    />
                    <GlassButton size="sm" variant="primary" disabled={busy} onClick={() => void handleAddConfirmedStock(it)}>
                      {t('addStock')}
                    </GlassButton>
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <GlassButton variant="glass" onClick={() => setStep(1)}>{t('back')}</GlassButton>
              <GlassButton variant="primary" onClick={() => { setStep(3); void saveStepProgress(3); }}>{t('continueBtn')}</GlassButton>
            </div>
          </div>
        )}

        {step === 3 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Truck size={16} color="var(--primary-blue)" /> {t('contractorsDirectory')}
            </strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              {contractors.map((c) => (
                <GlassPanel key={c.id} subtle style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{c.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.city || c.location} · {c.location_count || 1} {t('godowns')}</div>
                  <GlassButton size="sm" variant="secondary" disabled={busy} onClick={() => void handleConnect(c.id)}>
                    {c.connection_status ? c.connection_status : t('connectSupplier')}
                  </GlassButton>
                </GlassPanel>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <GlassButton variant="glass" onClick={() => setStep(2)}>{t('back')}</GlassButton>
              <GlassButton variant="primary" onClick={() => { setStep(4); void saveStepProgress(4); }}>{t('continueBtn')}</GlassButton>
            </div>
          </div>
        )}

        {step === 4 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="lg-subpanel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{t('shopInfo')}</span>
                <CheckCircle2 size={16} color="var(--success-emerald)" />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{t('inventory')}</span>
                <strong>{progress.totalInventoryItems} {t('products')}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{t('contractorsDirectory')}</span>
                <strong>{progress.suppliersAvailable}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{t('connections')}</span>
                <strong>{progress.connectionsCount}</strong>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <GlassButton variant="glass" onClick={() => setStep(3)}>{t('back')}</GlassButton>
              <GlassButton variant="primary" disabled={busy} onClick={() => void handleComplete()}>{t('confirm')}</GlassButton>
            </div>
          </div>
        )}
      </GlassPanel>
    </div>
  );
};
