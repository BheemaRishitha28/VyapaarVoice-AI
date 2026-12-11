import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Info,
  Mic,
  RefreshCw,
  ShoppingCart,
  TrendingDown,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel, SegmentedTabs } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { NavTab, StockPredictionRow } from '../types';

interface PredictionsPageProps {
  refreshTick: number;
  onDataChanged: () => void;
  onNavigate: (tab: NavTab) => void;
  onAskAiPrediction?: () => void;
}

export const PredictionsPage: React.FC<PredictionsPageProps> = ({
  refreshTick,
  onDataChanged,
  onNavigate,
  onAskAiPrediction,
}) => {
  const { t } = useLanguage();
  const [daysWindow, setDaysWindow] = useState<'7' | '10' | '14' | '30'>('10');
  const [filterUrgency, setFilterUrgency] = useState<'all' | 'risk' | 'insufficient'>('risk');
  const [formula, setFormula] = useState('Days Remaining = Current Stock / Average Daily Sales (30d)');
  const [rows, setRows] = useState<StockPredictionRow[]>([]);
  const [counts, setCounts] = useState({ critical: 0, soon: 0, atRisk: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    api
      .predictions(Number(daysWindow))
      .then((res) => {
        setFormula(res.formula);
        setRows(res.predictions);
        setCounts({ critical: res.criticalCount, soon: res.soonCount, atRisk: res.atRiskCount });
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load stock predictions'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [daysWindow, refreshTick]);

  const handleDraftReorder = async (row: StockPredictionRow) => {
    setError(null);
    setBanner(null);
    const qty = Math.max(1, row.recommended_reorder_qty || row.min_stock || 10);
    try {
      const res = await api.createPurchase({
        brand: row.brand,
        item_name: row.name,
        variant: row.variant,
        pack_size: row.pack_size,
        quantity: qty,
        unit: row.unit,
        supplier: row.supplier_name !== 'Unassigned' ? row.supplier_name : undefined,
      });
      setBanner(`Drafted purchase order ${res.request.id} for ${qty} ${row.unit} of ${row.brand} ${row.name}. Go to Purchase Orders to confirm.`);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create purchase draft');
    }
  };

  const visibleRows = rows.filter((r) => {
    if (filterUrgency === 'risk') return r.urgency === 'Critical' || r.urgency === 'Soon';
    if (filterUrgency === 'insufficient') return r.urgency === 'Insufficient Data';
    return true;
  });

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <h1 className="lg-page-title">{t('stockPrediction')}</h1>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {onAskAiPrediction && (
            <GlassButton variant="primary" size="sm" onClick={onAskAiPrediction}>
              <Mic size={14} /> {t('voice')}
            </GlassButton>
          )}
          <GlassButton variant="glass" size="sm" onClick={load}>
            <RefreshCw size={14} /> {t('refresh')}
          </GlassButton>
        </div>
      </div>

      {/* Formula + Honest Data Note */}
      <GlassPanel style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <Info size={16} color="var(--primary-blue)" />
          <span>
            <strong>Formula:</strong> {formula}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Lookahead:</span>
          <SegmentedTabs
            value={daysWindow}
            onChange={setDaysWindow}
            options={[
              { value: '7', label: '7d' },
              { value: '10', label: '10d' },
              { value: '14', label: '14d' },
              { value: '30', label: '30d' },
            ]}
          />
        </div>
      </GlassPanel>

      {/* Summary KPI Grid */}
      <div className="kpi-grid-4">
        <GlassPanel style={{ padding: 18 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Critical (Run Out &le; Lead Time)</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--danger-rose)', marginTop: 4 }}>
            {loading ? '—' : counts.critical}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>Immediate reorder needed</div>
        </GlassPanel>

        <GlassPanel style={{ padding: 18 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Running Out Within {daysWindow} Days</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--metric-amber)', marginTop: 4 }}>
            {loading ? '—' : counts.soon}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>Or currently below minimum stock</div>
        </GlassPanel>

        <GlassPanel style={{ padding: 18 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Total At-Risk Products</div>
          <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--primary-blue)', marginTop: 4 }}>
            {loading ? '—' : counts.atRisk}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>Verified from sales_log + inventory</div>
        </GlassPanel>

        <GlassPanel style={{ padding: 18 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Tracked SKUs</div>
          <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }}>
            {loading ? '—' : rows.length}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>Zero fabricated sales estimates</div>
        </GlassPanel>
      </div>

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {banner && (
        <GlassPanel style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <span style={{ fontSize: 13.5, fontWeight: 600 }}>{banner}</span>
          <GlassButton size="sm" variant="primary" onClick={() => onNavigate('purchases')}>
            Open Purchase Orders
          </GlassButton>
        </GlassPanel>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <SegmentedTabs
          value={filterUrgency}
          onChange={setFilterUrgency}
          options={[
            { value: 'risk', label: `At-Risk (${counts.atRisk})` },
            { value: 'all', label: `All Items (${rows.length})` },
            { value: 'insufficient', label: 'Needs Sales Data' },
          ]}
        />
      </div>

      <GlassPanel style={{ padding: 16 }}>
        {loading ? (
          <div style={{ padding: 20, color: 'var(--text-muted)' }}>Calculating stock-out predictions from sales records...</div>
        ) : visibleRows.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            No items match this filter. Log customer sales in Voice Assistant or Analytics &amp; Sales to build daily velocity history.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="lg-table lg-table-responsive">
              <thead>
                <tr>
                  <th>Product &amp; Brand</th>
                  <th>Current Stock</th>
                  <th>Avg Daily Sales</th>
                  <th>Supplier Lead Time</th>
                  <th>Days Remaining</th>
                  <th>Stock-Out Date</th>
                  <th>Confidence</th>
                  <th>Suggested Reorder</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.slice(0, 60).map((r) => (
                  <tr key={r.inventory_id}>
                    <td>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                        {r.brand} {r.name}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {r.pack_size} · {r.supplier_name}
                      </div>
                    </td>
                    <td>
                      <strong>{r.current_stock} {r.unit}</strong>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Min: {r.min_stock} {r.unit}</div>
                    </td>
                    <td>
                      {r.avg_daily_sales > 0 ? (
                        <span>
                          <strong>{r.avg_daily_sales}</strong> {r.unit}/day
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.sold_last_30_days} in 30d</div>
                        </span>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>No sales logged</span>
                      )}
                    </td>
                    <td>{r.supplier_delivery_days} day{r.supplier_delivery_days === 1 ? '' : 's'}</td>
                    <td>
                      {r.days_remaining !== null ? (
                        <GlassBadge tone={r.urgency === 'Critical' ? 'rose' : r.urgency === 'Soon' ? 'amber' : 'emerald'}>
                          <TrendingDown size={12} /> {r.days_remaining} days
                        </GlassBadge>
                      ) : (
                        <GlassBadge tone={r.current_stock < r.min_stock ? 'amber' : 'neutral'}>
                          {r.current_stock < r.min_stock ? 'Below Min Stock' : 'Insufficient Data'}
                        </GlassBadge>
                      )}
                    </td>
                    <td>
                      {r.expected_stockout_date ? (
                        <span className="mono" style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <CalendarClock size={12} /> {r.expected_stockout_date}
                        </span>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>
                    <td>
                      <GlassBadge
                        tone={
                          r.prediction_confidence === 'High'
                            ? 'emerald'
                            : r.prediction_confidence === 'Medium'
                              ? 'blue'
                              : 'neutral'
                        }
                      >
                        {r.prediction_confidence}
                      </GlassBadge>
                    </td>
                    <td>
                      {r.recommended_reorder_qty > 0 ? (
                        <strong style={{ color: 'var(--primary-blue)' }}>
                          {r.recommended_reorder_qty} {r.unit}
                        </strong>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Healthy</span>
                      )}
                    </td>
                    <td>
                      {r.recommended_reorder_qty > 0 ? (
                        <GlassButton size="sm" variant="primary" onClick={() => void handleDraftReorder(r)}>
                          <ShoppingCart size={13} /> Draft
                        </GlassButton>
                      ) : (
                        <GlassButton size="sm" variant="glass" onClick={() => void handleDraftReorder({ ...r, recommended_reorder_qty: Math.max(5, r.min_stock) })}>
                          Order
                        </GlassButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassPanel>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)' }}>
        <AlertTriangle size={13} /> Predictions strictly use logged sales_log records; items without recent sales show &ldquo;Low&rdquo; confidence instead of estimated rates.
      </div>
    </div>
  );
};
