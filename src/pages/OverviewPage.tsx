import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ClipboardList,
  Mic,
  Package,
  PlusCircle,
  Send,
  ShoppingBag,
  ShoppingCart,
  Store,
  TrendingDown,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel, StatusDot } from '../components/GlassUI';
import { VoiceOrb } from '../components/VoiceOrb';
import { useLanguage } from '../context/LanguageContext';
import type {
  AppPreferences,
  AuthUser,
  NavTab,
  OverviewData,
  SaleDraft,
  StockPredictionRow,
  VoiceState,
} from '../types';

interface OverviewPageProps {
  authUser?: AuthUser | null;
  voiceState: VoiceState;
  audioLevel: number;
  preferences: AppPreferences | null;
  onNavigate: (tab: NavTab, opts?: { inventoryFilter?: string; purchaseFilter?: string }) => void;
  onSendVoiceCommand: (text: string) => Promise<void>;
  onStartVoice?: () => void;
  pendingSaleDraft?: SaleDraft | null;
  onConfirmSaleDraft?: (draftId: string) => Promise<void>;
  onCancelSaleDraft?: (draftId: string) => Promise<void>;
  lastAiReply?: string | null;
  refreshTick: number;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  authUser,
  voiceState,
  audioLevel,
  onNavigate,
  onSendVoiceCommand,
  onStartVoice,
  pendingSaleDraft,
  onConfirmSaleDraft,
  onCancelSaleDraft,
  lastAiReply,
  refreshTick,
}) => {
  const { t, formatNum } = useLanguage();
  const [data, setData] = useState<OverviewData | null>(null);
  const [predictions, setPredictions] = useState<StockPredictionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [voiceInput, setVoiceInput] = useState('');
  const [sendingVoice, setSendingVoice] = useState(false);

  const loadOverview = () => {
    setLoading(true);
    Promise.all([api.overview(), api.predictions(10).catch(() => null)])
      .then(([res, pred]) => {
        setData(res);
        if (pred) {
          setPredictions(pred.predictions.filter((p) => p.urgency === 'Critical' || p.urgency === 'Soon').slice(0, 4));
        }
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load overview'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOverview();
  }, [refreshTick]);

  const handleVoiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voiceInput.trim() || sendingVoice) return;
    setSendingVoice(true);
    try {
      await onSendVoiceCommand(voiceInput.trim());
      setVoiceInput('');
    } finally {
      setSendingVoice(false);
    }
  };

  const renderSkeleton = () => (
    <div className="lg-skeleton" style={{ height: 32, width: '65%', borderRadius: 10, marginTop: 6 }} />
  );

  const priorities: Array<{ id: string; title: string; subtitle: string; tone: 'amber' | 'rose' | 'blue'; actionTab: NavTab; filter?: string }> = [];
  if (data?.expiringAlerts) {
    for (const exp of data.expiringAlerts.slice(0, 2)) {
      const hrs = Number(exp.hours_left ?? 0);
      const countdown = exp.is_expired
        ? 'Expired'
        : hrs < 48
          ? `Expires in ${hrs}h`
          : `Expires in ${exp.days_left}d`;
      priorities.push({
        id: `exp-${exp.id}`,
        title: `${exp.brand} ${exp.item_name} (${countdown})`,
        subtitle: `${exp.expiry_date} ${exp.expiry_time || '18:00'} · ${exp.alert_days_before || 7}d category alert`,
        tone: exp.is_expired ? 'rose' : 'amber',
        actionTab: 'inventory',
        filter: 'expiry_alerts',
      });
    }
  }
  if (data?.lowStockItems) {
    for (const item of data.lowStockItems.slice(0, 2)) {
      priorities.push({
        id: `low-${item.id}`,
        title: `${item.brand} ${item.name}`,
        subtitle: `${item.quantity} ${item.unit} / ${item.min_stock} ${item.unit}`,
        tone: item.status === 'Out of Stock' ? 'rose' : 'amber',
        actionTab: 'inventory',
        filter: 'Low Stock',
      });
    }
  }
  for (const pred of predictions) {
    if (priorities.length >= 4) break;
    if (!priorities.some((p) => p.title.includes(pred.name))) {
      priorities.push({
        id: `pred-${pred.inventory_id}`,
        title: `${pred.brand} ${pred.name}`,
        subtitle:
          pred.days_remaining !== null
            ? `~${pred.days_remaining}d`
            : `${t('reorder')}: ${pred.recommended_reorder_qty} ${pred.unit}`,
        tone: pred.urgency === 'Critical' ? 'rose' : 'amber',
        actionTab: 'forecasting',
      });
    }
  }
  if (data?.pendingRequests && priorities.length < 4) {
    for (const po of data.pendingRequests) {
      if (priorities.length >= 4) break;
      priorities.push({
        id: `po-${po.id}`,
        title: `${po.id} · ${po.item_name}`,
        subtitle: `${t(po.status)} (${po.supplier_name})`,
        tone: 'blue',
        actionTab: 'purchases',
        filter: 'pending',
      });
    }
  }

  const stateLabel =
    voiceState === 'idle'
      ? t('ready')
      : voiceState === 'listening'
        ? t('listening')
        : voiceState === 'processing'
          ? t('thinking')
          : voiceState === 'speaking'
            ? t('speaking')
            : voiceState.replace('_', ' ');

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Welcome Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h1 className="lg-page-title">{t('overview')}</h1>
          <GlassBadge tone="blue">
            <Store size={12} /> {authUser?.org_name || data?.shopName || 'Kirana Store'}
          </GlassBadge>
        </div>

        <GlassBadge tone={data?.assistantStatus === 'available' ? 'emerald' : 'amber'}>
          <StatusDot color={data?.assistantStatus === 'available' ? '#10b981' : '#d97706'} pulse={data?.assistantStatus === 'available'} />
          {data?.assistantStatus === 'available' ? 'Live AI' : 'Demo Mode'}
        </GlassBadge>
      </div>

      {error && (
        <GlassPanel style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <GlassBadge tone="rose">{error}</GlassBadge>
          <GlassButton size="sm" variant="glass" onClick={loadOverview}>{t('refresh')}</GlassButton>
        </GlassPanel>
      )}

      {/* Four Compact Clickable Statistic Cards */}
      <div className="kpi-grid-4" style={{ gap: 14 }}>
        <GlassPanel
          role="button"
          tabIndex={0}
          className="lg-card-clickable"
          style={{ padding: '16px 18px' }}
          onClick={() => onNavigate('inventory', { inventoryFilter: 'all' })}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onNavigate('inventory', { inventoryFilter: 'all' }); }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 600 }}>{t('totalInventory')}</span>
            <ArrowUpRight size={15} color="var(--primary-blue)" />
          </div>
          {loading ? renderSkeleton() : (
            <div style={{ fontSize: 25, fontWeight: 700, marginTop: 6 }}>
              {formatNum(data?.summary.totalInventoryItems ?? 0)} {t('products')}
            </div>
          )}
        </GlassPanel>

        <GlassPanel
          role="button"
          tabIndex={0}
          className="lg-card-clickable"
          style={{ padding: '16px 18px' }}
          onClick={() => onNavigate('inventory', { inventoryFilter: 'Low Stock' })}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onNavigate('inventory', { inventoryFilter: 'Low Stock' }); }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 600 }}>{t('lowStock')}</span>
            <ArrowUpRight size={15} color="var(--metric-amber)" />
          </div>
          {loading ? renderSkeleton() : (
            <div style={{ fontSize: 25, fontWeight: 700, marginTop: 6, color: (data?.summary.lowStockCount || 0) > 0 ? 'var(--metric-amber)' : 'var(--text-navy)' }}>
              {formatNum(data?.summary.lowStockCount ?? 0)} {t('products')}
            </div>
          )}
        </GlassPanel>

        <GlassPanel
          role="button"
          tabIndex={0}
          className="lg-card-clickable"
          style={{ padding: '16px 18px' }}
          onClick={() => onNavigate('purchases', { purchaseFilter: 'pending' })}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onNavigate('purchases', { purchaseFilter: 'pending' }); }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 600 }}>{t('pendingOrders')}</span>
            <ArrowUpRight size={15} color="var(--primary-blue)" />
          </div>
          {loading ? renderSkeleton() : (
            <div style={{ fontSize: 25, fontWeight: 700, marginTop: 6, color: 'var(--primary-blue)' }}>
              {formatNum(data?.summary.pendingPurchaseRequests ?? 0)} {t('orders')}
            </div>
          )}
        </GlassPanel>

        <GlassPanel
          role="button"
          tabIndex={0}
          className="lg-card-clickable"
          style={{ padding: '16px 18px' }}
          onClick={() => onNavigate('purchases', { purchaseFilter: 'completed' })}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onNavigate('purchases', { purchaseFilter: 'completed' }); }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 600 }}>{t('completedOrders')}</span>
            <ArrowUpRight size={15} color="var(--metric-emerald)" />
          </div>
          {loading ? renderSkeleton() : (
            <div style={{ fontSize: 25, fontWeight: 700, marginTop: 6, color: 'var(--metric-emerald)' }}>
              {formatNum(data?.summary.completedOrdersCount ?? 0)} {t('orders')}
            </div>
          )}
        </GlassPanel>
      </div>

      {/* Balanced 2-Column Dashboard Grid (Compact on 1280x800, stacks cleanly on mobile) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 285px), 1fr))', gap: 16, alignItems: 'start' }}>
        {/* Left Column: Compact Voice Assistant + Quick Actions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <GlassPanel prism style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <h2 className="lg-section-title">{t('voice')}</h2>
                <GlassBadge tone="violet">{stateLabel}</GlassBadge>
              </div>
              <GlassButton
                type="button"
                variant="primary"
                size="sm"
                onClick={() => (onStartVoice ? onStartVoice() : onNavigate('voice'))}
              >
                <Mic size={15} /> {t('talk')}
              </GlassButton>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <VoiceOrb
                state={voiceState}
                label={stateLabel}
                audioLevel={audioLevel}
                size="md"
                onClick={() => (onStartVoice ? onStartVoice() : onNavigate('voice'))}
              />
              <form onSubmit={handleVoiceSubmit} style={{ display: 'flex', gap: 8, flex: 1, minWidth: 0 }}>
                <input
                  className="lg-input"
                  placeholder={t('voice')}
                  value={voiceInput}
                  onChange={(e) => setVoiceInput(e.target.value)}
                />
                <GlassButton type="submit" variant="secondary" disabled={sendingVoice || !voiceInput.trim()} aria-label={t('send')}>
                  <Send size={14} />
                </GlassButton>
              </form>
            </div>

            {lastAiReply && (
              <div className="lg-subpanel" style={{ padding: '10px 12px', fontSize: 13 }}>
                <strong style={{ color: 'var(--primary-blue)' }}>AI:</strong> {lastAiReply}
              </div>
            )}

            {pendingSaleDraft && pendingSaleDraft.status === 'Pending' && onConfirmSaleDraft && (
              <div className="lg-subpanel" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', borderColor: 'var(--primary-blue)' }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                  {pendingSaleDraft.items.map((i) => `${i.quantity} ${i.unit} ${i.item_name}`).join(' + ')} (₹{pendingSaleDraft.total_amount})
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  {onCancelSaleDraft && (
                    <GlassButton size="sm" variant="glass" onClick={() => void onCancelSaleDraft(pendingSaleDraft.id)}>{t('cancel')}</GlassButton>
                  )}
                  <GlassButton size="sm" variant="primary" onClick={() => void onConfirmSaleDraft(pendingSaleDraft.id)}>
                    {t('confirm')}
                  </GlassButton>
                </div>
              </div>
            )}
          </GlassPanel>

          <GlassPanel style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 className="lg-card-title">{t('quickActions')}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              <GlassButton size="sm" variant="glass" onClick={() => onNavigate('inventory', { inventoryFilter: 'all' })} style={{ justifyContent: 'center' }}>
                <PlusCircle size={14} /> {t('addStock')}
              </GlassButton>
              <GlassButton size="sm" variant="primary" onClick={() => onNavigate('sales')} style={{ justifyContent: 'center' }}>
                <ShoppingBag size={14} /> {t('recordSale')}
              </GlassButton>
              <GlassButton size="sm" variant="glass" onClick={() => onNavigate('inventory', { inventoryFilter: 'all' })} style={{ justifyContent: 'center' }}>
                <Package size={14} /> {t('viewInventory')}
              </GlassButton>
              <GlassButton size="sm" variant="secondary" onClick={() => onNavigate('purchases', { purchaseFilter: 'pending' })} style={{ justifyContent: 'center' }}>
                <ShoppingCart size={14} /> {t('createOrder')}
              </GlassButton>
            </div>
          </GlassPanel>
        </div>

        {/* Right Column: Today's Priorities + Recent Activity */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <GlassPanel style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="lg-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={16} color="var(--metric-amber)" /> {t('todaysPriorities')}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('inventory', { inventoryFilter: 'Low Stock' })}
                style={{ border: 'none', background: 'transparent', color: 'var(--primary-blue)', fontWeight: 600, fontSize: 12.5, cursor: 'pointer' }}
              >
                {t('viewAll')}
              </button>
            </div>

            {priorities.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>—</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {priorities.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      onNavigate(p.actionTab, p.filter ? (p.actionTab === 'inventory' ? { inventoryFilter: p.filter } : { purchaseFilter: p.filter }) : undefined)
                    }
                    className="lg-subpanel"
                    style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{p.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{p.subtitle}</div>
                    </div>
                    <TrendingDown size={14} color={p.tone === 'rose' ? 'var(--danger-rose)' : p.tone === 'amber' ? 'var(--metric-amber)' : 'var(--primary-blue)'} />
                  </button>
                ))}
              </div>
            )}
          </GlassPanel>

          <GlassPanel style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="lg-card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ClipboardList size={16} color="var(--primary-blue)" /> {t('recentActivity')}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                style={{ border: 'none', background: 'transparent', color: 'var(--primary-blue)', fontWeight: 600, fontSize: 12.5, cursor: 'pointer' }}
              >
                {t('viewAll')}
              </button>
            </div>

            {!data?.recentActivity?.length ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>—</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {data.recentActivity.slice(0, 3).map((act) => (
                  <div key={act.id} className="lg-subpanel" style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{act.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {act.details}
                      </div>
                    </div>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', flexShrink: 0 }}>
                      {new Date(act.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </GlassPanel>
        </div>
      </div>
    </div>
  );
};
