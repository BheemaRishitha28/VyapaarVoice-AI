import { computeStockStatus, db } from './db.js';

export interface MatchQuery {
  skuOrId?: string;
  barcode?: string;
  brand?: string;
  itemName?: string;
  variant?: string;
  packSize?: string;
  unit?: string;
  supplierName?: string;
}

export interface MatchResult {
  matched: boolean;
  product?: Record<string, unknown>;
  supplierCatalogEntry?: Record<string, unknown>;
  availableSuppliers?: Array<Record<string, unknown>>;
  alternatives?: Array<Record<string, unknown>>;
  unavailableMessage?: string;
}

const LOCAL_SYNONYMS: Record<string, string> = {
  biyyam: 'rice',
  chawal: 'rice',
  బియ్యం: 'rice',
  pappu: 'dal',
  daal: 'dal',
  పప్పు: 'dal',
  nune: 'oil',
  tel: 'oil',
  నూనె: 'oil',
  chakkera: 'sugar',
  panchadara: 'sugar',
  cheeni: 'sugar',
  చక్కెర: 'sugar',
  uppu: 'salt',
  namak: 'salt',
  paalu: 'milk',
  doodh: 'milk',
  venna: 'butter',
  makhan: 'butter',
  neyyi: 'ghee',
  atta: 'atta',
  'godhuma pindi': 'atta',
};

function norm(v: unknown): string {
  return String(v || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normalizePackSize(v: string): string {
  return norm(v)
    .replace(/\blitres?\b|\bliters?\b/g, 'l')
    .replace(/\bgrams?\b|\bgm\b/g, 'g')
    .replace(/\bkgs?\b|\bkilos?\b|\bkilograms?\b/g, 'kg')
    .replace(/\s+/g, '');
}

export function extractPackSizeFromText(text: string): string | undefined {
  const m = text.match(/\b(\d+(?:\.\d+)?)\s*(kg|kgs|g|gm|l|ltr|litre|litres|liter|liters|ml|pcs|pc|m|pulls|dozen)\b/i);
  if (!m) return undefined;
  return `${m[1]} ${m[2].replace(/litres?|liters?|ltr/i, 'L').replace(/kgs?/i, 'kg').replace(/gm/i, 'g')}`;
}

export function matchProductDeterministically(q: MatchQuery): MatchResult {
  const allProducts = db
    .prepare(
      `SELECT i.*, s.name as supplier_name
       FROM inventory i
       LEFT JOIN suppliers s ON i.supplier_id = s.id
       WHERE i.deleted_at IS NULL`
    )
    .all() as Array<Record<string, unknown>>;

  // 1. Exact Product ID or SKU
  if (q.skuOrId) {
    const target = norm(q.skuOrId);
    const hit = allProducts.find((p) => norm(p.id) === target || norm(p.sku) === target);
    if (hit) return finalizeWithSupplier(hit, q.supplierName);
  }

  // 2. Exact verified barcode / GTIN
  if (q.barcode) {
    const target = norm(q.barcode);
    const hit = allProducts.find((p) => p.barcode && norm(p.barcode) === target);
    if (hit) return finalizeWithSupplier(hit, q.supplierName);
  }

  const rawBrand = norm(q.brand);
  const rawName = norm(q.itemName);
  const mappedName = LOCAL_SYNONYMS[rawName] || rawName;
  const rawVariant = norm(q.variant);
  const rawPack = q.packSize ? normalizePackSize(q.packSize) : '';

  // Also check if itemName itself contains brand or pack size (e.g. "Aashirvaad Select Atta")
  const knownBrands = Array.from(new Set(allProducts.map((p) => String(p.brand))));
  let inferredBrand = rawBrand;
  let remainingName = mappedName;

  if (!inferredBrand && remainingName) {
    for (const b of knownBrands) {
      const bNorm = b.toLowerCase();
      if (remainingName.includes(bNorm)) {
        inferredBrand = bNorm;
        remainingName = remainingName.replace(bNorm, '').trim();
        break;
      }
    }
  }

  // 3. Brand constraint (strict: never substitute another brand; also match sub-brand product lines like "Parle-G" or "Surf Excel" in name)
  let pool = allProducts;
  if (inferredBrand) {
    let brandMatches = pool.filter((p) => norm(p.brand) === inferredBrand || norm(p.brand).includes(inferredBrand));
    if (brandMatches.length === 0) {
      brandMatches = pool.filter(
        (p) => norm(p.name).includes(inferredBrand) || norm(p.local_names).includes(inferredBrand)
      );
    }
    if (brandMatches.length === 0) {
      const alt = pool.filter((p) => remainingName && `${norm(p.name)} ${norm(p.subcategory)}`.includes(remainingName)).slice(0, 4);
      return {
        matched: false,
        unavailableMessage: `Brand "${q.brand || inferredBrand}" is not available in your catalogue.`,
        alternatives: alt,
      };
    }
    pool = brandMatches;
  }

  // 4. Product name / subcategory / local names
  if (remainingName) {
    const tokens = remainingName.split(' ').filter((t) => t.length >= 2);
    const exactNamePool = pool.filter((p) => norm(p.name) === remainingName || norm(p.subcategory) === remainingName);
    if (exactNamePool.length > 0) {
      pool = exactNamePool;
    } else {
      const scored = pool
        .map((p) => {
          const hay = `${norm(p.name)} ${norm(p.variant)} ${norm(p.category)} ${norm(p.subcategory)} ${norm(p.local_names)} ${norm(p.description)}`;
          const hits = tokens.filter((t) => hay.includes(t)).length;
          return { p, hits };
        })
        .filter((x) => x.hits === tokens.length || (tokens.length > 1 && x.hits >= tokens.length - 1))
        .sort((a, b) => b.hits - a.hits);

      if (scored.length === 0) {
        const alt = allProducts
          .filter((p) => tokens.some((t) => `${norm(p.name)} ${norm(p.subcategory)} ${norm(p.local_names)}`.includes(t)))
          .slice(0, 4);
        return {
          matched: false,
          unavailableMessage: `Requested product "${[q.brand, q.itemName, q.variant, q.packSize].filter(Boolean).join(' ')}" was not found.`,
          alternatives: alt,
        };
      }
      const topScore = scored[0].hits;
      pool = scored.filter((x) => x.hits === topScore).map((x) => x.p);
    }
  }

  // 5. Variant constraint (strict when specified)
  if (rawVariant) {
    const varPool = pool.filter((p) => norm(p.variant).includes(rawVariant) || norm(p.name).includes(rawVariant));
    if (varPool.length === 0) {
      return {
        matched: false,
        unavailableMessage: `Variant "${q.variant}" is unavailable for ${q.brand || pool[0]?.brand} ${q.itemName || pool[0]?.name}.`,
        alternatives: pool.slice(0, 4),
      };
    }
    pool = varPool;
  }

  // 6. Pack size constraint (strict when specified)
  if (rawPack) {
    const packPool = pool.filter((p) => normalizePackSize(String(p.pack_size || '')) === rawPack);
    if (packPool.length === 0) {
      return {
        matched: false,
        unavailableMessage: `Pack size "${q.packSize}" is unavailable for ${pool[0]?.brand} ${pool[0]?.name} (${pool[0]?.variant}).`,
        alternatives: pool.slice(0, 4),
      };
    }
    pool = packPool;
  }

  // 7. Unit preference
  if (q.unit && pool.length > 1) {
    const uNorm = norm(q.unit);
    const unitPool = pool.filter((p) => norm(p.unit) === uNorm);
    if (unitPool.length > 0) pool = unitPool;
  }

  // Sort deterministically (prefer lowest stock or exact match)
  const chosen = pool[0];
  return finalizeWithSupplier(chosen, q.supplierName);
}

function finalizeWithSupplier(product: Record<string, unknown>, supplierName?: string): MatchResult {
  const availableSuppliers = db
    .prepare(
      `SELECT sc.*, s.name as supplier_name, s.phone, s.channel, s.delivery_info
       FROM supplier_catalog sc
       JOIN suppliers s ON sc.supplier_id = s.id
       WHERE sc.inventory_id = ? AND s.deleted_at IS NULL`
    )
    .all(String(product.id)) as Array<Record<string, unknown>>;

  if (supplierName && supplierName.trim()) {
    const sNorm = norm(supplierName);
    const sup = db
      .prepare('SELECT * FROM suppliers WHERE deleted_at IS NULL AND LOWER(name) LIKE LOWER(?) LIMIT 1')
      .get(`%${sNorm}%`) as Record<string, unknown> | undefined;

    if (!sup) {
      return {
        matched: false,
        product,
        availableSuppliers,
        unavailableMessage: `Supplier "${supplierName}" was not found.`,
      };
    }

    const catHit = availableSuppliers.find((sc) => String(sc.supplier_id) === String(sup.id) && Number(sc.in_stock) === 1);
    if (!catHit) {
      return {
        matched: false,
        product,
        availableSuppliers,
        unavailableMessage: `Your requested ${product.brand} ${product.name} (${product.pack_size}) is unavailable from ${sup.name}.`,
        alternatives: availableSuppliers,
      };
    }
    return {
      matched: true,
      product,
      supplierCatalogEntry: catHit,
      availableSuppliers,
    };
  }

  return {
    matched: true,
    product,
    supplierCatalogEntry: availableSuppliers[0],
    availableSuppliers,
  };
}

function editDistanceLimited(a: string, b: string, maxDist = 2): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    let rowMin = dp[0];
    for (let j = 1; j <= b.length; j++) {
      const cur = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = cur;
      if (dp[j] < rowMin) rowMin = dp[j];
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[b.length];
}

export interface UnifiedSearchParams {
  query?: string;
  brand?: string;
  category?: string;
  supplier?: string;
  packSize?: string;
  availability?: 'all' | 'low' | 'out' | 'available' | 'expiring';
  barcode?: string;
  limit?: number;
  offset?: number;
}

export interface UnifiedSearchResult {
  items: Array<Record<string, unknown>>;
  total: number;
  fuzzyUsed: boolean;
  suggestions: string[];
  facets: {
    brands: string[];
    categories: string[];
    suppliers: string[];
    packSizes: string[];
  };
}

/**
 * Shared product catalogue search used by BOTH the Global Product Search Bar and AI voice/agent tools.
 */
export function searchProductsUnified(params: UnifiedSearchParams): UnifiedSearchResult {
  const allRows = db
    .prepare(
      `SELECT i.*, s.name as supplier_name, s.phone as supplier_phone, s.channel as supplier_channel
       FROM inventory i
       LEFT JOIN suppliers s ON i.supplier_id = s.id
       WHERE i.deleted_at IS NULL
       ORDER BY i.brand ASC, i.name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const pendingByInv = new Map<string, number>();
  const pendingRows = db
    .prepare(`SELECT inventory_id, SUM(quantity) as qty FROM purchase_requests WHERE status IN ('Draft', 'Awaiting Confirmation', 'Confirmed') AND inventory_id IS NOT NULL GROUP BY inventory_id`)
    .all() as Array<{ inventory_id: string; qty: number }>;
  for (const pr of pendingRows) pendingByInv.set(pr.inventory_id, Number(pr.qty || 0));

  const nowMs = Date.now();
  const thirtyDaysMs = 30 * 24 * 3600 * 1000;

  const enrichedAll: Array<Record<string, unknown>> = allRows.map((r) => {
    const qty = Number(r.quantity);
    const min = Number(r.min_stock);
    const max = Number(r.max_stock || 100);
    const status = computeStockStatus(qty, min);
    const pendingQty = pendingByInv.get(String(r.id)) || 0;
    const targetLevel = Math.max(min * 2, Math.min(max, min + Number(r.suggested_reorder_qty || 10)));
    const recommendedReorderQty = status === 'Available' ? 0 : Math.max(1, Math.ceil(targetLevel - qty - pendingQty));

    let expiringSoon = false;
    let isExpired = false;
    if (r.expiry_date && String(r.expiry_date).trim()) {
      const expMs = Date.parse(String(r.expiry_date));
      if (!Number.isNaN(expMs)) {
        if (expMs < nowMs) isExpired = true;
        else if (expMs - nowMs <= thirtyDaysMs) expiringSoon = true;
      }
    }

    return {
      ...r,
      status,
      pending_order_qty: pendingQty,
      has_pending_order: pendingQty > 0,
      recommended_reorder_qty: recommendedReorderQty,
      expiring_soon: expiringSoon,
      is_expired: isExpired,
    };
  });

  const facets = {
    brands: Array.from(new Set(enrichedAll.map((r) => String(r.brand)))).sort(),
    categories: Array.from(new Set(enrichedAll.map((r) => String(r.category)))).sort(),
    suppliers: Array.from(new Set(enrichedAll.map((r) => String(r.supplier_name || '')).filter(Boolean))).sort(),
    packSizes: Array.from(new Set(enrichedAll.map((r) => String(r.pack_size || '')).filter(Boolean))).sort(),
  };

  // Strict verified barcode lookup (never approximate a barcode!)
  if (params.barcode && params.barcode.trim()) {
    const targetBarcode = norm(params.barcode);
    const exactBarcode = enrichedAll.filter((r) => r.barcode && norm(r.barcode) === targetBarcode);
    return {
      items: exactBarcode,
      total: exactBarcode.length,
      fuzzyUsed: false,
      suggestions: [],
      facets,
    };
  }

  let pool = enrichedAll;

  if (params.brand && params.brand !== 'all') {
    const bF = norm(params.brand);
    pool = pool.filter((r) => norm(r.brand) === bF || norm(r.brand).includes(bF));
  }
  if (params.category && params.category !== 'all') {
    const cF = norm(params.category);
    pool = pool.filter((r) => `${norm(r.category)} ${norm(r.subcategory)}`.includes(cF));
  }
  if (params.supplier && params.supplier !== 'all') {
    const sF = norm(params.supplier);
    pool = pool.filter((r) => norm(r.supplier_name).includes(sF));
  }
  if (params.packSize && params.packSize !== 'all') {
    const pF = normalizePackSize(params.packSize);
    pool = pool.filter((r) => normalizePackSize(String(r.pack_size || '')) === pF);
  }
  if (params.availability && params.availability !== 'all') {
    if (params.availability === 'low') pool = pool.filter((r) => r.status !== 'Available');
    else if (params.availability === 'out') pool = pool.filter((r) => r.status === 'Out of Stock');
    else if (params.availability === 'available') pool = pool.filter((r) => r.status === 'Available');
    else if (params.availability === 'expiring') pool = pool.filter((r) => r.expiring_soon || r.is_expired);
  }

  let fuzzyUsed = false;
  const suggestions: string[] = [];
  const rawQuery = norm(params.query || '');

  if (rawQuery && rawQuery !== 'all') {
    if (rawQuery === 'low' || rawQuery === 'low stock' || rawQuery === 'low-stock') {
      pool = pool.filter((r) => r.status !== 'Available');
    } else if (rawQuery === 'out of stock' || rawQuery === 'out-of-stock') {
      pool = pool.filter((r) => r.status === 'Out of Stock');
    } else {
      const tokens = rawQuery
        .split(/\s+/)
        .map((t) => LOCAL_SYNONYMS[t] || t)
        .filter((t) => t.length >= 1);

      const exactMatches = pool.filter((r) => {
        const hay = `${r.sku || ''} ${r.barcode || ''} ${r.brand} ${r.name} ${r.manufacturer || ''} ${r.category} ${r.subcategory || ''} ${r.variant || ''} ${r.pack_size || ''} ${r.unit || ''} ${r.description || ''} ${r.local_names || ''} ${r.supplier_name || ''}`.toLowerCase();
        return tokens.every((t) => hay.includes(t) || (t.length >= 2 && hay.replace(/\s+/g, '').includes(t.replace(/\s+/g, ''))));
      });

      if (exactMatches.length > 0) {
        pool = exactMatches;
      } else {
        const fuzzyScored = pool
          .map((r) => {
            const hayWords = `${r.brand} ${r.name} ${r.variant || ''} ${r.category} ${r.subcategory || ''} ${r.local_names || ''} ${r.supplier_name || ''}`
              .toLowerCase()
              .split(/[^a-z0-9]+/)
              .filter((w) => w.length >= 3);
            let score = 0;
            for (const t of tokens) {
              if (t.length < 3) continue;
              if (hayWords.some((w) => w.includes(t))) {
                score += 3;
              } else if (hayWords.some((w) => editDistanceLimited(t, w, t.length >= 6 ? 2 : 1) <= (t.length >= 6 ? 2 : 1))) {
                score += 2;
              }
            }
            return { r, score };
          })
          .filter((x) => x.score >= Math.max(2, tokens.filter((t) => t.length >= 3).length * 2))
          .sort((a, b) => b.score - a.score);

        if (fuzzyScored.length > 0) {
          fuzzyUsed = true;
          pool = fuzzyScored.map((x) => x.r);
          for (const item of pool.slice(0, 4)) {
            suggestions.push(`${item.brand} ${item.name}`.trim());
          }
        } else {
          pool = [];
          const vocab = Array.from(new Set(enrichedAll.flatMap((r) => [String(r.brand), String(r.name)])));
          for (const v of vocab) {
            const words = v.toLowerCase().split(/\s+/);
            if (tokens.some((t) => t.length >= 3 && words.some((w) => editDistanceLimited(t, w, 2) <= 2))) {
              if (!suggestions.includes(v)) suggestions.push(v);
              if (suggestions.length >= 5) break;
            }
          }
        }
      }
    }
  }

  const total = pool.length;
  const offset = Math.max(0, Number(params.offset || 0));
  const limit = Math.max(1, Math.min(250, Number(params.limit || 50)));
  const paged = pool.slice(offset, offset + limit);

  return {
    items: paged,
    total,
    fuzzyUsed,
    suggestions,
    facets,
  };
}
