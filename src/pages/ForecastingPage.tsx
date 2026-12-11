import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Mic,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import { api } from '../api/client';
import { ErrorStateCard, GlassBadge, GlassButton, GlassPanel, SegmentedTabs, SkeletonBlock } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { BestProductRecommendation, DemandForecastPayload, DemandForecastProduct, NavTab, PurchaseRequest } from '../types';

interface ForecastingPageProps {
  refreshTick: number;
  onDataChanged: () => void;
  onNavigate: (tab: NavTab, opts?: { purchaseFilter?: string }) => void;
  onAskAiForecast?: (prompt: string) => void;
}

const FORECAST_QUESTIONS = [
  'Next week lo ekkuva demand unde products enti?',
  'Festival ki mundu ye items stock pettukovali?',
  'Next 7 days ki entha rice order cheyyali?',
];

export const ForecastingPage: React.FC<ForecastingPageProps> = ({
  refreshTick,
  onDataChanged,
  onNavigate,
  onAskAiForecast,
}) => {
  const { t, tc, formatINR } = useLanguage();
  const [period, setPeriod] = useState<'7' | '14' | '30'>('7');
  const [filterTab, setFilterTab] = useState<'replenish' | 'increasing' | 'all' | 'insufficient'>('all');
  const [data, setData] = useState<DemandForecastPayload | null>(null);
  const [bestProducts, setBestProducts] = useState<BestProductRecommendation[]>([]);
  const [bestNote, setBestNote] = useState('');
  const [hasSalesHist, setHasSalesHist] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draftedOrder, setDraftedOrder] = useState<PurchaseRequest | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const loadForecast = () => {
    setLoading(true);
    Promise.all([
      api.forecasting(Number(period) as 7 | 14 | 30),
      api.bestProductsToStock(),
    ])
      .then(([res, bestRes]) => {
        setData(res);
        setBestProducts(bestRes.recommendations);
        setBestNote(bestRes.note);
        setHasSalesHist(bestRes.hasSufficientSalesHistory);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to compute demand forecast'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadForecast();
  }, [period, refreshTick]);

  const handlePrepareReorder = async (row: DemandForecastProduct) => {
    setError(null);
    setBanner(null);
    try {
      const res = await api.prepareForecastReorder({
        inventory_id: row.inventory_id,
        period_days: Number(period),
        supplier_name: row.supplier_name !== 'Unassigned' ? row.supplier_name : undefined,
      });
      setDraftedOrder(res.request);
      setBanner(
        `Prepared reorder draft ${res.request.id} for ${res.request.quantity} ${res.request.unit} of ${res.request.brand} ${res.request.item_name}. Confirm below before sending.`
      );
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not prepare reorder draft');
    }
  };

  const handleConfirmDraft = async () => {
    if (!draftedOrder || confirmBusy) return;
    setConfirmBusy(true);
    setError(null);
    try {
      await api.confirmPurchase(draftedOrder.id);
      setBanner(`Order ${draftedOrder.id} confirmed & sent to ${draftedOrder.supplier_name}.`);
      setDraftedOrder(null);
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm order');
    } finally {
      setConfirmBusy(false);
    }
  };

  const filteredProducts = (data?.products || []).filter((p) => {
    if (filterTab === 'replenish') return p.needs_replenishment || p.suggested_reorder_qty > 0;
    if (filterTab === 'increasing') return p.demand_trend === 'Increasing';
    if (filterTab === 'insufficient') return p.confidence === 'Insufficient Data';
    return p.confidence !== 'Insufficient Data' || p.needs_replenishment;
  });

  const maxChartVal = Math.max(
    10,
    ...(data?.weeklyChart.map((d) => Math.max(d.historicalQty, d.predictedDailyQty)) || [10])
  );
  const topPredicted = (data?.products || []).filter((p) => p.predicted_demand > 0).slice(0, 5);
  const maxPredItem = Math.max(10, ...topPredicted.map((p) => p.predicted_demand));

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header + Period Selector */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <h1 className="lg-page-title">{t('forecasting')}</h1>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <SegmentedTabs
            value={period}
            onChange={setPeriod}
            options={[
              { value: '7', label: '7 Days' },
              { value: '14', label: '14 Days' },
              { value: '30', label: '30 Days' },
            ]}
          />
          <GlassButton size="sm" variant="glass" onClick={loadForecast}>
            <RefreshCw size={14} /> {t('refresh')}
          </GlassButton>
        </div>
      </div>

      {/* 4 Forecast Summary KPIs */}
      <div className="kpi-grid-4" style={{ gap: 12 }}>
        <GlassPanel style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
            <ArrowUpRight size={14} color="var(--metric-emerald)" /> {t('increasingDemand')}
          </div>
          {loading ? (
            <SkeletonBlock width={60} height={30} />
          ) : (
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: 'var(--metric-emerald)' }}>
              {data?.summary.increasingCount ?? 0} SKUs
            </div>
          )}
        </GlassPanel>

        <GlassPanel style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
            <ArrowDownRight size={14} color="var(--primary-blue)" /> {t('decreasingDemand')}
          </div>
          {loading ? (
            <SkeletonBlock width={60} height={30} />
          ) : (
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4 }}>
              {data?.summary.decreasingCount ?? 0} SKUs
            </div>
          )}
        </GlassPanel>

        <GlassPanel style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
            <TrendingUp size={14} color="var(--primary-blue)" /> {t('expectedDemand')} ({period}d)
          </div>
          {loading ? (
            <SkeletonBlock width={60} height={30} />
          ) : (
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: 'var(--primary-blue)' }}>
              {data?.summary.totalExpectedUnits ?? 0}
            </div>
          )}
        </GlassPanel>

        <GlassPanel style={{ padding: 16 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
            <AlertTriangle size={14} color="var(--metric-amber)" /> {t('advanceReplenishment')}
          </div>
          {loading ? (
            <SkeletonBlock width={60} height={30} />
          ) : (
            <div style={{ fontSize: 26, fontWeight: 700, marginTop: 4, color: 'var(--metric-amber)' }}>
              {data?.summary.replenishmentCount ?? 0} Products
            </div>
          )}
        </GlassPanel>
      </div>

      {error && <ErrorStateCard message={error} onRetry={loadForecast} />}
      {banner && (
        <GlassPanel style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={16} color="var(--success-emerald)" />
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>{banner}</span>
          </div>
          {draftedOrder && (
            <div style={{ display: 'flex', gap: 8 }}>
              <GlassButton size="sm" variant="glass" onClick={() => setDraftedOrder(null)}>Dismiss</GlassButton>
              <GlassButton size="sm" variant="primary" disabled={confirmBusy} onClick={() => void handleConfirmDraft()}>
                {confirmBusy ? 'Sending...' : 'Confirm & Send Order'}
              </GlassButton>
            </div>
          )}
        </GlassPanel>
      )}

      {/* Ask AI Demand Forecast Questions */}
      {onAskAiForecast && (
        <GlassPanel prism style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Mic size={15} color="var(--primary-blue)" /> Ask AI About Demand Forecast (Telugu / English / Tanglish)
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {FORECAST_QUESTIONS.map((q) => (
              <GlassButton key={q} size="sm" variant="glass" onClick={() => onAskAiForecast(q)}>
                {q}
              </GlassButton>
            ))}
          </div>
        </GlassPanel>
      )}

      {/* Simple Mobile-Friendly Charts: Historical vs Predicted + Product Demand Trends */}
      {data && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 16 }}>
          <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: 15.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                <BarChart3 size={16} color="var(--primary-blue)" /> 7-Day Sales vs Daily Forecast
              </h2>
              <GlassBadge tone="blue">Daily Pace</GlassBadge>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, height: 135, paddingTop: 10 }}>
              {data.weeklyChart.map((d) => {
                const histPct = Math.max(8, Math.round((d.historicalQty / maxChartVal) * 100));
                const predPct = Math.max(8, Math.round((d.predictedDailyQty / maxChartVal) * 100));
                return (
                  <div key={d.label} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: '78%', width: '100%', justifyContent: 'center' }}>
                      <div
                        title={`Actual: ${d.historicalQty}`}
                        style={{
                          width: 10,
                          height: `${histPct}%`,
                          borderRadius: '6px 6px 2px 2px',
                          background: 'var(--primary-blue)',
                        }}
                      />
                      <div
                        title={`Forecast daily pace: ${d.predictedDailyQty}`}
                        style={{
                          width: 10,
                          height: `${predPct}%`,
                          borderRadius: '6px 6px 2px 2px',
                          background: 'var(--accent-cyan)',
                          opacity: 0.78,
                        }}
                      />
                    </div>
                    <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{d.label}</span>
                  </div>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 14, fontSize: 11.5, color: 'var(--text-muted)' }}>
              <span>■ Solid Blue: Historical Sales</span>
              <span>■ Cyan: Weighted Daily Forecast ({data.weeklyChart[0]?.predictedDailyQty ?? 0}/day)</span>
            </div>
          </GlassPanel>

          <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ fontSize: 15.5, fontWeight: 700 }}>Top Predicted {period}-Day Demand</h2>
            {topPredicted.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Not enough sales data to generate a reliable forecast. Record customer sales in Quick Sale to see product-wise predicted demand bars.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {topPredicted.map((p) => {
                  const pct = Math.max(8, Math.round((p.predicted_demand / maxPredItem) * 100));
                  return (
                    <div key={p.inventory_id}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                        <span style={{ fontWeight: 600 }}>{p.brand} {p.name}</span>
                        <span><strong>{p.predicted_demand} {p.unit}</strong> ({p.demand_trend})</span>
                      </div>
                      <div style={{ height: 8, borderRadius: 99, background: 'rgba(148,163,184,0.2)', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${pct}%`, borderRadius: 99, background: 'linear-gradient(90deg, var(--primary-blue), var(--secondary-violet))' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </GlassPanel>
        </div>
      )}

      {/* Filter Bar + Product Demand Forecast Cards/Table */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <SegmentedTabs
          value={filterTab}
          onChange={setFilterTab}
          options={[
            { value: 'all', label: 'Active Forecasts' },
            { value: 'replenish', label: `Need Reorder (${data?.summary.replenishmentCount ?? 0})` },
            { value: 'increasing', label: `Increasing (${data?.summary.increasingCount ?? 0})` },
            { value: 'insufficient', label: `Insufficient Data (${data?.summary.insufficientDataCount ?? 0})` },
          ]}
        />
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          {data?.formula}
        </span>
      </div>

      <GlassPanel style={{ padding: 16 }}>
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SkeletonBlock height={44} />
            <SkeletonBlock height={44} />
            <SkeletonBlock height={44} />
          </div>
        ) : filteredProducts.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13.5 }}>
            No items match this filter. Record more customer sales in Quick Sale so forecasting can track daily velocity accurately.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="lg-table lg-table-responsive">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Stock &amp; Incoming</th>
                  <th>Avg Daily Sales</th>
                  <th>Predicted ({period}d)</th>
                  <th>Stock-Out Date</th>
                  <th>Confidence</th>
                  <th>Suggested Reorder</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.slice(0, 60).map((p) => (
                  <tr key={p.inventory_id}>
                    <td>
                      <div style={{ fontWeight: 700, fontSize: 13.5 }}>{p.brand} {p.name}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {p.pack_size} · {p.supplier_name} ({p.lead_time_days}d lead)
                      </div>
                    </td>
                    <td>
                      <strong>{p.current_stock} {p.unit}</strong>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Safety: {p.safety_stock} · Incoming: {p.confirmed_incoming_stock}
                      </div>
                    </td>
                    <td>
                      {p.estimated_daily_demand > 0 ? (
                        <span>
                          <strong>{p.estimated_daily_demand}</strong> {p.unit}/day
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{p.sold_last_30_days} in 30d</div>
                        </span>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>No sales history</span>
                      )}
                    </td>
                    <td>
                      <strong>{p.predicted_demand} {p.unit}</strong>
                      <div style={{ fontSize: 11, color: p.demand_trend === 'Increasing' ? 'var(--metric-emerald)' : 'var(--text-muted)' }}>
                        {p.demand_trend}
                      </div>
                    </td>
                    <td>
                      {p.expected_stockout_date ? (
                        <span className="mono" style={{ fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <CalendarClock size={12} /> {p.expected_stockout_date}
                          {p.days_remaining !== null ? ` (${p.days_remaining}d)` : ''}
                        </span>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>
                    <td>
                      <GlassBadge tone={p.confidence === 'High' ? 'emerald' : p.confidence === 'Medium' ? 'blue' : 'amber'}>
                        {p.confidence}
                      </GlassBadge>
                      {p.confidence === 'Insufficient Data' && (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                          {t('insufficientForecastMsg')}
                        </div>
                      )}
                    </td>
                    <td>
                      {p.suggested_reorder_qty > 0 ? (
                        <strong style={{ color: 'var(--primary-blue)' }}>{p.suggested_reorder_qty} {p.unit}</strong>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>0 (Sufficient)</span>
                      )}
                    </td>
                    <td>
                      <GlassButton
                        size="sm"
                        variant={p.needs_replenishment ? 'primary' : 'glass'}
                        onClick={() => void handlePrepareReorder(p)}
                      >
                        <ShoppingCart size={13} /> {t('prepareReorder')}
                      </GlassButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassPanel>

      {/* Best Products to Stock */}
      {bestProducts.length > 0 && (
        <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <h2 className="lg-section-title">{t('bestProducts')}</h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{bestNote}</div>
            </div>
            <GlassBadge tone={hasSalesHist ? 'emerald' : 'amber'}>
              {hasSalesHist ? 'Based on Store Sales' : 'General Kirana Catalogue Suggestion'}
            </GlassBadge>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
            {bestProducts.slice(0, 8).map((bp) => (
              <div key={bp.inventory_id} className="lg-subpanel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{bp.brand} {bp.name}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {tc(bp.category)} · {bp.pack_size || bp.unit}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginTop: 4 }}>
                  <span>{bp.gross_margin_pct != null ? `${t('marginPct')}: ${bp.gross_margin_pct}%` : ''}</span>
                  <span>{bp.mrp != null ? `MRP ${formatINR(bp.mrp)}` : ''}</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-slate)' }}>{bp.reason}</div>
              </div>
            ))}
          </div>
        </GlassPanel>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
          {t('insufficientForecastMsg')}
        </span>
        <GlassButton size="sm" variant="glass" onClick={() => onNavigate('sales')}>
          {t('recordSale')}
        </GlassButton>
      </div>
    </div>
  );
};
