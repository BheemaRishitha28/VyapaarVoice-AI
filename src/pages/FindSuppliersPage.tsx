import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  Phone,
  Search,
  ShoppingCart,
  Star,
  Truck,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { NavTab, SupplierDiscoverOffer, SupplierRecord } from '../types';

interface FindSuppliersPageProps {
  refreshTick: number;
  onDataChanged: () => void;
  onNavigate: (tab: NavTab) => void;
  embedded?: boolean;
}

const QUICK_SEARCHES = ['Rice', 'Atta', 'Sunflower Oil', 'Toor Dal', 'Sugar', 'Butter'];

export const FindSuppliersPage: React.FC<FindSuppliersPageProps> = ({
  refreshTick,
  onDataChanged,
  onNavigate,
  embedded = false,
}) => {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [offers, setOffers] = useState<SupplierDiscoverOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const load = (qVal = query) => {
    setLoading(true);
    api
      .discoverSuppliers({ q: qVal.trim() || undefined })
      .then((res) => {
        setSuppliers(res.suppliers);
        setOffers(res.offers);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load suppliers'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!query.trim()) {
      load('');
      return;
    }
    const timer = window.setTimeout(() => load(query), 150);
    return () => window.clearTimeout(timer);
  }, [query, refreshTick]);

  const handleSetPreferred = async (offer: SupplierDiscoverOffer) => {
    setError(null);
    setBanner(null);
    try {
      await api.setPreferredSupplier(offer.inventory_id, offer.supplier_id);
      setBanner(`Preferred supplier for ${offer.brand} ${offer.product_name} set to ${offer.supplier_name}.`);
      load(query);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update preferred supplier');
    }
  };

  const handleQuickOrder = async (offer: SupplierDiscoverOffer) => {
    setError(null);
    setBanner(null);
    const qty = Math.max(offer.moq || 1, 10);
    try {
      const res = await api.createPurchase({
        brand: offer.brand,
        item_name: offer.product_name,
        variant: offer.variant,
        pack_size: offer.pack_size,
        quantity: qty,
        unit: offer.unit,
        supplier: offer.supplier_name,
      });
      setBanner(`Purchase draft ${res.request.id} created with ${offer.supplier_name} (${qty} ${offer.unit} ${offer.brand} ${offer.product_name}).`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not draft order');
    }
  };

  const cleanWaPhone = (p: string) => p.replace(/[^\d]/g, '').replace(/^0/, '91');

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {!embedded && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <h1 className="lg-page-title">{t('suppliers')}</h1>
          <GlassButton variant="secondary" size="sm" onClick={() => onNavigate('purchases')}>
            <ShoppingCart size={14} /> {t('orders')}
          </GlassButton>
        </div>
      )}

      {/* Search Bar & Quick Product Filters */}
      <GlassPanel style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ position: 'relative' }}>
          <Search
            size={16}
            style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            className="lg-input"
            style={{ paddingLeft: 38 }}
            placeholder={t('searchPlaceholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <GlassButton size="sm" variant={!query ? 'primary' : 'glass'} onClick={() => setQuery('')}>
            {t('all')}
          </GlassButton>
          {QUICK_SEARCHES.map((chip) => (
            <GlassButton
              key={chip}
              size="sm"
              variant={query.toLowerCase() === chip.toLowerCase() ? 'primary' : 'glass'}
              onClick={() => setQuery(chip)}
            >
              {chip}
            </GlassButton>
          ))}
        </div>
      </GlassPanel>

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {banner && (
        <GlassPanel style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 13.5, fontWeight: 600 }}>{banner}</span>
          <GlassButton size="sm" variant="primary" onClick={() => onNavigate('purchases')}>
            {t('confirm')}
          </GlassButton>
        </GlassPanel>
      )}

      {/* Supplier Directory Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))', gap: 12 }}>
        {suppliers.slice(0, 8).map((s) => (
          <GlassPanel key={s.id} style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{s.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                  <MapPin size={12} /> {s.location}
                  {s.distance_km ? ` · ${s.distance_km} km` : ''}
                </div>
              </div>
              <GlassBadge tone={s.rating ? 'emerald' : 'neutral'}>
                <Star size={11} /> {s.rating ? `${s.rating.toFixed(1)} (${s.rating_count || 0})` : 'Unrated'}
              </GlassBadge>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-slate)' }}>
              <Clock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {s.delivery_info || 'Standard dispatch'}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginTop: 'auto' }}>
              <a
                href={`tel:${s.phone}`}
                className="lg-btn lg-btn-glass lg-btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <Phone size={13} /> Call
              </a>
              <a
                href={`https://wa.me/${cleanWaPhone(s.phone)}`}
                target="_blank"
                rel="noreferrer"
                className="lg-btn lg-btn-secondary lg-btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <MessageSquare size={13} /> Chat
              </a>
              <GlassButton type="button" size="sm" variant="glass" onClick={() => setQuery(s.name)}>
                Items
              </GlassButton>
            </div>
          </GlassPanel>
        ))}
      </div>

      {/* Product-Supplier Comparison Table */}
      <GlassPanel style={{ padding: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ fontSize: 17, fontWeight: 700 }}>
            Supplier Offers Comparison ({offers.length})
          </h2>
          <GlassBadge tone="blue">Sorted by lowest verified rate</GlassBadge>
        </div>

        {loading ? (
          <div style={{ padding: 20, color: 'var(--text-muted)' }}>Loading supplier offers...</div>
        ) : offers.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            No supplier offers matched &ldquo;{query}&rdquo;. Clear search to view all linked wholesale offers.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="lg-table lg-table-responsive">
              <thead>
                <tr>
                  <th>Product &amp; Brand</th>
                  <th>Supplier</th>
                  <th>Availability</th>
                  <th>Unit Price</th>
                  <th>Delivery Time</th>
                  <th>MOQ</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {offers.map((o) => {
                  const isPreferred = o.preferred_supplier_id === o.supplier_id;
                  return (
                    <tr key={o.id}>
                      <td>
                        <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                          {o.brand} {o.product_name}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {o.pack_size} · Store stock: {o.shop_stock} {o.unit}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <Truck size={14} color="var(--primary-blue)" />
                          <strong>{o.supplier_name}</strong>
                          {isPreferred && <GlassBadge tone="emerald">Preferred</GlassBadge>}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{o.location}</div>
                      </td>
                      <td>
                        <GlassBadge tone={o.in_stock ? 'emerald' : 'rose'}>
                          {o.in_stock ? 'In Stock' : 'Out of Stock'}
                        </GlassBadge>
                      </td>
                      <td>
                        <strong>{o.purchase_rate !== null ? `₹${o.purchase_rate}` : 'Quote needed'}</strong>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>per {o.unit}</div>
                      </td>
                      <td>
                        {o.delivery_hours} hrs ({o.lead_time_days}d)
                      </td>
                      <td>
                        {o.moq} {o.unit}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {!isPreferred && (
                            <GlassButton size="sm" variant="glass" onClick={() => void handleSetPreferred(o)}>
                              <CheckCircle2 size={13} /> Prefer
                            </GlassButton>
                          )}
                          <GlassButton
                            size="sm"
                            variant="primary"
                            disabled={!o.in_stock}
                            onClick={() => void handleQuickOrder(o)}
                          >
                            <ShoppingCart size={13} /> Order
                          </GlassButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </GlassPanel>
    </div>
  );
};
