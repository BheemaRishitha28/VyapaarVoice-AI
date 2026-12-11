import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Plus,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { AnalyticsPayload, InventoryItem, NavTab, SaleEntry } from '../types';

interface AnalyticsPageProps {
  refreshTick: number;
  onDataChanged: () => void;
  onNavigate: (tab: NavTab) => void;
}

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({
  refreshTick,
  onDataChanged,
  onNavigate,
}) => {
  const { t } = useLanguage();
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [sales, setSales] = useState<SaleEntry[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Quick Record Sale state
  const [showSaleForm, setShowSaleForm] = useState(false);
  const [saleItemName, setSaleItemName] = useState('Sugar');
  const [saleQty, setSaleQty] = useState('2');
  const [saleCustomer, setSaleCustomer] = useState('Ramesh');

  useEffect(() => {
    setLoading(true);
    Promise.all([api.analytics(), api.sales(), api.inventory()])
      .then(([aRes, sRes, iRes]) => {
        setAnalytics(aRes);
        setSales(sRes.sales);
        setItems(iRes.items);
        if (iRes.items.length > 0 && !items.some((x) => x.name === saleItemName)) {
          const sugar = iRes.items.find((x) => x.name.toLowerCase().includes('sugar'));
          if (sugar) setSaleItemName(sugar.name);
        }
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load analytics'))
      .finally(() => setLoading(false));
  }, [refreshTick]);

  const handleRecordSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.recordSale({
        item_name: saleItemName,
        quantity: Number(saleQty),
        customer_name: saleCustomer,
      });
      setBanner(`Recorded sale ${res.sale_id}: ${saleQty} × ${saleItemName} (₹${res.total_amount}). Stock left: ${res.stock_after}.`);
      setShowSaleForm(false);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record sale');
    }
  };

  const maxRev = Math.max(100, ...(analytics?.salesByDay.map((d) => d.revenue) || [100]));
  const maxSold = Math.max(10, ...(analytics?.topSelling.map((t) => Number(t.total_qty)) || [10]));
  const maxSpend = Math.max(100, ...(analytics?.spendBySupplier.map((s) => Number(s.total_spend)) || [100]));

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h1 className="lg-page-title">{t('analytics')}</h1>

        <GlassButton variant="primary" onClick={() => setShowSaleForm((v) => !v)}>
          <Plus size={15} /> {t('recordSale')}
        </GlassButton>
      </div>

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {banner && <GlassBadge tone="emerald">{banner}</GlassBadge>}

      {showSaleForm && (
        <GlassPanel prism style={{ padding: 20 }}>
          <form onSubmit={handleRecordSale} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, alignItems: 'end' }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Product</label>
              <input className="lg-input" list="sale-product-list" value={saleItemName} onChange={(e) => setSaleItemName(e.target.value)} required />
              <datalist id="sale-product-list">
                {items.slice(0, 60).map((i) => (
                  <option key={i.id} value={i.name}>{i.brand} {i.name} ({i.quantity} {i.unit})</option>
                ))}
              </datalist>
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Quantity Sold</label>
              <input type="number" min={0.5} step="any" className="lg-input" value={saleQty} onChange={(e) => setSaleQty(e.target.value)} required />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Customer Name</label>
              <input className="lg-input" value={saleCustomer} onChange={(e) => setSaleCustomer(e.target.value)} />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <GlassButton type="submit" variant="primary">Save Sale</GlassButton>
              <GlassButton type="button" variant="glass" onClick={() => setShowSaleForm(false)}>Cancel</GlassButton>
            </div>
          </form>
        </GlassPanel>
      )}

      {loading && <GlassPanel style={{ padding: 20, color: 'var(--text-muted)' }}>Computing analytics...</GlassPanel>}

      {analytics && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 18 }}>
            {/* 7-Day Sales Revenue Bar Chart */}
            <GlassPanel prism style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <TrendingUp size={17} color="var(--primary-blue)" />
                  <h2 style={{ fontSize: 16, fontWeight: 700 }}>7-Day Sales Trend (₹)</h2>
                </div>
                <GlassBadge tone="blue">Live DB</GlassBadge>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, height: 150, paddingTop: 12 }}>
                {analytics.salesByDay.map((d) => {
                  const pct = Math.max(8, Math.round((d.revenue / maxRev) * 100));
                  return (
                    <div key={d.day} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}>
                      <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                        {d.revenue > 0 ? `₹${Math.round(d.revenue)}` : '0'}
                      </span>
                      <div
                        style={{
                          width: '100%',
                          maxWidth: 32,
                          height: `${pct}%`,
                          borderRadius: '10px 10px 4px 4px',
                          background: 'linear-gradient(180deg, var(--primary-blue), var(--secondary-violet))',
                          transition: 'height 300ms ease',
                        }}
                      />
                      <span style={{ fontSize: 11, color: 'var(--text-slate)', fontWeight: 600 }}>{d.day}</span>
                    </div>
                  );
                })}
              </div>
            </GlassPanel>

            {/* Top-Selling Items */}
            <GlassPanel style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShoppingBag size={17} color="var(--accent-cyan)" />
                <h2 style={{ fontSize: 16, fontWeight: 700 }}>Top-Selling Items</h2>
              </div>
              {analytics.topSelling.map((t) => {
                const pct = Math.max(10, Math.round((Number(t.total_qty) / maxSold) * 100));
                return (
                  <div key={`${t.brand}-${t.item_name}`} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                      <span style={{ fontWeight: 600 }}>{t.item_name}</span>
                      <span style={{ color: 'var(--text-muted)' }}>
                        <strong>{t.total_qty} {t.unit}</strong> · ₹{Math.round(Number(t.total_revenue || 0))}
                      </span>
                    </div>
                    <div style={{ height: 8, borderRadius: 9999, background: 'var(--surface-row)' }}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          borderRadius: 9999,
                          background: 'linear-gradient(90deg, var(--accent-cyan), var(--primary-blue))',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </GlassPanel>

            {/* Spend per Supplier */}
            <GlassPanel style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <BarChart3 size={17} color="var(--secondary-violet)" />
                <h2 style={{ fontSize: 16, fontWeight: 700 }}>Orders & Spend by Supplier</h2>
              </div>
              {analytics.spendBySupplier.map((s) => {
                const pct = Math.max(8, Math.round((Number(s.total_spend) / maxSpend) * 100));
                return (
                  <div key={s.supplier_name} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                      <span style={{ fontWeight: 600 }}>{s.supplier_name} ({s.order_count} POs)</span>
                      <span style={{ fontWeight: 700 }}>₹{Math.round(Number(s.total_spend))}</span>
                    </div>
                    <div style={{ height: 8, borderRadius: 9999, background: 'var(--surface-row)' }}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          borderRadius: 9999,
                          background: 'linear-gradient(90deg, var(--primary-blue), var(--secondary-violet))',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </GlassPanel>

            {/* Stock-Out Risk List */}
            <GlassPanel style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={17} color="var(--metric-amber)" />
                  <h2 style={{ fontSize: 16, fontWeight: 700 }}>Stock-Out Risk</h2>
                </div>
                <GlassButton size="sm" variant="glass" onClick={() => onNavigate('inventory')}>Open Inventory</GlassButton>
              </div>
              {analytics.stockOutRisk.map((item) => (
                <div key={item.id} className="lg-subpanel" style={{ padding: '9px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
                  <div>
                    <strong>{item.brand} {item.name}</strong>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      Stock {item.quantity} {item.unit} / Min {item.min_stock}
                    </div>
                  </div>
                  <GlassBadge tone={item.quantity < item.min_stock ? 'rose' : 'amber'}>
                    {item.quantity < item.min_stock ? 'Critical' : 'Near Min'}
                  </GlassBadge>
                </div>
              ))}
            </GlassPanel>
          </div>

          {/* Recent Sales Log */}
          <GlassPanel style={{ padding: 18 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>Recent Sales History</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {sales.slice(0, 12).map((s) => (
                <div key={s.id} className="lg-subpanel" style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 13 }}>
                  <div>
                    <strong>{s.brand} {s.item_name}</strong> — {s.quantity} {s.unit}
                    {s.customer_name ? ` · Customer: ${s.customer_name}` : ''}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <GlassBadge tone="emerald">₹{s.total_amount ?? 0}</GlassBadge>
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {new Date(s.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </GlassPanel>
        </>
      )}
    </div>
  );
};
