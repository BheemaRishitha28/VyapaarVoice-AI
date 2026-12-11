import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Mic,
  Plus,
  Send,
  ShoppingBag,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { InventoryItem, SaleDraft, SaleEntry, SalesSummaryPayload } from '../types';

interface SalesPageProps {
  refreshTick: number;
  onDataChanged: () => void;
  spokenLanguage?: string;
}

const VOICE_SALE_EXAMPLES = [
  '5 Parle-G packets and 2 kg sugar sold',
  '2 kg Sona Masoori Rice sold to Ramesh',
  '1 packet Aashirvaad Select Atta sold',
];

export const SalesPage: React.FC<SalesPageProps> = ({
  refreshTick,
  onDataChanged,
  spokenLanguage = 'te-IN',
}) => {
  const { t, formatINR } = useLanguage();
  const [sales, setSales] = useState<SaleEntry[]>([]);
  const [summary, setSummary] = useState<SalesSummaryPayload | null>(null);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Voice Quick Sale State
  const [voiceInput, setVoiceInput] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<SaleDraft | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Manual Sale Entry State
  const [manualProduct, setManualProduct] = useState('');
  const [manualQty, setManualQty] = useState('1');
  const [manualCustomer, setManualCustomer] = useState('Walk-in Customer');
  const [allowOverride, setAllowOverride] = useState(false);
  const [manualBusy, setManualBusy] = useState(false);

  // Returns & Damage Adjustment State
  const [returnItemId, setReturnItemId] = useState('');
  const [returnQty, setReturnQty] = useState('1');
  const [returnReason, setReturnReason] = useState<'return' | 'damage' | 'expired'>('return');
  const [returnNotes, setReturnNotes] = useState('');
  const [returnBusy, setReturnBusy] = useState(false);

  const loadSales = () => {
    setLoading(true);
    Promise.all([api.sales(), api.inventory()])
      .then(([sRes, iRes]) => {
        setSales(sRes.sales);
        setSummary(sRes.summary);
        setItems(iRes.items);
        if (!pendingDraft && sRes.summary?.pendingDrafts?.length > 0) {
          setPendingDraft(sRes.summary.pendingDrafts[0]);
        }
        if (!manualProduct && iRes.items.length > 0) {
          const def = iRes.items.find((x) => x.name.toLowerCase().includes('sugar')) || iRes.items[0];
          setManualProduct(def.name);
        }
        if (!returnItemId && iRes.items.length > 0) {
          setReturnItemId(iRes.items[0].id);
        }
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load sales'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadSales();
  }, [refreshTick]);

  const handleVoiceQuickSaleSubmit = async (instructionText = voiceInput) => {
    const cleaned = instructionText.trim();
    if (!cleaned) return;
    setError(null);
    setBanner(null);
    setVoiceBusy(true);
    try {
      const res = await api.agentCommand({ text: cleaned, sessionId: 'QUICK-SALE-UI' });
      if (res.pendingSaleDraft && res.pendingSaleDraft.status === 'Pending') {
        setPendingDraft(res.pendingSaleDraft);
        setBanner(res.reply);
      } else {
        setBanner(res.reply);
      }
      setVoiceInput('');
      onDataChanged();
      loadSales();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quick Sale parsing failed');
    } finally {
      setVoiceBusy(false);
    }
  };

  const handleMicCapture = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      setError('Browser SpeechRecognition is unavailable here — type your Quick Sale command below.');
      return;
    }
    const rec = new SR();
    rec.lang = spokenLanguage;
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript || '';
      if (spoken.trim()) {
        setVoiceInput(spoken.trim());
        void handleVoiceQuickSaleSubmit(spoken.trim());
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  const handleConfirmPendingSale = async () => {
    if (!pendingDraft || confirmBusy) return;
    setError(null);
    setConfirmBusy(true);
    try {
      const res = await api.confirmSale({ sale_draft_id: pendingDraft.id, override_stock: allowOverride });
      setBanner(res.summary);
      setPendingDraft(null);
      onDataChanged();
      loadSales();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm sale');
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleCancelDraft = async () => {
    if (!pendingDraft) return;
    await api.cancelSaleDraft(pendingDraft.id).catch(() => undefined);
    setPendingDraft(null);
    setBanner('Quick Sale cancelled. Zero stock was deducted.');
  };

  const matchedManualItem = items.find(
    (x) => `${x.brand} ${x.name}`.toLowerCase() === manualProduct.toLowerCase() || x.name.toLowerCase() === manualProduct.toLowerCase()
  );

  const handleManualSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualProduct.trim() || manualBusy) return;
    setError(null);
    setBanner(null);
    setManualBusy(true);
    try {
      const res = await api.recordSale({
        item_name: matchedManualItem ? matchedManualItem.name : manualProduct,
        brand: matchedManualItem?.brand,
        quantity: Number(manualQty),
        customer_name: manualCustomer.trim() || 'Walk-in Customer',
        override_stock: allowOverride,
        idempotency_key: `MAN-${Date.now()}-${manualProduct}-${manualQty}`,
      });
      setBanner(
        `${manualQty} ${matchedManualItem?.unit || ''} ${matchedManualItem?.name || manualProduct} sale recorded (₹${res.total_amount}). Remaining stock: ${res.stock_after}.`
      );
      onDataChanged();
      loadSales();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record sale');
    } finally {
      setManualBusy(false);
    }
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnItemId || returnBusy) return;
    setError(null);
    setBanner(null);
    setReturnBusy(true);
    try {
      const res = await api.recordReturnOrAdjustment({
        inventory_id: returnItemId,
        quantity: Number(returnQty),
        reason: returnReason,
        notes: returnNotes.trim() || undefined,
        idempotency_key: `RET-${Date.now()}-${returnItemId}-${returnQty}`,
      });
      const target = items.find((x) => x.id === returnItemId);
      setBanner(
        `${target ? `${target.brand} ${target.name}` : returnItemId}: ${res.action_type} (${res.stock_before} → ${res.stock_after})`
      );
      setReturnNotes('');
      onDataChanged();
      loadSales();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save adjustment');
    } finally {
      setReturnBusy(false);
    }
  };

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <h1 className="lg-page-title">{t('sales')}</h1>
      </div>

      {/* KPI Strip */}
      <div className="kpi-grid-4">
        <GlassPanel style={{ padding: 18 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('todaysSales')}</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: 'var(--primary-blue)' }}>
            {formatINR(summary?.todayRevenue ?? 0)}
          </div>
        </GlassPanel>

        <GlassPanel style={{ padding: 18 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('unitsSoldToday')}</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>
            {summary?.todayUnits ?? 0}
          </div>
        </GlassPanel>

        <GlassPanel style={{ padding: 18 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('weeklyRevenue')}</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: 'var(--metric-emerald)' }}>
            {formatINR(summary?.weekRevenue ?? 0)}
          </div>
        </GlassPanel>

        <GlassPanel style={{ padding: 18 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('topProduct')}</div>
          <div style={{ fontSize: 17, fontWeight: 700, marginTop: 6 }}>
            {summary?.productWise?.[0]?.item_name || '—'}
          </div>
        </GlassPanel>
      </div>

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {banner && (
        <GlassPanel style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={16} color="var(--success-emerald)" />
          <span style={{ fontSize: 13.5, fontWeight: 600 }}>{banner}</span>
        </GlassPanel>
      )}

      {/* Voice Quick Sale + Confirmation Panel */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        <GlassPanel prism style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Mic size={18} color="var(--primary-blue)" />
              <h2 className="lg-section-title">{t('quickSaleVoice')}</h2>
            </div>
            <GlassBadge tone="violet">Confirm First</GlassBadge>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleVoiceQuickSaleSubmit();
            }}
            style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
          >
            <input
              className="lg-input"
              style={{ flex: '1 1 220px' }}
              placeholder='e.g. "5 Parle-G packets and 2 kg sugar sold"'
              value={voiceInput}
              onChange={(e) => setVoiceInput(e.target.value)}
            />
            <GlassButton type="button" variant={listening ? 'danger' : 'secondary'} onClick={handleMicCapture}>
              <Mic size={15} /> {listening ? 'Listening...' : 'Speak'}
            </GlassButton>
            <GlassButton type="submit" variant="primary" disabled={voiceBusy}>
              <Send size={15} /> {voiceBusy ? 'Checking...' : 'Check & Prepare'}
            </GlassButton>
          </form>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {VOICE_SALE_EXAMPLES.map((ex) => (
              <GlassButton key={ex} size="sm" variant="glass" onClick={() => void handleVoiceQuickSaleSubmit(ex)}>
                {ex}
              </GlassButton>
            ))}
          </div>

          {/* Explicit Confirmation Card (Stock NOT deducted until confirmed) */}
          {pendingDraft && pendingDraft.status === 'Pending' && (
            <div className="lg-subpanel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, borderColor: 'var(--primary-blue)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>Confirm Quick Sale ({pendingDraft.id})</strong>
                <GlassBadge tone="amber">Awaiting Confirmation</GlassBadge>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {pendingDraft.items.map((it, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span>
                      <strong>{it.quantity} {it.unit}</strong> × {it.brand} {it.item_name} (In stock: {it.available_qty} {it.unit})
                    </span>
                    <strong>₹{it.line_total}</strong>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <strong style={{ fontSize: 14 }}>Total: ₹{pendingDraft.total_amount}</strong>
                <div style={{ display: 'flex', gap: 8 }}>
                  <GlassButton size="sm" variant="glass" onClick={() => void handleCancelDraft()}>
                    <XCircle size={14} /> Cancel
                  </GlassButton>
                  <GlassButton size="sm" variant="primary" disabled={confirmBusy} onClick={() => void handleConfirmPendingSale()}>
                    <CheckCircle2 size={14} /> {confirmBusy ? 'Recording...' : 'Confirm & Deduct Stock'}
                  </GlassButton>
                </div>
              </div>
            </div>
          )}
        </GlassPanel>

        {/* Manual Sale Entry */}
        <GlassPanel style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShoppingBag size={18} color="var(--primary-blue)" />
            <h2 style={{ fontSize: 17, fontWeight: 700 }}>Manual Sale Entry</h2>
          </div>

          <form onSubmit={handleManualSale} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Product *</label>
              <input
                className="lg-input"
                list="quick-sale-products"
                required
                placeholder="Type product name e.g. Sugar or Parle-G"
                value={manualProduct}
                onChange={(e) => setManualProduct(e.target.value)}
              />
              <datalist id="quick-sale-products">
                {items.map((i) => (
                  <option key={i.id} value={i.name}>
                    {i.brand} {i.name} ({i.quantity} {i.unit} left)
                  </option>
                ))}
              </datalist>
              {matchedManualItem && (
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                  Available: <strong>{matchedManualItem.quantity} {matchedManualItem.unit}</strong> · Price: ₹{matchedManualItem.selling_price ?? 0}/{matchedManualItem.unit}
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Quantity *</label>
                <input
                  type="number"
                  min={0.5}
                  step="any"
                  required
                  className="lg-input"
                  value={manualQty}
                  onChange={(e) => setManualQty(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Customer Name</label>
                <input
                  className="lg-input"
                  value={manualCustomer}
                  onChange={(e) => setManualCustomer(e.target.value)}
                />
              </div>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)', cursor: 'pointer' }}>
              <input type="checkbox" checked={allowOverride} onChange={(e) => setAllowOverride(e.target.checked)} />
              <AlertTriangle size={13} /> Explicit override (allow sale if physical shelf stock exceeds recorded count)
            </label>

            <GlassButton type="submit" variant="primary" disabled={manualBusy}>
              <Plus size={15} /> {manualBusy ? 'Saving...' : 'Record Confirmed Sale'}
            </GlassButton>
          </form>
        </GlassPanel>
      </div>

      {/* Product-wise Summary + Sales History */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <TrendingUp size={16} color="var(--primary-blue)" /> Product-Wise Sales
          </h3>
          {loading ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading...</div>
          ) : !summary?.productWise?.length ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No product sales logged yet.</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="lg-table lg-table-responsive">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Qty Sold</th>
                    <th>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.productWise.slice(0, 10).map((p, idx) => (
                    <tr key={idx}>
                      <td>
                        <strong>{p.brand} {p.item_name}</strong>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{p.tx_count} transactions</div>
                      </td>
                      <td>{p.total_qty} {p.unit}</td>
                      <td><strong>₹{Math.round(p.total_revenue)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </GlassPanel>

        <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700 }}>Recent Sales History</h3>
          {loading ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading sales history...</div>
          ) : sales.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No sales recorded yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {sales.slice(0, 10).map((s) => (
                <div key={s.id} className="lg-subpanel" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>
                      {s.quantity} {s.unit} {s.brand} {s.item_name}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {s.customer_name || 'Walk-in'} · {new Date(s.created_at).toLocaleString()}
                    </div>
                  </div>
                  <GlassBadge tone="emerald">₹{s.total_amount ?? 0}</GlassBadge>
                </div>
              ))}
            </div>
          )}
        </GlassPanel>
      </div>

      {/* Returns & Damage / Expiry Stock Adjustments */}
      <GlassPanel style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 className="lg-section-title">{t('returnsAdjustments')}</h2>
        <form onSubmit={handleReturnSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, alignItems: 'end' }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('productName')}</label>
            <select className="lg-select" value={returnItemId} onChange={(e) => setReturnItemId(e.target.value)}>
              {items.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.brand} {x.name} ({x.quantity} {x.unit})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('status')}</label>
            <select className="lg-select" value={returnReason} onChange={(e) => setReturnReason(e.target.value as 'return' | 'damage' | 'expired')}>
              <option value="return">{t('customerReturn')}</option>
              <option value="damage">{t('damagedGoods')}</option>
              <option value="expired">{t('expiredGoods')}</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('quantity')}</label>
            <input type="number" min={0.1} step="0.1" required className="lg-input" value={returnQty} onChange={(e) => setReturnQty(e.target.value)} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('notes')}</label>
            <input className="lg-input" value={returnNotes} onChange={(e) => setReturnNotes(e.target.value)} />
          </div>
          <GlassButton type="submit" variant="secondary" disabled={returnBusy}>
            {returnBusy ? t('loading') : t('save')}
          </GlassButton>
        </form>
      </GlassPanel>
    </div>
  );
};
