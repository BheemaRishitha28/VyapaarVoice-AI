import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Heart,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  Truck,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel, SegmentedTabs } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { ContractorSummary, MarketplaceListing, NavTab, PurchaseRequest, WholesaleLocation } from '../types';

interface MarketplacePageProps {
  refreshTick: number;
  onDataChanged: () => void;
  onNavigate: (tab: NavTab) => void;
  embedded?: boolean;
}

export const MarketplacePage: React.FC<MarketplacePageProps> = ({
  refreshTick,
  onDataChanged,
  onNavigate,
  embedded = false,
}) => {
  const { t, formatINR } = useLanguage();
  const [subTab, setSubTab] = useState<'contractors' | 'products' | 'connections'>('contractors');
  const [query, setQuery] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [pinFilter, setPinFilter] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  const [contractors, setContractors] = useState<ContractorSummary[]>([]);
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [connections, setConnections] = useState<Array<Record<string, unknown>>>([]);
  const [quotations, setQuotations] = useState<Array<Record<string, unknown>>>([]);

  const [selectedProfile, setSelectedProfile] = useState<{
    supplier: ContractorSummary;
    locations: WholesaleLocation[];
    catalog: Array<Record<string, unknown>>;
    credibility: {
      verification_status: string;
      total_platform_orders: number;
      completed_platform_orders: number;
      rating: number | null;
      rating_count: number;
    };
    previousOrders: PurchaseRequest[];
    connection: Record<string, unknown> | null;
  } | null>(null);
  const [selectedGodown, setSelectedGodown] = useState<WholesaleLocation | null>(null);

  const [quoteItem, setQuoteItem] = useState('');
  const [quoteQty, setQuoteQty] = useState('25');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = () => {
    setLoading(true);
    Promise.all([
      api.marketplaceContractors({ q: query || undefined, city: cityFilter || undefined, verified: verifiedOnly }),
      api.marketplaceProducts({ q: query || undefined, city: cityFilter || undefined, pinCode: pinFilter || undefined }),
      api.connections().catch(() => ({ connections: [] })),
      api.quotations().catch(() => ({ quotations: [] })),
    ])
      .then(([cRes, pRes, connRes, qRes]) => {
        setContractors(cRes.contractors);
        setListings(pRes.listings);
        setConnections(connRes.connections);
        setQuotations(qRes.quotations);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load marketplace'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!query && !cityFilter && !pinFilter) {
      loadData();
      return;
    }
    const timer = window.setTimeout(() => loadData(), 140);
    return () => window.clearTimeout(timer);
  }, [query, cityFilter, pinFilter, verifiedOnly, refreshTick]);

  const openProfile = async (supId: string) => {
    try {
      const prof = await api.contractorProfile(supId);
      setSelectedProfile(prof);
      setSelectedGodown(prof.locations[0] || null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open contractor profile');
    }
  };

  const handleConnect = async (supId: string, fav?: boolean) => {
    try {
      await api.requestConnection({ supplier_id: supId, is_favourite: fav, notes: 'Shopkeeper connection request' });
      setBanner(fav ? t('connected') : t('connectSupplier'));
      if (selectedProfile && selectedProfile.supplier.id === supId) {
        await openProfile(supId);
      }
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection failed');
    }
  };

  const handleOrderListing = async (item: MarketplaceListing) => {
    try {
      const qty = Math.max(10, Number(item.moq || 1));
      const res = await api.createPurchase({
        brand: item.brand,
        item_name: item.product_name,
        variant: item.variant,
        pack_size: item.pack_size,
        quantity: qty,
        unit: item.unit,
        supplier: item.supplier_name,
      });
      setBanner(`${t('purchaseOrder')} ${res.request.id} (${item.brand} ${item.product_name} × ${qty})`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create purchase order');
    }
  };

  const handleRequestQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProfile || !quoteItem.trim()) return;
    try {
      await api.requestQuotation({
        supplier_id: selectedProfile.supplier.id,
        location_id: selectedGodown?.id,
        items: [{ item_name: quoteItem.trim(), quantity: Number(quoteQty || 10), unit: 'units' }],
        notes: quoteNotes.trim(),
      });
      setQuoteItem('');
      setQuoteNotes('');
      setBanner(`${t('quotations')} ${t('Sent')}`);
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send quotation request');
    }
  };

  const verTone = (st?: string): 'emerald' | 'amber' | 'rose' | 'neutral' => {
    if (st === 'Verified') return 'emerald';
    if (st === 'Pending') return 'amber';
    if (st === 'Rejected') return 'rose';
    return 'neutral';
  };

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {!embedded && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <h1 className="lg-page-title">{t('marketplace')}</h1>
          <SegmentedTabs
            value={subTab}
            onChange={(v) => {
              setSelectedProfile(null);
              setSubTab(v);
            }}
            options={[
              { value: 'contractors', label: t('contractorsDirectory') },
              { value: 'products', label: t('marketplace') },
              { value: 'connections', label: `${t('connections')} (${connections.length})` },
            ]}
          />
        </div>
      )}

      {embedded && (
        <SegmentedTabs
          value={subTab}
          onChange={(v) => {
            setSelectedProfile(null);
            setSubTab(v);
          }}
          options={[
            { value: 'contractors', label: t('contractorsDirectory') },
            { value: 'products', label: t('marketplace') },
            { value: 'connections', label: `${t('connections')} (${connections.length})` },
          ]}
        />
      )}

      {/* Search & Location Filter Bar */}
      {!selectedProfile && (
        <GlassPanel style={{ padding: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10, alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input className="lg-input" style={{ paddingLeft: 34 }} placeholder={t('searchPlaceholder')} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <input className="lg-input" placeholder="Vijayawada / Guntur / Hyderabad" value={cityFilter} onChange={(e) => setCityFilter(e.target.value)} />
          <input className="lg-input" placeholder="PIN (520001)" value={pinFilter} onChange={(e) => setPinFilter(e.target.value)} />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
            <input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} />
            <ShieldCheck size={14} color="var(--success-emerald)" /> {t('verifiedStatus')}
          </label>
        </GlassPanel>
      )}

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {banner && (
        <GlassPanel style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 13.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={15} color="var(--success-emerald)" /> {banner}
          </span>
          <GlassButton size="sm" variant="secondary" onClick={() => onNavigate('purchases')}>
            {t('purchases')}
          </GlassButton>
        </GlassPanel>
      )}

      {/* COMPLETE AUTHORIZED CONTRACTOR PROFILE & MULTI-GODOWN INSPECTOR */}
      {selectedProfile ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <GlassButton size="sm" variant="glass" onClick={() => setSelectedProfile(null)}>
              <ArrowLeft size={14} /> {t('back')}
            </GlassButton>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <GlassButton size="sm" variant="glass" onClick={() => void handleConnect(selectedProfile.supplier.id, true)}>
                <Heart size={14} />
              </GlassButton>
              <GlassButton size="sm" variant="primary" onClick={() => void handleConnect(selectedProfile.supplier.id)}>
                {selectedProfile.connection ? String(selectedProfile.connection.status) : t('connectSupplier')}
              </GlassButton>
            </div>
          </div>

          {/* Complete Business & Credibility Profile */}
          <GlassPanel prism style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Building2 size={20} color="var(--primary-blue)" />
                  <h2 style={{ fontSize: 20, fontWeight: 700 }}>{selectedProfile.supplier.name}</h2>
                  <GlassBadge tone={verTone(selectedProfile.credibility.verification_status)}>
                    <ShieldCheck size={12} /> {selectedProfile.credibility.verification_status}
                  </GlassBadge>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-slate)', marginTop: 4 }}>
                  {selectedProfile.supplier.business_type} · {selectedProfile.supplier.owner_name || selectedProfile.supplier.contact_person || '—'}
                </div>
                {selectedProfile.supplier.description && (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 6 }}>{selectedProfile.supplier.description}</p>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <a href={`tel:${selectedProfile.supplier.phone}`} className="lg-btn lg-btn-glass lg-btn-sm" style={{ textDecoration: 'none' }}>
                  <Phone size={13} /> {selectedProfile.supplier.phone}
                </a>
                {selectedProfile.supplier.email && (
                  <GlassBadge tone="neutral">{selectedProfile.supplier.email}</GlassBadge>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
              <div className="lg-subpanel" style={{ padding: 12 }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>GSTIN / FSSAI</div>
                <div className="mono" style={{ fontSize: 12.5, fontWeight: 700, marginTop: 3 }}>
                  {selectedProfile.supplier.gstin || '—'}
                </div>
                {selectedProfile.supplier.fssai_licence && (
                  <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>FSSAI: {selectedProfile.supplier.fssai_licence}</div>
                )}
              </div>
              <div className="lg-subpanel" style={{ padding: 12 }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t('address')}</div>
                <div style={{ fontSize: 12.5, fontWeight: 600, marginTop: 3 }}>{selectedProfile.supplier.location}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{selectedProfile.supplier.operating_hours || '7:00 AM - 8:00 PM'}</div>
              </div>
              <div className="lg-subpanel" style={{ padding: 12 }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{t('orders')}</div>
                <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>
                  {selectedProfile.credibility.completed_platform_orders} / {selectedProfile.credibility.total_platform_orders}
                </div>
              </div>
              <div className="lg-subpanel" style={{ padding: 12 }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Policies</div>
                <div style={{ fontSize: 12, marginTop: 3 }}>{selectedProfile.supplier.payment_terms || 'Cash / UPI'}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{selectedProfile.supplier.return_policy || ''}</div>
              </div>
            </div>
          </GlassPanel>

          {/* Wholesale Shops & Godowns (Clickable Location Selector) */}
          <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className="lg-section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Truck size={17} color="var(--primary-blue)" /> {t('godowns')} ({selectedProfile.locations.length})
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}>
              {selectedProfile.locations.map((loc) => {
                const active = selectedGodown?.id === loc.id;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => setSelectedGodown(loc)}
                    className="lg-subpanel lg-card-clickable"
                    style={{
                      padding: 14,
                      border: active ? '2px solid var(--primary-blue)' : undefined,
                      background: active ? 'var(--surface-info)' : undefined,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: 14 }}>{loc.location_name}</strong>
                      <GlassBadge tone="blue">{loc.location_type}</GlassBadge>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                      <MapPin size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      {loc.address_line}, {loc.city} {loc.pin_code}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-slate)', marginTop: 4 }}>
                      <Clock size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      {loc.est_delivery_time} · {formatINR(Number(loc.delivery_charge || 0))}
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedGodown && (
              <div className="lg-subpanel" style={{ padding: 14, marginTop: 4 }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>
                  {selectedGodown.location_name} — {selectedGodown.contact_person} ({selectedGodown.phone})
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 8 }}>
                  {selectedGodown.delivery_coverage} · {selectedGodown.operating_hours}
                </div>
                {Array.isArray(selectedGodown.stockItems) && selectedGodown.stockItems.length > 0 && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {selectedGodown.stockItems.slice(0, 10).map((s, idx) => (
                      <GlassBadge key={idx} tone="emerald">
                        {String(s.catalog_id)}: {String(s.available_qty)}
                      </GlassBadge>
                    ))}
                  </div>
                )}
              </div>
            )}
          </GlassPanel>

          {/* Contractor Product Catalogue + Request Quotation */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 16 }}>
            <GlassPanel style={{ padding: 18 }}>
              <h3 className="lg-section-title" style={{ marginBottom: 10 }}>{t('products')} ({selectedProfile.catalog.length})</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 340, overflowY: 'auto' }}>
                {selectedProfile.catalog.map((c) => (
                  <div key={String(c.id)} className="lg-subpanel" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div>
                      <strong style={{ fontSize: 13.5 }}>{String(c.brand)} {String(c.product_name)}</strong>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {String(c.pack_size)} · MOQ {String(c.moq)} {String(c.unit)} · {t('available')}: {String(c.available_stock ?? 100)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong>{formatINR(Number(c.purchase_rate || 0))}</strong>
                      <GlassButton
                        size="sm"
                        variant="primary"
                        onClick={() => void handleOrderListing({
                          id: String(c.id),
                          supplier_id: selectedProfile.supplier.id,
                          inventory_id: String(c.inventory_id),
                          brand: String(c.brand),
                          product_name: String(c.product_name),
                          variant: String(c.variant || ''),
                          pack_size: String(c.pack_size || ''),
                          unit: String(c.unit || 'units'),
                          moq: Number(c.moq || 1),
                          purchase_rate: Number(c.purchase_rate || 0),
                          mrp: null,
                          available_stock: Number(c.available_stock || 100),
                          supplier_name: selectedProfile.supplier.name,
                          verification_status: selectedProfile.credibility.verification_status,
                          godown_name: String(c.location_name || selectedProfile.supplier.name),
                          godown_city: String(c.location_city || ''),
                          godown_pin: '',
                          calc_delivery_charge: Number(c.location_delivery_charge || 0),
                          calc_delivery_time: String(c.est_delivery_time || 'Same day'),
                          total_cost_estimate: Number(c.purchase_rate || 0),
                        })}
                      >
                        <ShoppingCart size={12} /> {t('createOrder')}
                      </GlassButton>
                    </div>
                  </div>
                ))}
              </div>
            </GlassPanel>

            <GlassPanel style={{ padding: 18 }}>
              <h3 className="lg-section-title" style={{ marginBottom: 10 }}>{t('requestQuote')}</h3>
              <form onSubmit={handleRequestQuote} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <input className="lg-input" required placeholder={t('productName')} value={quoteItem} onChange={(e) => setQuoteItem(e.target.value)} />
                <input type="number" min={1} className="lg-input" placeholder={t('quantity')} value={quoteQty} onChange={(e) => setQuoteQty(e.target.value)} />
                <input className="lg-input" placeholder={t('notes')} value={quoteNotes} onChange={(e) => setQuoteNotes(e.target.value)} />
                <GlassButton type="submit" variant="secondary">
                  <FileText size={14} /> {t('requestQuote')}
                </GlassButton>
              </form>
            </GlassPanel>
          </div>
        </div>
      ) : (
        <>
          {/* CONTRACTORS DIRECTORY */}
          {subTab === 'contractors' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 12 }}>
              {loading ? (
                <GlassPanel style={{ padding: 20 }}>{t('loading')}</GlassPanel>
              ) : contractors.length === 0 ? (
                <GlassPanel style={{ padding: 20 }}>{t('noRecords')}</GlassPanel>
              ) : (
                contractors.map((c) => (
                  <GlassPanel key={c.id} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div>
                        <strong style={{ fontSize: 15.5 }}>{c.name}</strong>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.business_type || t('contractor')}</div>
                      </div>
                      <GlassBadge tone={verTone(c.verification_status)}>{c.verification_status || 'Pending'}</GlassBadge>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-slate)' }}>
                      <MapPin size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      {c.city ? `${c.city}, ${c.state}` : c.location}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <GlassBadge tone="blue"><Store size={11} /> {c.location_count || 1} {t('godowns')}</GlassBadge>
                      <GlassBadge tone="emerald"><Package size={11} /> {c.product_count || 0} {t('products')}</GlassBadge>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 'auto' }}>
                      <GlassButton type="button" size="sm" variant="primary" onClick={() => void openProfile(c.id)}>
                        {t('viewAll')}
                      </GlassButton>
                      <GlassButton type="button" size="sm" variant="glass" onClick={() => void handleConnect(c.id)}>
                        {c.connection_status || t('connectSupplier')}
                      </GlassButton>
                    </div>
                  </GlassPanel>
                ))
              )}
            </div>
          )}

          {/* CENTRAL PRODUCT MARKETPLACE WITH SUPPLIER COMPARISON */}
          {subTab === 'products' && (
            <GlassPanel style={{ padding: 16, overflowX: 'auto' }}>
              <table className="lg-table lg-table-responsive">
                <thead>
                  <tr>
                    <th>{t('productName')}</th>
                    <th>{t('supplier')}</th>
                    <th>{t('godowns')}</th>
                    <th>{t('wholesalePrice')}</th>
                    <th>{t('deliveryTime')}</th>
                    <th>{t('verifiedStatus')}</th>
                    <th style={{ textAlign: 'right' }}>{t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {listings.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.brand} {item.product_name}</strong>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {item.pack_size} · MOQ {item.moq} {item.unit} · {t('available')}: {item.available_stock}
                        </div>
                      </td>
                      <td>
                        <button type="button" onClick={() => void openProfile(item.supplier_id)} style={{ border: 'none', background: 'transparent', color: 'var(--primary-blue)', fontWeight: 700, cursor: 'pointer', padding: 0 }}>
                          {item.supplier_name}
                        </button>
                      </td>
                      <td style={{ fontSize: 12.5 }}>{item.godown_name} ({item.godown_city})</td>
                      <td>
                        <strong>{formatINR(Number(item.purchase_rate || 0))}</strong>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          +{formatINR(Number(item.calc_delivery_charge || 0))}
                        </div>
                      </td>
                      <td style={{ fontSize: 12.5 }}>{item.calc_delivery_time}</td>
                      <td><GlassBadge tone={verTone(item.verification_status)}>{item.verification_status || 'Pending'}</GlassBadge></td>
                      <td style={{ textAlign: 'right' }}>
                        <GlassButton size="sm" variant="primary" onClick={() => void handleOrderListing(item)}>
                          <ShoppingCart size={13} /> {t('createOrder')}
                        </GlassButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </GlassPanel>
          )}

          {/* CONNECTIONS & QUOTATIONS */}
          {subTab === 'connections' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 16 }}>
              <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h3 className="lg-section-title">{t('connections')}</h3>
                {connections.length === 0 ? (
                  <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>{t('noRecords')}</span>
                ) : (
                  connections.map((cn) => (
                    <div key={String(cn.id)} className="lg-subpanel" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <strong>{String(cn.supplier_name)}</strong>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{String(cn.city || '')}</div>
                      </div>
                      <GlassBadge tone={cn.status === 'Accepted' ? 'emerald' : 'amber'}>{String(cn.status)}</GlassBadge>
                    </div>
                  ))
                )}
              </GlassPanel>

              <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h3 className="lg-section-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <MessageSquare size={16} /> {t('quotations')}
                </h3>
                {quotations.length === 0 ? (
                  <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>{t('noRecords')}</span>
                ) : (
                  quotations.map((q) => (
                    <div key={String(q.id)} className="lg-subpanel" style={{ padding: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{String(q.supplier_name)}</strong>
                        <GlassBadge tone={q.status === 'Quoted' ? 'emerald' : 'blue'}>{String(q.status)}</GlassBadge>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                        {q.quoted_total ? `${t('totalAmount')}: ${formatINR(Number(q.quoted_total))}` : q.notes ? String(q.notes) : '—'}
                      </div>
                    </div>
                  ))
                )}
              </GlassPanel>
            </div>
          )}
        </>
      )}
    </div>
  );
};
