import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  Plus,
  Printer,
  Share2,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel, SegmentedTabs } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { InvoiceRecord, KhataEntry } from '../types';

interface KhataInvoicesPageProps {
  refreshTick: number;
  onDataChanged: () => void;
}

export const KhataInvoicesPage: React.FC<KhataInvoicesPageProps> = ({
  refreshTick,
  onDataChanged,
}) => {
  const { t } = useLanguage();
  const [subTab, setSubTab] = useState<'khata' | 'invoices' | 'exports'>('khata');
  const [entries, setEntries] = useState<KhataEntry[]>([]);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  // Khata form
  const [custName, setCustName] = useState('');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('200');
  const [note, setNote] = useState('');

  // Invoice form
  const [invCustomer, setInvCustomer] = useState('Ramesh');
  const [invItem, setInvItem] = useState('Sona Masoori Rice');
  const [invQty, setInvQty] = useState('5');

  const load = () => {
    Promise.all([api.khata(), api.invoices()])
      .then(([kRes, iRes]) => {
        setEntries(kRes.entries);
        setPendingTotal(kRes.pending_total);
        setInvoices(iRes.invoices);
        if (!selectedInvoice && iRes.invoices.length > 0) setSelectedInvoice(iRes.invoices[0]);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load Khata & Invoices'));
  };

  useEffect(() => {
    load();
  }, [refreshTick]);

  const handleAddKhata = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.addKhata({ customer_name: custName, amount: Number(amount), phone, note });
      setCustName('');
      setPhone('');
      setNote('');
      setBanner('Udhar entry added to Khata ledger.');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add Khata entry');
    }
  };

  const handleSettle = async (id: string) => {
    await api.settleKhata(id);
    setBanner('Khata due marked Settled.');
    onDataChanged();
  };

  const handleGenerateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.generateInvoice({
        customer_name: invCustomer,
        item_name: invItem,
        quantity: Number(invQty),
      });
      setSelectedInvoice(res.invoice);
      setBanner(`Generated GST Bill ${res.invoice.invoice_no}.`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate invoice');
    }
  };

  const copyReminder = (entry: KhataEntry) => {
    const msg = `Namaskaram ${entry.customer_name} garu! Reminder from Sri Lakshmi Kirana Store: your pending Khata balance is ₹${entry.amount} (${entry.note || 'Groceries'}). Please settle at your convenience.`;
    void navigator.clipboard?.writeText(msg).catch(() => undefined);
    setBanner(`Payment reminder copied: "${msg}"`);
  };

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h1 className="lg-page-title">{t('khataGst')}</h1>

        <SegmentedTabs
          value={subTab}
          onChange={setSubTab}
          options={[
            { value: 'khata', label: t('khataLedger') },
            { value: 'invoices', label: t('gstInvoices') },
            { value: 'exports', label: t('exportCsv') },
          ]}
        />
      </div>

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {banner && <GlassBadge tone="emerald">{banner}</GlassBadge>}

      {subTab === 'khata' && (
        <>
          <GlassPanel prism style={{ padding: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <BookOpen size={20} color="var(--primary-blue)" />
              <div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Total Pending Udhar</div>
                <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--metric-amber)' }}>₹{pendingTotal}</div>
              </div>
            </div>

            <form onSubmit={handleAddKhata} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', flex: '1 1 360px', justifyContent: 'flex-end' }}>
              <input className="lg-input" style={{ maxWidth: 150 }} required placeholder="Customer *" value={custName} onChange={(e) => setCustName(e.target.value)} />
              <input className="lg-input" style={{ maxWidth: 110 }} type="number" min={1} required placeholder="₹ Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <input className="lg-input" style={{ maxWidth: 130 }} placeholder="Mobile (opt)" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <input className="lg-input" style={{ maxWidth: 150 }} placeholder="Note (e.g. Rice)" value={note} onChange={(e) => setNote(e.target.value)} />
              <GlassButton type="submit" variant="primary" size="sm">
                <Plus size={14} /> {t('addUdhar')}
              </GlassButton>
            </form>
          </GlassPanel>

          <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {entries.map((e) => (
              <div key={e.id} className="lg-subpanel" style={{ padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong style={{ fontSize: 15 }}>{e.customer_name}</strong>
                    <GlassBadge tone={e.status === 'Settled' ? 'emerald' : 'amber'}>{e.status}</GlassBadge>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    ₹{e.amount} · {e.note || 'Kirana credit'} {e.phone ? `· ${e.phone}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {e.status === 'Pending' && (
                    <>
                      <GlassButton size="sm" variant="glass" onClick={() => copyReminder(e)}>
                        <Share2 size={13} /> {t('remindCustomer')}
                      </GlassButton>
                      <GlassButton size="sm" variant="primary" onClick={() => void handleSettle(e.id)}>
                        <CheckCircle2 size={13} /> {t('markSettled')}
                      </GlassButton>
                    </>
                  )}
                </div>
              </div>
            ))}
          </GlassPanel>
        </>
      )}

      {subTab === 'invoices' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 18, alignItems: 'start' }}>
          <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileText size={17} color="var(--primary-blue)" />
              <h2 style={{ fontSize: 16, fontWeight: 700 }}>{t('gstInvoices')}</h2>
            </div>

            <form onSubmit={handleGenerateInvoice} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input className="lg-input" placeholder="Customer Name" value={invCustomer} onChange={(e) => setInvCustomer(e.target.value)} />
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 8 }}>
                <input className="lg-input" placeholder="Product Name" value={invItem} onChange={(e) => setInvItem(e.target.value)} />
                <input type="number" min={1} className="lg-input" placeholder="Qty" value={invQty} onChange={(e) => setInvQty(e.target.value)} />
              </div>
              <GlassButton type="submit" variant="primary">Generate Bill (Or say “Bill ready cheyyi”)</GlassButton>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {invoices.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => setSelectedInvoice(inv)}
                  className="lg-subpanel"
                  style={{
                    padding: '10px 12px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    borderColor: selectedInvoice?.id === inv.id ? 'var(--primary-blue)' : undefined,
                  }}
                >
                  <span><strong className="mono">{inv.invoice_no}</strong> · {inv.customer_name}</span>
                  <strong>₹{inv.grand_total}</strong>
                </button>
              ))}
            </div>
          </GlassPanel>

          <GlassPanel prism style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            {selectedInvoice ? (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div className="mono" style={{ fontWeight: 700 }}>{selectedInvoice.invoice_no}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Sri Lakshmi Kirana & General Store · Tax Invoice</div>
                  </div>
                  <GlassButton size="sm" variant="secondary" onClick={() => window.print()}>
                    <Printer size={14} /> Print / PDF
                  </GlassButton>
                </div>

                <div style={{ fontSize: 13 }}>
                  Customer: <strong>{selectedInvoice.customer_name}</strong> · Date: {new Date(selectedInvoice.created_at).toLocaleDateString()}
                </div>

                <div className="lg-subpanel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {selectedInvoice.items.map((line, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <span>{line.brand} {line.name} × {line.qty} {line.unit} (GST {line.gstPct}%)</span>
                      <strong>₹{line.amount}</strong>
                    </div>
                  ))}
                  <hr style={{ borderColor: 'var(--glass-border)' }} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--text-muted)' }}>
                    <span>Subtotal</span><span>₹{selectedInvoice.subtotal}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--text-muted)' }}>
                    <span>GST (CGST + SGST)</span><span>₹{selectedInvoice.gst_total}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 16, fontWeight: 700 }}>
                    <span>Grand Total</span><span>₹{selectedInvoice.grand_total}</span>
                  </div>
                </div>
              </>
            ) : (
              <div style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>Generate or select an invoice to preview & print.</div>
            )}
          </GlassPanel>
        </div>
      )}

      {subTab === 'exports' && (
        <GlassPanel prism style={{ padding: 24, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
          <div className="lg-subpanel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong>Inventory CSV</strong>
            <GlassButton variant="primary" size="sm" onClick={() => void api.downloadCsv('inventory')}>
              <Download size={14} /> Export Inventory
            </GlassButton>
          </div>
          <div className="lg-subpanel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong>Orders CSV</strong>
            <GlassButton variant="secondary" size="sm" onClick={() => void api.downloadCsv('orders')}>
              <Download size={14} /> Export Orders
            </GlassButton>
          </div>
          <div className="lg-subpanel" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong>Activity Log CSV</strong>
            <GlassButton variant="glass" size="sm" onClick={() => void api.downloadCsv('activity')}>
              <Download size={14} /> Export Activity
            </GlassButton>
          </div>
        </GlassPanel>
      )}
    </div>
  );
};
