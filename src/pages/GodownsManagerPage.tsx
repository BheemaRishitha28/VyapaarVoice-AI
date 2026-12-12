import React, { useEffect, useState } from 'react';
import { ArrowRightLeft, Building2, CheckCircle2, MapPin, Plus, XCircle } from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type { WholesaleLocation } from '../types';

export const GodownsManagerPage: React.FC<{
  refreshTick: number;
  onDataChanged: () => void;
}> = ({ refreshTick, onDataChanged }) => {
  const { t, formatINR } = useLanguage();
  const [locations, setLocations] = useState<WholesaleLocation[]>([]);
  const [stocks, setStocks] = useState<Array<Record<string, unknown>>>([]);
  const [transfers, setTransfers] = useState<Array<Record<string, unknown>>>([]);
  const [connections, setConnections] = useState<Array<Record<string, unknown>>>([]);
  const [quotations, setQuotations] = useState<Array<Record<string, unknown>>>([]);

  const [locName, setLocName] = useState('');
  const [locType, setLocType] = useState('Godown');
  const [locAddress, setLocAddress] = useState('');
  const [locCity, setLocCity] = useState('');
  const [locPin, setLocPin] = useState('');
  const [locCharge, setLocCharge] = useState('40');

  const [fromLoc, setFromLoc] = useState('');
  const [toLoc, setToLoc] = useState('');
  const [catalogId, setCatalogId] = useState('');
  const [transferQty, setTransferQty] = useState('10');

  const [newProdBrand, setNewProdBrand] = useState('Aashirvaad');
  const [newProdName, setNewProdName] = useState('');
  const [newProdRate, setNewProdRate] = useState('250');
  const [newProdStock, setNewProdStock] = useState('100');
  const [newProdLoc, setNewProdLoc] = useState('');

  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = () => {
    Promise.all([api.godowns(), api.connections(), api.quotations()])
      .then(([gRes, cRes, qRes]) => {
        setLocations(gRes.locations);
        setStocks(gRes.stocks);
        setTransfers(gRes.transfers);
        setConnections(cRes.connections);
        setQuotations(qRes.quotations);
        if (!fromLoc && gRes.locations[0]) setFromLoc(gRes.locations[0].id);
        if (!toLoc && gRes.locations[1]) setToLoc(gRes.locations[1].id);
        if (!newProdLoc && gRes.locations[0]) setNewProdLoc(gRes.locations[0].id);
        if (!catalogId && gRes.stocks[0]) setCatalogId(String(gRes.stocks[0].catalog_id));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load godown locations'));
  };

  useEffect(() => {
    loadAll();
  }, [refreshTick]);

  const handleAddGodown = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.createGodown({
        location_name: locName.trim(),
        location_type: locType,
        address_line: locAddress.trim(),
        city: locCity.trim(),
        pin_code: locPin.trim(),
        delivery_charge: Number(locCharge || 0),
      });
      setLocName('');
      setLocAddress('');
      setLocCity('');
      setBanner(t('godowns'));
      loadAll();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add godown');
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.transferGodownStock({
        from_location_id: fromLoc,
        to_location_id: toLoc,
        catalog_id: catalogId,
        quantity: Number(transferQty),
      });
      setBanner(`${t('stockTransfers')}: ${res.transfer_id}`);
      loadAll();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transfer failed');
    }
  };

  const handlePublishCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.addGodownCatalogItem({
        brand: newProdBrand.trim(),
        product_name: newProdName.trim(),
        purchase_rate: Number(newProdRate),
        available_stock: Number(newProdStock),
        location_id: newProdLoc || undefined,
      });
      setNewProdName('');
      setBanner(`${t('addProduct')}`);
      loadAll();
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish product');
    }
  };

  const handleRespondConn = async (id: string, status: 'Accepted' | 'Rejected') => {
    await api.respondConnection(id, status);
    loadAll();
    onDataChanged();
  };

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h1 className="lg-page-title">{t('godowns')}</h1>

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {banner && <GlassBadge tone="emerald">{banner}</GlassBadge>}

      {/* Existing Wholesale Shops & Godowns */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        {locations.map((loc) => (
          <GlassPanel key={loc.id} style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
              <strong>{loc.location_name}</strong>
              <GlassBadge tone="blue">{loc.location_type}</GlassBadge>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              <MapPin size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              {loc.address_line}, {loc.city} {loc.pin_code}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-slate)' }}>
              {loc.est_delivery_time} · {formatINR(Number(loc.delivery_charge || 0))}
            </div>
          </GlassPanel>
        ))}
      </div>

      {/* Add Godown + Inter-Godown Stock Transfer + Publish Product */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 16 }}>
        <GlassPanel style={{ padding: 18 }}>
          <h2 className="lg-section-title" style={{ marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Building2 size={16} color="var(--primary-blue)" /> {t('godowns')} +
          </h2>
          <form onSubmit={handleAddGodown} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <input className="lg-input" required placeholder="Godown 3 — Nellore" value={locName} onChange={(e) => setLocName(e.target.value)} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <select className="lg-select" value={locType} onChange={(e) => setLocType(e.target.value)}>
                <option value="Wholesale Shop">Wholesale Shop</option>
                <option value="Godown">Godown</option>
                <option value="Warehouse">Warehouse</option>
              </select>
              <input className="lg-input" required placeholder="City" value={locCity} onChange={(e) => setLocCity(e.target.value)} />
            </div>
            <input className="lg-input" required placeholder={t('address')} value={locAddress} onChange={(e) => setLocAddress(e.target.value)} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input className="lg-input" placeholder="PIN" value={locPin} onChange={(e) => setLocPin(e.target.value)} />
              <input type="number" min={0} className="lg-input" placeholder="Delivery Charge ₹" value={locCharge} onChange={(e) => setLocCharge(e.target.value)} />
            </div>
            <GlassButton type="submit" variant="primary" size="sm"><Plus size={14} /> {t('save')}</GlassButton>
          </form>
        </GlassPanel>

        <GlassPanel style={{ padding: 18 }}>
          <h2 className="lg-section-title" style={{ marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
            <ArrowRightLeft size={16} color="var(--primary-blue)" /> {t('stockTransfers')}
          </h2>
          <form onSubmit={handleTransfer} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <select className="lg-select" value={fromLoc} onChange={(e) => setFromLoc(e.target.value)}>
              {locations.map((l) => <option key={l.id} value={l.id}>From: {l.location_name}</option>)}
            </select>
            <select className="lg-select" value={toLoc} onChange={(e) => setToLoc(e.target.value)}>
              {locations.map((l) => <option key={l.id} value={l.id}>To: {l.location_name}</option>)}
            </select>
            <select className="lg-select" value={catalogId} onChange={(e) => setCatalogId(e.target.value)}>
              {Array.from(new Map(stocks.map((s) => [String(s.catalog_id), s])).values()).map((s) => (
                <option key={String(s.catalog_id)} value={String(s.catalog_id)}>
                  {String(s.brand)} {String(s.product_name)} ({String(s.unit)})
                </option>
              ))}
            </select>
            <input type="number" min={1} className="lg-input" value={transferQty} onChange={(e) => setTransferQty(e.target.value)} />
            <GlassButton type="submit" variant="secondary" size="sm">{t('stockTransfers')}</GlassButton>
          </form>
        </GlassPanel>

        <GlassPanel style={{ padding: 18 }}>
          <h2 className="lg-section-title" style={{ marginBottom: 10 }}>{t('addProduct')}</h2>
          <form onSubmit={handlePublishCatalog} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input className="lg-input" placeholder={t('brand')} value={newProdBrand} onChange={(e) => setNewProdBrand(e.target.value)} />
              <input className="lg-input" required placeholder={t('productName')} value={newProdName} onChange={(e) => setNewProdName(e.target.value)} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input type="number" min={1} className="lg-input" required placeholder={t('wholesalePrice')} value={newProdRate} onChange={(e) => setNewProdRate(e.target.value)} />
              <input type="number" min={1} className="lg-input" required placeholder={t('quantity')} value={newProdStock} onChange={(e) => setNewProdStock(e.target.value)} />
            </div>
            <select className="lg-select" value={newProdLoc} onChange={(e) => setNewProdLoc(e.target.value)}>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.location_name}</option>)}
            </select>
            <GlassButton type="submit" variant="primary" size="sm"><Plus size={14} /> {t('save')}</GlassButton>
          </form>
        </GlassPanel>
      </div>

      {/* Incoming Connections & Transfer History */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 16 }}>
        <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 className="lg-section-title">{t('connections')} ({connections.length})</h3>
          {connections.map((c) => (
            <div key={String(c.id)} className="lg-subpanel" style={{ padding: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div>
                <strong>{String(c.shop_name)}</strong>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{String(c.status)}</div>
              </div>
              {c.status === 'Pending' && (
                <div style={{ display: 'flex', gap: 6 }}>
                  <GlassButton size="sm" variant="primary" onClick={() => void handleRespondConn(String(c.id), 'Accepted')}>
                    <CheckCircle2 size={13} /> {t('accept')}
                  </GlassButton>
                  <GlassButton size="sm" variant="danger" onClick={() => void handleRespondConn(String(c.id), 'Rejected')}>
                    <XCircle size={13} />
                  </GlassButton>
                </div>
              )}
            </div>
          ))}
          {quotations.length > 0 && (
            <div style={{ marginTop: 6, fontSize: 12.5, fontWeight: 600 }}>
              {t('quotations')}: {quotations.length}
            </div>
          )}
        </GlassPanel>

        <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 className="lg-section-title">{t('stockTransfers')} ({transfers.length})</h3>
          {transfers.length === 0 ? (
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('noRecords')}</span>
          ) : (
            transfers.slice(0, 8).map((tr) => (
              <div key={String(tr.id)} className="lg-subpanel" style={{ padding: 10, display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                <span><strong>{String(tr.product_name)}</strong> ({String(tr.quantity)} {String(tr.unit)})</span>
                <span className="mono">{String(tr.from_location_id)} → {String(tr.to_location_id)}</span>
              </div>
            ))
          )}
        </GlassPanel>
      </div>
    </div>
  );
};
