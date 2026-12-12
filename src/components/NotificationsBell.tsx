import React, { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { api } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import type { NavTab, NotificationItem, UserRole } from '../types';
import { GlassBadge, GlassButton, GlassPanel } from './GlassUI';

interface NotificationsBellProps {
  refreshTick: number;
  userRole?: UserRole;
  onNavigate?: (tab: NavTab) => void;
}

export const NotificationsBell: React.FC<NotificationsBellProps> = ({ refreshTick, userRole = 'shopkeeper', onNavigate }) => {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const ref = useRef<HTMLDivElement | null>(null);

  const load = () => {
    api
      .notifications()
      .then((res) => {
        setItems(res.notifications);
        setUnread(res.unreadCount);
      })
      .catch(() => undefined);
  };

  useEffect(() => {
    load();
  }, [refreshTick]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <GlassButton
        type="button"
        variant="glass"
        size="icon"
        aria-label={`Notifications (${unread} unread)`}
        onClick={() => setOpen((v) => !v)}
        style={{ position: 'relative' }}
      >
        <Bell size={17} />
        {unread > 0 && (
          <span
            style={{
              position: 'absolute',
              top: 4,
              right: 4,
              minWidth: 16,
              height: 16,
              borderRadius: 9999,
              background: '#e11d48',
              color: '#fff',
              fontSize: 10,
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 4px',
            }}
          >
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </GlassButton>

      {open && (
        <GlassPanel
          prism
          style={{
            position: 'absolute',
            right: 0,
            top: 'calc(100% + 8px)',
            width: 'min(360px, 88vw)',
            maxHeight: 420,
            overflowY: 'auto',
            padding: 14,
            zIndex: 70,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 14 }}>{t('notifications')} ({unread})</strong>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => {
                  void api.markAllNotificationsRead().then(load);
                }}
                style={{
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  fontSize: 12,
                  color: 'var(--primary-blue)',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <CheckCheck size={14} /> {t('markAllRead')}
              </button>
            )}
          </div>

          {items.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '12px 0', textAlign: 'center' }}>
              {t('noNotifications')}
            </div>
          ) : (
            items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  if (n.is_read === 0) void api.markNotificationRead(n.id).then(load);
                  if (onNavigate) {
                    const ev = String(n.event_type || '');
                    if (userRole !== 'shopkeeper') {
                      if (ev.includes('payment')) onNavigate('rec_payments');
                      else if (ev.includes('connection')) onNavigate('rec_godowns');
                      else onNavigate('rec_incoming');
                    } else {
                      if (ev.includes('stock') || ev.includes('expir')) onNavigate('inventory');
                      else if (ev.includes('payment')) onNavigate('payments');
                      else if (ev.includes('connection')) onNavigate('suppliers');
                      else onNavigate('purchases');
                    }
                    setOpen(false);
                  }
                }}
                className="lg-subpanel"
                style={{
                  padding: '10px 12px',
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: n.is_read === 0 ? 'var(--primary-blue)' : undefined,
                  opacity: n.is_read === 1 ? 0.78 : 1,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 700, fontSize: 12.5 }}>{n.title}</span>
                  {n.is_read === 0 && <GlassBadge tone="blue" style={{ padding: '1px 6px', fontSize: 10 }}>New</GlassBadge>}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-slate)', marginTop: 3 }}>{n.message}</div>
                <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 4 }}>
                  {new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </button>
            ))
          )}
        </GlassPanel>
      )}
    </div>
  );
};
