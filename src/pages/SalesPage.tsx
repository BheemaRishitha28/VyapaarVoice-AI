import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Mic,
  Minus,
  Plus,
  Printer,
  ScanLine,
  Search,
  Send,
  ShoppingBag,
  Trash2,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { BarcodeCameraModal } from '../components/BarcodeCameraModal';
import { GlassBadge, GlassButton, GlassPanel, SegmentedTabs } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { InventoryItem, SaleDraft, SaleEntry, SalesSummaryPayload } from '../types';

interface SalesPageProps {
  refreshTick: number;
  onDataChanged: () => void;
  spokenLanguage?: string;
}

const VOICE_SALE_EXAMPLES = [
  '10 rupees soaps two and 1 rupee shampoos two. Calculate the bill.',
  '5 Parle-G packets and 2 kg sugar sold',
  'మూడు సబ్బులు, రెండు షాంపూలు అమ్మకానికి చేర్చు',
];

export const SalesPage: React.FC<SalesPageProps> = ({
  refreshTick,
  onDataChanged,
  spokenLanguage = 'en-IN',
}) => {
  const { t, formatINR } = useLanguage();
  const [salesSubTab, setSalesSubTab] = useState<'pos' | 'voice' | 'eod'>('pos');
  const [posScannerOpen, setPosScannerOpen] = useState(false);
  const [sales, setSales] = useState<SaleEntry[]>([]);
  const [summary, setSummary] = useState<SalesSummaryPayload | null>(null);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Counter Mode POS Cart State
  const [posSearch, setPosSearch] = useState('');
  const [cart, setCart] = useState<Array<{ item: InventoryItem; qty: number }>>([]);
  const [posDiscount, setPosDiscount] = useState('0');
  const [posMethod, setPosMethod] = useState<'Cash' | 'UPI' | 'Bank Transfer'>('Cash');
  const [posCustomer, setPosCustomer] = useState('');
  const [posBusy, setPosBusy] = useState(false);
  const [posReceipt, setPosReceipt] = useState<{
    id: string;
    customer: string;
    method: string;
    subtotal: number;
    discount: number;
    total: number;
    items: Array<{ name: string; qty: number; unit: string; price: number; lineTotal: number }>;
    createdAt: string;
  } | null>(null);

  // End-of-Day Reconciliation State
  const [eodInvId, setEodInvId] = useState('');
  const [eodPhysicalQty, setEodPhysicalQty] = useState('0');
  const [eodReason, setEodReason] = useState<'missed_sale' | 'damage' | 'expiry' | 'personal_use' | 'supplier_discrepancy' | 'other'>('missed_sale');
  const [eodNotes, setEodNotes] = useState('');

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
        if (!eodInvId && iRes.items.length > 0) {
          setEodInvId(iRes.items[0].id);
          setEodPhysicalQty(String(iRes.items[0].quantity));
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

  const handleConfirmPendingSale = async (draftIdOverride?: string) => {
    const targetId = draftIdOverride || pendingDraft?.id;
    if (!targetId || confirmBusy) return;
    setError(null);
    setConfirmBusy(true);
    try {
      const res = await api.confirmSale({ sale_draft_id: targetId, override_stock: allowOverride });
      setBanner(res.summary);
      if (pendingDraft?.id === targetId) setPendingDraft(null);
      onDataChanged();
      loadSales();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm sale');
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleCancelDraft = async (draftIdOverride?: string) => {
    const targetId = draftIdOverride || pendingDraft?.id;
    if (!targetId) return;
    await api.cancelSaleDraft(targetId).catch(() => undefined);
    if (pendingDraft?.id === targetId) setPendingDraft(null);
    setBanner(t('cancel'));
    loadSales();
  };

  const addToCart = (item: InventoryItem) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.item.id === item.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, { item, qty: 1 }];
    });
  };

  const updateCartQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.item.id === id ? { ...c, qty: +(c.qty + delta).toFixed(2) } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const posSubtotal = cart.reduce((s, c) => s + Number(c.item.selling_price || 0) * c.qty, 0);
  const posDiscountAmt = Math.max(0, Math.min(posSubtotal, Number(posDiscount || 0)));
  const posTotal = +(posSubtotal - posDiscountAmt).toFixed(2);

  const handlePosConfirm = async () => {
    if (cart.length === 0 || posBusy) return;
    setError(null);
    setBanner(null);
    setPosBusy(true);
    try {
      const draftRes = await api.draftSale({
        items: cart.map((c) => ({
          brand: c.item.brand,
          item_name: c.item.name,
          quantity: c.qty,
          unit: c.item.unit,
        })),
        customer_name: posCustomer.trim() || t('walkInCustomer'),
        override_stock: allowOverride,
      });
      await api.confirmSale({ sale_draft_id: draftRes.sale_draft_id, override_stock: allowOverride });
      await api.recordPayment({
        amount: Math.max(1, posTotal),
        payment_method: posMethod,
        direction: 'customer_to_shopkeeper',
        status: posMethod === 'Cash' ? 'Completed' : 'Pending',
        idempotency_key: `POS-${draftRes.sale_draft_id}`,
        notes: `POS Counter Sale (${cart.length} items)`,
      }).catch(() => undefined);

      setPosReceipt({
        id: draftRes.sale_draft_id,
        customer: posCustomer.trim() || t('walkInCustomer'),
        method: posMethod,
        subtotal: posSubtotal,
        discount: posDiscountAmt,
        total: posTotal,
        items: cart.map((c) => ({
          name: `${c.item.brand} ${c.item.name}`,
          qty: c.qty,
          unit: c.item.unit,
          price: Number(c.item.selling_price || 0),
          lineTotal: +(Number(c.item.selling_price || 0) * c.qty).toFixed(2),
        })),
        createdAt: new Date().toISOString(),
      });
      setCart([]);
      setPosDiscount('0');
      setBanner(`${t('confirmSale')}: ${draftRes.sale_draft_id} (${formatINR(posTotal)})`);
      onDataChanged();
      loadSales();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'POS sale failed');
    } finally {
      setPosBusy(false);
    }
  };

  const handleEodSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eodInvId) return;
    setError(null);
    try {
      const out = await api.eodReconcile([
        { inventory_id: eodInvId, physical_qty: Number(eodPhysicalQty), reason: eodReason, notes: eodNotes },
      ]);
      setBanner(`${t('eodReconciliation')}: ${out.adjustedCount} ${t('save')}`);
      setEodNotes('');
      onDataChanged();
      loadSales();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reconciliation failed');
    }
  };

  const posFilteredItems = items
    .filter((it) => {
      if (!posSearch.trim()) return true;
      const q = posSearch.trim().toLowerCase();
      return `${it.brand} ${it.name} ${it.pack_size} ${it.barcode || ''} ${it.sku || ''} ${it.selling_price ?? ''}`
        .toLowerCase()
        .includes(q);
    })
    .slice(0, 24);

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
    <>
      <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <h1 className="lg-page-title">{t('sales')}</h1>
        <SegmentedTabs
          value={salesSubTab}
          onChange={setSalesSubTab}
          options={[
            { value: 'pos', label: t('posCounterMode') },
            { value: 'voice', label: t('quickSaleVoice') },
            { value: 'eod', label: t('eodReconciliation') },
          ]}
        />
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

      {/* COUNTER MODE POS SPLIT SCREEN */}
      {salesSubTab === 'pos' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 285px), 1fr))', gap: 16, alignItems: 'start' }}>
          <GlassPanel style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: 1 }}>
                <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  className="lg-input"
                  style={{ paddingLeft: 34 }}
                  placeholder={`${t('search')} / ${t('barcode')}`}
                  value={posSearch}
                  onChange={(e) => setPosSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && posSearch.trim()) {
                      const exactBarcode = items.find((x) => x.barcode && x.barcode === posSearch.trim());
                      if (exactBarcode) {
                        addToCart(exactBarcode);
                        setPosSearch('');
                      } else if (posFilteredItems.length === 1) {
                        addToCart(posFilteredItems[0]);
                        setPosSearch('');
                      }
                    }
                  }}
                />
              </div>
              <GlassButton type="button" size="sm" variant="secondary" onClick={() => setPosScannerOpen(true)} title="Scan barcode with camera">
                <ScanLine size={14} /> Scan
              </GlassButton>
              <GlassButton type="button" size="sm" variant="glass" onClick={() => setSalesSubTab('voice')} title="Voice Quick Sale">
                <Mic size={14} />
              </GlassButton>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8, maxHeight: 380, overflowY: 'auto' }}>
              {posFilteredItems.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => addToCart(it)}
                  className="lg-subpanel lg-card-clickable"
                  style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 4 }}
                >
                  <strong style={{ fontSize: 12.5 }}>{it.brand} {it.name}</strong>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{it.pack_size} · {it.quantity} {it.unit}</span>
                  <strong style={{ fontSize: 13.5, color: 'var(--primary-blue)' }}>{formatINR(Number(it.selling_price || 0))}</strong>
                </button>
              ))}
            </div>
          </GlassPanel>

          <GlassPanel prism style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="lg-section-title">{t('cart')}</h2>
              {cart.length > 0 && (
                <GlassButton size="sm" variant="glass" onClick={() => setCart([])}>{t('clearBill')}</GlassButton>
              )}
            </div>

            {cart.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '16px 0' }}>{t('noRecords')}</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 240, overflowY: 'auto' }}>
                {cart.map((c) => (
                  <div key={c.item.id} className="lg-subpanel" style={{ padding: '8px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 12.5 }}>{c.item.brand} {c.item.name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatINR(Number(c.item.selling_price || 0))} × {c.qty}</div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <GlassButton size="icon" variant="glass" style={{ width: 28, height: 28 }} onClick={() => updateCartQty(c.item.id, -1)}><Minus size={12} /></GlassButton>
                      <strong style={{ minWidth: 22, textAlign: 'center', fontSize: 13 }}>{c.qty}</strong>
                      <GlassButton size="icon" variant="glass" style={{ width: 28, height: 28 }} onClick={() => updateCartQty(c.item.id, 1)}><Plus size={12} /></GlassButton>
                      <GlassButton size="icon" variant="glass" style={{ width: 28, height: 28 }} onClick={() => updateCartQty(c.item.id, -c.qty)}><Trash2 size={12} /></GlassButton>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input className="lg-input" placeholder={t('walkInCustomer')} value={posCustomer} onChange={(e) => setPosCustomer(e.target.value)} />
              <select className="lg-select" value={posMethod} onChange={(e) => setPosMethod(e.target.value as 'Cash' | 'UPI' | 'Bank Transfer')}>
                <option value="Cash">{t('cash')}</option>
                <option value="UPI">{t('upi')}</option>
                <option value="Bank Transfer">{t('bankTransfer')}</option>
              </select>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
              <span>{t('discount')} (₹)</span>
              <input type="number" min={0} className="lg-input" style={{ width: 90, padding: '5px 8px' }} value={posDiscount} onChange={(e) => setPosDiscount(e.target.value)} />
            </div>

            <div style={{ borderTop: '1px solid var(--glass-border-outer)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                <span>{t('subtotal')}</span>
                <span>{formatINR(posSubtotal)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 17, fontWeight: 700 }}>
                <span>{t('totalAmount')}</span>
                <span style={{ color: 'var(--metric-emerald)' }}>{formatINR(posTotal)}</span>
              </div>
            </div>

            <GlassButton variant="primary" disabled={cart.length === 0 || posBusy} onClick={() => void handlePosConfirm()}>
              <CheckCircle2 size={15} /> {posBusy ? t('loading') : t('confirmSale')}
            </GlassButton>

            {posReceipt && (
              <div className="lg-subpanel" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <div className="mono" style={{ fontWeight: 700, fontSize: 12.5 }}>{posReceipt.id}</div>
                  <div style={{ fontSize: 12 }}>{posReceipt.customer} · {formatINR(posReceipt.total)} ({posReceipt.method})</div>
                </div>
                <GlassButton size="sm" variant="glass" onClick={() => window.print()}>
                  <Printer size={13} /> {t('print')}
                </GlassButton>
              </div>
            )}
          </GlassPanel>
        </div>
      )}

      {/* Voice Quick Sale + Multi-Customer Batch Confirmation Panel */}
      {salesSubTab === 'voice' && (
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
              <Mic size={15} /> {listening ? t('listening') : t('talk')}
            </GlassButton>
            <GlassButton type="submit" variant="primary" disabled={voiceBusy}>
              <Send size={15} /> {voiceBusy ? t('thinking') : t('confirm')}
            </GlassButton>
          </form>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {VOICE_SALE_EXAMPLES.map((ex) => (
              <GlassButton key={ex} size="sm" variant="glass" onClick={() => void handleVoiceQuickSaleSubmit(ex)}>
                {ex}
              </GlassButton>
            ))}
          </div>

          {(summary?.pendingDrafts?.length ? summary.pendingDrafts : pendingDraft ? [pendingDraft] : [])
            .filter((d) => d.status === 'Pending')
            .map((draft) => (
              <div key={draft.id} className="lg-subpanel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, borderColor: 'var(--primary-blue)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 14 }}>{draft.customer_name} ({draft.id})</strong>
                  <GlassBadge tone="amber">{t('Awaiting Confirmation')}</GlassBadge>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {draft.items.map((it, idx) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <span>
                        <strong>{it.quantity} {it.unit}</strong> × {it.brand} {it.item_name} ({it.available_qty} {it.unit})
                      </span>
                      <strong>{formatINR(Number(it.line_total || 0))}</strong>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <strong style={{ fontSize: 14 }}>{t('totalAmount')}: {formatINR(Number(draft.total_amount || 0))}</strong>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <GlassButton size="sm" variant="glass" onClick={() => void handleCancelDraft(draft.id)}>
                      <XCircle size={14} /> {t('cancel')}
                    </GlassButton>
                    <GlassButton size="sm" variant="primary" disabled={confirmBusy} onClick={() => void handleConfirmPendingSale(draft.id)}>
                      <CheckCircle2 size={14} /> {confirmBusy ? t('loading') : t('confirmSale')}
                    </GlassButton>
                  </div>
                </div>
              </div>
            ))}
        </GlassPanel>

        {/* Manual Sale Entry */}
        <GlassPanel style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShoppingBag size={18} color="var(--primary-blue)" />
            <h2 style={{ fontSize: 17, fontWeight: 700 }}>{t('manualSale')}</h2>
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
      )}

      {/* END-OF-DAY RECONCILIATION */}
      {salesSubTab === 'eod' && (
        <GlassPanel prism style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="lg-section-title">{t('eodReconciliation')}</h2>
          <form onSubmit={handleEodSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, alignItems: 'end' }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('productName')}</label>
              <select className="lg-select" value={eodInvId} onChange={(e) => {
                setEodInvId(e.target.value);
                const found = items.find((x) => x.id === e.target.value);
                if (found) setEodPhysicalQty(String(found.quantity));
              }}>
                {items.map((x) => (
                  <option key={x.id} value={x.id}>{x.brand} {x.name} ({x.quantity} {x.unit})</option>
                ))}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('quantity')}</label>
              <input type="number" min={0} step="0.1" required className="lg-input" value={eodPhysicalQty} onChange={(e) => setEodPhysicalQty(e.target.value)} />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('status')}</label>
              <select className="lg-select" value={eodReason} onChange={(e) => setEodReason(e.target.value as 'missed_sale' | 'damage' | 'expiry' | 'personal_use' | 'supplier_discrepancy' | 'other')}>
                <option value="missed_sale">{t('missedSale')}</option>
                <option value="damage">{t('damagedGoods')}</option>
                <option value="expiry">{t('expiredGoods')}</option>
                <option value="personal_use">{t('personalUse')}</option>
                <option value="supplier_discrepancy">{t('supplierDiscrepancy')}</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('notes')}</label>
              <input className="lg-input" value={eodNotes} onChange={(e) => setEodNotes(e.target.value)} />
            </div>
            <GlassButton type="submit" variant="primary">{t('save')}</GlassButton>
          </form>
        </GlassPanel>
      )}

      {/* Product-wise Summary + Sales History */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <TrendingUp size={16} color="var(--primary-blue)" /> {t('bestProducts')}
          </h3>
          {loading ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('loading')}</div>
          ) : !summary?.productWise?.length ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('noRecords')}</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="lg-table lg-table-responsive">
                <thead>
                  <tr>
                    <th>{t('productName')}</th>
                    <th>{t('quantity')}</th>
                    <th>{t('totalAmount')}</th>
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
          <h3 style={{ fontSize: 16, fontWeight: 700 }}>{t('salesHistory')}</h3>
          {loading ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('loading')}</div>
          ) : sales.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('noRecords')}</div>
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
    <BarcodeCameraModal
      open={posScannerOpen}
      title="Scan Barcode to Add to Bill"
      onClose={() => setPosScannerOpen(false)}
      onBarcodeDetected={(code, _snap, suggestion) => {
        setPosScannerOpen(false);
        const clean = code.trim();
        const foundByCode = clean ? items.find((x) => x.barcode && x.barcode === clean) : undefined;
        const foundByName =
          !foundByCode && suggestion?.name
            ? items.find((x) => x.name.toLowerCase().includes(suggestion.name!.toLowerCase()))
            : undefined;
        const found = foundByCode || foundByName;
        if (found) {
          addToCart(found);
          setBanner(`Added ${found.brand} ${found.name} to POS cart${clean ? ` (${clean})` : ''}.`);
          setError(null);
        } else if (clean) {
          setPosSearch(clean);
          setError(`Barcode ${clean} did not match any existing inventory item.`);
        } else {
          setError('No matching product detected in camera frame.');
        }
      }}
    />
    </>
  );
};
