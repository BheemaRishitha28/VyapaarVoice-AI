import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Image as ImageIcon,
  Mic,
  Plus,
  ScanLine,
  Search,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { BarcodeCameraModal } from '../components/BarcodeCameraModal';
import { GlassBadge, GlassButton, GlassPanel, SegmentedTabs, SkeletonBlock } from '../components/GlassUI';
import { useLanguage } from '../context/LanguageContext';
import type {
  BrandRecord,
  InventoryItem,
  NavTab,
  ParsedImportRow,
  PricingInsightRow,
  ProductBatchRecord,
  BatchSummary,
  StockMovementRecord,
  SupplierCompareResult,
  SupplierRecord,
} from '../types';

interface InventoryPageProps {
  refreshTick: number;
  initialStatusFilter?: string;
  onDataChanged: () => void;
  onNavigate: (tab: NavTab) => void;
}

const PAGE_SIZE = 24;

const PRODUCT_UNITS = ['packets', 'kg', 'grams', 'litres', 'bottles', 'pieces', 'boxes', 'jars'];

const SAMPLE_CSV = `Brand,Name,Variant,Pack Size,Unit,Category,Quantity,Min Stock,Purchase Price,Selling Price,Supplier
Aashirvaad,Select Atta,Select,5 kg,packets,Grains & Staples,12,8,255,295,Sri Traders
Maggi,2-Minute Masala Noodles,Masala,70 g,packets,Instant & Packaged Foods,50,20,12,14,Lakshmi FMCG Distributors`;

type AddMethod = 'manual' | 'voice' | 'camera' | 'csv';

export const InventoryPage: React.FC<InventoryPageProps> = ({
  refreshTick,
  initialStatusFilter,
  onDataChanged,
  onNavigate,
}) => {
  const { lang, t, tc, formatINR } = useLanguage();
  const [subTab, setSubTab] = useState<'catalogue' | 'expiry' | 'movements' | 'pricing' | 'fssai' | 'import'>(
    initialStatusFilter === 'expiry_alerts' ? 'expiry' : 'catalogue'
  );
  const [batches, setBatches] = useState<ProductBatchRecord[]>([]);
  const [batchSummary, setBatchSummary] = useState<BatchSummary | null>(null);
  const [batchFilter, setBatchFilter] = useState(initialStatusFilter === 'expiry_alerts' ? 'alert_now' : 'all');
  const [newBatchInvId, setNewBatchInvId] = useState('');
  const [newBatchNum, setNewBatchNum] = useState('');
  const [newBatchQty, setNewBatchQty] = useState('10');
  const [newBatchExp, setNewBatchExp] = useState('');
  const [newBatchExpTime, setNewBatchExpTime] = useState('18:00');
  const [editingRuleKey, setEditingRuleKey] = useState<string | null>(null);
  const [ruleDaysDraft, setRuleDaysDraft] = useState('7');
  const [topScannerOpen, setTopScannerOpen] = useState(false);
  const [movementsRows, setMovementsRows] = useState<StockMovementRecord[]>([]);
  const [movementsLoading, setMovementsLoading] = useState(false);
  const [pricingRows, setPricingRows] = useState<PricingInsightRow[]>([]);
  const [pricingNote, setPricingNote] = useState('');
  const [pricingLoading, setPricingLoading] = useState(false);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [brandsList, setBrandsList] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [brandRecords, setBrandRecords] = useState<BrandRecord[]>([]);
  const [foscosPortal, setFoscosPortal] = useState('https://foscos.fssai.gov.in/');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialStatusFilter || 'all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [brandFilter, setBrandFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'brand' | 'name' | 'stock_asc' | 'stock_desc'>('brand');
  const [page, setPage] = useState(1);
  const [compareItem, setCompareItem] = useState<InventoryItem | null>(null);
  const [compareData, setCompareData] = useState<SupplierCompareResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Add Product 4-method panel state
  const [showAdd, setShowAdd] = useState(false);
  const [addMethod, setAddMethod] = useState<AddMethod>('manual');
  const [newName, setNewName] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newVariant, setNewVariant] = useState('');
  const [newPackSize, setNewPackSize] = useState('1 unit');
  const [newCategory, setNewCategory] = useState('Grains & Staples');
  const [newQty, setNewQty] = useState('10');
  const [newUnit, setNewUnit] = useState('packets');
  const [newPurchasePrice, setNewPurchasePrice] = useState('');
  const [newSellingPrice, setNewSellingPrice] = useState('');
  const [newMrp, setNewMrp] = useState('');
  const [newMin, setNewMin] = useState('5');
  const [newSupplierId, setNewSupplierId] = useState('');
  const [newBarcode, setNewBarcode] = useState('');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newBatch, setNewBatch] = useState('');
  const [newExpiry, setNewExpiry] = useState('');
  const [newExpiryTime, setNewExpiryTime] = useState('18:00');
  const [savingProduct, setSavingProduct] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  // Voice Entry helper state
  const [voicePrompt, setVoicePrompt] = useState('');
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceParsing, setVoiceParsing] = useState(false);
  const [voicePreviewReady, setVoicePreviewReady] = useState(false);

  // Camera Input & Optional Barcode Scanner state
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
  const [barcodeMessage, setBarcodeMessage] = useState<string | null>(null);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editMin, setEditMin] = useState('');
  const [editSellingPrice, setEditSellingPrice] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // FSSAI verification state
  const [editingFssaiId, setEditingFssaiId] = useState<string | null>(null);
  const [fssaiInput, setFssaiInput] = useState('');
  const [fssaiHolderInput, setFssaiHolderInput] = useState('');

  // CSV Import + Column Mapping state
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [importFilename, setImportFilename] = useState('kirana_catalogue.csv');
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [columnMap, setColumnMap] = useState<Record<string, string>>({});
  const [importPreview, setImportPreview] = useState<{
    headers: string[];
    preview: ParsedImportRow[];
    summary: { total: number; inserts: number; updates: number; errors: number };
  } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [invRes, supRes, brRes] = await Promise.all([
        api.inventory({ search, status: statusFilter, category: categoryFilter, brand: brandFilter }),
        api.suppliers(),
        api.brands(),
      ]);
      setItems(invRes.items);
      setCategories(invRes.categories);
      setBrandsList(invRes.brands);
      if (!newBatchInvId && invRes.items[0]) setNewBatchInvId(invRes.items[0].id);
      setTotalCount(invRes.totalCatalogCount);
      setSuppliers(supRes.suppliers);
      setBrandRecords(brRes.brands);
      setFoscosPortal(brRes.officialPortal);
      if (!newCategory && invRes.categories.length > 0) {
        setNewCategory(invRes.categories[0]);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialStatusFilter === 'expiry_alerts') {
      setSubTab('expiry');
      setBatchFilter('alert_now');
    } else if (initialStatusFilter) {
      setStatusFilter(initialStatusFilter);
      setPage(1);
    }
  }, [initialStatusFilter]);

  useEffect(() => {
    setPage(1);
    void loadData();
  }, [search, statusFilter, categoryFilter, brandFilter, refreshTick]);

  useEffect(() => {
    if (subTab === 'pricing') {
      setPricingLoading(true);
      api
        .pricingInsights()
        .then((res) => {
          setPricingRows(res.items);
          setPricingNote(res.note);
        })
        .catch(() => undefined)
        .finally(() => setPricingLoading(false));
    } else if (subTab === 'expiry') {
      api
        .batches(batchFilter)
        .then((res) => {
          setBatches(res.batches);
          setBatchSummary(res.summary);
        })
        .catch(() => undefined);
    } else if (subTab === 'movements') {
      setMovementsLoading(true);
      api
        .stockMovements()
        .then((res) => setMovementsRows(res.movements))
        .catch(() => undefined)
        .finally(() => setMovementsLoading(false));
    }
  }, [subTab, batchFilter, refreshTick]);

  const sortedItems = [...items].sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name);
    if (sortBy === 'stock_asc') return a.quantity - b.quantity;
    if (sortBy === 'stock_desc') return b.quantity - a.quantity;
    return `${a.brand} ${a.name}`.localeCompare(`${b.brand} ${b.name}`);
  });
  const totalPages = Math.max(1, Math.ceil(sortedItems.length / PAGE_SIZE));
  const pagedItems = sortedItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openSupplierCompare = async (item: InventoryItem) => {
    setCompareItem(item);
    setCompareData(null);
    try {
      const res = await api.compareSuppliers(item.id);
      setCompareData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load supplier comparison');
    }
  };

  const lowItems = items.filter((i) => i.status !== 'Available');

  const resetAddForm = () => {
    setNewName('');
    setNewBrand('');
    setNewVariant('');
    setNewPackSize('1 unit');
    setNewQty('10');
    setNewUnit('packets');
    setNewPurchasePrice('');
    setNewSellingPrice('');
    setNewMrp('');
    setNewMin('5');
    setNewBarcode('');
    setNewImageUrl('');
    setNewBatch('');
    setNewExpiry('');
    setNewExpiryTime('18:00');
    setDuplicateWarning(null);
    setVoicePreviewReady(false);
    setCameraNotice(null);
    setBarcodeMessage(null);
  };

  const handleSaveProduct = async (e?: React.FormEvent, allowDuplicate = false) => {
    e?.preventDefault();
    setError(null);
    setDuplicateWarning(null);

    if (!newName.trim()) {
      setError('Product name is required.');
      return;
    }
    const qtyNum = Number(newQty);
    const minNum = Number(newMin);
    const purNum = newPurchasePrice ? Number(newPurchasePrice) : null;
    const selNum = newSellingPrice ? Number(newSellingPrice) : null;
    const mrpNum = newMrp ? Number(newMrp) : null;

    if (Number.isNaN(qtyNum) || qtyNum < 0 || Number.isNaN(minNum) || minNum < 0) {
      setError('Quantity and minimum stock must be zero or positive numbers.');
      return;
    }
    if (
      (purNum !== null && (Number.isNaN(purNum) || purNum < 0)) ||
      (selNum !== null && (Number.isNaN(selNum) || selNum < 0)) ||
      (mrpNum !== null && (Number.isNaN(mrpNum) || mrpNum < 0))
    ) {
      setError('Purchase price, selling price and MRP must be valid non-negative numbers.');
      return;
    }

    setSavingProduct(true);
    try {
      const res = await api.addInventoryItem({
        brand: newBrand.trim() || 'Generic',
        name: newName.trim(),
        variant: newVariant.trim(),
        pack_size: newPackSize.trim() || '1 unit',
        category: newCategory,
        quantity: qtyNum,
        unit: newUnit,
        min_stock: minNum,
        purchase_price: purNum,
        selling_price: selNum,
        mrp: mrpNum,
        supplier_id: newSupplierId || null,
        barcode: newBarcode.trim() || null,
        image_url: newImageUrl || '',
        batch_number: newBatch.trim(),
        expiry_date: newExpiry.trim(),
        expiry_time: newExpiryTime.trim() || '18:00',
        allow_duplicate: allowDuplicate,
      });
      setFeedback(`Added "${res.item.brand} ${res.item.name}" (${res.item.quantity} ${res.item.unit}) to inventory.`);
      resetAddForm();
      setShowAdd(false);
      onDataChanged();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not add product';
      if (msg.toLowerCase().includes('already exists')) {
        setDuplicateWarning(msg);
      } else {
        setError(msg);
      }
    } finally {
      setSavingProduct(false);
    }
  };

  // Voice-to-Product parser inside Add Product
  const handleParseVoiceProduct = async (spoken = voicePrompt) => {
    const cleaned = spoken.trim();
    if (!cleaned) return;
    setVoiceParsing(true);
    setError(null);
    try {
      const { draft } = await api.parseVoiceProduct(cleaned);
      setNewName(draft.name);
      setNewBrand(draft.brand);
      setNewCategory(draft.category || 'Grains & Staples');
      setNewPackSize(draft.pack_size || '1 unit');
      setNewQty(String(draft.quantity));
      setNewUnit(draft.unit || 'packets');
      setNewPurchasePrice(draft.purchase_price !== null ? String(draft.purchase_price) : '');
      setNewSellingPrice(draft.selling_price !== null ? String(draft.selling_price) : '');
      setNewMin(String(draft.min_stock ?? 5));
      setVoicePreviewReady(true);
      setDuplicateWarning(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse spoken product entry');
    } finally {
      setVoiceParsing(false);
    }
  };

  const startVoiceDictation = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        start: () => void;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        start: () => void;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
      };
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setError('Browser SpeechRecognition is unavailable — type the product instruction below and click Parse.');
      return;
    }
    const rec = new SR();
    rec.lang = lang || 'en-IN';
    setVoiceListening(true);
    rec.onresult = (ev) => {
      const spokenText = ev.results?.[0]?.[0]?.transcript || '';
      if (spokenText) {
        setVoicePrompt(spokenText);
        void handleParseVoiceProduct(spokenText);
      }
    };
    rec.onerror = () => setVoiceListening(false);
    rec.onend = () => setVoiceListening(false);
    rec.start();
  };

  // Camera Input Photo Upload / Analysis
  const handleProductPhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setCameraBusy(true);
    setCameraNotice(null);
    setError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.readAsDataURL(file);
      });
      setNewImageUrl(dataUrl);
      const analysis = await api.analyzeProductImage(dataUrl, file.type || 'image/jpeg');
      setCameraNotice(analysis.message);
      if (analysis.suggestion) {
        if (analysis.suggestion.name) setNewName(analysis.suggestion.name);
        if (analysis.suggestion.brand) setNewBrand(analysis.suggestion.brand);
        if (analysis.suggestion.category) setNewCategory(analysis.suggestion.category);
        if (analysis.suggestion.pack_size) setNewPackSize(analysis.suggestion.pack_size);
        if (analysis.suggestion.unit) setNewUnit(analysis.suggestion.unit);
      }
    } catch (err) {
      setCameraNotice(err instanceof Error ? err.message : 'Photo attached; fill product fields below.');
    } finally {
      setCameraBusy(false);
    }
  };

  // Optional Barcode Lookup & Rear-Camera Scan (ONLY inside Add Product!)
  const handleBarcodeLookup = async (code = newBarcode) => {
    const trimmed = code.trim();
    if (!trimmed) return;
    try {
      const res = await api.inventory({ barcode: trimmed });
      if (res.items.length > 0) {
        const match = res.items[0];
        setShowAdd(false);
        setSearch(match.barcode || match.name);
        setFeedback(`Found existing product for barcode ${trimmed}: ${match.brand} ${match.name}.`);
      } else {
        setBarcodeMessage(`New barcode ${trimmed} — complete product details and save.`);
      }
    } catch {
      // ignore
    }
  };

  const handleSaveEdit = async (id: string) => {
    setError(null);
    try {
      await api.updateInventoryItem(id, {
        quantity: Number(editQty),
        min_stock: Number(editMin),
        selling_price: editSellingPrice ? Number(editSellingPrice) : null,
      });
      setEditingId(null);
      setFeedback('Product stock and threshold updated.');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update item');
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await api.deleteInventoryItem(id);
      setConfirmDeleteId(null);
      setFeedback('Product archived from active inventory.');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete item');
    }
  };

  const handleDraftExactReorder = async (item: InventoryItem) => {
    setError(null);
    try {
      const res = await api.createPurchase({
        brand: item.brand,
        item_name: item.name,
        variant: item.variant,
        pack_size: item.pack_size,
        quantity: item.recommended_reorder_qty || item.suggested_reorder_qty || 10,
        unit: item.unit,
        supplier: item.supplier_name,
      });
      setFeedback(
        `Drafted ${res.request.id}: ${res.request.quantity} ${res.request.unit} of ${res.request.brand || ''} ${res.request.item_name} (${res.request.pack_size || ''}) — awaiting your confirmation.`
      );
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not draft purchase request');
    }
  };

  const handleSaveFssai = async (brandId: string) => {
    setError(null);
    try {
      await api.updateBrandFssai(brandId, {
        fssai_licence: fssaiInput,
        fssai_holder: fssaiHolderInput,
        fssai_status: 'Verified by Owner',
      });
      setEditingFssaiId(null);
      setFeedback('FSSAI licence verified and linked to food brand records.');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid FSSAI licence');
    }
  };

  const handlePreviewCsv = async (overrideMap = columnMap) => {
    setError(null);
    try {
      const res = await api.previewImport(csvText, Object.keys(overrideMap).length > 0 ? overrideMap : undefined);
      setImportPreview(res);
      setCsvHeaders(res.headers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse CSV');
    }
  };

  const handleCommitCsv = async () => {
    if (!importPreview) return;
    setError(null);
    try {
      const res = await api.commitImport(importFilename, importPreview.preview);
      setImportPreview(null);
      setFeedback(`Import complete: ${res.imported} added, ${res.updated} updated, ${res.skipped} failed/skipped.`);
      setSubTab('catalogue');
      onDataChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    }
  };

  const handleExportCsv = () => {
    const headers = ['SKU', 'Brand', 'Name', 'Variant', 'PackSize', 'Category', 'Quantity', 'Unit', 'MinStock', 'PurchasePrice', 'SellingPrice', 'Supplier', 'Barcode'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      headers.join(','),
      ...items.map((i) =>
        [i.sku, i.brand, i.name, i.variant, i.pack_size, i.category, i.quantity, i.unit, i.min_stock, i.purchase_price, i.selling_price, i.supplier_name, i.barcode]
          .map(esc)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vyapaarvoice-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Clean Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h1 className="lg-page-title">{t('inventory')}</h1>
          <GlassBadge tone="blue">{totalCount} {t('products')}</GlassBadge>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <SegmentedTabs
            value={subTab}
            onChange={(val) => {
              setSubTab(val);
              if (val !== 'catalogue') setShowAdd(false);
            }}
            options={[
              { value: 'catalogue', label: t('products') },
              { value: 'expiry', label: t('expiryManagement') },
              { value: 'movements', label: t('stockMovements') },
              { value: 'pricing', label: t('pricingProfit') },
              { value: 'import', label: t('importProducts') },
              { value: 'fssai', label: 'FSSAI' },
            ]}
          />
          {subTab === 'catalogue' && (
            <>
              <GlassButton
                size="sm"
                variant="secondary"
                onClick={() => setTopScannerOpen(true)}
              >
                <ScanLine size={14} /> Scan Barcode
              </GlassButton>
              <GlassButton
                size="sm"
                variant="glass"
                onClick={() => {
                  setAddMethod('voice');
                  setShowAdd(true);
                  window.setTimeout(() => startVoiceDictation(), 120);
                }}
              >
                <Mic size={14} /> Voice Entry
              </GlassButton>
              <GlassButton size="sm" variant="glass" onClick={handleExportCsv}>
                <Download size={14} /> {t('exportCsv')}
              </GlassButton>
              <GlassButton
                size="sm"
                variant="primary"
                onClick={() => {
                  setAddMethod('manual');
                  setShowAdd((v) => !v);
                }}
              >
                <Plus size={14} /> {showAdd ? t('close') : t('addProduct')}
              </GlassButton>
            </>
          )}
        </div>
      </div>

      {error && <GlassBadge tone="rose">{error}</GlassBadge>}
      {feedback && (
        <GlassPanel style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 13.5, fontWeight: 600 }}>{feedback}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <GlassButton size="sm" variant="secondary" onClick={() => onNavigate('purchases')}>
              Review Orders
            </GlassButton>
            <button type="button" onClick={() => setFeedback(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-navy)' }}>
              <X size={15} />
            </button>
          </div>
        </GlassPanel>
      )}

      {/* SUBTAB 1: PRODUCT CATALOGUE */}
      {subTab === 'catalogue' && (
        <>
          {/* ADD PRODUCT 4-METHOD PANEL */}
          {showAdd && (
            <GlassPanel prism style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <h2 className="lg-section-title">Add Product</h2>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <GlassButton size="sm" variant={addMethod === 'manual' ? 'primary' : 'glass'} onClick={() => setAddMethod('manual')}>
                    Manual Entry
                  </GlassButton>
                  <GlassButton size="sm" variant={addMethod === 'voice' ? 'primary' : 'glass'} onClick={() => setAddMethod('voice')}>
                    <Mic size={13} /> Voice Entry
                  </GlassButton>
                  <GlassButton size="sm" variant={addMethod === 'camera' ? 'primary' : 'glass'} onClick={() => setAddMethod('camera')}>
                    <Camera size={13} /> Camera Input
                  </GlassButton>
                  <GlassButton
                    size="sm"
                    variant="glass"
                    onClick={() => {
                      setShowAdd(false);
                      setSubTab('import');
                    }}
                  >
                    <Upload size={13} /> Excel / CSV
                  </GlassButton>
                </div>
              </div>

              {/* Method C: Voice Entry Builder */}
              {addMethod === 'voice' && (
                <div className="lg-subpanel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    Speak or type product details (Telugu, English, or Tanglish)
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <GlassButton type="button" size="sm" variant={voiceListening ? 'secondary' : 'glass'} onClick={startVoiceDictation}>
                      <Mic size={14} /> {voiceListening ? 'Listening...' : 'Speak Product'}
                    </GlassButton>
                    <input
                      className="lg-input"
                      style={{ flex: '1 1 260px' }}
                      placeholder='e.g. "Add 50 packets of Parle-G, purchase price 5 rupees, selling price 6 rupees"'
                      value={voicePrompt}
                      onChange={(e) => setVoicePrompt(e.target.value)}
                    />
                    <GlassButton
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={voiceParsing || !voicePrompt.trim()}
                      onClick={() => void handleParseVoiceProduct()}
                    >
                      {voiceParsing ? 'Parsing...' : 'Extract Fields'}
                    </GlassButton>
                  </div>
                  {voicePreviewReady && (
                    <GlassBadge tone="emerald">
                      Extracted fields loaded into the form below — verify and click Save Product.
                    </GlassBadge>
                  )}
                </div>
              )}

              {/* Method D: Camera / Photo Identification */}
              {addMethod === 'camera' && (
                <div className="lg-subpanel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>
                    Capture a product photo or upload an image (identifies name &amp; brand without guessing prices/stock)
                  </div>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <label className="lg-btn lg-btn-primary lg-btn-sm" style={{ cursor: 'pointer' }}>
                      <Camera size={14} /> {cameraBusy ? 'Analyzing...' : 'Take Photo / Upload Image'}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        style={{ display: 'none' }}
                        onChange={(e) => void handleProductPhotoUpload(e.target.files?.[0])}
                      />
                    </label>
                    {newImageUrl && (
                      <img
                        src={newImageUrl}
                        alt="Uploaded product"
                        style={{ width: 48, height: 48, borderRadius: 10, objectFit: 'cover', border: '1px solid var(--glass-border)' }}
                      />
                    )}
                    {cameraNotice && <span style={{ fontSize: 12.5, color: 'var(--text-slate)' }}>{cameraNotice}</span>}
                  </div>
                </div>
              )}

              {duplicateWarning && (
                <div className="lg-subpanel" style={{ padding: 12, border: '1px solid var(--warning-amber)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--metric-amber)' }}>{duplicateWarning}</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <GlassButton type="button" size="sm" variant="glass" onClick={() => setDuplicateWarning(null)}>Cancel</GlassButton>
                    <GlassButton type="button" size="sm" variant="primary" onClick={() => void handleSaveProduct(undefined, true)}>
                      Add Anyway
                    </GlassButton>
                  </div>
                </div>
              )}

              {/* Complete 10-Field Product Form */}
              <form onSubmit={(e) => void handleSaveProduct(e, false)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Product Name *</label>
                    <input className="lg-input" required placeholder="e.g. Parle-G Gold Biscuits" value={newName} onChange={(e) => setNewName(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Brand</label>
                    <input className="lg-input" placeholder="e.g. Parle" value={newBrand} onChange={(e) => setNewBrand(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Category</label>
                    <select className="lg-select" value={newCategory} onChange={(e) => setNewCategory(e.target.value)}>
                      {(categories.length > 0 ? categories : ['Grains & Staples', 'Biscuits & Snacks', 'Cooking Oils']).map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Pack Size</label>
                    <input className="lg-input" placeholder="e.g. 5 kg, 250 g" value={newPackSize} onChange={(e) => setNewPackSize(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Quantity *</label>
                    <input type="number" min={0} step="0.5" className="lg-input" required value={newQty} onChange={(e) => setNewQty(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Unit</label>
                    <select className="lg-select" value={newUnit} onChange={(e) => setNewUnit(e.target.value)}>
                      {PRODUCT_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Purchase Price (₹)</label>
                    <input type="number" min={0} step="0.5" className="lg-input" placeholder="e.g. 5" value={newPurchasePrice} onChange={(e) => setNewPurchasePrice(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('sellingPrice')} (₹)</label>
                    <input type="number" min={0} step="0.5" className="lg-input" placeholder="e.g. 6" value={newSellingPrice} onChange={(e) => setNewSellingPrice(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('mrp')} (₹)</label>
                    <input type="number" min={0} step="0.5" className="lg-input" placeholder="e.g. 6" value={newMrp} onChange={(e) => setNewMrp(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Min Stock *</label>
                    <input type="number" min={0} step="0.5" className="lg-input" required value={newMin} onChange={(e) => setNewMin(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Supplier</label>
                    <select className="lg-select" value={newSupplierId} onChange={(e) => setNewSupplierId(e.target.value)}>
                      <option value="">-- Optional --</option>
                      {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Product Image</label>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <label className="lg-btn lg-btn-glass lg-btn-sm" style={{ flex: 1, cursor: 'pointer' }}>
                        <ImageIcon size={14} /> {newImageUrl ? 'Replace' : 'Upload'}
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={(e) => void handleProductPhotoUpload(e.target.files?.[0])}
                        />
                      </label>
                      {newImageUrl && (
                        <img
                          src={newImageUrl}
                          alt="Product preview"
                          style={{ width: 40, height: 40, borderRadius: 10, objectFit: 'cover' }}
                        />
                      )}
                    </div>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Barcode</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        className="lg-input"
                        placeholder="EAN / UPC (optional)"
                        value={newBarcode}
                        onChange={(e) => setNewBarcode(e.target.value)}
                      />
                      <GlassButton
                        type="button"
                        size="sm"
                        variant="glass"
                        title="Scan Barcode (Camera)"
                        onClick={() => setTopScannerOpen(true)}
                      >
                        <ScanLine size={14} /> Scan
                      </GlassButton>
                      {newBarcode.trim() && (
                        <GlassButton type="button" size="sm" variant="glass" onClick={() => void handleBarcodeLookup()}>
                          Find
                        </GlassButton>
                      )}
                    </div>
                    {barcodeMessage && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>{barcodeMessage}</div>}
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Batch No.</label>
                    <input className="lg-input" placeholder="e.g. MILK-26A" value={newBatch} onChange={(e) => setNewBatch(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>{t('expiryDate')}</label>
                    <input type="date" className="lg-input" value={newExpiry} onChange={(e) => setNewExpiry(e.target.value)} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>Expiry Time</label>
                    <input type="time" className="lg-input" value={newExpiryTime} onChange={(e) => setNewExpiryTime(e.target.value)} />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                  <GlassButton type="button" variant="glass" onClick={() => { resetAddForm(); setShowAdd(false); }}>
                    Cancel
                  </GlassButton>
                  <GlassButton type="submit" variant="primary" disabled={savingProduct}>
                    {savingProduct ? 'Saving...' : 'Save Product'}
                  </GlassButton>
                </div>
              </form>
            </GlassPanel>
          )}

          {/* Filter Toolbar */}
          <GlassPanel style={{ padding: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {initialStatusFilter && initialStatusFilter !== 'all' && (
              <GlassButton size="sm" variant="glass" onClick={() => onNavigate('overview')}>
                ← Back
              </GlassButton>
            )}
            <div style={{ position: 'relative', flex: '1 1 220px' }}>
              <Search size={15} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="lg-input lg-input-pill"
                placeholder={t('searchPlaceholder')}
                style={{ paddingLeft: 38 }}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select aria-label="Filter by category" className="lg-select" style={{ width: 'auto', minWidth: 165 }} value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="all">{t('all')} — {t('category')}</option>
              {categories.map((c) => <option key={c} value={c}>{tc(c)}</option>)}
            </select>

            <select aria-label="Filter by brand" className="lg-select" style={{ width: 'auto', minWidth: 150 }} value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)}>
              <option value="all">{t('all')} — {t('brand')} ({brandsList.length})</option>
              {brandsList.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>

            <select aria-label="Sort inventory" className="lg-select" style={{ width: 'auto', minWidth: 145 }} value={sortBy} onChange={(e) => setSortBy(e.target.value as 'brand' | 'name' | 'stock_asc' | 'stock_desc')}>
              <option value="brand">Sort: Brand A-Z</option>
              <option value="name">Sort: Name A-Z</option>
              <option value="stock_asc">Sort: Stock Low-High</option>
              <option value="stock_desc">Sort: Stock High-Low</option>
            </select>

            <SegmentedTabs
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: t('all') },
                { value: 'Low Stock', label: t('lowStock') },
                { value: 'Expiring', label: t('expiring') },
                { value: 'Available', label: t('available') },
              ]}
            />
          </GlassPanel>

          {lowItems.length > 0 && (
            <GlassPanel prism style={{ padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <AlertTriangle size={18} color="#f59e0b" />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {lowItems.length} {lowItems.length === 1 ? 'SKU is' : 'SKUs are'} below minimum stock
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {lowItems.slice(0, 4).map((i) => `${i.brand} ${i.name} (${i.quantity}/${i.min_stock})`).join(' · ')}
                  </div>
                </div>
              </div>
              <GlassButton size="sm" variant="primary" onClick={() => onNavigate('voice')}>
                Order by Voice
              </GlassButton>
            </GlassPanel>
          )}

          {/* Inventory List: Desktop Table + Clean Mobile Cards */}
          <GlassPanel style={{ padding: 16 }}>
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <SkeletonBlock height={44} />
                <SkeletonBlock height={44} />
                <SkeletonBlock height={44} />
              </div>
            ) : pagedItems.length === 0 ? (
              <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>
                No matching products found. Clear filters or click Add Product to create one.
              </div>
            ) : (
              <>
                <div className="lg-desktop-only" style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 8px', fontSize: 14 }}>
                    <thead>
                      <tr style={{ textAlign: 'left', fontSize: 12, color: 'var(--text-muted)' }}>
                        <th style={{ padding: '6px 12px' }}>{t('productName')}</th>
                        <th style={{ padding: '6px 12px' }}>{t('category')}</th>
                        <th style={{ padding: '6px 12px' }}>{t('quantity')}</th>
                        <th style={{ padding: '6px 12px' }}>{t('minStock')}</th>
                        <th style={{ padding: '6px 12px' }}>{t('sellingPrice')}</th>
                        <th style={{ padding: '6px 12px' }}>{t('status')}</th>
                        <th style={{ padding: '6px 12px' }}>{t('supplier')}</th>
                        <th style={{ padding: '6px 12px', textAlign: 'right' }}>{t('actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedItems.map((item) => {
                        const isEditing = editingId === item.id;
                        const isDeleting = confirmDeleteId === item.id;
                        const statusTone = item.status === 'Available' ? 'emerald' : item.status === 'Low Stock' ? 'amber' : 'rose';
                        const brandRec = brandRecords.find((b) => b.name.toLowerCase() === String(item.brand || '').toLowerCase());
                        const isFoodUnverified = brandRec?.is_food === 1 && brandRec?.fssai_status !== 'Verified by Owner';
                        const isExpired = Boolean(item.expiry_date && item.expiry_date < new Date().toISOString().slice(0, 10));
                        return (
                          <tr key={item.id} style={{ background: 'var(--surface-row)' }}>
                            <td style={{ padding: '12px', borderRadius: '14px 0 0 14px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                {item.image_url && (
                                  <img src={item.image_url} alt={item.name} style={{ width: 34, height: 34, borderRadius: 8, objectFit: 'cover' }} />
                                )}
                                <div>
                                  <div style={{ fontWeight: 700 }}>{item.brand} {item.name}</div>
                                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                    {item.pack_size || item.unit} · <span className="mono">{item.sku}</span>
                                    {item.mrp != null ? ` · MRP ${formatINR(item.mrp)}` : ''}
                                  </div>
                                  {(isExpired || Boolean(item.expiring_soon) || isFoodUnverified) && (
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                                      {isExpired && <GlassBadge tone="rose">Expired: {item.expiry_date}</GlassBadge>}
                                      {!isExpired && Boolean(item.expiring_soon) && <GlassBadge tone="amber">{t('expiring')}: {item.expiry_date}</GlassBadge>}
                                      {isFoodUnverified && <GlassBadge tone="amber">FSSAI: Not verified</GlassBadge>}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td style={{ padding: '12px', fontSize: 13 }}>{tc(item.category)}</td>
                            <td style={{ padding: '12px' }}>
                              {isEditing ? (
                                <input type="number" min={0} className="lg-input" style={{ width: 84, padding: '6px 10px' }} value={editQty} onChange={(e) => setEditQty(e.target.value)} />
                              ) : (
                                <strong>{item.quantity} {item.unit}</strong>
                              )}
                            </td>
                            <td style={{ padding: '12px' }}>
                              {isEditing ? (
                                <input type="number" min={0} className="lg-input" style={{ width: 84, padding: '6px 10px' }} value={editMin} onChange={(e) => setEditMin(e.target.value)} />
                              ) : (
                                <span>{item.min_stock} {item.unit}</span>
                              )}
                            </td>
                            <td style={{ padding: '12px' }}>
                              {isEditing ? (
                                <input type="number" min={0} className="lg-input" style={{ width: 84, padding: '6px 10px' }} value={editSellingPrice} onChange={(e) => setEditSellingPrice(e.target.value)} />
                              ) : (
                                <span>{item.selling_price != null ? `₹${item.selling_price}` : '—'}</span>
                              )}
                            </td>
                            <td style={{ padding: '12px' }}>
                              <GlassBadge tone={statusTone}>{item.status}</GlassBadge>
                            </td>
                            <td style={{ padding: '12px', fontSize: 12.5 }}>{item.supplier_name || 'Unassigned'}</td>
                            <td style={{ padding: '12px', borderRadius: '0 14px 14px 0', textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                {isEditing ? (
                                  <>
                                    <GlassButton size="sm" variant="primary" onClick={() => void handleSaveEdit(item.id)}>
                                      <Check size={13} /> Save
                                    </GlassButton>
                                    <GlassButton size="sm" variant="glass" onClick={() => setEditingId(null)}>Cancel</GlassButton>
                                  </>
                                ) : isDeleting ? (
                                  <>
                                    <GlassButton size="sm" variant="danger" onClick={() => void handleDelete(item.id)}>Confirm Delete</GlassButton>
                                    <GlassButton size="sm" variant="glass" onClick={() => setConfirmDeleteId(null)}>Cancel</GlassButton>
                                  </>
                                ) : (
                                  <>
                                    <GlassButton size="sm" variant="glass" onClick={() => void openSupplierCompare(item)}>Compare</GlassButton>
                                    <GlassButton size="sm" variant="secondary" onClick={() => void handleDraftExactReorder(item)}>
                                      <ShoppingCart size={13} /> Reorder
                                    </GlassButton>
                                    <GlassButton
                                      size="sm"
                                      variant="glass"
                                      onClick={() => {
                                        setEditingId(item.id);
                                        setEditQty(String(item.quantity));
                                        setEditMin(String(item.min_stock));
                                        setEditSellingPrice(item.selling_price != null ? String(item.selling_price) : '');
                                      }}
                                    >
                                      <Edit3 size={13} />
                                    </GlassButton>
                                    <GlassButton size="sm" variant="glass" aria-label={`Delete ${item.name}`} onClick={() => setConfirmDeleteId(item.id)}>
                                      <Trash2 size={13} />
                                    </GlassButton>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Product Cards */}
                <div className="lg-mobile-only" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {pagedItems.map((item) => {
                    const isEditing = editingId === item.id;
                    const isDeleting = confirmDeleteId === item.id;
                    const statusTone = item.status === 'Available' ? 'emerald' : item.status === 'Low Stock' ? 'amber' : 'rose';
                    return (
                      <div key={item.id} className="lg-mobile-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 15 }}>{item.brand} {item.name}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              {item.category} · {item.pack_size || item.unit}
                            </div>
                          </div>
                          <GlassBadge tone={statusTone}>{item.status}</GlassBadge>
                        </div>

                        {isEditing ? (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                            <input type="number" min={0} className="lg-input" placeholder="Qty" value={editQty} onChange={(e) => setEditQty(e.target.value)} />
                            <input type="number" min={0} className="lg-input" placeholder="Min" value={editMin} onChange={(e) => setEditMin(e.target.value)} />
                            <input type="number" min={0} className="lg-input" placeholder="Price" value={editSellingPrice} onChange={(e) => setEditSellingPrice(e.target.value)} />
                          </div>
                        ) : (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, fontSize: 12.5 }}>
                            <div><span style={{ color: 'var(--text-muted)' }}>Stock:</span> <strong>{item.quantity} {item.unit}</strong></div>
                            <div><span style={{ color: 'var(--text-muted)' }}>Min:</span> <strong>{item.min_stock}</strong></div>
                            <div><span style={{ color: 'var(--text-muted)' }}>Price:</span> <strong>{item.selling_price != null ? `₹${item.selling_price}` : '—'}</strong></div>
                          </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                          <span>Supplier: {item.supplier_name || 'Unassigned'}</span>
                        </div>

                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {isEditing ? (
                            <>
                              <GlassButton size="sm" variant="primary" onClick={() => void handleSaveEdit(item.id)}>Save</GlassButton>
                              <GlassButton size="sm" variant="glass" onClick={() => setEditingId(null)}>Cancel</GlassButton>
                            </>
                          ) : isDeleting ? (
                            <>
                              <GlassButton size="sm" variant="danger" onClick={() => void handleDelete(item.id)}>Confirm Delete</GlassButton>
                              <GlassButton size="sm" variant="glass" onClick={() => setConfirmDeleteId(null)}>Cancel</GlassButton>
                            </>
                          ) : (
                            <>
                              <GlassButton size="sm" variant="secondary" style={{ flex: 1 }} onClick={() => void handleDraftExactReorder(item)}>
                                <ShoppingCart size={13} /> Reorder
                              </GlassButton>
                              <GlassButton
                                size="sm"
                                variant="glass"
                                onClick={() => {
                                  setEditingId(item.id);
                                  setEditQty(String(item.quantity));
                                  setEditMin(String(item.min_stock));
                                  setEditSellingPrice(item.selling_price != null ? String(item.selling_price) : '');
                                }}
                              >
                                <Edit3 size={13} /> Edit
                              </GlassButton>
                              <GlassButton size="sm" variant="glass" onClick={() => setConfirmDeleteId(item.id)}>
                                <Trash2 size={13} />
                              </GlassButton>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {!loading && sortedItems.length > PAGE_SIZE && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, sortedItems.length)} of {sortedItems.length} filtered ({totalCount} total SKUs) · Page {page} / {totalPages}
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <GlassButton size="sm" variant="glass" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>Prev</GlassButton>
                  <GlassButton size="sm" variant="glass" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next</GlassButton>
                </div>
              </div>
            )}
          </GlassPanel>

          {compareItem && (
            <GlassPanel prism style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h3 className="lg-card-title">Supplier Comparison — {compareItem.brand} {compareItem.name}</h3>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {compareData?.smart_reorder.explanation || 'Loading 30-day sales rate & supplier offers...'}
                  </div>
                </div>
                <GlassButton size="sm" variant="glass" onClick={() => setCompareItem(null)}>Close</GlassButton>
              </div>
              {compareData && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                  {compareData.offers.map((offer) => (
                    <div key={offer.supplier_id} className="lg-subpanel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{offer.supplier_name}</strong>
                        <div style={{ display: 'flex', gap: 4 }}>
                          {compareData.cheapest?.supplier_id === offer.supplier_id && <GlassBadge tone="emerald">Cheapest</GlassBadge>}
                          {compareData.fastest?.supplier_id === offer.supplier_id && <GlassBadge tone="cyan">Fastest</GlassBadge>}
                        </div>
                      </div>
                      <div style={{ fontSize: 13 }}>
                        Rate: <strong>₹{offer.purchase_rate}/{compareItem.unit}</strong> · Delivery: <strong>{offer.delivery_hours}h</strong>
                      </div>
                      <GlassButton
                        size="sm"
                        variant="primary"
                        onClick={async () => {
                          await api.createPurchase({
                            brand: compareItem.brand,
                            item_name: compareItem.name,
                            variant: compareItem.variant,
                            pack_size: compareItem.pack_size,
                            quantity: compareData.smart_reorder.suggested_qty,
                            unit: compareItem.unit,
                            supplier: offer.supplier_name,
                          });
                          setFeedback(`Drafted ${compareData.smart_reorder.suggested_qty} ${compareItem.unit} from ${offer.supplier_name}.`);
                          setCompareItem(null);
                          onDataChanged();
                        }}
                      >
                        Draft {compareData.smart_reorder.suggested_qty} {compareItem.unit}
                      </GlassButton>
                    </div>
                  ))}
                </div>
              )}
            </GlassPanel>
          )}
        </>
      )}

      {/* SUBTAB 1B: PRICING & PROFIT RECOMMENDATIONS */}
      {subTab === 'pricing' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <GlassPanel prism style={{ padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 className="lg-section-title">{t('pricingProfit')}</h2>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                {pricingNote || 'Estimated retail margins capped strictly at printed MRP.'}
              </div>
            </div>
            <GlassBadge tone="emerald">Suggested Price &le; MRP</GlassBadge>
          </GlassPanel>

          <GlassPanel style={{ padding: 16 }}>
            {pricingLoading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <SkeletonBlock height={44} />
                <SkeletonBlock height={44} />
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="lg-table lg-table-responsive">
                  <thead>
                    <tr>
                      <th>{t('productName')}</th>
                      <th>{t('purchasePrice')}</th>
                      <th>{t('sellingPrice')}</th>
                      <th>{t('mrp')}</th>
                      <th>{t('grossProfit')}</th>
                      <th>{t('marginPct')}</th>
                      <th>{t('suggestedPrice')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pricingRows.slice(0, 60).map((r) => (
                      <tr key={r.inventory_id}>
                        <td>
                          <div style={{ fontWeight: 700 }}>{r.brand} {r.name}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{tc(r.category)} · {r.pack_size || r.unit}</div>
                        </td>
                        <td>{r.purchase_cost != null ? formatINR(r.purchase_cost) : '—'}</td>
                        <td>
                          {r.current_selling_price != null ? formatINR(r.current_selling_price) : '—'}
                          {r.mrp != null && r.current_selling_price != null && r.current_selling_price > r.mrp && (
                            <div><GlassBadge tone="rose">&gt; MRP</GlassBadge></div>
                          )}
                        </td>
                        <td>{r.mrp != null ? formatINR(r.mrp) : '—'}</td>
                        <td>
                          {r.gross_profit_per_unit != null ? (
                            <strong style={{ color: r.gross_profit_per_unit >= 0 ? 'var(--metric-emerald)' : 'var(--metric-rose)' }}>
                              {formatINR(r.gross_profit_per_unit)}
                            </strong>
                          ) : '—'}
                        </td>
                        <td>{r.margin_pct != null ? `${r.margin_pct}%` : '—'}</td>
                        <td>
                          {r.suggested_selling_price != null ? (
                            <div>
                              <strong>{formatINR(r.suggested_selling_price)}</strong>
                              {r.above_mrp_prevented && <GlassBadge tone="amber" style={{ marginLeft: 6 }}>MRP Cap</GlassBadge>}
                            </div>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlassPanel>
        </div>
      )}

      {/* SUBTAB 2: FOOD BRANDS & FSSAI INFORMATION */}
      {subTab === 'fssai' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <GlassPanel prism style={{ padding: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <h2 className="lg-section-title">Food Brands &amp; FSSAI</h2>
            <a href={foscosPortal} target="_blank" rel="noreferrer" className="lg-btn lg-btn-primary lg-btn-sm" style={{ textDecoration: 'none' }}>
              Official FoSCoS Search <ExternalLink size={14} />
            </a>
          </GlassPanel>

          <GlassPanel style={{ padding: 16, overflowX: 'auto' }}>
            <table className="lg-table-responsive" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 8px', fontSize: 13.5 }}>
              <thead>
                <tr style={{ textAlign: 'left', fontSize: 12, color: 'var(--text-muted)' }}>
                  <th style={{ padding: '6px 12px' }}>Brand &amp; Manufacturer</th>
                  <th style={{ padding: '6px 12px' }}>Parent Company</th>
                  <th style={{ padding: '6px 12px' }}>Type</th>
                  <th style={{ padding: '6px 12px' }}>FSSAI Licence</th>
                  <th style={{ padding: '6px 12px' }}>Status</th>
                  <th style={{ padding: '6px 12px', textAlign: 'right' }}>Verify</th>
                </tr>
              </thead>
              <tbody>
                {brandRecords.map((b) => {
                  const isFood = b.is_food === 1;
                  const editing = editingFssaiId === b.id;
                  return (
                    <tr key={b.id} style={{ background: 'var(--surface-row)' }}>
                      <td style={{ padding: '12px', borderRadius: '14px 0 0 14px' }}>
                        <div style={{ fontWeight: 700 }}>{b.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{b.manufacturer}</div>
                      </td>
                      <td style={{ padding: '12px', fontSize: 12.5 }}>{b.parent_company}</td>
                      <td style={{ padding: '12px' }}>
                        <GlassBadge tone={isFood ? 'cyan' : 'neutral'}>{isFood ? 'Packaged Food' : 'Non-Food'}</GlassBadge>
                      </td>
                      <td style={{ padding: '12px' }}>
                        {!isFood ? (
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Not Applicable</span>
                        ) : editing ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <input className="lg-input" placeholder="14-digit FSSAI Licence No." value={fssaiInput} onChange={(e) => setFssaiInput(e.target.value)} />
                            <input className="lg-input" placeholder="Licence Holder Name" value={fssaiHolderInput} onChange={(e) => setFssaiHolderInput(e.target.value)} />
                          </div>
                        ) : (
                          <div>
                            <div className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>{b.fssai_licence || 'Not yet verified'}</div>
                            {b.fssai_holder && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{b.fssai_holder}</div>}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <GlassBadge tone={b.fssai_status === 'Verified by Owner' ? 'emerald' : isFood ? 'amber' : 'neutral'}>
                          {b.fssai_status}
                        </GlassBadge>
                      </td>
                      <td style={{ padding: '12px', borderRadius: '0 14px 14px 0', textAlign: 'right' }}>
                        {isFood && (
                          editing ? (
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <GlassButton size="sm" variant="primary" onClick={() => void handleSaveFssai(b.id)}>Save</GlassButton>
                              <GlassButton size="sm" variant="glass" onClick={() => setEditingFssaiId(null)}>Cancel</GlassButton>
                            </div>
                          ) : (
                            <GlassButton
                              size="sm"
                              variant="glass"
                              onClick={() => {
                                setEditingFssaiId(b.id);
                                setFssaiInput(b.fssai_licence || '');
                                setFssaiHolderInput(b.fssai_holder || b.manufacturer);
                              }}
                            >
                              <ShieldCheck size={13} /> Verify Licence
                            </GlassButton>
                          )
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </GlassPanel>
        </div>
      )}

      {/* SUBTAB 3: EXCEL / CSV IMPORT WITH COLUMN MAPPING */}
      {subTab === 'import' && (
        <GlassPanel style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2 className="lg-section-title">Import Products</h2>

          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <label className="lg-btn lg-btn-secondary lg-btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> Choose CSV File
              <input
                type="file"
                accept=".csv,text/csv"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setImportFilename(file.name);
                  const txt = await file.text();
                  setCsvText(txt);
                  setImportPreview(null);
                  const firstLine = txt.split(/\r?\n/)[0] || '';
                  setCsvHeaders(firstLine.split(',').map((h) => h.trim().replace(/^"|"$/g, '')).filter(Boolean));
                }}
              />
            </label>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Selected: {importFilename}</span>
          </div>

          <textarea
            className="lg-textarea mono"
            rows={5}
            style={{ fontSize: 12 }}
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              const firstLine = e.target.value.split(/\r?\n/)[0] || '';
              setCsvHeaders(firstLine.split(',').map((h) => h.trim().replace(/^"|"$/g, '')).filter(Boolean));
            }}
          />

          {/* Interactive Column Mapping */}
          {csvHeaders.length > 0 && (
            <div className="lg-subpanel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>Column Mapping (Optional Override)</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                {[
                  { key: 'name', label: 'Product Name' },
                  { key: 'brand', label: 'Brand' },
                  { key: 'category', label: 'Category' },
                  { key: 'quantity', label: 'Quantity' },
                  { key: 'unit', label: 'Unit' },
                  { key: 'sellingPrice', label: 'Selling Price' },
                ].map((f) => (
                  <div key={f.key}>
                    <label style={{ fontSize: 11.5, color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>{f.label}</label>
                    <select
                      className="lg-select"
                      style={{ padding: '6px 10px', fontSize: 12.5 }}
                      value={columnMap[f.key] || ''}
                      onChange={(e) => setColumnMap((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    >
                      <option value="">Auto-detect</option>
                      {csvHeaders.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <GlassButton variant="primary" onClick={() => void handlePreviewCsv()}>
              Preview &amp; Validate Rows
            </GlassButton>
            {importPreview && (
              <GlassButton variant="secondary" onClick={() => void handleCommitCsv()}>
                Confirm Import ({importPreview.summary.inserts} New · {importPreview.summary.updates} Updates · {importPreview.summary.errors} Errors)
              </GlassButton>
            )}
          </div>

          {importPreview && (
            <div className="lg-subpanel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <GlassBadge tone="blue">Total: {importPreview.summary.total}</GlassBadge>
                <GlassBadge tone="emerald">New: {importPreview.summary.inserts}</GlassBadge>
                <GlassBadge tone="violet">Existing Updates: {importPreview.summary.updates}</GlassBadge>
                <GlassBadge tone={importPreview.summary.errors > 0 ? 'rose' : 'neutral'}>Errors: {importPreview.summary.errors}</GlassBadge>
              </div>
              {importPreview.preview.map((r) => (
                <div key={r.rowNumber} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, padding: '6px 0', borderBottom: '1px solid var(--glass-border-outer)' }}>
                  <span>
                    Row {r.rowNumber}: <strong>{r.brand} {r.name}</strong> ({r.packSize}) · Qty {r.quantity} {r.unit}
                  </span>
                  <GlassBadge tone={r.action === 'error' ? 'rose' : r.action === 'update' ? 'violet' : 'emerald'}>
                    {r.error || r.action}
                  </GlassBadge>
                </div>
              ))}
            </div>
          )}
        </GlassPanel>
      )}

      {/* SUBTAB 2: BATCH-WISE EXPIRY & CATEGORY LEAD-TIME ALERTS */}
      {subTab === 'expiry' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 10 }}>
            {[
              { id: 'alert_now', label: 'Category Alert Now', val: batchSummary?.alertingNowCount ?? 0, tone: 'var(--danger-rose)' },
              { id: 'expired', label: t('expiredStock'), val: batchSummary?.expiredCount ?? 0, tone: 'var(--danger-rose)' },
              { id: 'expiring_1', label: '1d', val: batchSummary?.within1Day ?? 0, tone: 'var(--danger-rose)' },
              { id: 'expiring_3', label: '3d', val: batchSummary?.within3Days ?? 0, tone: 'var(--warning-amber)' },
              { id: 'expiring_7', label: '7d', val: batchSummary?.within7Days ?? 0, tone: 'var(--warning-amber)' },
              { id: 'expiring_15', label: '15d', val: batchSummary?.within15Days ?? 0, tone: 'var(--primary-blue)' },
              { id: 'expiring_30', label: '30d', val: batchSummary?.within30Days ?? 0, tone: 'var(--metric-emerald)' },
            ].map((c) => (
              <GlassPanel
                key={c.id}
                role="button"
                tabIndex={0}
                className="lg-card-clickable"
                onClick={() => setBatchFilter((prev) => (prev === c.id ? 'all' : c.id))}
                style={{ padding: 14, borderColor: batchFilter === c.id ? 'var(--primary-blue)' : undefined }}
              >
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{c.label}</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: c.tone }}>{c.val}</div>
              </GlassPanel>
            ))}
          </div>

          {/* Category-Based Early Alert Rules (Milk: 2d, Soaps: 10d, etc.) */}
          {batchSummary?.rules && batchSummary.rules.length > 0 && (
            <GlassPanel style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Clock size={16} color="var(--primary-blue)" />
                <strong style={{ fontSize: 13.5 }}>Early Alert Window by Category (days before expiry)</strong>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {batchSummary.rules.map((r) => (
                  <div
                    key={r.category_key}
                    className="lg-subpanel"
                    style={{ padding: '6px 10px', display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}
                  >
                    <span>{r.label}:</span>
                    {editingRuleKey === r.category_key ? (
                      <>
                        <input
                          type="number"
                          min={1}
                          max={90}
                          className="lg-input"
                          style={{ width: 62, minHeight: 30, padding: '3px 8px', fontSize: 12.5 }}
                          value={ruleDaysDraft}
                          onChange={(e) => setRuleDaysDraft(e.target.value)}
                        />
                        <GlassButton
                          size="sm"
                          variant="primary"
                          onClick={async () => {
                            await api.updateExpiryRule({
                              category_key: r.category_key,
                              alert_days_before: Math.max(1, Number(ruleDaysDraft || 1)),
                            });
                            setEditingRuleKey(null);
                            const fresh = await api.batches(batchFilter);
                            setBatches(fresh.batches);
                            setBatchSummary(fresh.summary);
                            onDataChanged();
                          }}
                        >
                          Save
                        </GlassButton>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRuleKey(r.category_key);
                          setRuleDaysDraft(String(r.alert_days_before));
                        }}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--primary-blue)',
                          fontWeight: 700,
                          cursor: 'pointer',
                          fontSize: 12.5,
                        }}
                      >
                        {r.alert_days_before}d prior ✎
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </GlassPanel>
          )}

          <GlassPanel style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <h2 className="lg-section-title">{t('expiryManagement')}</h2>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <GlassBadge tone="amber">{formatINR(batchSummary?.totalValueAtRisk ?? 0)}</GlassBadge>
                {batchFilter !== 'all' && (
                  <GlassButton size="sm" variant="glass" onClick={() => setBatchFilter('all')}>{t('all')}</GlassButton>
                )}
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newBatchInvId || !newBatchNum.trim() || !newBatchExp) return;
                await api.addBatch({
                  inventory_id: newBatchInvId,
                  batch_number: newBatchNum.trim(),
                  quantity: Number(newBatchQty || 1),
                  expiry_date: newBatchExp,
                  expiry_time: newBatchExpTime || '18:00',
                });
                setNewBatchNum('');
                const fresh = await api.batches(batchFilter);
                setBatches(fresh.batches);
                setBatchSummary(fresh.summary);
                onDataChanged();
              }}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, alignItems: 'end' }}
            >
              <select className="lg-select" value={newBatchInvId} onChange={(e) => setNewBatchInvId(e.target.value)}>
                {items.slice(0, 80).map((it) => <option key={it.id} value={it.id}>{it.brand} {it.name}</option>)}
              </select>
              <input className="lg-input" required placeholder="Batch No." value={newBatchNum} onChange={(e) => setNewBatchNum(e.target.value)} />
              <input type="number" min={1} className="lg-input" required value={newBatchQty} onChange={(e) => setNewBatchQty(e.target.value)} />
              <input type="date" aria-label={t('expiryDate')} className="lg-input" required value={newBatchExp} onChange={(e) => setNewBatchExp(e.target.value)} />
              <input type="time" aria-label="Expiry time" className="lg-input" value={newBatchExpTime} onChange={(e) => setNewBatchExpTime(e.target.value)} />
              <GlassButton type="submit" size="sm" variant="primary"><Plus size={14} /> {t('addStock')}</GlassButton>
            </form>

            <div style={{ overflowX: 'auto' }}>
              <table className="lg-table lg-table-responsive">
                <thead>
                  <tr>
                    <th>{t('productName')}</th>
                    <th>Batch</th>
                    <th>Expires At</th>
                    <th>{t('quantity')}</th>
                    <th>Alert Window</th>
                    <th style={{ textAlign: 'right' }}>{t('actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <strong>{b.brand} {b.item_name}</strong>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{b.category_rule_label || tc(b.category)}</div>
                      </td>
                      <td className="mono">{b.batch_number}</td>
                      <td>
                        <div className="mono" style={{ fontWeight: 600 }}>
                          {b.expiry_date} · {b.expiry_time || '18:00'}
                        </div>
                        {b.hours_left != null && (
                          <div style={{ fontSize: 11.5, color: b.is_expired ? 'var(--danger-rose)' : b.is_within_alert_window ? 'var(--warning-amber)' : 'var(--text-muted)' }}>
                            {b.hours_left <= 0
                              ? `Expired ${Math.abs(b.days_left ?? 0)}d ago`
                              : b.hours_left < 48
                                ? `In ${b.hours_left}h`
                                : `In ${b.days_left}d`}
                          </div>
                        )}
                      </td>
                      <td>{b.remaining_qty} / {b.quantity} {b.unit}</td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                          <GlassBadge tone={b.is_expired || b.status === 'expired' ? 'rose' : b.is_within_alert_window ? 'amber' : b.status === 'clearance' ? 'amber' : 'emerald'}>
                            {b.is_expired ? 'Expired' : b.is_within_alert_window ? 'Alert Active' : b.status}
                          </GlassBadge>
                          {b.alert_days_before != null && (
                            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              Rule: {b.alert_days_before}d prior
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          <GlassButton size="sm" variant="glass" onClick={() => void api.batchAction(b.id, 'clearance').then(() => onDataChanged())}>
                            Clearance
                          </GlassButton>
                          <GlassButton size="sm" variant="danger" onClick={() => void api.batchAction(b.id, 'expired').then(() => onDataChanged())}>
                            {t('expiredGoods')}
                          </GlassButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassPanel>
        </div>
      )}

      {/* SUBTAB 5: STOCK MOVEMENT LEDGER */}
      {subTab === 'movements' && (
        <GlassPanel style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <h2 className="lg-section-title">{t('stockMovements')}</h2>
            <GlassBadge tone="blue">{movementsRows.length}</GlassBadge>
          </div>
          {movementsLoading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <SkeletonBlock height={36} />
              <SkeletonBlock height={36} />
            </div>
          ) : movementsRows.length === 0 ? (
            <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>{t('noRecords')}</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="lg-table lg-table-responsive">
                <thead>
                  <tr>
                    <th>{t('productName')}</th>
                    <th>{t('quantity')}</th>
                    <th>{t('status')}</th>
                    <th>{t('notes')}</th>
                    <th>{t('date')}</th>
                  </tr>
                </thead>
                <tbody>
                  {movementsRows.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <strong>{m.brand} {m.item_name}</strong>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{m.actor_name || m.actor_role}</div>
                      </td>
                      <td>
                        <GlassBadge tone={m.delta >= 0 ? 'emerald' : 'rose'}>
                          {m.delta >= 0 ? `+${m.delta}` : m.delta}
                        </GlassBadge>
                        <span style={{ marginLeft: 8, fontSize: 12.5, color: 'var(--text-muted)' }}>
                          ({m.previous_qty} → {m.updated_qty})
                        </span>
                      </td>
                      <td><GlassBadge tone="neutral">{m.action_type}</GlassBadge></td>
                      <td style={{ fontSize: 12.5 }}>{m.notes || m.related_id || '—'}</td>
                      <td style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {new Date(m.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </GlassPanel>
      )}

      <BarcodeCameraModal
        open={topScannerOpen}
        title="Scan Product Barcode (Camera)"
        onClose={() => setTopScannerOpen(false)}
        onBarcodeDetected={async (code, snap, suggestion) => {
          setTopScannerOpen(false);
          const resolvedCode = (code || suggestion?.barcode || '').trim();
          if (resolvedCode) {
            try {
              const res = await api.inventory({ barcode: resolvedCode });
              if (res.items.length > 0) {
                const match = res.items[0];
                setSearch(match.barcode || match.name);
                setFeedback(`Scanned ${resolvedCode}: Found ${match.brand} ${match.name} (Stock: ${match.quantity} ${match.unit}). Click Edit to update stock or Expiry tab to log batch.`);
                return;
              }
            } catch {
              // continue to add flow
            }
            setNewBarcode(resolvedCode);
            setBarcodeMessage(`Scanned barcode ${resolvedCode} — enter product details and expiry below to save.`);
          }
          if (suggestion) {
            if (suggestion.name) setNewName(suggestion.name);
            if (suggestion.brand) setNewBrand(suggestion.brand);
            if (suggestion.category) setNewCategory(suggestion.category);
            if (suggestion.pack_size) setNewPackSize(suggestion.pack_size);
            if (suggestion.unit) setNewUnit(suggestion.unit);
          }
          if (snap) {
            setNewImageUrl(snap);
            if (!suggestion) {
              try {
                const analysis = await api.analyzeProductImage(snap, 'image/jpeg');
                if (analysis.suggestion) {
                  if (analysis.suggestion.barcode && !resolvedCode) setNewBarcode(analysis.suggestion.barcode);
                  if (analysis.suggestion.name) setNewName(analysis.suggestion.name);
                  if (analysis.suggestion.brand) setNewBrand(analysis.suggestion.brand);
                  if (analysis.suggestion.category) setNewCategory(analysis.suggestion.category);
                  if (analysis.suggestion.pack_size) setNewPackSize(analysis.suggestion.pack_size);
                  if (analysis.suggestion.unit) setNewUnit(analysis.suggestion.unit);
                }
                setCameraNotice(analysis.message);
              } catch {
                // ignore optional analysis error
              }
            }
          }
          setSubTab('catalogue');
          setAddMethod('manual');
          setShowAdd(true);
        }}
      />
    </div>
  );
};
