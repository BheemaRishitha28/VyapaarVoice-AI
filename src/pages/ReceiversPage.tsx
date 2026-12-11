import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  MapPin,
  Phone,
  Plus,
  Search,
  Star,
  Trash2,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { GoodsReceivedRecord, PurchaseRequest, ReceiverRecord } from '../types';

interface ReceiversPageProps {
  refreshTick: number;
  onDataChanged: () => void;
}

const INDIAN_STATES = [
  'Telangana',
  'Andhra Pradesh',
  'Karnataka',
  'Tamil Nadu',
  'Maharashtra',
  'Kerala',
  'Gujarat',
  'Delhi',
  'Rajasthan',
  'Uttar Pradesh',
  'West Bengal',
  'Other',
];

export const ReceiversPage: React.FC<ReceiversPageProps> = ({ refreshTick, onDataChanged }) => {
  const { t } = useLanguage();
  const [receivers, setReceivers] = useState<ReceiverRecord[]>([]);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [history, setHistory] = useState<{ orders: PurchaseRequest[]; receipts: GoodsReceivedRecord[] }>({
    orders: [],
    receipts: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form fields
  const [receiverName, setReceiverName] = useState('');
  const [shopName, setShopName] = useState('');
  const [phone, setPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [email, setEmail] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [landmark, setLandmark] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [stateName, setStateName] = useState('Telangana');
  const [pinCode, setPinCode] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [preferredTime, setPreferredTime] = useState('9:00 AM - 1:00 PM');
  const [contactPref, setContactPref] = useState('Phone / WhatsApp');
  const [isDefault, setIsDefault] = useState(false);

  const loadReceivers = () => {
    setLoading(true);
    api
      .receivers(search)
      .then((res) => {
        setReceivers(res.receivers);
        if (!selectedId && res.receivers.length > 0) setSelectedId(res.receivers[0].id);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load receivers'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadReceivers();
  }, [search, refreshTick]);

  const selected = receivers.find((r) => r.id === selectedId) || receivers[0] || null;

  useEffect(() => {
    if (!selected) return;
    api
      .receiverHistory(selected.id)
      .then((res) => setHistory(res))
      .catch(() => setHistory({ orders: [], receipts: [] }));
  }, [selected?.id, refreshTick]);

  const resetForm = () => {
    setEditingId(null);
    setReceiverName('');
    setShopName('');
    setPhone('');
    setAltPhone('');
    setEmail('');
    setAddressLine('');
    setLandmark('');
    setCity('');
    setDistrict('');
    setStateName('Telangana');
    setPinCode('');
    setDeliveryInstructions('');
    setPreferredTime('9:00 AM - 1:00 PM');
    setContactPref('Phone / WhatsApp');
    setIsDefault(false);
  };

  const openEdit = (r: ReceiverRecord) => {
    setEditingId(r.id);
    setReceiverName(r.receiver_name);
    setShopName(r.shop_name);
    setPhone(r.phone);
    setAltPhone(r.alternate_phone || '');
    setEmail(r.email || '');
    setAddressLine(r.address_line);
    setLandmark(r.landmark || '');
    setCity(r.city);
    setDistrict(r.district || '');
    setStateName(r.state || 'Telangana');
    setPinCode(r.pin_code);
    setDeliveryInstructions(r.delivery_instructions || '');
    setPreferredTime(r.preferred_delivery_time || '9:00 AM - 1:00 PM');
    setContactPref(r.contact_preference || 'Phone / WhatsApp');
    setIsDefault(r.is_default === 1);
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const payload = {
      receiver_name: receiverName,
      shop_name: shopName,
      phone,
      alternate_phone: altPhone,
      email,
      address_line: addressLine,
      landmark,
      city,
      district,
      state: stateName,
      pin_code: pinCode,
      delivery_instructions: deliveryInstructions,
      preferred_delivery_time: preferredTime,
      contact_preference: contactPref,
      is_default: isDefault ? 1 : 0,
    };

    try {
      if (editingId) {
        await api.updateReceiver(editingId, payload);
        setBanner(`Updated receiver "${receiverName}".`);
      } else {
        const res = await api.addReceiver(payload);
        setSelectedId(res.receiver.id);
        setBanner(`Saved receiver "${receiverName}" (${city} - ${pinCode}).`);
      }
      setShowForm(false);
      resetForm();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validation failed');
    }
  };

  const handleSetDefault = async (id: string) => {
    setError(null);
    try {
      const res = await api.setDefaultReceiver(id);
      setBanner(`${res.receiver.receiver_name} (${res.receiver.city}) is now your default delivery receiver.`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to set default receiver');
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await api.deleteReceiver(id);
      setConfirmDeleteId(null);
      setBanner('Receiver deleted.');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete receiver');
    }
  };

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <h1 className="lg-page-title">{t('suppliers')} &amp; {t('address')}</h1>

        <GlassButton
          variant="primary"
          onClick={() => {
            resetForm();
            setShowForm((v) => !v);
          }}
        >
          <Plus size={15} /> {t('addSupplier')}
        </GlassButton>
      </div>

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {banner && (
        <GlassPanel style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 13.5, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={15} color="#10b981" /> {banner}
          </span>
          <button type="button" onClick={() => setBanner(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-navy)' }}>
            <X size={15} />
          </button>
        </GlassPanel>
      )}

      {showForm && (
        <GlassPanel prism style={{ padding: 22 }}>
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: 16.5, fontWeight: 700 }}>
                {editingId ? 'Edit Receiver & Delivery Details' : 'New Receiver & Delivery Address'}
              </h2>
              <button type="button" onClick={() => setShowForm(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-navy)' }}>
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Receiver Name *</label>
                <input className="lg-input" required placeholder="e.g. Suresh Babu" value={receiverName} onChange={(e) => setReceiverName(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Shop / Warehouse Name *</label>
                <input className="lg-input" required placeholder="e.g. Sri Lakshmi Kirana — Vijayawada" value={shopName} onChange={(e) => setShopName(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Indian Mobile (10 digits) *</label>
                <input className="lg-input" required placeholder="+91 98480 22334" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Alternate Phone</label>
                <input className="lg-input" placeholder="Optional 10-digit mobile" value={altPhone} onChange={(e) => setAltPhone(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Address Line *</label>
                <input className="lg-input" required placeholder="Door No, Road / Market" value={addressLine} onChange={(e) => setAddressLine(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Landmark</label>
                <input className="lg-input" placeholder="Near Rythu Bazaar" value={landmark} onChange={(e) => setLandmark(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>City / Town *</label>
                <input className="lg-input" required placeholder="e.g. Vijayawada" value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>District</label>
                <input className="lg-input" placeholder="e.g. NTR" value={district} onChange={(e) => setDistrict(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>State *</label>
                <select className="lg-select" value={stateName} onChange={(e) => setStateName(e.target.value)}>
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>6-Digit PIN Code *</label>
                <input className="lg-input" required maxLength={6} placeholder="e.g. 520002" value={pinCode} onChange={(e) => setPinCode(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Preferred Delivery Window</label>
                <input className="lg-input" value={preferredTime} onChange={(e) => setPreferredTime(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Contact Preference</label>
                <select className="lg-select" value={contactPref} onChange={(e) => setContactPref(e.target.value)}>
                  <option value="Phone / WhatsApp">Phone / WhatsApp</option>
                  <option value="Phone Call Only">Phone Call Only</option>
                  <option value="SMS + WhatsApp">SMS + WhatsApp</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Delivery Instructions</label>
                <input
                  className="lg-input"
                  placeholder="Unload at back godown gate; call 15 mins prior"
                  value={deliveryInstructions}
                  onChange={(e) => setDeliveryInstructions(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Email (Optional)</label>
                <input type="email" className="lg-input" placeholder="shop@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
                <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
                Set as Default Delivery Receiver
              </label>

              <div style={{ display: 'flex', gap: 8 }}>
                <GlassButton type="button" variant="glass" onClick={() => setShowForm(false)}>Cancel</GlassButton>
                <GlassButton type="submit" variant="primary">{editingId ? 'Save Changes' : 'Save Receiver'}</GlassButton>
              </div>
            </div>
          </form>
        </GlassPanel>
      )}

      <GlassPanel style={{ padding: 14, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 260px' }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            className="lg-input lg-input-pill"
            placeholder="Search receivers by name, shop, city, or PIN code..."
            style={{ paddingLeft: 38, paddingTop: 8, paddingBottom: 8, fontSize: 13 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <GlassBadge tone="blue">{receivers.length} Saved Addresses</GlassBadge>
      </GlassPanel>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18, alignItems: 'start' }}>
        {/* Left List */}
        <GlassPanel style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {loading && <div style={{ padding: 16, color: 'var(--text-muted)' }}>Loading receivers...</div>}
          {!loading && receivers.length === 0 && (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13.5 }}>
              No receivers matched your search.
            </div>
          )}

          {receivers.map((r) => {
            const active = selected?.id === r.id;
            return (
              <div
                key={r.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedId(r.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setSelectedId(r.id);
                }}
                className="lg-subpanel"
                style={{
                  padding: '14px 16px',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  background: active ? 'var(--surface-row-active)' : undefined,
                  borderColor: active ? 'var(--primary-blue)' : undefined,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <UserCheck size={16} color="var(--primary-blue)" />
                    <span style={{ fontWeight: 700, fontSize: 15 }}>{r.receiver_name}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {r.is_default === 1 && <GlassBadge tone="emerald">Default</GlassBadge>}
                    <GlassBadge>{r.city}</GlassBadge>
                  </div>
                </div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{r.shop_name}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <MapPin size={13} /> {r.address_line}, {r.city}, {r.state} — {r.pin_code}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-slate)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Phone size={12} /> {r.phone} · {r.preferred_delivery_time || 'Anytime'}
                </div>
              </div>
            );
          })}
        </GlassPanel>

        {/* Right Detail & History */}
        <GlassPanel prism style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!selected ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
              Select a receiver to inspect delivery details, edit address, or review order history.
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h2 style={{ fontSize: 20, fontWeight: 700 }}>{selected.receiver_name}</h2>
                    {selected.is_default === 1 && <GlassBadge tone="emerald">Default Receiver</GlassBadge>}
                  </div>
                  <div style={{ fontSize: 13.5, fontWeight: 600, marginTop: 2 }}>{selected.shop_name}</div>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {selected.is_default !== 1 && (
                    <GlassButton size="sm" variant="secondary" onClick={() => void handleSetDefault(selected.id)}>
                      <Star size={13} /> Make Default
                    </GlassButton>
                  )}
                  <GlassButton size="sm" variant="glass" onClick={() => openEdit(selected)}>
                    <Edit3 size={13} /> Edit
                  </GlassButton>
                  {confirmDeleteId === selected.id ? (
                    <>
                      <GlassButton size="sm" variant="danger" onClick={() => void handleDelete(selected.id)}>
                        Confirm Delete
                      </GlassButton>
                      <GlassButton size="sm" variant="glass" onClick={() => setConfirmDeleteId(null)}>
                        Keep
                      </GlassButton>
                    </>
                  ) : (
                    <GlassButton size="sm" variant="glass" aria-label="Delete receiver" onClick={() => setConfirmDeleteId(selected.id)}>
                      <Trash2 size={13} />
                    </GlassButton>
                  )}
                </div>
              </div>

              <div className="lg-subpanel" style={{ padding: 15, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, fontSize: 13 }}>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Full Address</div>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>
                    {[selected.address_line, selected.landmark, selected.city, selected.district, selected.state, selected.pin_code]
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Contact Numbers</div>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>
                    {selected.phone}
                    {selected.alternate_phone ? ` · Alt: ${selected.alternate_phone}` : ''}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Delivery Slot & Method</div>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>
                    {selected.preferred_delivery_time} ({selected.contact_preference})
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Delivery Notes</div>
                  <div style={{ fontWeight: 500, marginTop: 2 }}>
                    {selected.delivery_instructions || 'None'}
                  </div>
                </div>
              </div>

              <div>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Truck size={15} color="var(--primary-blue)" /> Associated Purchase & Delivery History
                </div>
                {history.orders.length === 0 && history.receipts.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    No orders assigned to this receiver yet. Try voice: “Send this order to {selected.city}”.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {history.orders.slice(0, 6).map((o) => (
                      <div key={o.id} className="lg-subpanel" style={{ padding: '8px 12px', display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                        <span>
                          <strong className="mono">{o.id}</strong> · {o.brand} {o.item_name} ({o.quantity} {o.unit})
                        </span>
                        <GlassBadge tone={o.status === 'Received' || o.status === 'Confirmed' ? 'emerald' : 'amber'}>
                          {o.status}
                        </GlassBadge>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </GlassPanel>
      </div>
    </div>
  );
};
