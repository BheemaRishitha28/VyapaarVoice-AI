import React, { useEffect, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel, SegmentedTabs } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { DailyBusinessSummary, NavTab } from '../types';
import { ActivityLogPage } from './ActivityLogPage';
import { AnalyticsPage } from './AnalyticsPage';
import { KhataInvoicesPage } from './KhataInvoicesPage';
import { PredictionsPage } from './PredictionsPage';

interface ReportsPageProps {
  refreshTick: number;
  onDataChanged: () => void;
  onNavigate: (tab: NavTab) => void;
  onAskAiPrediction?: () => void;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({
  refreshTick,
  onDataChanged,
  onNavigate,
  onAskAiPrediction,
}) => {
  const { t, lang, formatINR } = useLanguage();
  const [subTab, setSubTab] = useState<'daily' | 'predictions' | 'analytics' | 'khata' | 'activity'>('daily');
  const [daily, setDaily] = useState<DailyBusinessSummary | null>(null);

  useEffect(() => {
    if (subTab === 'daily') {
      void api.dailySummary().then((res) => setDaily(res.summary)).catch(() => undefined);
    }
  }, [subTab, refreshTick]);

  const speakDailySummary = () => {
    if (!daily || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const msg = `${t('dailySummary')}: ${t('totalSales')} ₹${daily.totalSales}, ${t('cash')} ₹${daily.cashCollections}, ${t('upi')} ₹${daily.upiCollections}, ${t('lowStock')} ${daily.lowStockCount}`;
    const u = new SpeechSynthesisUtterance(msg);
    u.lang = lang;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  };

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <h1 className="lg-page-title">{t('reports')}</h1>

        <SegmentedTabs
          value={subTab}
          onChange={setSubTab}
          options={[
            { value: 'daily', label: t('dailySummary') },
            { value: 'predictions', label: t('stockPrediction') },
            { value: 'analytics', label: t('analytics') },
            { value: 'khata', label: t('khataGst') },
            { value: 'activity', label: t('activityExports') },
          ]}
        />
      </div>

      {subTab === 'daily' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <GlassPanel prism style={{ padding: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 className="lg-section-title">{t('dailySummary')}</h2>
              <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{daily?.date || ''}</span>
            </div>
            <GlassButton size="sm" variant="secondary" onClick={speakDailySummary}>
              <Volume2 size={14} /> {t('voice')}
            </GlassButton>
          </GlassPanel>

          <div className="kpi-grid-4">
            <GlassPanel style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('totalSales')}</div>
              <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--primary-blue)' }}>{formatINR(daily?.totalSales ?? 0)}</div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{daily?.billCount ?? 0} bills</div>
            </GlassPanel>
            <GlassPanel style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('cash')} / {t('upi')}</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--metric-emerald)' }}>
                {formatINR(daily?.cashCollections ?? 0)} / {formatINR(daily?.upiCollections ?? 0)}
              </div>
            </GlassPanel>
            <GlassPanel style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('pendingPayments')}</div>
              <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--warning-amber)' }}>{formatINR(daily?.pendingPayments ?? 0)}</div>
            </GlassPanel>
            <GlassPanel style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('estimatedGrossProfit')}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--metric-emerald)' }}>
                {daily?.estimatedGrossProfit != null ? formatINR(daily.estimatedGrossProfit) : '—'}
              </div>
            </GlassPanel>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
            <GlassPanel style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 14 }}>{t('bestProducts')}</strong>
              {(daily?.fastMovingProducts || []).map((f, idx) => (
                <div key={idx} className="lg-subpanel" style={{ padding: '8px 12px', display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                  <span>{f.brand} {f.item_name}</span>
                  <strong>{f.qty} {f.unit} ({formatINR(f.revenue)})</strong>
                </div>
              ))}
            </GlassPanel>

            <GlassPanel style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 14 }}>{t('todaysPriorities')}</strong>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <GlassBadge tone="amber">{t('lowStock')}: {daily?.lowStockCount ?? 0}</GlassBadge>
                <GlassBadge tone="rose">{t('expiringSoon')}: {daily?.expiringSoonCount ?? 0}</GlassBadge>
                <GlassBadge tone="rose">{t('expiredStock')}: {daily?.expiredCount ?? 0}</GlassBadge>
                <GlassBadge tone="blue">{t('pendingOrders')}: {daily?.pendingOrdersCount ?? 0}</GlassBadge>
              </div>
            </GlassPanel>
          </div>
        </div>
      )}

      {subTab === 'predictions' && (
        <PredictionsPage
          refreshTick={refreshTick}
          onDataChanged={onDataChanged}
          onNavigate={onNavigate}
          onAskAiPrediction={onAskAiPrediction}
        />
      )}
      {subTab === 'analytics' && (
        <AnalyticsPage refreshTick={refreshTick} onDataChanged={onDataChanged} onNavigate={onNavigate} />
      )}
      {subTab === 'khata' && <KhataInvoicesPage refreshTick={refreshTick} onDataChanged={onDataChanged} />}
      {subTab === 'activity' && <ActivityLogPage refreshTick={refreshTick} onDataChanged={onDataChanged} />}
    </div>
  );
};
