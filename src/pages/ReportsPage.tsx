import React, { useState } from 'react';
import { SegmentedTabs } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { NavTab } from '../types';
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
  const { t } = useLanguage();
  const [subTab, setSubTab] = useState<'predictions' | 'analytics' | 'khata' | 'activity'>('predictions');

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <h1 className="lg-page-title">{t('reports')}</h1>

        <SegmentedTabs
          value={subTab}
          onChange={setSubTab}
          options={[
            { value: 'predictions', label: t('stockPrediction') },
            { value: 'analytics', label: t('analytics') },
            { value: 'khata', label: t('khataGst') },
            { value: 'activity', label: t('activityExports') },
          ]}
        />
      </div>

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
