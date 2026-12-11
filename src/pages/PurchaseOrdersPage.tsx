import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel, SegmentedTabs } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type {
  BrandPreferenceInfo,
  InventoryItem,
  NavTab,
  PurchaseRequest,
  ReceiverRecord,
  SmartReorderRow,
  SupplierCatalogEntry,
  SupplierRecord,
} from '../types';
import { GoodsReceivedPage } from './GoodsReceivedPage';

interface PurchaseOrdersPageProps {
  refreshTick: number;
  initialStatusFilter?: string;
  onDataChanged: () => void;
  onNavigate?: (tab: NavTab) => void;
}

const STATUS_TONE: Record<string, 'neutral' | 'amber' | 'emerald' | 'cyan' | 'rose'> = {
  Draft: 'neutral',
  'Awaiting Confirmation': 'amber',
  Confirmed: 'emerald',
  Sent: 'cyan',
  Accepted: 'cyan',
  Dispatched: 'cyan',
  Delivered: 'emerald',
  'Partially Received': 'amber',
  Received: 'emerald',
  'Delivery Discrepancy': 'rose',
  Cancelled: 'rose',
};

export const PurchaseOrdersPage: React.FC<PurchaseOrdersPageProps> = ({
  refreshTick,
  initialStatusFilter,
  onDataChanged,
  onNavigate,
}) => {
  const { t, tc, formatINR } = useLanguage();
  const [subTab, setSubTab] = useState<'orders' | 'reorder' | 'receiving' | 'suppliers'>('orders');
  const [brandWarning, setBrandWarning] = useState<BrandPreferenceInfo | null>(null);
  const [reorderRows, setReorderRows] = useState<SmartReorderRow[]>([]);
  const [reorderQtyMap, setReorderQtyMap] = useState<Record<string, number>>({});
  const [reorderChecked, setReorderChecked] = useState<Record<string, boolean>>({});
  const [reorderBusy, setReorderBusy] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [requests, setRequests] = useState<PurchaseRequest[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [receivers, setReceivers] = useState<ReceiverRecord[]>([]);

  const [statusFilter, setStatusFilter] = useState(initialStatusFilter || 'all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Edit quantity state
  const [editingQty, setEditingQty] = useState(false);
  const [qtyInput, setQtyInput] = useState('');

  // Exact-brand New Request state
  const [showCreate, setShowCreate] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState('Aashirvaad');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [selectedSupplierName, setSelectedSupplierName] = useState('');
  const [selectedReceiverName, setSelectedReceiverName] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [newQty, setNewQty] = useState('5');

  // Suppliers tab state
  const [supSearch, setSupSearch] = useState('');
  const [selectedSupId, setSelectedSupId] = useState<string | null>(null);
  const [supCatalog, setSupCatalog] = useState<SupplierCatalogEntry[]>([]);
  const [showAddSup, setShowAddSup] = useState(false);
  const [editingSupId, setEditingSupId] = useState<string | null>(null);
  const [confirmDeleteSupId, setConfirmDeleteSupId] = useState<string | null>(null);
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supLocation, setSupLocation] = useState('');
  const [supChannel, setSupChannel] = useState('WhatsApp');
  const [supDelivery, setSupDelivery] = useState('');
  const [linkProductId, setLinkProductId] = useState('');
  const [linkRate, setLinkRate] = useState('');

  useEffect(() => {
    if (initialStatusFilter) setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([api.purchases(statusFilter), api.inventory(), api.suppliers(supSearch), api.receivers()])
      .then(([pRes, iRes, sRes, rRes]) => {
        if (!active) return;
        setRequests(pRes.requests);
        setItems(iRes.items);
        setBrands(iRes.brands);
        setSuppliers(sRes.suppliers);
        setReceivers(rRes.receivers);
        if (!selectedReceiverName && rRes.receivers.length > 0) {
          const defRec = rRes.receivers.find((r) => r.is_default === 1) || rRes.receivers[0];
          setSelectedReceiverName(defRec.receiver_name);
        }
        if (!selectedId && pRes.requests.length > 0) setSelectedId(pRes.requests[0].id);
        if (!selectedSupId && sRes.suppliers.length > 0) setSelectedSupId(sRes.suppliers[0].id);
        setError(null);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load orders & suppliers');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter, supSearch, refreshTick]);

  useEffect(() => {
    if (!selectedSupId) return;
    api
      .supplierCatalog(selectedSupId)
      .then((res) => setSupCatalog(res.items))
      .catch(() => setSupCatalog([]));
  }, [selectedSupId, refreshTick]);

  const loadReorderList = () => {
    api
      .reorderList()
      .then((res) => {
        setReorderRows(res.items);
        const qtyInit: Record<string, number> = {};
        const checkInit: Record<string, boolean> = {};
        res.items.forEach((row) => {
          qtyInit[row.inventory_id] = row.suggested_qty;
          checkInit[row.inventory_id] = row.suggested_qty > 0 && row.already_ordered_qty === 0;
        });
        setReorderQtyMap(qtyInit);
        setReorderChecked(checkInit);
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    if (subTab === 'reorder') {
      loadReorderList();
    }
  }, [subTab, refreshTick]);

  const brandProducts = items.filter((i) => i.brand === selectedBrand);
  const chosenProduct = brandProducts.find((p) => p.id === selectedProductId) || brandProducts[0] || null;

  useEffect(() => {
    if (chosenProduct) {
      setSelectedProductId(chosenProduct.id);
      setSelectedSupplierName(chosenProduct.supplier_name || '');
    }
  }, [selectedBrand, chosenProduct?.id]);

  const selected = requests.find((r) => r.id === selectedId) || requests[0] || null;
  const selectedSupplier = suppliers.find((s) => s.id === selectedSupId) || suppliers[0] || null;

  useEffect(() => {
    if (selected) {
      setQtyInput(String(selected.quantity));
      setEditingQty(false);
    }
  }, [selected?.id, selected?.quantity]);

  const handleCreateExactDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosenProduct) return;
    setError(null);
    try {
      const res = await api.createPurchase({
        brand: chosenProduct.brand,
        item_name: chosenProduct.name,
        variant: chosenProduct.variant,
        pack_size: chosenProduct.pack_size,
        quantity: Number(newQty),
        unit: chosenProduct.unit,
        supplier: selectedSupplierName || undefined,
        receiver_name: selectedReceiverName || undefined,
        requested_delivery_date: deliveryDate || undefined,
      });
      setSelectedId(res.request.id);
      setShowCreate(false);
      setBrandWarning(res.brand_preference?.differsFromUsual ? res.brand_preference : null);
      setBanner(
        `Draft ${res.request.id} created for ${res.request.quantity} ${res.request.unit} of ${res.request.brand} ${res.request.item_name} (${res.request.pack_size}) — Awaiting Confirmation.`
      );
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create exact brand draft');
    }
  };

  const handleSaveQty = async () => {
    if (!selected) return;
    setError(null);
    try {
      await api.editPurchase(selected.id, { quantity: Number(qtyInput), unit: selected.unit });
      setEditingQty(false);
      setBanner(`Updated ${selected.id} quantity to ${qtyInput} ${selected.unit}.`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not edit quantity');
    }
  };

  const handleConfirm = async () => {
    if (!selected) return;
    setError(null);
    try {
      const res = await api.confirmPurchase(selected.id);
      setBrandWarning(null);
      setBanner(
        `Confirmed ${res.request.id} (${res.request.brand} ${res.request.item_name}) for ${res.request.supplier_name}. Supplier notification: simulated.`
      );
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Confirmation failed');
    }
  };

  const handleCancel = async () => {
    if (!selected) return;
    setError(null);
    try {
      await api.cancelPurchase(selected.id);
      setBanner(`Cancelled ${selected.id}.`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancellation failed');
    }
  };

  const handleMarkSent = async () => {
    if (!selected) return;
    setError(null);
    try {
      await api.markPurchaseSent(selected.id);
      setBanner(`Marked ${selected.id} as Sent (Simulated demo dispatch).`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark sent');
    }
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      if (editingSupId) {
        await api.updateSupplier(editingSupId, {
          name: supName,
          phone: supPhone,
          location: supLocation,
          channel: supChannel,
          delivery_info: supDelivery,
        });
        setBanner('Supplier updated.');
      } else {
        const res = await api.addSupplier({
          name: supName,
          phone: supPhone,
          location: supLocation || 'Wholesale Market',
          channel: supChannel,
          delivery_info: supDelivery,
        });
        setSelectedSupId(res.supplier.id);
        setBanner('Supplier added.');
      }
      setShowAddSup(false);
      setEditingSupId(null);
      setSupName('');
      setSupPhone('');
      setSupLocation('');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save supplier');
    }
  };

  const handleDeleteSupplier = async (id: string) => {
    setError(null);
    try {
      await api.deleteSupplier(id);
      setConfirmDeleteSupId(null);
      setBanner('Supplier deleted.');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete supplier');
    }
  };

  const handleAddToSupplierCatalog = async () => {
    if (!selectedSupplier || !linkProductId) return;
    setError(null);
    try {
      await api.addToSupplierCatalog(selectedSupplier.id, {
        inventory_id: linkProductId,
        purchase_rate: linkRate ? Number(linkRate) : null,
        moq: 2,
      });
      setLinkRate('');
      const res = await api.supplierCatalog(selectedSupplier.id);
      setSupCatalog(res.items);
      setBanner(`Added product to ${selectedSupplier.name}'s catalogue.`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update supplier catalogue');
    }
  };

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <h1 className="lg-page-title">{t('purchases')}</h1>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <SegmentedTabs
            value={subTab}
            onChange={setSubTab}
            options={[
              { value: 'orders', label: t('orders') },
              { value: 'reorder', label: t('reorderList') },
              { value: 'receiving', label: 'OTP' },
              { value: 'suppliers', label: t('suppliers') },
            ]}
          />
          {subTab === 'orders' ? (
            <GlassButton variant="primary" onClick={() => setShowCreate((v) => !v)}>
              <Plus size={15} /> {t('createOrder')}
            </GlassButton>
          ) : subTab === 'reorder' ? null : (
            <GlassButton
              variant="primary"
              onClick={() => {
                setEditingSupId(null);
                setSupName('');
                setSupPhone('');
                setSupLocation('');
                setShowAddSup((v) => !v);
              }}
            >
              <Plus size={15} /> {t('addSupplier')}
            </GlassButton>
          )}
        </div>
      </div>

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {brandWarning?.differsFromUsual && (
        <GlassPanel
          data-testid="alternative-brand-warning"
          style={{
            padding: '12px 16px',
            borderColor: 'rgba(245, 158, 11, 0.45)',
            background: 'rgba(245, 158, 11, 0.1)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontSize: 13.5, fontWeight: 600 }}>
            {t('preferredBrand')}: <strong>{brandWarning.usualBrand}</strong> — {brandWarning.warningMessage}
          </div>
          <GlassButton size="sm" variant="glass" onClick={() => setBrandWarning(null)}>
            {t('close')}
          </GlassButton>
        </GlassPanel>
      )}
      {banner && (
        <GlassPanel style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 13.5, fontWeight: 500 }}>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-navy)' }}>
            <X size={15} />
          </button>
        </GlassPanel>
      )}

      {/* SUBTAB 1B: SMART AUTOMATIC REORDER LIST */}
      {subTab === 'reorder' && (
        <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h2 className="lg-section-title">{t('reorderList')} ({reorderRows.length})</h2>
            <GlassButton
              variant="primary"
              disabled={reorderBusy || reorderRows.filter((r) => reorderChecked[r.inventory_id] && (reorderQtyMap[r.inventory_id] || 0) > 0).length === 0}
              onClick={async () => {
                setReorderBusy(true);
                setError(null);
                try {
                  const chosen = reorderRows
                    .filter((r) => reorderChecked[r.inventory_id] && (reorderQtyMap[r.inventory_id] || 0) > 0)
                    .map((r) => ({
                      inventory_id: r.inventory_id,
                      quantity: Number(reorderQtyMap[r.inventory_id] || r.suggested_qty),
                      supplier_name: r.preferred_supplier,
                    }));
                  const res = await api.confirmReorderList(chosen);
                  setBanner(`Created ${res.created} orders${res.skippedDuplicates.length > 0 ? ` (${res.skippedDuplicates.length} skipped — open PO exists)` : ''}.`);
                  loadReorderList();
                  onDataChanged();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Reorder confirmation failed');
                } finally {
                  setReorderBusy(false);
                }
              }}
            >
              <CheckCircle2 size={14} /> {t('confirm')} ({reorderRows.filter((r) => reorderChecked[r.inventory_id]).length})
            </GlassButton>
          </div>

          {reorderRows.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
              All items are sufficiently stocked above threshold.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="lg-table lg-table-responsive">
                <thead>
                  <tr>
                    <th></th>
                    <th>{t('productName')}</th>
                    <th>{t('preferredBrand')}</th>
                    <th>{t('quantity')}</th>
                    <th>{t('supplier')}</th>
                    <th>{t('reorder')}</th>
                    <th>{t('status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {reorderRows.map((row) => (
                    <tr key={row.inventory_id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={Boolean(reorderChecked[row.inventory_id])}
                          onChange={(e) => setReorderChecked((m) => ({ ...m, [row.inventory_id]: e.target.checked }))}
                        />
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{row.brand} {row.product_name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {tc(row.category)} · {row.pack_size || row.unit}
                          {row.alternative_brands.length > 0 && (
                            <> · Alt: {row.alternative_brands.slice(0, 2).map((a) => `${a.brand} (${a.fssai_status === 'Verified by Owner' ? 'Verified' : 'Not verified'})`).join(', ')}</>
                          )}
                        </div>
                      </td>
                      <td>
                        <GlassBadge tone={row.preferred_brand === row.brand ? 'emerald' : 'amber'}>
                          {row.preferred_brand}
                        </GlassBadge>
                      </td>
                      <td>
                        <strong>{row.current_stock} / {row.min_stock} {row.unit}</strong>
                        {row.estimated_stockout_date && (
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Out: {row.estimated_stockout_date}</div>
                        )}
                      </td>
                      <td>{row.preferred_supplier}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <input
                            type="number"
                            min={0}
                            className="lg-input"
                            style={{ width: 82, padding: '6px 8px' }}
                            value={reorderQtyMap[row.inventory_id] ?? row.suggested_qty}
                            onChange={(e) => setReorderQtyMap((m) => ({ ...m, [row.inventory_id]: Number(e.target.value) }))}
                          />
                          <span style={{ fontSize: 12 }}>{row.unit}</span>
                          {row.unit_cost != null && (
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              {formatINR(row.unit_cost * (reorderQtyMap[row.inventory_id] ?? row.suggested_qty))}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        {row.already_ordered_qty > 0 ? (
                          <GlassBadge tone="cyan">Open PO: {row.already_ordered_qty} {row.unit}</GlassBadge>
                        ) : (
                          <GlassBadge tone="amber">{t('lowStock')}</GlassBadge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </GlassPanel>
      )}

      {/* SUBTAB 1: PURCHASE REQUESTS */}
      {subTab === 'orders' && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flex: '1 1 240px' }}>
              {initialStatusFilter && initialStatusFilter !== 'all' && onNavigate && (
                <GlassButton size="sm" variant="glass" onClick={() => onNavigate('overview')}>
                  ← Back
                </GlassButton>
              )}
              <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}>
                <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  className="lg-input lg-input-pill"
                  style={{ paddingLeft: 34, paddingTop: 7, paddingBottom: 7, fontSize: 13 }}
                  placeholder="Search order ID, item, or supplier..."
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                />
              </div>
            </div>
            <SegmentedTabs
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: t('all') },
                { value: 'pending', label: t('pendingOrders') },
                { value: 'Accepted', label: t('Accepted') },
                { value: 'Dispatched', label: t('Dispatched') },
                { value: 'Delivered', label: t('Delivered') },
                { value: 'completed', label: t('completedOrders') },
                { value: 'Cancelled', label: t('Cancelled') },
              ]}
            />
          </div>

          {showCreate && (
            <GlassPanel style={{ padding: 20 }}>
              <form onSubmit={handleCreateExactDraft} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>Draft Exact Brand & Variant Purchase Request</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>1. Exact Brand</label>
                    <select className="lg-select" value={selectedBrand} onChange={(e) => setSelectedBrand(e.target.value)}>
                      {brands.map((b) => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>2. Product, Variant & Pack Size</label>
                    <select className="lg-select" value={chosenProduct?.id || ''} onChange={(e) => setSelectedProductId(e.target.value)}>
                      {brandProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.variant || 'Standard'} · {p.pack_size})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>3. Supplier</label>
                    <select className="lg-select" value={selectedSupplierName} onChange={(e) => setSelectedSupplierName(e.target.value)}>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.name}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                      4. Quantity ({chosenProduct?.unit || 'packets'})
                    </label>
                    <input type="number" min={1} className="lg-input" value={newQty} onChange={(e) => setNewQty(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>5. Delivery Receiver</label>
                    <select className="lg-select" value={selectedReceiverName} onChange={(e) => setSelectedReceiverName(e.target.value)}>
                      <option value="">Default Shop Receiver</option>
                      {receivers.map((r) => (
                        <option key={r.id} value={r.receiver_name}>
                          {r.receiver_name} ({r.city} {r.pin_code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>6. Delivery Date (Optional)</label>
                    <input type="date" className="lg-input" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} />
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {chosenProduct
                      ? `Exact match check enforced against ${selectedSupplierName || 'supplier'}'s catalogue · Demo rate: ₹${chosenProduct.purchase_price ?? '—'}/${chosenProduct.unit}`
                      : ''}
                  </span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <GlassButton type="button" variant="glass" onClick={() => setShowCreate(false)}>Cancel</GlassButton>
                    <GlassButton type="submit" variant="primary">Create Draft</GlassButton>
                  </div>
                </div>
              </form>
            </GlassPanel>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 20, alignItems: 'start' }}>
            <GlassPanel style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {loading && <div style={{ padding: 20, fontSize: 13.5, color: 'var(--text-muted)' }}>Loading purchase requests...</div>}
              {!loading && requests.length === 0 && (
                <div style={{ padding: 24, textAlign: 'center', fontSize: 13.5, color: 'var(--text-muted)' }}>
                  No purchase requests in this status.
                </div>
              )}

              {requests
                .filter((r) => {
                  const q = orderSearch.trim().toLowerCase();
                  if (!q) return true;
                  return `${r.id} ${r.brand} ${r.item_name} ${r.supplier_name}`.toLowerCase().includes(q);
                })
                .map((req) => {
                const active = selected?.id === req.id;
                return (
                  <button
                    key={req.id}
                    type="button"
                    onClick={() => setSelectedId(req.id)}
                    className="lg-subpanel"
                    style={{
                      padding: '14px 16px',
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                      background: active ? 'var(--surface-row-active)' : undefined,
                      borderColor: active ? 'var(--primary-blue)' : undefined,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="mono" style={{ fontWeight: 700, fontSize: 12.5 }}>{req.id}</span>
                        {req.brand && <GlassBadge tone="blue" style={{ padding: '1px 8px', fontSize: 11 }}>{req.brand}</GlassBadge>}
                        <span style={{ fontWeight: 700, fontSize: 14.5 }}>{req.item_name}</span>
                      </div>
                      <GlassBadge tone={STATUS_TONE[req.status] || 'neutral'}>{t(req.status)}</GlassBadge>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--text-slate)' }}>
                      <span>
                        <strong>{req.quantity} {req.unit}</strong> {req.pack_size ? `(${req.pack_size})` : ''} · {req.supplier_name}
                      </span>
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {new Date(req.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </button>
                );
              })}
            </GlassPanel>

            <GlassPanel prism style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
              {!selected ? (
                <div style={{ padding: 24, textAlign: 'center', fontSize: 13.5, color: 'var(--text-muted)' }}>
                  Select a purchase request to review exact brand, pack size, pricing, and confirmation.
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {selected.brand && <GlassBadge tone="blue">{selected.brand}</GlassBadge>}
                        <h2 style={{ fontSize: 20, fontWeight: 700 }}>{selected.item_name}</h2>
                        <GlassBadge className="mono">{selected.id}</GlassBadge>
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                        Created {new Date(selected.created_at).toLocaleString()} · Source: {selected.source}
                      </div>
                    </div>
                    <GlassBadge tone={STATUS_TONE[selected.status] || 'neutral'}>{t(selected.status)}</GlassBadge>
                  </div>

                  <div className="lg-subpanel" style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Variant & Pack Size</div>
                      <div style={{ fontWeight: 700, marginTop: 2 }}>
                        {[selected.variant, selected.pack_size].filter(Boolean).join(' · ') || 'Standard'}
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Supplier</div>
                      <div style={{ fontWeight: 700, marginTop: 2 }}>{selected.supplier_name}</div>
                    </div>

                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Quantity</div>
                      {editingQty ? (
                        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                          <input
                            type="number"
                            min={1}
                            className="lg-input"
                            style={{ width: 92, padding: '6px 10px' }}
                            value={qtyInput}
                            onChange={(e) => setQtyInput(e.target.value)}
                          />
                          <GlassButton size="sm" variant="primary" onClick={() => void handleSaveQty()}>Save</GlassButton>
                        </div>
                      ) : (
                        <div style={{ fontSize: 17, fontWeight: 700, marginTop: 2 }}>
                          {selected.quantity} {selected.unit}
                          {selected.total_measure && selected.total_measure !== `${selected.quantity} ${selected.unit}` && (
                            <span style={{ fontSize: 12.5, color: 'var(--text-muted)', marginLeft: 6 }}>
                              (Total: {selected.total_measure})
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Purchase Estimate (Demo Rate)</div>
                      <div style={{ fontWeight: 700, marginTop: 2 }}>
                        {selected.unit_price !== null && selected.unit_price !== undefined
                          ? `₹${selected.unit_price} × ${selected.quantity} = ₹${selected.total_amount}`
                          : 'Rate not set'}
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Supplier Notification</div>
                      <div style={{ fontSize: 13, fontWeight: 600, marginTop: 2 }}>
                        {selected.supplier_notification_status === 'simulated_sent'
                          ? 'Simulated (Demo WhatsApp/SMS)'
                          : 'Not Sent (Awaiting Owner Approval)'}
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Delivery Receiver & Address</div>
                      <div style={{ fontSize: 13, fontWeight: 600, marginTop: 2 }}>
                        {selected.receiver_name || 'Main Shop (Default)'}
                        {selected.requested_delivery_date ? ` · Due ${selected.requested_delivery_date}` : ''}
                      </div>
                      {selected.delivery_address && (
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>{selected.delivery_address}</div>
                      )}
                    </div>
                  </div>

                  {selected.supplier_notification_status === 'simulated_sent' && (
                    <div
                      className="lg-subpanel"
                      style={{
                        padding: '12px 14px',
                        background: 'var(--surface-info)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 10,
                        fontSize: 12.5,
                      }}
                    >
                      <span>
                        <strong>WhatsApp/SMS Sent to {selected.supplier_name} (Simulated):</strong> “Order {selected.id}: {selected.quantity} {selected.unit} {selected.brand} {selected.item_name} ({selected.pack_size || 'Standard'}).”
                        {selected.delivery_otp ? ` · Delivery OTP: ${selected.delivery_otp}` : ''}
                        {selected.expected_delivery_time ? ` · ETA: ${selected.expected_delivery_time}` : ''}
                      </span>
                      <GlassButton size="sm" variant="glass" onClick={() => window.print()}>
                        Print PO
                      </GlassButton>
                    </div>
                  )}

                  {['Draft', 'Awaiting Confirmation'].includes(selected.status) && (
                    <div
                      className="lg-subpanel"
                      style={{
                        padding: '12px 14px',
                        background: 'var(--surface-warning)',
                        color: 'var(--text-warning)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        fontSize: 12.5,
                      }}
                    >
                      <ShieldCheck size={17} />
                      <span>
                        <strong>Validation:</strong> Nothing is dispatched to {selected.supplier_name} until you explicitly confirm this exact brand request.
                      </span>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {selected.supplier_notification_status === 'simulated_sent' && (
                    <div
                      className="lg-subpanel"
                      style={{
                        padding: '12px 14px',
                        background: 'var(--surface-info)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 10,
                        fontSize: 12.5,
                      }}
                    >
                      <span>
                        <strong>WhatsApp/SMS Sent to {selected.supplier_name} (Simulated):</strong> “Order {selected.id}: {selected.quantity} {selected.unit} {selected.brand} {selected.item_name} ({selected.pack_size || 'Standard'}).”
                        {selected.delivery_otp ? ` · Delivery OTP: ${selected.delivery_otp}` : ''}
                        {selected.expected_delivery_time ? ` · ETA: ${selected.expected_delivery_time}` : ''}
                      </span>
                      <GlassButton size="sm" variant="glass" onClick={() => window.print()}>
                        Print PO
                      </GlassButton>
                    </div>
                  )}

                  {['Draft', 'Awaiting Confirmation'].includes(selected.status) && (
                      <>
                        <GlassButton variant="primary" onClick={() => void handleConfirm()}>
                          <CheckCircle2 size={15} /> Confirm Request
                        </GlassButton>
                        <GlassButton variant="glass" onClick={() => setEditingQty((v) => !v)}>
                          <Edit3 size={15} /> {editingQty ? 'Close Edit' : 'Edit Quantity'}
                        </GlassButton>
                        <GlassButton variant="danger" onClick={() => void handleCancel()}>
                          <XCircle size={15} /> Cancel Request
                        </GlassButton>
                      </>
                    )}
                    {(selected.status === 'Confirmed' || selected.status === 'Sent' || selected.status === 'Partially Received') && (
                      <>
                        {selected.status === 'Confirmed' && (
                          <GlassButton variant="secondary" onClick={() => void handleMarkSent()}>
                            <Send size={15} /> Simulate Supplier Dispatch (Demo)
                          </GlassButton>
                        )}
                        {onNavigate && (
                          <GlassButton variant="primary" onClick={() => setSubTab('receiving')}>
                            <Truck size={15} /> Record Delivery Received (GRN)
                          </GlassButton>
                        )}
                      </>
                    )}
                  </div>
                </>
              )}
            </GlassPanel>
          </div>
        </>
      )}

      {/* SUBTAB: GOODS RECEIVED (OTP) */}
      {subTab === 'receiving' && (
        <GoodsReceivedPage refreshTick={refreshTick} onDataChanged={onDataChanged} />
      )}

      {/* SUBTAB 2: SUPPLIERS & SUPPLIER CATALOGUES */}
      {subTab === 'suppliers' && (
        <>
          <GlassPanel style={{ padding: 14, display: 'flex', gap: 10, alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
              />
              <input
                className="lg-input lg-input-pill"
                style={{ paddingLeft: 38 }}
                placeholder="Search suppliers by name, market, or product..."
                value={supSearch}
                onChange={(e) => setSupSearch(e.target.value)}
              />
            </div>
          </GlassPanel>

          {showAddSup && (
            <GlassPanel style={{ padding: 20 }}>
              <form onSubmit={handleSaveSupplier} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{editingSupId ? 'Edit Supplier' : 'Add Supplier'}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                  <input className="lg-input" required placeholder="Supplier Name *" value={supName} onChange={(e) => setSupName(e.target.value)} />
                  <input className="lg-input" required placeholder="Phone (+91...) *" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} />
                  <input className="lg-input" placeholder="Location / Market" value={supLocation} onChange={(e) => setSupLocation(e.target.value)} />
                  <select className="lg-select" value={supChannel} onChange={(e) => setSupChannel(e.target.value)}>
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="SMS">SMS</option>
                    <option value="Email">Email</option>
                  </select>
                  <input className="lg-input" placeholder="Delivery info" value={supDelivery} onChange={(e) => setSupDelivery(e.target.value)} />
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <GlassButton type="button" variant="glass" onClick={() => setShowAddSup(false)}>Cancel</GlassButton>
                  <GlassButton type="submit" variant="primary">Save Supplier</GlassButton>
                </div>
              </form>
            </GlassPanel>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 20, alignItems: 'start' }}>
            <GlassPanel style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {suppliers.map((s) => {
                const active = selectedSupplier?.id === s.id;
                const deleting = confirmDeleteSupId === s.id;
                return (
                  <div
                    key={s.id}
                    onClick={() => setSelectedSupId(s.id)}
                    className="lg-subpanel"
                    style={{
                      padding: '14px 16px',
                      cursor: 'pointer',
                      background: active ? 'var(--surface-row-active)' : undefined,
                      borderColor: active ? 'var(--primary-blue)' : undefined,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Truck size={15} color="var(--primary-blue)" />
                        <span style={{ fontWeight: 700, fontSize: 14.5 }}>{s.name}</span>
                      </div>
                      <GlassBadge tone="cyan">{s.catalogCount ?? 0} SKUs</GlassBadge>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {s.phone} · {s.location} · {s.channel}
                    </div>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }} onClick={(e) => e.stopPropagation()}>
                      {deleting ? (
                        <>
                          <GlassButton size="sm" variant="danger" onClick={() => void handleDeleteSupplier(s.id)}>Confirm Delete</GlassButton>
                          <GlassButton size="sm" variant="glass" onClick={() => setConfirmDeleteSupId(null)}>Keep</GlassButton>
                        </>
                      ) : (
                        <>
                          <GlassButton
                            size="sm"
                            variant="glass"
                            onClick={() => {
                              setEditingSupId(s.id);
                              setSupName(s.name);
                              setSupPhone(s.phone);
                              setSupLocation(s.location);
                              setSupChannel(s.channel);
                              setSupDelivery(s.delivery_info || '');
                              setShowAddSup(true);
                            }}
                          >
                            <Edit3 size={13} /> Edit
                          </GlassButton>
                          <GlassButton size="sm" variant="glass" onClick={() => setConfirmDeleteSupId(s.id)}>
                            <Trash2 size={13} />
                          </GlassButton>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </GlassPanel>

            <GlassPanel prism style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {!selectedSupplier ? (
                <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>Select a supplier to view their exact brand catalogue.</div>
              ) : (
                <>
                  <div>
                    <h2 style={{ fontSize: 19, fontWeight: 700 }}>{selectedSupplier.name} Catalogue</h2>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                      {selectedSupplier.delivery_info || selectedSupplier.notes || selectedSupplier.location}
                    </div>
                  </div>

                  {/* Link product to supplier catalogue */}
                  <div className="lg-subpanel" style={{ padding: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <select className="lg-select" style={{ flex: '1 1 180px' }} value={linkProductId} onChange={(e) => setLinkProductId(e.target.value)}>
                      <option value="">Add SKU to this supplier...</option>
                      {items.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.brand} {i.name} ({i.pack_size})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      className="lg-input"
                      style={{ width: 100 }}
                      placeholder="Rate ₹"
                      value={linkRate}
                      onChange={(e) => setLinkRate(e.target.value)}
                    />
                    <GlassButton size="sm" variant="secondary" onClick={() => void handleAddToSupplierCatalog()}>
                      <Plus size={13} /> Link SKU
                    </GlassButton>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 380, overflowY: 'auto' }}>
                    {supCatalog.map((sc) => (
                      <div key={sc.id} className="lg-subpanel" style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                            {sc.brand} {sc.product_name}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {sc.variant} · {sc.pack_size} · MOQ: {sc.moq} {sc.unit}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <GlassBadge tone={sc.in_stock ? 'emerald' : 'rose'}>
                            {sc.purchase_rate ? `₹${sc.purchase_rate}` : 'Rate N/A'} · {sc.in_stock ? 'In Stock' : 'Out'}
                          </GlassBadge>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </GlassPanel>
          </div>
        </>
      )}
    </div>
  );
};
