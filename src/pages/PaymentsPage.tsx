import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Plus,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api/client';
import {
  EmptyStateCard,
  ErrorStateCard,
  GlassBadge,
  GlassButton,
  GlassPanel,
  ModalDialog,
  SegmentedTabs,
  SkeletonBlock,
} from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { FinancialSummary, PaymentRecord, PurchaseRequest, UserRole } from '../types';

interface PaymentsPageProps {
  role: UserRole;
  refreshTick: number;
  onDataChanged: () => void;
}

const STATUS_TONE: Record<string, 'neutral' | 'emerald' | 'amber' | 'rose' | 'cyan'> = {
  Completed: 'emerald',
  'Partially Paid': 'cyan',
  Pending: 'amber',
  Failed: 'rose',
  Refunded: 'neutral',
};

export const PaymentsPage: React.FC<PaymentsPageProps> = ({ role, refreshTick, onDataChanged }) => {
  const { t, formatINR } = useLanguage();
  const [subTab, setSubTab] = useState<'transactions' | 'reports'>('transactions');
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [orders, setOrders] = useState<PurchaseRequest[]>([]);
  const [gatewayInfo, setGatewayInfo] = useState<{
    razorpayConfigured: boolean;
    storeUpiId: string;
    receiverUpiId: string;
  } | null>(null);

  const [statusFilter, setStatusFilter] = useState('all');
  const [methodFilter, setMethodFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Record payment modal
  const [recordOpen, setRecordOpen] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [supplierName, setSupplierName] = useState('Sri Traders');
  const [amountInput, setAmountInput] = useState('');
  const [methodInput, setMethodInput] = useState('Cash');
  const [refInput, setRefInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // UPI QR / Link modal
  const [upiModalOpen, setUpiModalOpen] = useState(false);
  const [upiLinkInfo, setUpiLinkInfo] = useState<{
    upiUri?: string;
    payeeVpa?: string;
    txnRef?: string;
    message: string;
    requiresCredentials?: boolean;
  } | null>(null);

  // Receipt modal
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [payRes, sumRes, ordRes] = await Promise.all([
        api.payments({ status: statusFilter, method: methodFilter, search, dateFrom }),
        api.paymentSummary(),
        role === 'receiver' ? api.receiverOrders('all', 'all') : api.purchases('all'),
      ]);
      setPayments(payRes.payments);
      setGatewayInfo(payRes.gateway);
      setSummary(sumRes.summary);
      setOrders('orders' in ordRes ? ordRes.orders : ordRes.requests);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load payment records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, [statusFilter, methodFilter, search, dateFrom, role, refreshTick]);

  const handleRecordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amountInput);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a valid positive payment amount.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const chosenOrder = orders.find((o) => o.id === selectedOrderId);
      const res = await api.recordPayment({
        purchase_request_id: selectedOrderId || undefined,
        supplier_name: chosenOrder?.supplier_name || supplierName,
        amount: amt,
        payment_method: methodInput,
        status: methodInput === 'Cash' || role === 'receiver' ? 'Completed' : 'Pending',
        reference_number: refInput.trim() || undefined,
        idempotency_key: `UI-${role}-${Date.now()}-${amt}`,
        notes: notesInput.trim() || undefined,
      });
      setRecordOpen(false);
      setAmountInput('');
      setRefInput('');
      setNotesInput('');
      setBanner(`${res.payment.id} (${t(res.payment.status)}): ${formatINR(res.payment.amount)}`);
      onDataChanged();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerateUpi = async (method: 'UPI' | 'Razorpay') => {
    const amt = Number(amountInput || 500);
    setError(null);
    try {
      const chosenOrder = orders.find((o) => o.id === selectedOrderId);
      const out = await api.createPaymentIntent({
        purchase_request_id: selectedOrderId || undefined,
        supplier_name: chosenOrder?.supplier_name || supplierName,
        amount: amt,
        method,
      });
      setUpiLinkInfo(out);
      onDataChanged();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initiate payment link');
    }
  };

  const handleVerify = async (p: PaymentRecord, targetStatus: 'Completed' | 'Failed') => {
    setError(null);
    try {
      const res = await api.verifyPayment(p.id, { status: targetStatus, reference_number: p.reference_number });
      setBanner(`${res.payment.id} → ${t(res.payment.status)}`);
      onDataChanged();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed');
    }
  };

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <h1 className="lg-page-title">{t('payments')}</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <SegmentedTabs
            value={subTab}
            onChange={setSubTab}
            options={[
              { value: 'transactions', label: t('transactions') },
              { value: 'reports', label: t('financialReports') },
            ]}
          />
          <GlassButton size="sm" variant="secondary" onClick={() => setUpiModalOpen(true)}>
            <QrCode size={14} /> {t('upi')}
          </GlassButton>
          <GlassButton size="sm" variant="primary" onClick={() => setRecordOpen(true)}>
            <Plus size={14} /> {t('recordPayment')}
          </GlassButton>
        </div>
      </div>

      {/* 4 Financial KPIs */}
      <div className="kpi-grid-4">
        <GlassPanel style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {role === 'receiver' ? t('totalCollections') : t('supplierPayments')}
          </div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: 'var(--metric-emerald)' }}>
            {formatINR(role === 'receiver' ? (summary?.totalCollections ?? 0) : (summary?.totalSupplierPayments ?? 0))}
          </div>
        </GlassPanel>

        <GlassPanel style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('pendingPayments')}</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: 'var(--metric-amber)' }}>
            {formatINR(summary?.pendingPaymentsTotal ?? 0)}
          </div>
        </GlassPanel>

        <GlassPanel style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('outstandingBalance')}</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
            {formatINR(summary?.outstandingBalance ?? 0)}
          </div>
        </GlassPanel>

        <GlassPanel style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('failedPayments')}</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: 'var(--danger-rose)' }}>
            {summary?.failedCount ?? 0}
          </div>
        </GlassPanel>
      </div>

      {error && <ErrorStateCard message={error} onRetry={loadData} />}
      {banner && (
        <GlassPanel style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={16} color="var(--success-emerald)" />
          <span style={{ fontSize: 13.5, fontWeight: 600 }}>{banner}</span>
        </GlassPanel>
      )}

      {subTab === 'transactions' && (
        <>
          <GlassPanel style={{ padding: 12, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 200px' }}>
              <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                className="lg-input"
                style={{ paddingLeft: 34 }}
                placeholder={`${t('transactionId')} / ${t('referenceNumber')} / ${t('supplier')}...`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select aria-label={t('status')} className="lg-select" style={{ width: 'auto', minWidth: 135 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">{t('all')} — {t('status')}</option>
              <option value="Completed">{t('completedPayments')}</option>
              <option value="Pending">{t('Pending')}</option>
              <option value="Partially Paid">{t('Partially Paid')}</option>
              <option value="Failed">{t('failedPayments')}</option>
            </select>
            <select aria-label={t('paymentMethod')} className="lg-select" style={{ width: 'auto', minWidth: 135 }} value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)}>
              <option value="all">{t('all')} — {t('paymentMethod')}</option>
              <option value="Cash">{t('cash')}</option>
              <option value="UPI">{t('upi')}</option>
              <option value="Bank Transfer">{t('bankTransfer')}</option>
              <option value="Razorpay">Razorpay</option>
            </select>
            <input type="date" aria-label={t('date')} className="lg-input" style={{ width: 'auto' }} value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
          </GlassPanel>

          <GlassPanel style={{ padding: 16 }}>
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <SkeletonBlock height={40} />
                <SkeletonBlock height={40} />
              </div>
            ) : payments.length === 0 ? (
              <EmptyStateCard message={t('noRecords')} />
            ) : (
              <>
                <div className="lg-desktop-only" style={{ overflowX: 'auto' }}>
                  <table className="lg-table" style={{ width: '100%', fontSize: 13.5 }}>
                    <thead>
                      <tr>
                        <th>{t('transactionId')}</th>
                        <th>{t('orders')}</th>
                        <th>{role === 'receiver' ? t('shopkeeper') : t('supplier')}</th>
                        <th>{t('paymentMethod')}</th>
                        <th>{t('referenceNumber')}</th>
                        <th>{t('status')}</th>
                        <th>{t('amount')}</th>
                        <th style={{ textAlign: 'right' }}>{t('actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <div className="mono" style={{ fontWeight: 700 }}>{p.id}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {new Date(p.created_at).toLocaleString()}
                            </div>
                          </td>
                          <td className="mono">{p.purchase_request_id || '—'}</td>
                          <td>{role === 'receiver' ? p.shop_name : p.supplier_name}</td>
                          <td>{p.payment_method}</td>
                          <td className="mono" style={{ fontSize: 12 }}>{p.reference_number || '—'}</td>
                          <td>
                            <GlassBadge tone={STATUS_TONE[p.status] || 'neutral'}>
                              {t(p.status)}
                            </GlassBadge>
                          </td>
                          <td><strong>{formatINR(p.amount)}</strong></td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                              <GlassButton size="sm" variant="glass" onClick={() => setReceiptPayment(p)}>
                                <Printer size={13} /> {t('receipt')}
                              </GlassButton>
                              {role === 'receiver' && p.status === 'Pending' && (
                                <>
                                  <GlassButton size="sm" variant="primary" onClick={() => void handleVerify(p, 'Completed')}>
                                    <ShieldCheck size={13} /> {t('verifyPayment')}
                                  </GlassButton>
                                  <GlassButton size="sm" variant="danger" onClick={() => void handleVerify(p, 'Failed')}>
                                    {t('Failed')}
                                  </GlassButton>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="lg-mobile-only" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {payments.map((p) => (
                    <div key={p.id} className="lg-mobile-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong className="mono">{p.id}</strong>
                        <GlassBadge tone={STATUS_TONE[p.status] || 'neutral'}>{t(p.status)}</GlassBadge>
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>{formatINR(p.amount)} · {p.payment_method}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {role === 'receiver' ? p.shop_name : p.supplier_name} · {p.purchase_request_id || t('directPayment')} · {p.reference_number || '—'}
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <GlassButton size="sm" variant="glass" onClick={() => setReceiptPayment(p)}>
                          <Printer size={13} /> {t('receipt')}
                        </GlassButton>
                        {role === 'receiver' && p.status === 'Pending' && (
                          <GlassButton size="sm" variant="primary" onClick={() => void handleVerify(p, 'Completed')}>
                            <ShieldCheck size={13} /> {t('verifyPayment')}
                          </GlassButton>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </GlassPanel>
        </>
      )}

      {subTab === 'reports' && summary && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            {role === 'shopkeeper' && (
              <>
                <GlassPanel style={{ padding: 16 }}>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('totalSales')}</div>
                  <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{formatINR(summary.totalSalesRevenue)}</div>
                </GlassPanel>
                <GlassPanel style={{ padding: 16 }}>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('estimatedGrossProfit')}</div>
                  <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: 'var(--metric-emerald)' }}>
                    {summary.estimatedGrossProfit !== null ? formatINR(summary.estimatedGrossProfit) : '—'}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>{summary.profitNote}</div>
                </GlassPanel>
              </>
            )}
            <GlassPanel style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('paymentMethod')} Breakdown</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                {Object.entries(summary.methodBreakdown).length === 0 ? (
                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{t('noRecords')}</span>
                ) : (
                  Object.entries(summary.methodBreakdown).map(([m, val]) => (
                    <div key={m} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <span>{m}</span>
                      <strong>{formatINR(val)}</strong>
                    </div>
                  ))
                )}
              </div>
            </GlassPanel>
          </div>

          <GlassPanel style={{ padding: 16, overflowX: 'auto' }}>
            <h2 className="lg-section-title" style={{ marginBottom: 10 }}>{t('orders')} — {t('outstandingBalance')}</h2>
            <table className="lg-table" style={{ width: '100%', fontSize: 13 }}>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>{t('productName')}</th>
                  <th>{t('supplier')}</th>
                  <th>Total</th>
                  <th>Paid</th>
                  <th>{t('status')}</th>
                </tr>
              </thead>
              <tbody>
                {summary.orderBalances.slice(0, 15).map((o) => (
                  <tr key={o.id}>
                    <td className="mono">{o.id}</td>
                    <td>{o.brand} {o.item_name}</td>
                    <td>{o.supplier_name}</td>
                    <td>{formatINR(Number(o.total_amount || 0))}</td>
                    <td>{formatINR(Number(o.paid_amount || 0))}</td>
                    <td><GlassBadge tone={o.payment_status === 'Paid' ? 'emerald' : 'amber'}>{o.payment_status || 'Pending'}</GlassBadge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </GlassPanel>
        </div>
      )}

      {/* Record Payment Modal */}
      <ModalDialog open={recordOpen} title={t('recordPayment')} onClose={() => setRecordOpen(false)}>
        <form onSubmit={(e) => void handleRecordSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('orders')} (Optional)</label>
            <select className="lg-select" value={selectedOrderId} onChange={(e) => setSelectedOrderId(e.target.value)}>
              <option value="">-- Direct Payment --</option>
              {orders.filter((o) => o.status !== 'Cancelled').slice(0, 25).map((o) => (
                <option key={o.id} value={o.id}>{o.id} · {o.item_name} ({formatINR(Number(o.total_amount || 0))})</option>
              ))}
            </select>
          </div>
          {!selectedOrderId && role === 'shopkeeper' && (
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('supplierName')}</label>
              <input className="lg-input" value={supplierName} onChange={(e) => setSupplierName(e.target.value)} />
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('amount')} (₹) *</label>
              <input type="number" min={1} step="0.01" required className="lg-input" value={amountInput} onChange={(e) => setAmountInput(e.target.value)} />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('paymentMethod')}</label>
              <select className="lg-select" value={methodInput} onChange={(e) => setMethodInput(e.target.value)}>
                <option value="Cash">{t('cash')}</option>
                <option value="UPI">{t('upi')}</option>
                <option value="Bank Transfer">{t('bankTransfer')}</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('referenceNumber')}</label>
            <input className="lg-input" placeholder="UTR / NEFT / Cash Receipt No." value={refInput} onChange={(e) => setRefInput(e.target.value)} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('notes')}</label>
            <input className="lg-input" value={notesInput} onChange={(e) => setNotesInput(e.target.value)} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <GlassButton type="button" variant="glass" onClick={() => setRecordOpen(false)}>{t('cancel')}</GlassButton>
            <GlassButton type="submit" variant="primary" disabled={submitting}>
              <CreditCard size={14} /> {t('save')}
            </GlassButton>
          </div>
        </form>
      </ModalDialog>

      {/* UPI / Gateway Link Modal */}
      <ModalDialog open={upiModalOpen} title={`${t('upi')} / Gateway`} onClose={() => { setUpiModalOpen(false); setUpiLinkInfo(null); }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('amount')} (₹)</label>
            <input type="number" min={1} className="lg-input" value={amountInput || '500'} onChange={(e) => setAmountInput(e.target.value)} />
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <GlassButton type="button" variant="primary" onClick={() => void handleGenerateUpi('UPI')}>
              <QrCode size={14} /> Generate UPI Link (Pending)
            </GlassButton>
            <GlassButton type="button" variant="glass" onClick={() => void handleGenerateUpi('Razorpay')}>
              Razorpay ({gatewayInfo?.razorpayConfigured ? 'Ready' : 'Key Required'})
            </GlassButton>
          </div>
          {upiLinkInfo && (
            <GlassPanel subtle style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5 }}>
              <div><strong>{upiLinkInfo.message}</strong></div>
              {upiLinkInfo.payeeVpa && <div>Payee VPA: <span className="mono">{upiLinkInfo.payeeVpa}</span></div>}
              {upiLinkInfo.txnRef && <div>Ref: <span className="mono">{upiLinkInfo.txnRef}</span></div>}
              {upiLinkInfo.upiUri && (
                <a href={upiLinkInfo.upiUri} style={{ color: 'var(--primary-blue)', wordBreak: 'break-all', fontWeight: 600 }}>
                  {upiLinkInfo.upiUri}
                </a>
              )}
            </GlassPanel>
          )}
        </div>
      </ModalDialog>

      {/* Printable Receipt Modal */}
      <ModalDialog open={Boolean(receiptPayment)} title={`${t('receipt')} — ${receiptPayment?.receipt_number || receiptPayment?.id}`} onClose={() => setReceiptPayment(null)}>
        {receiptPayment && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{t('transactionId')}</span>
              <strong className="mono">{receiptPayment.id}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{t('status')}</span>
              <GlassBadge tone={STATUS_TONE[receiptPayment.status] || 'neutral'}>{t(receiptPayment.status)}</GlassBadge>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{t('shopkeeper')}</span>
              <strong>{receiptPayment.shop_name}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{t('supplier')}</span>
              <strong>{receiptPayment.supplier_name}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{t('paymentMethod')}</span>
              <strong>{receiptPayment.payment_method}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>{t('referenceNumber')}</span>
              <strong className="mono">{receiptPayment.reference_number || '—'}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 17, borderTop: '1px solid var(--glass-border)', paddingTop: 10 }}>
              <strong>{t('total')}</strong>
              <strong style={{ color: 'var(--metric-emerald)' }}>{formatINR(receiptPayment.amount)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
              <GlassButton type="button" variant="primary" onClick={() => window.print()}>
                <Printer size={14} /> Print
              </GlassButton>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
};
