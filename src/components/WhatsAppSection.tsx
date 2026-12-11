import React, { useEffect, useState } from 'react';
import { CheckCircle2, MessageSquare, Send } from 'lucide-react';
import { api } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import type { WhatsAppStatusPayload } from '../types';
import { GlassBadge, GlassButton, GlassPanel, ToggleSwitch } from './GlassUI';

export const WhatsAppSection: React.FC = () => {
  const { t, lang } = useLanguage();
  const [data, setData] = useState<WhatsAppStatusPayload | null>(null);
  const [phone, setPhone] = useState('');
  const [optedIn, setOptedIn] = useState(true);
  const [notifyOrder, setNotifyOrder] = useState(true);
  const [notifyPay, setNotifyPay] = useState(true);
  const [notifyLow, setNotifyLow] = useState(true);
  const [notifyDisp, setNotifyDisp] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = () => {
    api
      .whatsappStatus()
      .then((res) => {
        setData(res);
        if (res.account) {
          setPhone(res.account.phone_number || '');
          setOptedIn(res.account.opted_in === 1);
          setNotifyOrder(res.account.notify_order_updates === 1);
          setNotifyPay(res.account.notify_payments === 1);
          setNotifyLow(res.account.notify_low_stock === 1);
          setNotifyDisp(res.account.notify_dispatch === 1);
        }
      })
      .catch((e) => setErr(e instanceof Error ? e.message : 'Failed to load WhatsApp configuration'));
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await api.updateWhatsappPreferences({
        phone_number: phone,
        opted_in: optedIn,
        notify_order_updates: notifyOrder,
        notify_payments: notifyPay,
        notify_low_stock: notifyLow,
        notify_dispatch: notifyDisp,
        preferred_language: lang,
      });
      setMsg('WhatsApp settings saved cleanly.');
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save WhatsApp settings');
    } finally {
      setBusy(false);
    }
  };

  const handleSendTest = async () => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await api.sendWhatsappTest();
      if (res.delivered) {
        setMsg(`Message delivered via Cloud API (${res.messageId}).`);
      } else {
        setMsg(`${res.status}: ${res.error || 'Credentials required for external WhatsApp delivery.'}`);
      }
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to test WhatsApp delivery');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <GlassBadge tone={data?.env.connected ? 'emerald' : 'amber'}>
          <MessageSquare size={13} />
          {data?.env.connected ? t('whatsappConnected') : t('whatsappDisconnected')}
        </GlassBadge>
        {data?.env.phoneNumberIdMasked && (
          <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Cloud API {data.env.apiVersion} ({data.env.phoneNumberIdMasked})
          </span>
        )}
      </div>

      {!data?.env.connected && (
        <GlassPanel subtle style={{ padding: 12, fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <strong>Setup Required on Backend (.env):</strong>
          <span className="mono">Missing: {data?.env.missingCredentials.join(', ') || 'WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID'}</span>
          <span>Webhook URL: <span className="mono">/api/whatsapp/webhook</span> · Verify Token: <span className="mono">{data?.env.verifyToken || 'vyapaarvoice_wa_verify'}</span></span>
        </GlassPanel>
      )}

      {err && <GlassBadge tone="rose">{err}</GlassBadge>}
      {msg && (
        <GlassBadge tone="emerald">
          <CheckCircle2 size={13} /> {msg}
        </GlassBadge>
      )}

      <form onSubmit={(e) => void handleSave(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div>
          <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('whatsappNumber')}</label>
          <input className="lg-input" placeholder="+919848022334" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>

        <div className="lg-setting-row">
          <span style={{ fontSize: 13.5, fontWeight: 600 }}>{t('optedIn')}</span>
          <ToggleSwitch checked={optedIn} onChange={setOptedIn} label={t('optedIn')} />
        </div>
        <div className="lg-setting-row">
          <span style={{ fontSize: 13.5 }}>{t('orders')} Updates</span>
          <ToggleSwitch checked={notifyOrder} onChange={setNotifyOrder} label="Order updates" />
        </div>
        <div className="lg-setting-row">
          <span style={{ fontSize: 13.5 }}>{t('payments')} Alerts</span>
          <ToggleSwitch checked={notifyPay} onChange={setNotifyPay} label="Payment alerts" />
        </div>
        <div className="lg-setting-row">
          <span style={{ fontSize: 13.5 }}>{t('lowStock')} Reminders</span>
          <ToggleSwitch checked={notifyLow} onChange={setNotifyLow} label="Low stock alerts" />
        </div>
        <div className="lg-setting-row">
          <span style={{ fontSize: 13.5 }}>{t('rec_dispatch')} Reminders</span>
          <ToggleSwitch checked={notifyDisp} onChange={setNotifyDisp} label="Dispatch alerts" />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
          <GlassButton type="submit" variant="primary" disabled={busy}>{t('save')}</GlassButton>
          <GlassButton type="button" variant="glass" disabled={busy} onClick={() => void handleSendTest()}>
            <Send size={13} /> {t('sendTestMessage')}
          </GlassButton>
        </div>
      </form>

      {data && data.messages.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>Recent WhatsApp Log</div>
          {data.messages.slice(0, 5).map((m) => (
            <div key={m.id} className="lg-subpanel" style={{ padding: '8px 12px', fontSize: 12.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2, gap: 6 }}>
                <strong>{m.direction === 'inbound' ? 'Inbound' : 'Outbound'}</strong>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <GlassBadge tone={m.status === 'sent' || m.status === 'received' ? 'emerald' : 'amber'}>{m.status}</GlassBadge>
                  {m.direction === 'outbound' && m.status !== 'sent' && (
                    <GlassButton
                      type="button"
                      size="sm"
                      variant="glass"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        const out = await api.retryWhatsappMessage(m.id).catch(() => null);
                        if (out) setMsg(`${out.status}${out.error ? `: ${out.error}` : ''}`);
                        setBusy(false);
                        load();
                      }}
                    >
                      {t('retrySend')}
                    </GlassButton>
                  )}
                </div>
              </div>
              <div>{m.message_text}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
