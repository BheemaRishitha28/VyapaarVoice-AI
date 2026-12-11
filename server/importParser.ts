import { db, logActivity } from './db.js';

export interface ParsedImportRow {
  rowNumber: number;
  name: string;
  brand: string;
  manufacturer: string;
  category: string;
  subcategory: string;
  variant: string;
  packSize: string;
  unit: string;
  quantity: number;
  minStock: number;
  purchasePrice: number | null;
  sellingPrice: number | null;
  sku: string;
  barcode: string | null;
  supplierName: string;
  isFood: boolean;
  fssaiLicence: string | null;
  action: 'insert' | 'update' | 'error';
  existingId?: string;
  error?: string;
}

export function parseCsvText(csvText: string): { headers: string[]; rows: string[][] } {
  const lines: string[][] = [];
  let curRow: string[] = [];
  let curField = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        curField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        curField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        curRow.push(curField.trim());
        curField = '';
      } else if (ch === '\r' && next === '\n') {
        curRow.push(curField.trim());
        if (curRow.some((c) => c !== '')) lines.push(curRow);
        curRow = [];
        curField = '';
        i++;
      } else if (ch === '\n') {
        curRow.push(curField.trim());
        if (curRow.some((c) => c !== '')) lines.push(curRow);
        curRow = [];
        curField = '';
      } else {
        curField += ch;
      }
    }
  }
  if (curField.length > 0 || curRow.length > 0) {
    curRow.push(curField.trim());
    if (curRow.some((c) => c !== '')) lines.push(curRow);
  }

  if (lines.length === 0) return { headers: [], rows: [] };
  return { headers: lines[0], rows: lines.slice(1) };
}

export function previewCsvImport(
  csvText: string,
  columnMap?: Record<string, string>
): { headers: string[]; preview: ParsedImportRow[]; summary: { total: number; inserts: number; updates: number; errors: number } } {
  const { headers, rows } = parseCsvText(csvText);
  const idxMap = new Map<string, number>();

  headers.forEach((h, i) => {
    const key = h.toLowerCase().replace(/[^a-z0-9]/g, '');
    idxMap.set(key, i);
  });

  const getVal = (row: string[], targetField: string, aliases: string[]): string => {
    if (columnMap && columnMap[targetField]) {
      const idx = headers.indexOf(columnMap[targetField]);
      if (idx >= 0) return row[idx] || '';
    }
    for (const a of aliases) {
      const idx = idxMap.get(a);
      if (idx !== undefined) return row[idx] || '';
    }
    return '';
  };

  const existingItems = db
    .prepare('SELECT id, sku, brand, name, variant, pack_size FROM inventory WHERE deleted_at IS NULL')
    .all() as Array<Record<string, string>>;

  const preview: ParsedImportRow[] = rows.map((row, idx) => {
    const name = getVal(row, 'name', ['name', 'productname', 'product', 'item', 'itemname']);
    const brand = getVal(row, 'brand', ['brand', 'brandname']) || 'Generic';
    const manufacturer = getVal(row, 'manufacturer', ['manufacturer', 'company', 'maker']);
    const category = getVal(row, 'category', ['category', 'dept']) || 'Grains & Staples';
    const subcategory = getVal(row, 'subcategory', ['subcategory', 'type']);
    const variant = getVal(row, 'variant', ['variant', 'flavour', 'flavor']);
    const packSize = getVal(row, 'packSize', ['packsize', 'size', 'weight', 'pack']) || '1 unit';
    const unit = getVal(row, 'unit', ['unit', 'uom']) || 'pcs';
    const qtyRaw = getVal(row, 'quantity', ['quantity', 'qty', 'stock', 'currentstock']);
    const minRaw = getVal(row, 'minStock', ['minstock', 'minimumstock', 'min']);
    const pPriceRaw = getVal(row, 'purchasePrice', ['purchaseprice', 'cost', 'rate', 'mrp']);
    const sPriceRaw = getVal(row, 'sellingPrice', ['sellingprice', 'sellprice', 'price']);
    const sku = getVal(row, 'sku', ['sku', 'productid', 'code']);
    const barcode = getVal(row, 'barcode', ['barcode', 'gtin', 'ean']) || null;
    const supplierName = getVal(row, 'supplierName', ['supplier', 'suppliername', 'distributor']);
    const fssaiLicence = getVal(row, 'fssaiLicence', ['fssai', 'fssailicence', 'licenceno']) || null;
    const isFoodRaw = getVal(row, 'isFood', ['isfood', 'food']);
    const isFood = isFoodRaw ? !['false', '0', 'no'].includes(isFoodRaw.toLowerCase()) : !/personal care|home care|household|cleaning/i.test(category);

    const quantity = Number(qtyRaw || '0');
    const minStock = Number(minRaw || '5');
    const purchasePrice = pPriceRaw ? Number(pPriceRaw) : null;
    const sellingPrice = sPriceRaw ? Number(sPriceRaw) : null;

    if (!name) {
      return {
        rowNumber: idx + 2,
        name,
        brand,
        manufacturer,
        category,
        subcategory,
        variant,
        packSize,
        unit,
        quantity: 0,
        minStock: 5,
        purchasePrice,
        sellingPrice,
        sku,
        barcode,
        supplierName,
        isFood,
        fssaiLicence,
        action: 'error',
        error: 'Missing required product name',
      };
    }

    if (Number.isNaN(quantity) || quantity < 0) {
      return {
        rowNumber: idx + 2,
        name,
        brand,
        manufacturer,
        category,
        subcategory,
        variant,
        packSize,
        unit,
        quantity: 0,
        minStock: 5,
        purchasePrice,
        sellingPrice,
        sku,
        barcode,
        supplierName,
        isFood,
        fssaiLicence,
        action: 'error',
        error: `Invalid quantity "${qtyRaw}"`,
      };
    }

    // Duplicate detection by SKU OR normalized Brand + Name + Variant + Pack Size
    const dup = existingItems.find(
      (e) =>
        (sku && e.sku && e.sku.toLowerCase() === sku.toLowerCase()) ||
        (e.brand.toLowerCase() === brand.toLowerCase() &&
          e.name.toLowerCase() === name.toLowerCase() &&
          e.variant.toLowerCase() === variant.toLowerCase() &&
          e.pack_size.toLowerCase().replace(/\s+/g, '') === packSize.toLowerCase().replace(/\s+/g, ''))
    );

    return {
      rowNumber: idx + 2,
      name,
      brand,
      manufacturer,
      category,
      subcategory,
      variant,
      packSize,
      unit,
      quantity,
      minStock: Number.isNaN(minStock) ? 5 : minStock,
      purchasePrice: purchasePrice !== null && !Number.isNaN(purchasePrice) ? purchasePrice : null,
      sellingPrice: sellingPrice !== null && !Number.isNaN(sellingPrice) ? sellingPrice : null,
      sku: sku || `IMP-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      barcode,
      supplierName,
      isFood,
      fssaiLicence,
      action: dup ? 'update' : 'insert',
      existingId: dup?.id,
    };
  });

  const inserts = preview.filter((r) => r.action === 'insert').length;
  const updates = preview.filter((r) => r.action === 'update').length;
  const errors = preview.filter((r) => r.action === 'error').length;

  return { headers, preview, summary: { total: preview.length, inserts, updates, errors } };
}

export function commitCsvImport(filename: string, rows: ParsedImportRow[]): { imported: number; updated: number; skipped: number } {
  const now = new Date().toISOString();
  let imported = 0;
  let updated = 0;
  let skipped = 0;

  db.exec('BEGIN');
  try {
    for (const r of rows) {
      if (r.action === 'error') {
        skipped++;
        continue;
      }

      let supplierId: string | null = null;
      if (r.supplierName) {
        const sup = db
          .prepare('SELECT id FROM suppliers WHERE deleted_at IS NULL AND LOWER(name) LIKE LOWER(?) LIMIT 1')
          .get(`%${r.supplierName}%`) as { id: string } | undefined;
        supplierId = sup?.id || null;
      }

      if (r.action === 'update' && r.existingId) {
        db.prepare(
          `UPDATE inventory
           SET quantity = ?, min_stock = ?, purchase_price = COALESCE(?, purchase_price),
               selling_price = COALESCE(?, selling_price), fssai_licence = COALESCE(?, fssai_licence),
               catalogue_source = 'csv_import', updated_at = ?
           WHERE id = ?`
        ).run(r.quantity, r.minStock, r.purchasePrice, r.sellingPrice, r.fssaiLicence, now, r.existingId);
        updated++;
      } else {
        const id = `INV-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
        db.prepare(
          `INSERT INTO inventory (
            id, sku, barcode, name, brand, manufacturer, category, subcategory, variant, pack_size, unit,
            local_names, description, quantity, min_stock, max_stock, suggested_reorder_qty,
            purchase_price, selling_price, supplier_id, is_food, fssai_licence, fssai_status,
            catalogue_source, verification_status, is_demo, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'csv_import', ?, 0, ?)`
        ).run(
          id,
          r.sku,
          r.barcode,
          r.name,
          r.brand,
          r.manufacturer,
          r.category,
          r.subcategory,
          r.variant,
          r.packSize,
          r.unit,
          `${r.brand} ${r.name} (${r.packSize})`,
          r.quantity,
          r.minStock,
          Math.max(40, r.minStock * 5),
          Math.max(10, r.minStock * 2),
          r.purchasePrice,
          r.sellingPrice,
          supplierId,
          r.isFood ? 1 : 0,
          r.fssaiLicence,
          r.fssaiLicence ? 'Owner Provided' : r.isFood ? 'Unverified' : 'Not Applicable',
          r.fssaiLicence ? 'owner_entered' : 'imported',
          now
        );
        imported++;
      }
    }

    const importId = `IMP-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    db.prepare(
      `INSERT INTO product_imports (id, filename, total_rows, imported_count, updated_count, skipped_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(importId, filename, rows.length, imported, updated, skipped, now);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  logActivity({
    eventType: 'inventory_added',
    title: `Catalogue Imported: ${filename}`,
    details: `Imported ${imported} new products, updated ${updated}, skipped ${skipped}.`,
    isDemo: 0,
  });

  return { imported, updated, skipped };
}
