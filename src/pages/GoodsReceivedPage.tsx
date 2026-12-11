import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  PackageCheck,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel, SegmentedTabs } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { GoodsReceivedRecord, InventoryItem, PurchaseRequest } from '../types';

interface GoodsReceivedPageProps {
  refreshTick: number;
  onDataChanged: () => void;
}

export const GoodsReceivedPage: React.FC<GoodsReceivedPageProps> = ({ refreshTick, onDataChanged }) => {
  const { t } = useLanguage();
  const [records, setRecords] = useState<GoodsReceivedRecord[]>([]);
  const [pendingPOs, setPendingPOs] = useState<PurchaseRequest[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'today' | 'discrepancy'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState('');
  const [selectedInvId, setSelectedInvId] = useState('');
  const [receivedQty, setReceivedQty] = useState('10');
  const [damagedQty, setDamagedQty] = useState('0');
  const [missingQty, setMissingQty] = useState('0');
  const [deliveryOtp, setDeliveryOtp] = useState('');
  const [invoiceRef, setInvoiceRef] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');

  useEffect(() => {
    setLoading(true);
    Promise.all([api.goodsReceived(), api.inventory()])
      .then(([gRes, iRes]) => {
        setRecords(gRes.records);
        setPendingPOs(gRes.pendingPurchaseOrders);
        setInventory(iRes.items);
        if (gRes.pendingPurchaseOrders.length > 0 && !selectedPoId) {
          const po = gRes.pendingPurchaseOrders[0];
          setSelectedPoId(po.id);
          setReceivedQty(String(po.quantity));
        } else if (iRes.items.length > 0 && !selectedInvId) {
          setSelectedInvId(iRes.items[0].id);
        }
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load goods received log'))
      .finally(() => setLoading(false));
  }, [refreshTick]);

  const handlePoChange = (poId: string) => {
    setSelectedPoId(poId);
    const po = pendingPOs.find((p) => p.id === poId);
    if (po) {
      setReceivedQty(String(po.quantity));
      setDamagedQty('0');
      setMissingQty('0');
    }
  };

  const handleSubmitGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const chosenPo = pendingPOs.find((p) => p.id === selectedPoId);
    const chosenInv = inventory.find((i) => i.id === selectedInvId);

    try {
      const res = await api.recordGoodsReceived({
        purchase_request_id: chosenPo?.id || undefined,
        brand: chosenPo ? chosenPo.brand : chosenInv?.brand,
        item_name: chosenPo ? chosenPo.item_name : chosenInv?.name,
        variant: chosenPo ? chosenPo.variant : chosenInv?.variant,
        pack_size: chosenPo ? chosenPo.pack_size : chosenInv?.pack_size,
        received_qty: Number(receivedQty),
        damaged_qty: Number(damagedQty || 0),
        missing_qty: Number(missingQty || 0),
        delivery_otp: deliveryOtp.trim() || undefined,
        invoice_ref: invoiceRef,
        delivery_notes: deliveryNotes,
      });

      setBanner(
        `Recorded ${res.grn.id} (${res.grn.status}): Accepted ${res.grn.received_qty} ${res.grn.unit}. Inventory stock updated from ${res.stock_before} -> ${res.stock_after}.`
      );
      setShowForm(false);
      setDeliveryOtp('');
      setInvoiceRef('');
      setDeliveryNotes('');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record goods received');
    }
  };

  const today = new Date().toISOString().slice(0, 10);
  const filtered = records.filter((r) => {
    if (filter === 'today') return r.received_date === today;
    if (filter === 'discrepancy') return r.damaged_qty > 0 || r.missing_qty > 0 || r.status === 'Delivery Discrepancy';
    return true;
  });

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <h1 className="lg-page-title">{t('goodsReceived')}</h1>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <SegmentedTabs
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: `${t('all')} (${records.length})` },
              { value: 'today', label: 'Today' },
              { value: 'discrepancy', label: 'Discrepancies' },
            ]}
          />
          <GlassButton variant="primary" onClick={() => setShowForm((v) => !v)}>
            <Plus size={15} /> {t('recordGoodsReceived')}
          </GlassButton>
        </div>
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
          <form onSubmit={handleSubmitGrn} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <PackageCheck size={18} color="var(--primary-blue)" />
                <h2 style={{ fontSize: 16.5, fontWeight: 700 }}>{t('recordGoodsReceived')}</h2>
              </div>
              <button type="button" onClick={() => setShowForm(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-navy)' }}>
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                  Match Awaiting Purchase Order (Recommended)
                </label>
                <select className="lg-select" value={selectedPoId} onChange={(e) => handlePoChange(e.target.value)}>
                  <option value="">— Direct / Ad-hoc Stock Delivery —</option>
                  {pendingPOs.map((po) => (
                    <option key={po.id} value={po.id}>
                      {po.id} · {po.brand} {po.item_name} ({po.quantity} {po.unit}) [{po.status}]
                    </option>
                  ))}
                </select>
              </div>

              {!selectedPoId && (
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                    Exact Product & Brand *
                  </label>
                  <select className="lg-select" value={selectedInvId} onChange={(e) => setSelectedInvId(e.target.value)}>
                    {inventory.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.brand} {i.name} ({i.pack_size || 'Standard'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                  Accepted Good Qty (Added to Stock) *
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  className="lg-input"
                  required
                  value={receivedQty}
                  onChange={(e) => setReceivedQty(e.target.value)}
                />
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                  Damaged Qty (Excluded from Stock)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  className="lg-input"
                  value={damagedQty}
                  onChange={(e) => setDamagedQty(e.target.value)}
                />
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                  Missing Qty (Excluded from Stock)
                </label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  className="lg-input"
                  value={missingQty}
                  onChange={(e) => setMissingQty(e.target.value)}
                />
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                  4-Digit Delivery OTP {pendingPOs.find((p) => p.id === selectedPoId)?.delivery_otp ? '(Required by Dispatch)' : '(If Dispatched)'}
                </label>
                <input
                  type="text"
                  maxLength={4}
                  className="lg-input mono"
                  placeholder="e.g. 4821"
                  value={deliveryOtp}
                  onChange={(e) => setDeliveryOtp(e.target.value)}
                />
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                  Invoice / Challan Number
                </label>
                <input
                  className="lg-input"
                  placeholder="e.g. INV-2026-441"
                  value={invoiceRef}
                  onChange={(e) => setInvoiceRef(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Delivery Notes</label>
              <input
                className="lg-input"
                placeholder="e.g. 2 packets had torn seal; credit note requested"
                value={deliveryNotes}
                onChange={(e) => setDeliveryNotes(e.target.value)}
              />
            </div>

            <div className="lg-subpanel" style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <ShieldCheck size={16} color="#10b981" />
              <span>
                <strong>Stock Accuracy Rule:</strong> Inventory increases strictly by <strong>Accepted Good Qty ({receivedQty || 0})</strong> inside a safe database transaction.
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <GlassButton type="button" variant="glass" onClick={() => setShowForm(false)}>Cancel</GlassButton>
              <GlassButton type="submit" variant="primary">Save Goods Receipt</GlassButton>
            </div>
          </form>
        </GlassPanel>
      )}

      {/* Awaiting Delivery POs Quick Banner */}
      {pendingPOs.length > 0 && (
        <GlassPanel style={{ padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ClipboardCheck size={17} color="var(--primary-blue)" />
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>
              {pendingPOs.length} Confirmed/Dispatched order{pendingPOs.length === 1 ? '' : 's'} awaiting delivery:
            </span>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              {pendingPOs.slice(0, 3).map((p) => `${p.id} (${p.brand} ${p.item_name})`).join(' · ')}
            </span>
          </div>
          <GlassButton size="sm" variant="secondary" onClick={() => setShowForm(true)}>
            Mark Delivery Arrived
          </GlassButton>
        </GlassPanel>
      )}

      {/* Records Table */}
      <GlassPanel style={{ padding: 18, overflowX: 'auto' }}>
        {loading ? (
          <div style={{ padding: 20, color: 'var(--text-muted)' }}>Loading goods received records...</div>
        ) : filtered.length === 0 ? (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13.5 }}>
            No delivery records match this filter yet. Try recording one or saying “Today 10 packets of Maggi arrived”.
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 8px', fontSize: 13.5 }}>
            <thead>
              <tr style={{ textAlign: 'left', fontSize: 12, color: 'var(--text-muted)' }}>
                <th style={{ padding: '6px 14px' }}>GRN / Date</th>
                <th style={{ padding: '6px 14px' }}>Brand & Item</th>
                <th style={{ padding: '6px 14px' }}>Ordered</th>
                <th style={{ padding: '6px 14px' }}>Accepted</th>
                <th style={{ padding: '6px 14px' }}>Damaged / Missing</th>
                <th style={{ padding: '6px 14px' }}>Status</th>
                <th style={{ padding: '6px 14px' }}>Receiver & Supplier</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((rec) => {
                const hasIssue = rec.damaged_qty > 0 || rec.missing_qty > 0;
                return (
                  <tr key={rec.id} style={{ background: 'var(--surface-row)' }}>
                    <td style={{ padding: '12px 14px', borderRadius: '16px 0 0 16px' }}>
                      <div className="mono" style={{ fontWeight: 700, fontSize: 12.5 }}>{rec.id}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {rec.received_date} {rec.purchase_request_id ? `· ${rec.purchase_request_id}` : ''}
                      </div>
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <GlassBadge tone="blue" style={{ padding: '1px 7px', fontSize: 11 }}>{rec.brand}</GlassBadge>
                        <strong>{rec.item_name}</strong>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {[rec.variant, rec.pack_size, rec.invoice_ref].filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      {rec.ordered_qty} {rec.unit}
                    </td>
                    <td style={{ padding: '12px 14px', fontWeight: 700, color: 'var(--metric-emerald)' }}>
                      +{rec.received_qty} {rec.unit}
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      {hasIssue ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--metric-amber)', fontWeight: 600 }}>
                          <AlertTriangle size={13} /> {rec.damaged_qty} dmg / {rec.missing_qty} miss
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>0 / 0</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 14px' }}>
                      <GlassBadge tone={rec.status === 'Received' ? 'emerald' : rec.status === 'Delivery Discrepancy' ? 'rose' : 'amber'}>
                        {rec.status}
                      </GlassBadge>
                    </td>
                    <td style={{ padding: '12px 14px', borderRadius: '0 16px 16px 0', fontSize: 12.5 }}>
                      <div>{rec.receiver_name || 'Main Shop'}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{rec.supplier_name || 'Direct'}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </GlassPanel>
    </div>
  );
};
