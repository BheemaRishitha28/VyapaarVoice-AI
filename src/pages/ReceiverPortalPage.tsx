import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Clock,
  CreditCard,
  KeyRound,
  MessageSquare,
  Package,
  PackageCheck,
  Printer,
  Radio,
  Store,
  Truck,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel, SegmentedTabs } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { NavTab, PurchaseRequest, ReceiverCatalogueItem, SupplierRecord } from '../types';

interface ReceiverPortalPageProps {
  activeTab: NavTab;
  uiLang?: string;
  refreshTick: number;
  onDataChanged: () => void;
  onNavigate: (tab: NavTab) => void;
}

const STATUS_TONE: Record<string, 'neutral' | 'amber' | 'emerald' | 'cyan' | 'rose' | 'blue' | 'violet'> = {
  Sent: 'amber',
  Confirmed: 'amber',
  Accepted: 'blue',
  Dispatched: 'cyan',
  Delivered: 'violet',
  Received: 'emerald',
  Cancelled: 'rose',
};

export const ReceiverPortalPage: React.FC<ReceiverPortalPageProps> = ({
  activeTab,
  refreshTick,
  onDataChanged,
  onNavigate,
}) => {
  const { t } = useLanguage();
  const [summary, setSummary] = useState({
    incomingCount: 0,
    acceptedCount: 0,
    dispatchedCount: 0,
    deliveredCount: 0,
    deliveredThisWeek: 0,
    pendingPaymentsTotal: 0,
  });
  const [godowns, setGodowns] = useState<SupplierRecord[]>([]);
  const [selectedGodown, setSelectedGodown] = useState('all');
  const [orders, setOrders] = useState<PurchaseRequest[]>([]);
  const [catalogue, setCatalogue] = useState<ReceiverCatalogueItem[]>([]);
  const [customers, setCustomers] = useState<Array<{ shop_name: string; address: string; order_count: number; total_spend: number; last_order_at: string }>>([]);
  const [paymentsData, setPaymentsData] = useState<{ summary: { pendingTotal: number; collectedTotal: number }; orders: PurchaseRequest[] }>({
    summary: { pendingTotal: 0, collectedTotal: 0 },
    orders: [],
  });
  const [analyticsData, setAnalyticsData] = useState<{
    mostOrdered: Array<{ item_name: string; brand: string; total_qty: number; total_revenue: number; orders: number }>;
    totalRevenue: number;
    totalOrders: number;
    deliveryRatePct: number;
    demandForecast: Array<{ item_name: string; brand: string; urgency: string; days_remaining: number | null; recommended_reorder_qty: number; unit: string }>;
  } | null>(null);

  // Per-order interactive controls
  const [etaMap, setEtaMap] = useState<Record<string, string>>({});
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [driverMap, setDriverMap] = useState<Record<string, string>>({});
  const [vehicleMap, setVehicleMap] = useState<Record<string, string>>({});
  const [slotMap, setSlotMap] = useState<Record<string, string>>({});
  const [partialQtyMap, setPartialQtyMap] = useState<Record<string, string>>({});
  const [counterOrder, setCounterOrder] = useState<PurchaseRequest | null>(null);
  const [counterQty, setCounterQty] = useState('');
  const [counterPrice, setCounterPrice] = useState('');
  const [counterEta, setCounterEta] = useState('Tomorrow 9:00 AM');
  const [counterNote, setCounterNote] = useState('');

  // Catalogue edit state
  const [editCatId, setEditCatId] = useState<string | null>(null);
  const [catRate, setCatRate] = useState('');
  const [catStock, setCatStock] = useState('');
  const [catMoq, setCatMoq] = useState('');
  const [catHours, setCatHours] = useState('');

  const [printOrder, setPrintOrder] = useState<PurchaseRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filterMode =
    activeTab === 'rec_incoming'
      ? 'incoming'
      : activeTab === 'rec_dispatch'
        ? 'dispatch'
        : activeTab === 'rec_history'
          ? 'history'
          : 'all';

  useEffect(() => {
    let active = true;
    setLoading(true);
    const jobs: Array<Promise<unknown>> = [api.receiverOverview()];
    if (['rec_overview', 'rec_incoming', 'rec_dispatch', 'rec_history'].includes(activeTab)) {
      jobs.push(api.receiverOrders(filterMode, selectedGodown));
    }
    if (activeTab === 'rec_catalogue') jobs.push(api.receiverCatalogue());
    if (activeTab === 'rec_customers') jobs.push(api.receiverCustomers());
    if (activeTab === 'rec_payments') jobs.push(api.receiverPayments());
    if (activeTab === 'rec_analytics') jobs.push(api.receiverAnalytics());

    Promise.all(jobs)
      .then((results) => {
        if (!active) return;
        const ov = results[0] as Awaited<ReturnType<typeof api.receiverOverview>>;
        setSummary({
          ...ov.summary,
          deliveredThisWeek: ov.summary.deliveredThisWeek ?? ov.summary.deliveredCount,
          pendingPaymentsTotal: ov.summary.pendingPaymentsTotal ?? 0,
        });
        setGodowns(ov.godowns);

        if (results[1] && ['rec_overview', 'rec_incoming', 'rec_dispatch', 'rec_history'].includes(activeTab)) {
          setOrders((results[1] as { orders: PurchaseRequest[] }).orders);
        }
        if (activeTab === 'rec_catalogue' && results[1]) {
          setCatalogue((results[1] as { items: ReceiverCatalogueItem[] }).items);
        }
        if (activeTab === 'rec_customers' && results[1]) {
          setCustomers((results[1] as { customers: typeof customers }).customers);
        }
        if (activeTab === 'rec_payments' && results[1]) {
          setPaymentsData(results[1] as typeof paymentsData);
        }
        if (activeTab === 'rec_analytics' && results[1]) {
          setAnalyticsData(results[1] as typeof analyticsData);
        }
        setError(null);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load receiver portal');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, filterMode, selectedGodown, refreshTick]);

  const handleAccept = async (orderId: string) => {
    setError(null);
    try {
      const eta = etaMap[orderId] || 'Today 4:30 PM';
      const notes = notesMap[orderId] || '';
      await api.acceptOrder(orderId, { expected_delivery_time: eta, receiver_notes: notes });
      setBanner(`Order ${orderId} Accepted (ETA: ${eta}). Ready to dispatch.`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not accept order');
    }
  };

  const handleReject = async (orderId: string) => {
    setError(null);
    const reason = notesMap[orderId] || 'Temporarily out of godown stock';
    try {
      await api.rejectOrder(orderId, reason);
      setBanner(`Order ${orderId} rejected with reason: ${reason}`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reject order');
    }
  };

  const handlePartialAccept = async (order: PurchaseRequest) => {
    setError(null);
    const qty = Number(partialQtyMap[order.id] || Math.max(1, Math.floor(order.quantity / 2)));
    try {
      await api.partialAcceptOrder(order.id, {
        accepted_qty: qty,
        expected_delivery_time: etaMap[order.id] || 'Today 5:30 PM',
        receiver_notes: notesMap[order.id] || undefined,
      });
      setBanner(`Partially accepted ${order.id} for ${qty} ${order.unit}.`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Partial accept failed');
    }
  };

  const handleCounterOfferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!counterOrder) return;
    setError(null);
    try {
      await api.counterOfferOrder(counterOrder.id, {
        proposed_qty: Number(counterQty),
        proposed_unit_price: Number(counterPrice),
        proposed_eta: counterEta,
        note: counterNote,
      });
      setBanner(`Counter-offer sent to shopkeeper for ${counterOrder.id}.`);
      setCounterOrder(null);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Counter-offer failed');
    }
  };

  const handleDispatch = async (orderId: string) => {
    setError(null);
    try {
      const eta = etaMap[orderId] || 'Within 3 hours';
      const notes = notesMap[orderId] || '';
      const res = await api.dispatchOrder(orderId, {
        expected_delivery_time: eta,
        receiver_notes: notes,
        driver_name: driverMap[orderId] || 'Raju',
        vehicle_number: vehicleMap[orderId] || 'TS09AB4521',
        delivery_slot: slotMap[orderId] || 'Same-day Express',
      });
      setBanner(`Dispatched ${orderId}! Share Delivery OTP ${res.otp} with shopkeeper for verification.`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not dispatch order');
    }
  };

  const handleDeliver = async (orderId: string) => {
    setError(null);
    try {
      const res = await api.deliverOrder(orderId);
      setBanner(`Marked ${orderId} Delivered! Shopkeeper verifies OTP ${res.otp} to increment stock.`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark delivered');
    }
  };

  const handleSaveCatalogueRow = async (item: ReceiverCatalogueItem) => {
    setError(null);
    try {
      await api.updateReceiverCatalogue(item.id, {
        purchase_rate: Number(catRate),
        available_stock: Number(catStock),
        moq: Number(catMoq),
        delivery_hours: Number(catHours),
        bulk_slabs: [
          { min_qty: Math.max(10, Number(catMoq) * 5), rate: Math.max(1, Math.round(Number(catRate) * 0.96)) },
          { min_qty: Math.max(25, Number(catMoq) * 10), rate: Math.max(1, Math.round(Number(catRate) * 0.92)) },
        ],
      });
      setEditCatId(null);
      setBanner(`Updated catalogue pricing & slabs for ${item.brand} ${item.product_name}.`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update catalogue item');
    }
  };

  const handlePaymentUpdate = async (order: PurchaseRequest, status: 'Pending' | 'Partially Paid' | 'Paid', method: string) => {
    setError(null);
    try {
      const amt = status === 'Paid' ? Number(order.total_amount || 0) : status === 'Partially Paid' ? Math.round(Number(order.total_amount || 0) / 2) : 0;
      await api.recordReceiverPayment(order.id, { payment_status: status, payment_method: method, paid_amount: amt });
      setBanner(`Payment status for ${order.id} updated to ${status} (${method}).`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment update failed');
    }
  };

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <h1 className="lg-page-title">{t(activeTab)}</h1>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <GlassBadge tone="emerald">
            <Radio size={13} /> Live Sync Active
          </GlassBadge>
          <select
            aria-label="Filter by godown"
            className="lg-select"
            style={{ width: 'auto', minWidth: 165, borderRadius: 9999, padding: '8px 14px', fontSize: 13 }}
            value={selectedGodown}
            onChange={(e) => setSelectedGodown(e.target.value)}
          >
            <option value="all">All Linked Godowns</option>
            {godowns.map((g) => (
              <option key={g.id} value={g.name}>{g.name}</option>
            ))}
          </select>
        </div>
      </div>

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {banner && (
        <GlassPanel style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={16} color="#10b981" />
          <span style={{ fontSize: 13.5, fontWeight: 600 }}>{banner}</span>
        </GlassPanel>
      )}

      {/* 5-Metric Clickable Summary Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12 }}>
        <GlassPanel role="button" tabIndex={0} className="lg-card-clickable" style={{ padding: 16 }} onClick={() => onNavigate('rec_incoming')}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('rec_incoming')}</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: 'var(--metric-amber)' }}>{summary.incomingCount}</div>
        </GlassPanel>

        <GlassPanel role="button" tabIndex={0} className="lg-card-clickable" style={{ padding: 16 }} onClick={() => onNavigate('rec_dispatch')}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('rec_dispatch')}</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: 'var(--primary-blue)' }}>{summary.acceptedCount}</div>
        </GlassPanel>

        <GlassPanel role="button" tabIndex={0} className="lg-card-clickable" style={{ padding: 16 }} onClick={() => onNavigate('rec_dispatch')}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('Dispatched')}</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: 'var(--accent-cyan)' }}>{summary.dispatchedCount}</div>
        </GlassPanel>

        <GlassPanel role="button" tabIndex={0} className="lg-card-clickable" style={{ padding: 16 }} onClick={() => onNavigate('rec_history')}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('Delivered')}</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: 'var(--metric-emerald)' }}>
            {summary.deliveredThisWeek ?? summary.deliveredCount}
          </div>
        </GlassPanel>

        <GlassPanel role="button" tabIndex={0} className="lg-card-clickable" style={{ padding: 16 }} onClick={() => onNavigate('rec_payments')}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('pendingCollections')}</div>
          <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: 'var(--secondary-violet)' }}>
            ₹{Math.round(summary.pendingPaymentsTotal || 0)}
          </div>
        </GlassPanel>
      </div>

      {/* Section Navigation */}
      <div style={{ overflowX: 'auto' }}>
        <SegmentedTabs
          value={activeTab}
          onChange={onNavigate}
          options={[
            { value: 'rec_overview', label: t('rec_overview') },
            { value: 'rec_incoming', label: t('rec_incoming') },
            { value: 'rec_dispatch', label: t('rec_dispatch') },
            { value: 'rec_catalogue', label: t('rec_catalogue') },
            { value: 'rec_customers', label: t('rec_customers') },
            { value: 'rec_payments', label: t('rec_payments') },
            { value: 'rec_analytics', label: t('rec_analytics') },
            { value: 'rec_history', label: t('rec_history') },
          ]}
        />
      </div>

      {/* ORDERS / OVERVIEW / INCOMING / DISPATCH / HISTORY */}
      {['rec_overview', 'rec_incoming', 'rec_dispatch', 'rec_history'].includes(activeTab) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {loading && <GlassPanel style={{ padding: 20, color: 'var(--text-muted)' }}>{t('loading')}</GlassPanel>}

          {!loading && orders.length === 0 && (
            <GlassPanel style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>
              {t('noRecords')}
            </GlassPanel>
          )}

          {!loading &&
            orders.map((order) => {
              const canAccept = order.status === 'Sent' || order.status === 'Confirmed';
              const canDispatch = order.status === 'Accepted' || order.status === 'Sent' || order.status === 'Confirmed';
              const canDeliver = order.status === 'Dispatched';

              return (
                <GlassPanel key={order.id} prism={canAccept} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>{order.id}</span>
                        {order.brand && <GlassBadge tone="blue">{order.brand}</GlassBadge>}
                        <span style={{ fontWeight: 700, fontSize: 16 }}>{order.item_name}</span>
                        <GlassBadge tone={STATUS_TONE[order.status] || 'neutral'}>{order.status}</GlassBadge>
                        {order.urgency && order.urgency !== 'Normal' && <GlassBadge tone="rose">{order.urgency}</GlassBadge>}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-slate)', marginTop: 4 }}>
                        Shop: <strong>{order.receiver_name || 'Sri Lakshmi Kirana & General Store'}</strong> · Qty: <strong>{order.quantity} {order.unit}</strong>{' '}
                        {order.pack_size ? `(${order.pack_size})` : ''} · Supplier: <strong>{order.supplier_name}</strong>
                        {order.total_amount ? ` · ₹${order.total_amount}` : ''}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        {order.delivery_address ? `Deliver to: ${order.delivery_address}` : 'Default Kirana Store Address'}
                        {order.requested_delivery_date ? ` · Requested Date: ${order.requested_delivery_date}` : ''}
                      </div>
                    </div>

                    {order.delivery_otp && (
                      <GlassBadge tone="cyan" className="mono" style={{ fontSize: 14, padding: '6px 12px' }}>
                        <KeyRound size={14} /> Delivery OTP: {order.delivery_otp}
                      </GlassBadge>
                    )}
                  </div>

                  {(canAccept || canDispatch || canDeliver) && (
                    <div className="lg-subpanel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                        <input
                          className="lg-input"
                          style={{ padding: '7px 10px', fontSize: 12.5 }}
                          placeholder="ETA (e.g. Today 5 PM)"
                          value={etaMap[order.id] ?? order.expected_delivery_time ?? ''}
                          onChange={(e) => setEtaMap((m) => ({ ...m, [order.id]: e.target.value }))}
                        />
                        <input
                          className="lg-input"
                          style={{ padding: '7px 10px', fontSize: 12.5 }}
                          placeholder="Driver name (e.g. Raju)"
                          value={driverMap[order.id] ?? order.driver_name ?? ''}
                          onChange={(e) => setDriverMap((m) => ({ ...m, [order.id]: e.target.value }))}
                        />
                        <input
                          className="lg-input"
                          style={{ padding: '7px 10px', fontSize: 12.5 }}
                          placeholder="Vehicle No (e.g. TS09AB4521)"
                          value={vehicleMap[order.id] ?? order.vehicle_number ?? ''}
                          onChange={(e) => setVehicleMap((m) => ({ ...m, [order.id]: e.target.value }))}
                        />
                        <input
                          className="lg-input"
                          style={{ padding: '7px 10px', fontSize: 12.5 }}
                          placeholder="Delivery Slot"
                          value={slotMap[order.id] ?? order.delivery_slot ?? ''}
                          onChange={(e) => setSlotMap((m) => ({ ...m, [order.id]: e.target.value }))}
                        />
                        <input
                          className="lg-input"
                          style={{ padding: '7px 10px', fontSize: 12.5 }}
                          placeholder="Note / Reject Reason"
                          value={notesMap[order.id] ?? order.receiver_notes ?? ''}
                          onChange={(e) => setNotesMap((m) => ({ ...m, [order.id]: e.target.value }))}
                        />
                      </div>

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        {canAccept && (
                          <>
                            <GlassButton size="sm" variant="primary" onClick={() => void handleAccept(order.id)}>
                              <CheckCircle2 size={14} /> {t('accept')}
                            </GlassButton>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <input
                                type="number"
                                min={1}
                                max={order.quantity}
                                aria-label="Partial quantity"
                                className="lg-input"
                                style={{ width: 68, padding: '6px 8px', fontSize: 12 }}
                                placeholder={String(order.quantity)}
                                value={partialQtyMap[order.id] ?? String(order.quantity)}
                                onChange={(e) => setPartialQtyMap((m) => ({ ...m, [order.id]: e.target.value }))}
                              />
                              <GlassButton size="sm" variant="glass" onClick={() => void handlePartialAccept(order)}>
                                Partial Accept
                              </GlassButton>
                            </div>
                            <GlassButton
                              size="sm"
                              variant="glass"
                              onClick={() => {
                                setCounterOrder(order);
                                setCounterQty(String(order.quantity));
                                setCounterPrice(String(order.unit_price || 50));
                                setCounterNote('');
                              }}
                            >
                              <MessageSquare size={14} /> Counter-Offer
                            </GlassButton>
                            <GlassButton size="sm" variant="danger" onClick={() => void handleReject(order.id)}>
                              <XCircle size={14} /> Reject
                            </GlassButton>
                          </>
                        )}
                        {canDispatch && (
                          <GlassButton size="sm" variant="secondary" onClick={() => void handleDispatch(order.id)}>
                            <Truck size={14} /> {t('dispatch')} (+OTP)
                          </GlassButton>
                        )}
                        {canDeliver && (
                          <GlassButton size="sm" variant="primary" onClick={() => void handleDeliver(order.id)}>
                            <PackageCheck size={14} /> {t('markDelivered')}
                          </GlassButton>
                        )}
                      </div>
                    </div>
                  )}

                  {(order.expected_delivery_time || order.driver_name) && (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Clock size={12} /> ETA: {order.expected_delivery_time || 'Same-day'}
                      {order.driver_name ? ` · Driver: ${order.driver_name}` : ''}
                      {order.vehicle_number ? ` (${order.vehicle_number})` : ''}
                      {order.delivery_slot ? ` · Slot: ${order.delivery_slot}` : ''}
                      {order.receiver_notes ? ` · ${order.receiver_notes}` : ''}
                    </div>
                  )}
                </GlassPanel>
              );
            })}
        </div>
      )}

      {/* MY CATALOGUE & STOCK */}
      {activeTab === 'rec_catalogue' && (
        <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Package size={18} color="var(--primary-blue)" /> My Godown Catalogue &amp; Bulk Slabs
            </h2>
            <GlassBadge tone="blue">{catalogue.length} linked SKUs</GlassBadge>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="lg-table lg-table-responsive">
              <thead>
                <tr>
                  <th>Brand &amp; Product</th>
                  <th>Godown</th>
                  <th>Unit Price</th>
                  <th>Available Stock</th>
                  <th>MOQ &amp; Delivery</th>
                  <th>Bulk Price Slabs</th>
                  <th>Edit</th>
                </tr>
              </thead>
              <tbody>
                {catalogue.map((c) => {
                  const isEd = editCatId === c.id;
                  return (
                    <tr key={c.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{c.brand} {c.product_name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{c.pack_size} · {c.unit}</div>
                      </td>
                      <td>{c.supplier_name}</td>
                      <td>
                        {isEd ? (
                          <input type="number" className="lg-input" style={{ width: 78, padding: 5 }} value={catRate} onChange={(e) => setCatRate(e.target.value)} />
                        ) : (
                          <strong>₹{c.purchase_rate ?? '—'}</strong>
                        )}
                      </td>
                      <td>
                        {isEd ? (
                          <input type="number" className="lg-input" style={{ width: 82, padding: 5 }} value={catStock} onChange={(e) => setCatStock(e.target.value)} />
                        ) : (
                          <span>{c.available_stock} {c.unit}</span>
                        )}
                      </td>
                      <td>
                        {isEd ? (
                          <div style={{ display: 'flex', gap: 4 }}>
                            <input type="number" className="lg-input" style={{ width: 60, padding: 5 }} value={catMoq} onChange={(e) => setCatMoq(e.target.value)} />
                            <input type="number" className="lg-input" style={{ width: 60, padding: 5 }} value={catHours} onChange={(e) => setCatHours(e.target.value)} />
                          </div>
                        ) : (
                          <span>MOQ {c.moq} · {c.delivery_hours}h</span>
                        )}
                      </td>
                      <td>
                        {c.bulk_slabs?.length ? (
                          <div style={{ fontSize: 11.5 }}>
                            {c.bulk_slabs.map((s, idx) => (
                              <div key={idx}>{s.min_qty}+ {c.unit}: ₹{s.rate}</div>
                            ))}
                          </div>
                        ) : (
                          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Auto slabs on save</span>
                        )}
                      </td>
                      <td>
                        {isEd ? (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <GlassButton size="sm" variant="primary" onClick={() => void handleSaveCatalogueRow(c)}>Save</GlassButton>
                            <GlassButton size="sm" variant="glass" onClick={() => setEditCatId(null)}>Cancel</GlassButton>
                          </div>
                        ) : (
                          <GlassButton
                            size="sm"
                            variant="glass"
                            onClick={() => {
                              setEditCatId(c.id);
                              setCatRate(String(c.purchase_rate || 50));
                              setCatStock(String(c.available_stock || 250));
                              setCatMoq(String(c.moq || 1));
                              setCatHours(String(c.delivery_hours || 6));
                            }}
                          >
                            Edit Rate/Stock
                          </GlassButton>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </GlassPanel>
      )}

      {/* SHOPS / CUSTOMERS */}
      {activeTab === 'rec_customers' && (
        <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Store size={18} color="var(--primary-blue)" /> Ordering Kirana Shops
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
            {customers.map((c) => (
              <div key={c.shop_name} className="lg-subpanel" style={{ padding: 16 }}>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{c.shop_name}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>{c.address}</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontSize: 13 }}>
                  <span>Orders: <strong>{c.order_count}</strong></span>
                  <span>Volume: <strong>₹{Math.round(c.total_spend)}</strong></span>
                </div>
              </div>
            ))}
          </div>
        </GlassPanel>
      )}

      {/* PAYMENTS & PRINTABLE INVOICE */}
      {activeTab === 'rec_payments' && (
        <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
              <CreditCard size={18} color="var(--primary-blue)" /> {t('rec_payments')}
            </h2>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <GlassBadge tone="amber">{t('Pending')}: ₹{paymentsData.summary.pendingTotal}</GlassBadge>
              <GlassBadge tone="emerald">{t('paid')}: ₹{paymentsData.summary.collectedTotal}</GlassBadge>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="lg-table lg-table-responsive">
              <thead>
                <tr>
                  <th>{t('orders')}</th>
                  <th>{t('shopkeeper')}</th>
                  <th>{t('amount')}</th>
                  <th>{t('status')}</th>
                  <th>{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {paymentsData.orders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <div className="mono" style={{ fontWeight: 700 }}>{o.id}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{o.item_name} ({o.quantity} {o.unit})</div>
                    </td>
                    <td>{o.receiver_name || 'Sri Lakshmi Kirana & General Store'}</td>
                    <td>
                      <strong>₹{o.total_amount ?? 0}</strong>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Paid: ₹{o.paid_amount ?? 0}</div>
                    </td>
                    <td>
                      <GlassBadge tone={o.payment_status === 'Paid' ? 'emerald' : o.payment_status === 'Partially Paid' ? 'blue' : 'amber'}>
                        {o.payment_status || 'Pending'} {o.payment_method ? `(${o.payment_method})` : ''}
                      </GlassBadge>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <GlassButton size="sm" variant="primary" onClick={() => void handlePaymentUpdate(o, 'Paid', 'UPI')}>
                          Mark Paid (UPI)
                        </GlassButton>
                        <GlassButton size="sm" variant="glass" onClick={() => void handlePaymentUpdate(o, 'Partially Paid', 'Cash')}>
                          Part Paid (Cash)
                        </GlassButton>
                        <GlassButton size="sm" variant="glass" onClick={() => setPrintOrder(o)}>
                          <Printer size={13} /> {t('print')}
                        </GlassButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassPanel>
      )}

      {/* RECEIVER ANALYTICS & DEMAND FORECAST */}
      {activeTab === 'rec_analytics' && analyticsData && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <GlassPanel style={{ padding: 18 }}>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Total Wholesale Revenue</div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }}>₹{Math.round(analyticsData.totalRevenue)}</div>
            </GlassPanel>
            <GlassPanel style={{ padding: 18 }}>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Total Orders Handled</div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4, color: 'var(--primary-blue)' }}>{analyticsData.totalOrders}</div>
            </GlassPanel>
            <GlassPanel style={{ padding: 18 }}>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>OTP Delivery Completion Rate</div>
              <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4, color: 'var(--metric-emerald)' }}>{analyticsData.deliveryRatePct}%</div>
            </GlassPanel>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 16 }}>
            <GlassPanel style={{ padding: 18 }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                <BarChart3 size={16} color="var(--primary-blue)" /> Most Ordered Products
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {analyticsData.mostOrdered.map((m) => (
                  <div key={`${m.brand}-${m.item_name}`} className="lg-subpanel" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between' }}>
                    <div>
                      <strong>{m.brand} {m.item_name}</strong>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{m.orders} orders</div>
                    </div>
                    <strong>{m.total_qty} qty · ₹{Math.round(m.total_revenue)}</strong>
                  </div>
                ))}
              </div>
            </GlassPanel>

            <GlassPanel style={{ padding: 18 }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>Shop Demand Forecast</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {analyticsData.demandForecast.map((d) => (
                  <div key={`${d.brand}-${d.item_name}`} className="lg-subpanel" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <strong>{d.brand} {d.item_name}</strong>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {d.days_remaining !== null ? `Est. ${d.days_remaining}d left` : 'Low stock in shop'}
                      </div>
                    </div>
                    <GlassBadge tone={d.urgency === 'Critical' ? 'rose' : 'amber'}>
                      Need ~{d.recommended_reorder_qty} {d.unit}
                    </GlassBadge>
                  </div>
                ))}
              </div>
            </GlassPanel>
          </div>
        </div>
      )}

      {/* COUNTER-OFFER MODAL */}
      {counterOrder && (
        <div
          role="dialog"
          aria-modal="true"
          style={{ position: 'fixed', inset: 0, zIndex: 85, background: 'rgba(15,23,42,0.55)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          <GlassPanel prism style={{ width: 'min(440px, 100%)', padding: 22, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ fontSize: 17, fontWeight: 700 }}>Send Counter-Offer ({counterOrder.id})</h3>
            <form onSubmit={handleCounterOfferSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label style={{ fontSize: 12, fontWeight: 600 }}>Proposed Quantity ({counterOrder.unit})</label>
              <input type="number" min={1} className="lg-input" value={counterQty} onChange={(e) => setCounterQty(e.target.value)} />
              <label style={{ fontSize: 12, fontWeight: 600 }}>Proposed Unit Price (₹)</label>
              <input type="number" min={1} className="lg-input" value={counterPrice} onChange={(e) => setCounterPrice(e.target.value)} />
              <label style={{ fontSize: 12, fontWeight: 600 }}>Proposed Delivery Time</label>
              <input className="lg-input" value={counterEta} onChange={(e) => setCounterEta(e.target.value)} />
              <label style={{ fontSize: 12, fontWeight: 600 }}>Note for Shopkeeper</label>
              <input className="lg-input" placeholder="e.g. Fresh harvest batch rate" value={counterNote} onChange={(e) => setCounterNote(e.target.value)} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <GlassButton type="button" variant="glass" onClick={() => setCounterOrder(null)}>Cancel</GlassButton>
                <GlassButton type="submit" variant="primary">Send Counter-Offer</GlassButton>
              </div>
            </form>
          </GlassPanel>
        </div>
      )}

      {/* PRINTABLE RECEIVER INVOICE MODAL */}
      {printOrder && (
        <div
          role="dialog"
          aria-modal="true"
          style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(15,23,42,0.58)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          <GlassPanel style={{ width: 'min(520px, 100%)', padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700 }}>Wholesale Invoice — {printOrder.id}</h2>
            <div style={{ fontSize: 13 }}>
              <strong>From:</strong> {printOrder.supplier_name}<br />
              <strong>To:</strong> {printOrder.receiver_name || 'Sri Lakshmi Kirana & General Store'}<br />
              <strong>Item:</strong> {printOrder.brand} {printOrder.item_name} ({printOrder.pack_size})<br />
              <strong>Quantity:</strong> {printOrder.quantity} {printOrder.unit}<br />
              <strong>Total Amount:</strong> ₹{printOrder.total_amount ?? 0}<br />
              <strong>Payment Status:</strong> {printOrder.payment_status || 'Pending'} ({printOrder.payment_method || 'Credit'})
            </div>
            <div className="no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <GlassButton variant="glass" onClick={() => setPrintOrder(null)}>Close</GlassButton>
              <GlassButton variant="primary" onClick={() => window.print()}>
                <Printer size={14} /> Print / Save PDF
              </GlassButton>
            </div>
          </GlassPanel>
        </div>
      )}
    </div>
  );
};
