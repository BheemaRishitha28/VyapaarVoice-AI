import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Package,
  RotateCcw,
  Send,
  ShoppingCart,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel, SegmentedTabs } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { ActionHistoryEntry, ActivityEntry } from '../types';

interface ActivityLogPageProps {
  refreshTick: number;
  onDataChanged: () => void;
}

const EVENT_ICON: Record<string, React.ComponentType<{ size?: number; color?: string }>> = {
  inventory_added: Package,
  stock_updated: Edit3,
  low_stock_alert: AlertTriangle,
  purchase_created: ShoppingCart,
  purchase_edited: Edit3,
  purchase_confirmed: CheckCircle2,
  purchase_cancelled: XCircle,
  supplier_notified: Send,
};

const EVENT_TONE: Record<string, 'neutral' | 'blue' | 'violet' | 'cyan' | 'emerald' | 'amber' | 'rose'> = {
  inventory_added: 'blue',
  stock_updated: 'violet',
  low_stock_alert: 'amber',
  purchase_created: 'blue',
  purchase_edited: 'violet',
  purchase_confirmed: 'emerald',
  purchase_cancelled: 'rose',
  supplier_notified: 'cyan',
};

export const ActivityLogPage: React.FC<ActivityLogPageProps> = ({ refreshTick, onDataChanged }) => {
  const { t } = useLanguage();
  const [view, setView] = useState<'feed' | 'audit'>('feed');
  const [filter, setFilter] = useState('all');
  const [activities, setActivities] = useState<ActivityEntry[]>([]);
  const [actionHistory, setActionHistory] = useState<ActionHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [undoBanner, setUndoBanner] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .activity()
      .then((res) => {
        if (!active) return;
        setActivities(res.activities);
        setActionHistory(res.actionHistory || []);
        setError(null);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load activity log');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const handleUndo = async (actionId?: string) => {
    setError(null);
    setUndoBanner(null);
    try {
      const res = await api.undoAction(actionId);
      setUndoBanner(`Undid ${res.action_id}: ${res.reversed}`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Undo failed');
    }
  };

  const filtered = activities.filter((a) => {
    if (filter === 'all') return true;
    if (filter === 'stock') return ['inventory_added', 'stock_updated'].includes(a.event_type);
    if (filter === 'alerts') return a.event_type === 'low_stock_alert';
    if (filter === 'orders')
      return ['purchase_created', 'purchase_edited', 'purchase_confirmed', 'purchase_cancelled', 'supplier_notified'].includes(
        a.event_type
      );
    return true;
  });

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <h1 className="lg-page-title">{t('activityExports')}</h1>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <SegmentedTabs
            value={view}
            onChange={setView}
            options={[
              { value: 'feed', label: t('recentActivity') },
              { value: 'audit', label: t('activityExports') },
            ]}
          />
          {view === 'feed' && (
            <SegmentedTabs
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: t('all') },
                { value: 'stock', label: t('inventory') },
                { value: 'alerts', label: t('lowStock') },
                { value: 'orders', label: t('orders') },
              ]}
            />
          )}
          <GlassButton size="sm" variant="secondary" onClick={() => void handleUndo()}>
            <RotateCcw size={14} /> Undo Last Action
          </GlassButton>
        </div>
      </div>

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {undoBanner && <GlassBadge tone="emerald">{undoBanner}</GlassBadge>}

      <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {loading && <div style={{ padding: 20, fontSize: 13.5, color: 'var(--text-muted)' }}>Loading records...</div>}

        {!loading && view === 'feed' && filtered.length === 0 && (
          <div style={{ padding: 24, textAlign: 'center', fontSize: 13.5, color: 'var(--text-muted)' }}>
            No activity records match this filter.
          </div>
        )}

        {!loading &&
          view === 'feed' &&
          filtered.map((act) => {
            const Icon = EVENT_ICON[act.event_type] || ClipboardList;
            const tone = EVENT_TONE[act.event_type] || 'neutral';
            return (
              <div
                key={act.id}
                className="lg-subpanel"
                style={{
                  padding: '13px 16px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 14,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 12,
                      background: 'var(--surface-icon)',
                      border: '1px solid var(--glass-border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Icon size={16} color="var(--primary-blue)" />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, fontSize: 14 }}>{act.title}</span>
                      <GlassBadge tone={tone} style={{ fontSize: 11, padding: '2px 9px' }}>
                        {act.event_type.replace(/_/g, ' ')}
                      </GlassBadge>
                      {act.is_demo === 1 && (
                        <GlassBadge style={{ fontSize: 10.5, padding: '2px 8px' }}>Demo</GlassBadge>
                      )}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-slate)', marginTop: 3 }}>{act.details}</div>
                  </div>
                </div>

                <div style={{ textAlign: 'right', fontSize: 12, color: 'var(--text-muted)', flexShrink: 0 }}>
                  <div>{new Date(act.created_at).toLocaleDateString()}</div>
                  <div>{new Date(act.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                </div>
              </div>
            );
          })}

        {!loading && view === 'audit' && actionHistory.length === 0 && (
          <div style={{ padding: 24, textAlign: 'center', fontSize: 13.5, color: 'var(--text-muted)' }}>
            No AI agent operations recorded yet. Ask VyapaarVoice AI to update stock, theme, or orders to see full accountability logs here.
          </div>
        )}

        {!loading &&
          view === 'audit' &&
          actionHistory.map((ah) => (
            <div
              key={ah.id}
              className="lg-subpanel"
              style={{
                padding: '14px 16px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 14,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="mono" style={{ fontSize: 12, fontWeight: 700 }}>{ah.id}</span>
                  <GlassBadge tone="blue" style={{ fontSize: 11 }}>{ah.tool_name}</GlassBadge>
                  <GlassBadge
                    tone={
                      ah.confirmation_status === 'undone'
                        ? 'neutral'
                        : ah.confirmation_status === 'confirmed'
                          ? 'emerald'
                          : 'violet'
                    }
                    style={{ fontSize: 11 }}
                  >
                    {ah.confirmation_status}
                  </GlassBadge>
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 600, marginTop: 4 }}>{ah.execution_result}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Instruction: “{ah.instruction}” · Target: {ah.target_table}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {new Date(ah.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
                {ah.reversible === 1 && !ah.undone_at && (
                  <GlassButton size="sm" variant="glass" onClick={() => void handleUndo(ah.id)}>
                    <RotateCcw size={13} /> Undo
                  </GlassButton>
                )}
              </div>
            </div>
          ))}
      </GlassPanel>
    </div>
  );
};
