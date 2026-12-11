import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Edit3,
  Package,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import type { InventoryItem, NavTab, ProductSearchResponse } from '../types';
import { GlassBadge, GlassButton, GlassPanel } from './GlassUI';

interface GlobalSearchBarProps {
  onNavigate: (tab: NavTab) => void;
  onDataChanged: () => void;
}

const NAV_SHORTCUTS: Array<{ tab: NavTab; label: string; keywords: string }> = [
  { tab: 'overview', label: 'Overview', keywords: 'home summary kpis overview' },
  { tab: 'inventory', label: 'Inventory', keywords: 'stock items fssai csv' },
  { tab: 'sales', label: 'Sales & Quick Sale', keywords: 'quick sale sold revenue history' },
  { tab: 'purchases', label: 'Orders & Delivery', keywords: 'orders po purchase grn' },
  { tab: 'suppliers', label: 'Suppliers', keywords: 'suppliers receivers find compare godown' },
  { tab: 'reports', label: 'Reports & Predictions', keywords: 'prediction analytics khata gst activity' },
  { tab: 'settings', label: 'Settings', keywords: 'settings theme language voice profile sign out' },
];

export const GlobalSearchBar: React.FC<GlobalSearchBarProps> = ({
  onNavigate,
  onDataChanged,
}) => {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [brandFilter, setBrandFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [packSizeFilter, setPackSizeFilter] = useState('all');
  const [availabilityFilter, setAvailabilityFilter] = useState('all');

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ProductSearchResponse | null>(null);
  const [recent, setRecent] = useState<Array<{ query: string; created_at: string }>>([]);

  // Product detail modal
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [editingStock, setEditingStock] = useState(false);
  const [editQty, setEditQty] = useState('');
  const [orderQty, setOrderQty] = useState('5');
  const [modalMsg, setModalMsg] = useState<string | null>(null);
  const [modalErr, setModalErr] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Ctrl+K / Cmd+K focuses global search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Click outside closes dropdown
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  // Load recent search history when opened
  useEffect(() => {
    if (!open) return;
    api
      .searchHistory()
      .then((res) => setRecent(res.recentSearches))
      .catch(() => undefined);
  }, [open]);

  // Debounced live unified search
  useEffect(() => {
    if (!open) return;
    const hasFilter =
      brandFilter !== 'all' ||
      categoryFilter !== 'all' ||
      supplierFilter !== 'all' ||
      packSizeFilter !== 'all' ||
      availabilityFilter !== 'all';

    if (!query.trim() && !hasFilter) {
      setResult((prev) => prev || null);
    }

    const timer = window.setTimeout(() => {
      setLoading(true);
      api
        .searchProducts({
          q: query.trim() || undefined,
          brand: brandFilter,
          category: categoryFilter,
          supplier: supplierFilter,
          packSize: packSizeFilter,
          availability: availabilityFilter,
          limit: 12,
        })
        .then((res) => {
          setResult(res);
          if (res.recentSearches) setRecent(res.recentSearches);
        })
        .catch(() => undefined)
        .finally(() => setLoading(false));
    }, 180);

    return () => window.clearTimeout(timer);
  }, [open, query, brandFilter, categoryFilter, supplierFilter, packSizeFilter, availabilityFilter]);

  const openProductDetail = (item: InventoryItem) => {
    if (query.trim().length >= 2) {
      void api.searchProducts({ q: query.trim(), recordHistory: true, limit: 1 }).catch(() => undefined);
    }
    setSelectedItem(item);
    setEditQty(String(item.quantity));
    setOrderQty(String(Math.max(1, item.recommended_reorder_qty || item.suggested_reorder_qty || 5)));
    setEditingStock(false);
    setModalMsg(null);
    setModalErr(null);
    setOpen(false);
  };

  const handleSaveInlineStock = async () => {
    if (!selectedItem) return;
    setModalErr(null);
    try {
      const res = await api.updateInventoryItem(selectedItem.id, { quantity: Number(editQty) });
      setSelectedItem({ ...selectedItem, ...res.item });
      setEditingStock(false);
      setModalMsg(`Updated stock to ${editQty} ${selectedItem.unit}.`);
      onDataChanged();
    } catch (err) {
      setModalErr(err instanceof Error ? err.message : 'Stock update failed');
    }
  };

  const handleCreateDraftFromModal = async () => {
    if (!selectedItem) return;
    setModalErr(null);
    try {
      const res = await api.createPurchase({
        brand: selectedItem.brand,
        item_name: selectedItem.name,
        variant: selectedItem.variant,
        pack_size: selectedItem.pack_size,
        quantity: Number(orderQty),
        unit: selectedItem.unit,
        supplier: selectedItem.supplier_name,
      });
      setModalMsg(`Created draft ${res.request.id} (${res.request.quantity} ${res.request.unit}) — awaiting confirmation.`);
      onDataChanged();
    } catch (err) {
      setModalErr(err instanceof Error ? err.message : 'Could not draft order');
    }
  };

  const qLower = query.trim().toLowerCase();
  const matchingNavs = qLower
    ? NAV_SHORTCUTS.filter((n) => `${n.label} ${n.keywords}`.toLowerCase().includes(qLower))
    : NAV_SHORTCUTS.slice(0, 4);

  return (
    <>
      <div ref={containerRef} style={{ position: 'relative', width: '100%', zIndex: 35 }}>
        <GlassPanel
          style={{
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            borderRadius: 22,
          }}
        >
          <div style={{ position: 'relative', flex: '1 1 260px', display: 'flex', alignItems: 'center' }}>
            <Search
              size={16}
              style={{ position: 'absolute', left: 14, color: 'var(--text-muted)', pointerEvents: 'none' }}
            />
            <input
              ref={inputRef}
              type="text"
              aria-label="Global product and quick navigation search"
              className="lg-input lg-input-pill"
              style={{ paddingLeft: 40, paddingRight: 88, paddingTop: 9, paddingBottom: 9, fontSize: 13.5 }}
              placeholder={t('searchPlaceholder')}
              value={query}
              onFocus={() => setOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                style={{
                  position: 'absolute',
                  right: 54,
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  color: 'var(--text-muted)',
                  display: 'flex',
                }}
              >
                <X size={15} />
              </button>
            )}
            <span
              style={{
                position: 'absolute',
                right: 12,
                fontSize: 11,
                fontWeight: 600,
                padding: '2px 7px',
                borderRadius: 8,
                background: 'var(--glass-bg-subtle)',
                border: '1px solid var(--glass-border)',
                color: 'var(--text-muted)',
                pointerEvents: 'none',
              }}
            >
              Ctrl+K
            </span>
          </div>

          <GlassButton
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onNavigate('sales')}
            title="Open Quick Sale voice and manual entry"
          >
            <ShoppingBag size={15} /> Quick Sale
          </GlassButton>
        </GlassPanel>

        {open && (
          <GlassPanel
            prism
            style={{
              position: 'absolute',
              top: 'calc(100% + 8px)',
              left: 0,
              right: 0,
              padding: 16,
              maxHeight: '72vh',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              zIndex: 50,
            }}
          >
            {/* Compact Filters */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                aria-label="Search filter brand"
                className="lg-select"
                style={{ width: 'auto', minWidth: 130, padding: '6px 10px', fontSize: 12 }}
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
              >
                <option value="all">All Brands</option>
                {(result?.facets.brands || []).map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>

              <select
                aria-label="Search filter category"
                className="lg-select"
                style={{ width: 'auto', minWidth: 145, padding: '6px 10px', fontSize: 12 }}
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="all">All Categories</option>
                {(result?.facets.categories || []).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>

              <select
                aria-label="Search filter supplier"
                className="lg-select"
                style={{ width: 'auto', minWidth: 145, padding: '6px 10px', fontSize: 12 }}
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value)}
              >
                <option value="all">All Suppliers</option>
                {(result?.facets.suppliers || []).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>

              <select
                aria-label="Search filter pack size"
                className="lg-select"
                style={{ width: 'auto', minWidth: 120, padding: '6px 10px', fontSize: 12 }}
                value={packSizeFilter}
                onChange={(e) => setPackSizeFilter(e.target.value)}
              >
                <option value="all">All Sizes</option>
                {(result?.facets.packSizes || []).map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>

              <select
                aria-label="Search filter availability"
                className="lg-select"
                style={{ width: 'auto', minWidth: 135, padding: '6px 10px', fontSize: 12 }}
                value={availabilityFilter}
                onChange={(e) => setAvailabilityFilter(e.target.value)}
              >
                <option value="all">All Stock States</option>
                <option value="low">Low Stock</option>
                <option value="out">Out of Stock</option>
                <option value="available">Available</option>
                <option value="expiring">Expiring / Expired</option>
              </select>

              {(brandFilter !== 'all' ||
                categoryFilter !== 'all' ||
                supplierFilter !== 'all' ||
                packSizeFilter !== 'all' ||
                availabilityFilter !== 'all') && (
                <GlassButton
                  type="button"
                  size="sm"
                  variant="glass"
                  onClick={() => {
                    setBrandFilter('all');
                    setCategoryFilter('all');
                    setSupplierFilter('all');
                    setPackSizeFilter('all');
                    setAvailabilityFilter('all');
                  }}
                >
                  Reset Filters
                </GlassButton>
              )}
            </div>

            {/* Recent Searches */}
            {!query.trim() && recent.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <Clock size={12} /> Recent Searches
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void api.clearSearchHistory().then(() => setRecent([]));
                    }}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 11.5, color: 'var(--primary-blue)', fontWeight: 600 }}
                  >
                    Clear
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {recent.map((r) => (
                    <GlassButton key={r.query} type="button" size="sm" variant="glass" onClick={() => setQuery(r.query)}>
                      {r.query}
                    </GlassButton>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Navigation */}
            {matchingNavs.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)' }}>Jump to:</span>
                {matchingNavs.map((n) => (
                  <GlassButton
                    key={n.tab}
                    type="button"
                    size="sm"
                    variant="glass"
                    onClick={() => {
                      onNavigate(n.tab);
                      setOpen(false);
                    }}
                  >
                    {n.label}
                  </GlassButton>
                ))}
              </div>
            )}

            {/* Typo Suggestions */}
            {result?.fuzzyUsed && (
              <div style={{ fontSize: 12, color: 'var(--text-slate)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={13} color="var(--primary-blue)" />
                Showing closest matches for “{query}”.
              </div>
            )}

            {/* Product Results */}
            {loading && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Searching catalogue...</div>}

            {!loading && result && result.items.length === 0 && (
              <div className="lg-subpanel" style={{ padding: 14, fontSize: 13 }}>
                No products matched your search.
                {result.suggestions.length > 0 && (
                  <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span style={{ color: 'var(--text-muted)' }}>Did you mean:</span>
                    {result.suggestions.map((sug) => (
                      <GlassButton key={sug} type="button" size="sm" variant="secondary" onClick={() => setQuery(sug)}>
                        {sug}
                      </GlassButton>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!loading && result && result.items.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Showing {result.items.length} of {result.total} matching SKUs
                </div>
                {result.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openProductDetail(item)}
                    className="lg-subpanel"
                    style={{
                      padding: '10px 14px',
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        <GlassBadge tone="blue" style={{ padding: '1px 7px', fontSize: 11 }}>{item.brand}</GlassBadge>
                        <span style={{ fontWeight: 700, fontSize: 13.5 }}>{item.name}</span>
                        {item.pack_size && (
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>({item.pack_size})</span>
                        )}
                        {(item.expiring_soon || item.is_expired) && (
                          <GlassBadge tone="amber" style={{ padding: '1px 7px', fontSize: 10.5 }}>
                            {item.is_expired ? 'Expired' : 'Expiring Soon'}
                          </GlassBadge>
                        )}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                        {item.category} · Supplier: {item.supplier_name || 'Unassigned'} · SKU: {item.sku}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <GlassBadge tone={item.status === 'Available' ? 'emerald' : item.status === 'Low Stock' ? 'amber' : 'rose'}>
                        {item.quantity} {item.unit}
                      </GlassBadge>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </GlassPanel>
        )}
      </div>

      {/* PRODUCT DETAIL MODAL */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Product details"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 80,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <GlassPanel prism style={{ width: 'min(620px, 100%)', maxHeight: '90vh', overflowY: 'auto', padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <GlassBadge tone="blue">{selectedItem.brand}</GlassBadge>
                  <h2 style={{ fontSize: 21, fontWeight: 700 }}>{selectedItem.name}</h2>
                  <GlassBadge tone={selectedItem.status === 'Available' ? 'emerald' : selectedItem.status === 'Low Stock' ? 'amber' : 'rose'}>
                    {selectedItem.status}
                  </GlassBadge>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                  {[selectedItem.variant, selectedItem.pack_size, selectedItem.category].filter(Boolean).join(' · ')}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close product modal"
                onClick={() => setSelectedItem(null)}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-navy)' }}
              >
                <X size={18} />
              </button>
            </div>

            {modalErr && <GlassBadge tone="rose">{modalErr}</GlassBadge>}
            {modalMsg && <GlassBadge tone="emerald">{modalMsg}</GlassBadge>}

            <div className="lg-subpanel" style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Product SKU</div>
                <div className="mono" style={{ fontWeight: 700, fontSize: 12.5 }}>
                  {selectedItem.sku || selectedItem.id}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Current Stock</div>
                {editingStock ? (
                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    <input
                      type="number"
                      min={0}
                      className="lg-input"
                      style={{ width: 85, padding: '5px 8px' }}
                      value={editQty}
                      onChange={(e) => setEditQty(e.target.value)}
                    />
                    <GlassButton size="sm" variant="primary" onClick={() => void handleSaveInlineStock()}>
                      <Check size={13} /> Save
                    </GlassButton>
                  </div>
                ) : (
                  <div style={{ fontWeight: 700, fontSize: 16 }}>
                    {selectedItem.quantity} {selectedItem.unit}{' '}
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>(Min {selectedItem.min_stock})</span>
                  </div>
                )}
              </div>

              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Primary Supplier</div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{selectedItem.supplier_name || 'Unassigned'}</div>
              </div>

              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Pricing</div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>
                  Rate ₹{selectedItem.purchase_price ?? '—'} · MRP ₹{selectedItem.selling_price ?? '—'}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Batch & Expiry</div>
                <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                  {selectedItem.batch_number || 'No batch'} · {selectedItem.expiry_date || 'No expiry set'}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>FSSAI Status</div>
                <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                  {selectedItem.fssai_licence ? `${selectedItem.fssai_licence} (${selectedItem.fssai_status})` : selectedItem.fssai_status || 'Unverified'}
                </div>
              </div>
            </div>

            {(selectedItem.expiring_soon || selectedItem.is_expired) && (
              <div className="lg-subpanel" style={{ padding: '10px 14px', background: 'var(--surface-warning)', color: 'var(--text-warning)', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                <AlertTriangle size={16} />
                <span>
                  {selectedItem.is_expired
                    ? `Batch ${selectedItem.batch_number || ''} expired on ${selectedItem.expiry_date}. Inspect shelf stock immediately.`
                    : `Expiring soon (${selectedItem.expiry_date}). Prioritize sale or stock rotation.`}
                </span>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <GlassButton size="sm" variant="glass" onClick={() => setEditingStock((v) => !v)}>
                  <Edit3 size={14} /> {editingStock ? 'Cancel Edit' : 'Edit Stock'}
                </GlassButton>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="number"
                    min={1}
                    aria-label="Draft order quantity"
                    className="lg-input"
                    style={{ width: 72, padding: '6px 10px' }}
                    value={orderQty}
                    onChange={(e) => setOrderQty(e.target.value)}
                  />
                  <GlassButton size="sm" variant="primary" onClick={() => void handleCreateDraftFromModal()}>
                    <ShoppingCart size={14} /> Draft Order
                  </GlassButton>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <GlassButton
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    onNavigate('inventory');
                    setSelectedItem(null);
                  }}
                >
                  <Package size={14} /> Inventory
                </GlassButton>
                <GlassButton
                  size="sm"
                  variant="glass"
                  onClick={() => {
                    onNavigate('purchases');
                    setSelectedItem(null);
                  }}
                >
                  <Truck size={14} /> Suppliers / POs
                </GlassButton>
              </div>
            </div>
          </GlassPanel>
        </div>
      )}
    </>
  );
};
