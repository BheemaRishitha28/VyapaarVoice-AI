import React, { useEffect, useState } from 'react';
import { CheckCircle2, Plus, Truck, X } from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel, SegmentedTabs } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { InventoryItem, NavTab } from '../types';
import { FindSuppliersPage } from './FindSuppliersPage';
import { MarketplacePage } from './MarketplacePage';
import { ReceiversPage } from './ReceiversPage';

interface SuppliersPageProps {
  refreshTick: number;
  onDataChanged: () => void;
  onNavigate: (tab: NavTab) => void;
}

export const SuppliersPage: React.FC<SuppliersPageProps> = ({
  refreshTick,
  onDataChanged,
  onNavigate,
}) => {
  const { t } = useLanguage();
  const [subTab, setSubTab] = useState<'marketplace' | 'discover' | 'receivers'>('marketplace');
  const [showAdd, setShowAdd] = useState(false);
  const [products, setProducts] = useState<InventoryItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Add Supplier Form State (All 8 requested fields)
  const [supName, setSupName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [productId, setProductId] = useState('');
  const [productPrice, setProductPrice] = useState('');
  const [moq, setMoq] = useState('5');
  const [deliveryHours, setDeliveryHours] = useState('12');

  useEffect(() => {
    api
      .inventory()
      .then((res) => setProducts(res.items.slice(0, 120)))
      .catch(() => undefined);
  }, [refreshTick]);

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim() || !phone.trim()) {
      setError('Supplier name and phone number are required.');
      return;
    }
    setSaving(true);
    setError(null);
    setBanner(null);
    try {
      const res = await api.addSupplier({
        name: supName.trim(),
        contact_person: contactPerson.trim(),
        phone: phone.trim(),
        location: address.trim(),
        product_id: productId || undefined,
        product_price: productPrice ? Number(productPrice) : null,
        moq: Number(moq) > 0 ? Number(moq) : 1,
        delivery_hours: Number(deliveryHours) > 0 ? Number(deliveryHours) : 24,
      });
      setBanner(`Supplier "${res.supplier.name}" added and saved to your wholesale directory.`);
      setSupName('');
      setContactPerson('');
      setPhone('');
      setAddress('');
      setProductId('');
      setProductPrice('');
      setMoq('5');
      setDeliveryHours('12');
      setShowAdd(false);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save supplier');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <h1 className="lg-page-title">{t('suppliers')}</h1>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', maxWidth: '100%' }}>
          <SegmentedTabs
            value={subTab}
            onChange={setSubTab}
            options={[
              { value: 'marketplace', label: t('marketplace') },
              { value: 'discover', label: t('suppliers') },
              { value: 'receivers', label: t('receiver') },
            ]}
          />
          {subTab === 'discover' && (
            <GlassButton type="button" variant="primary" size="sm" onClick={() => setShowAdd((v) => !v)}>
              {showAdd ? <X size={14} /> : <Plus size={14} />} {showAdd ? t('close') : t('addSupplier')}
            </GlassButton>
          )}
        </div>
      </div>

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {banner && (
        <GlassPanel style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={16} color="var(--success-emerald)" />
          <span style={{ fontSize: 13.5, fontWeight: 600 }}>{banner}</span>
        </GlassPanel>
      )}

      {showAdd && subTab === 'discover' && (
        <GlassPanel prism style={{ padding: 20 }}>
          <form onSubmit={(e) => void handleCreateSupplier(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="lg-section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Truck size={18} color="var(--primary-blue)" /> {t('addSupplier')}
              </h2>
              <GlassButton type="button" size="sm" variant="glass" onClick={() => setShowAdd(false)}>
                {t('cancel')}
              </GlassButton>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('supplierName')} *</label>
                <input className="lg-input" required placeholder="e.g. Annapurna Wholesale" value={supName} onChange={(e) => setSupName(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('contactPerson')}</label>
                <input className="lg-input" placeholder="e.g. Srinivas Rao" value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('phoneNumber')} *</label>
                <input className="lg-input" required placeholder="e.g. +91 98480 11223" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('address')}</label>
                <input className="lg-input" placeholder="e.g. Begum Bazar, Hyderabad" value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('productName')}</label>
                <select className="lg-select" value={productId} onChange={(e) => setProductId(e.target.value)}>
                  <option value="">-- {t('all')} --</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.brand} {p.name} ({p.pack_size})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('purchasePrice')} (₹)</label>
                <input type="number" min={0} step="0.5" className="lg-input" placeholder="e.g. 52" value={productPrice} onChange={(e) => setProductPrice(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Minimum Order Qty</label>
                <input type="number" min={1} className="lg-input" value={moq} onChange={(e) => setMoq(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('deliveryTime')}</label>
                <input type="number" min={1} className="lg-input" value={deliveryHours} onChange={(e) => setDeliveryHours(e.target.value)} />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <GlassButton type="button" variant="glass" onClick={() => setShowAdd(false)}>
                {t('cancel')}
              </GlassButton>
              <GlassButton type="submit" variant="primary" disabled={saving}>
                {saving ? '...' : t('save')}
              </GlassButton>
            </div>
          </form>
        </GlassPanel>
      )}

      {subTab === 'marketplace' ? (
        <MarketplacePage embedded refreshTick={refreshTick} onDataChanged={onDataChanged} onNavigate={onNavigate} />
      ) : subTab === 'discover' ? (
        <FindSuppliersPage embedded refreshTick={refreshTick} onDataChanged={onDataChanged} onNavigate={onNavigate} />
      ) : (
        <ReceiversPage refreshTick={refreshTick} onDataChanged={onDataChanged} />
      )}
    </div>
  );
};
