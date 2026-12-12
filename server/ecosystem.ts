import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

interface EcosystemDeps {
  db: DatabaseSync;
  ensureColumn: (table: string, column: string, definition: string) => void;
  hashSeedPassword: (pw: string) => string;
  recordStockMovement: (input: {
    inventory_id?: string | null;
    brand?: string;
    item_name: string;
    previous_qty: number;
    updated_qty: number;
    action_type: 'opening' | 'purchase_received' | 'sale' | 'return' | 'damage' | 'expired' | 'manual_adjustment';
    actor_role?: string;
    actor_name?: string;
    related_id?: string;
    notes?: string;
  }) => void;
  emitRealtimeEvent: (type: string, data?: Record<string, unknown>) => void;
}

let depsRef: EcosystemDeps | null = null;

function requireDeps(): EcosystemDeps {
  if (!depsRef) throw new Error('Ecosystem module not initialized');
  return depsRef;
}

export function updateEcosystemDb(nextDb: DatabaseSync): void {
  if (depsRef) {
    depsRef.db = nextDb;
  }
}

export function initEcosystemSchema(deps: EcosystemDeps): void {
  depsRef = deps;
  const { db, ensureColumn, hashSeedPassword } = deps;

  // Safely upgrade users CHECK constraint if created with old ('shopkeeper', 'receiver') constraint
  const userTbl = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'`)
    .get() as { sql?: string } | undefined;

  ensureColumn('users', 'preferred_language', "TEXT DEFAULT 'te-IN'");
  ensureColumn('users', 'onboarding_step', 'INTEGER DEFAULT 1');

  if (userTbl?.sql && !userTbl.sql.includes("'supplier'")) {
    const existingUsers = db.prepare(`SELECT * FROM users`).all() as Array<Record<string, unknown>>;
    const existingSessions = db.prepare(`SELECT * FROM sessions`).all() as Array<Record<string, unknown>>;
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN;');
    try {
      db.exec(`
        CREATE TABLE users_v2 (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('shopkeeper', 'supplier', 'receiver')),
          display_name TEXT NOT NULL,
          org_name TEXT NOT NULL DEFAULT '',
          supplier_id TEXT,
          phone TEXT DEFAULT '',
          address TEXT DEFAULT '',
          items_supplied TEXT DEFAULT '',
          preferred_language TEXT DEFAULT 'te-IN',
          onboarding_step INTEGER DEFAULT 1,
          created_at TEXT NOT NULL
        );
      `);
      const insV2 = db.prepare(`
        INSERT INTO users_v2 (id, email, password_hash, role, display_name, org_name, supplier_id, phone, address, items_supplied, preferred_language, onboarding_step, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const u of existingUsers) {
        insV2.run(
          String(u.id),
          String(u.email),
          String(u.password_hash),
          String(u.role),
          String(u.display_name),
          String(u.org_name || ''),
          u.supplier_id ? String(u.supplier_id) : null,
          String(u.phone || ''),
          String(u.address || ''),
          String(u.items_supplied || ''),
          String(u.preferred_language || 'te-IN'),
          Number(u.onboarding_step || 1),
          String(u.created_at)
        );
      }
      db.exec('DROP TABLE users; ALTER TABLE users_v2 RENAME TO users;');
      const restoreSess = db.prepare(`
        INSERT OR IGNORE INTO sessions (token_hash, user_id, role, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?)
      `);
      for (const s of existingSessions) {
        restoreSess.run(String(s.token_hash), String(s.user_id), String(s.role), String(s.expires_at), String(s.created_at));
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Branch & Shop Profile Extensions
  ensureColumn('inventory', 'branch_id', "TEXT DEFAULT 'BR-MAIN'");
  ensureColumn('sales_log', 'branch_id', "TEXT DEFAULT 'BR-MAIN'");
  ensureColumn('purchase_requests', 'branch_id', "TEXT DEFAULT 'BR-MAIN'");
  ensureColumn('payments', 'branch_id', "TEXT DEFAULT 'BR-MAIN'");

  // Contractor / Supplier Full Profile Extensions
  ensureColumn('suppliers', 'owner_name', "TEXT DEFAULT ''");
  ensureColumn('suppliers', 'business_type', "TEXT DEFAULT 'Wholesaler'");
  ensureColumn('suppliers', 'description', "TEXT DEFAULT ''");
  ensureColumn('suppliers', 'gstin', "TEXT DEFAULT ''");
  ensureColumn('suppliers', 'fssai_licence', "TEXT DEFAULT ''");
  ensureColumn('suppliers', 'verification_status', "TEXT DEFAULT 'Not submitted'");
  ensureColumn('suppliers', 'operating_hours', "TEXT DEFAULT '7:00 AM - 8:00 PM'");
  ensureColumn('suppliers', 'delivery_coverage', "TEXT DEFAULT ''");
  ensureColumn('suppliers', 'return_policy', "TEXT DEFAULT 'Damaged/expired packs replaced within 48 hours'");
  ensureColumn('suppliers', 'payment_terms', "TEXT DEFAULT 'Cash / UPI on Delivery'");
  ensureColumn('suppliers', 'cancellation_policy', "TEXT DEFAULT 'Free cancellation before dispatch'");
  ensureColumn('suppliers', 'whatsapp_enabled', 'INTEGER DEFAULT 1');
  ensureColumn('suppliers', 'city', "TEXT DEFAULT ''");
  ensureColumn('suppliers', 'district', "TEXT DEFAULT ''");
  ensureColumn('suppliers', 'state', "TEXT DEFAULT 'Telangana'");
  ensureColumn('suppliers', 'pin_code', "TEXT DEFAULT ''");
  ensureColumn('suppliers', 'min_order_value', 'REAL DEFAULT 0');

  // Supplier Catalogue Marketplace Extensions
  ensureColumn('supplier_catalog', 'location_id', "TEXT DEFAULT ''");
  ensureColumn('supplier_catalog', 'mrp', 'REAL');
  ensureColumn('supplier_catalog', 'offer_text', "TEXT DEFAULT ''");
  ensureColumn('supplier_catalog', 'barcode', "TEXT DEFAULT ''");
  ensureColumn('supplier_catalog', 'sku', "TEXT DEFAULT ''");
  ensureColumn('supplier_catalog', 'category', "TEXT DEFAULT ''");
  ensureColumn('supplier_catalog', 'gst_pct', 'REAL DEFAULT 0');
  ensureColumn('supplier_catalog', 'delivery_charge', 'REAL DEFAULT 0');

  db.exec(`
    CREATE TABLE IF NOT EXISTS shop_branches (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      branch_name TEXT NOT NULL,
      shop_type TEXT NOT NULL DEFAULT 'Kirana & General Store',
      address_line TEXT DEFAULT '',
      city TEXT DEFAULT '',
      district TEXT DEFAULT '',
      state TEXT DEFAULT 'Telangana',
      pin_code TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      gstin TEXT DEFAULT '',
      fssai_licence TEXT DEFAULT '',
      business_hours TEXT DEFAULT '7:00 AM - 10:00 PM',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wholesale_locations (
      id TEXT PRIMARY KEY,
      supplier_id TEXT NOT NULL,
      location_name TEXT NOT NULL,
      location_type TEXT NOT NULL DEFAULT 'Godown',
      address_line TEXT NOT NULL,
      city TEXT NOT NULL,
      district TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT 'Andhra Pradesh',
      pin_code TEXT NOT NULL DEFAULT '',
      contact_person TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      operating_hours TEXT NOT NULL DEFAULT '7:00 AM - 8:00 PM',
      delivery_coverage TEXT NOT NULL DEFAULT 'Local & District',
      delivery_charge REAL NOT NULL DEFAULT 0,
      est_delivery_time TEXT NOT NULL DEFAULT 'Same day',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS location_stock (
      id TEXT PRIMARY KEY,
      location_id TEXT NOT NULL,
      supplier_id TEXT NOT NULL,
      catalog_id TEXT NOT NULL,
      available_qty REAL NOT NULL DEFAULT 0,
      reserved_qty REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(location_id, catalog_id),
      FOREIGN KEY (location_id) REFERENCES wholesale_locations(id) ON DELETE CASCADE,
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS location_transfers (
      id TEXT PRIMARY KEY,
      supplier_id TEXT NOT NULL,
      from_location_id TEXT NOT NULL,
      to_location_id TEXT NOT NULL,
      catalog_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS supplier_connections (
      id TEXT PRIMARY KEY,
      shopkeeper_user_id TEXT,
      shop_name TEXT NOT NULL,
      supplier_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      is_favourite INTEGER NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quotations (
      id TEXT PRIMARY KEY,
      shopkeeper_user_id TEXT,
      shop_name TEXT NOT NULL,
      supplier_id TEXT NOT NULL,
      location_id TEXT DEFAULT '',
      items_json TEXT NOT NULL,
      notes TEXT DEFAULT '',
      quoted_total REAL,
      status TEXT NOT NULL DEFAULT 'Requested',
      supplier_reply TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_batches (
      id TEXT PRIMARY KEY,
      inventory_id TEXT NOT NULL,
      branch_id TEXT NOT NULL DEFAULT 'BR-MAIN',
      batch_number TEXT NOT NULL,
      quantity REAL NOT NULL,
      remaining_qty REAL NOT NULL,
      purchase_date TEXT NOT NULL,
      expiry_date TEXT NOT NULL,
      purchase_price REAL,
      supplier_name TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (inventory_id) REFERENCES inventory(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_locations_sup ON wholesale_locations(supplier_id);
    CREATE INDEX IF NOT EXISTS idx_locstock_loc ON location_stock(location_id);
    CREATE INDEX IF NOT EXISTS idx_batches_inv ON product_batches(inventory_id);
    CREATE INDEX IF NOT EXISTS idx_batches_exp ON product_batches(expiry_date);

    CREATE TABLE IF NOT EXISTS category_expiry_rules (
      category_key TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      alert_days_before INTEGER NOT NULL DEFAULT 7,
      updated_at TEXT NOT NULL
    );
  `);

  try {
    db.exec(`ALTER TABLE product_batches ADD COLUMN expiry_time TEXT DEFAULT '18:00'`);
  } catch {
    // column already exists
  }

  const nowRule = new Date().toISOString();
  const defaultRules = [
    ['dairy', 'Dairy, Milk & Fresh', 2],
    ['bakery', 'Bakery & Bread', 2],
    ['beverages', 'Beverages & Juices', 7],
    ['snacks', 'Biscuits & Snacks', 7],
    ['personal_care', 'Soaps & Personal Care', 10],
    ['household', 'Household & Cleaning', 10],
    ['oils', 'Cooking Oils & Ghee', 14],
    ['grains', 'Grains, Rice & Pulses', 15],
    ['spices', 'Spices & Masalas', 15],
  ] as const;
  const insRule = db.prepare(
    `INSERT OR IGNORE INTO category_expiry_rules (category_key, label, alert_days_before, updated_at) VALUES (?, ?, ?, ?)`
  );
  for (const [k, lbl, days] of defaultRules) {
    insRule.run(k, lbl, days, nowRule);
  }

  const now = new Date().toISOString();

  // Default Shop Branch
  db.prepare(`
    INSERT OR IGNORE INTO shop_branches (
      id, user_id, branch_name, shop_type, address_line, city, district, state, pin_code, phone, business_hours, is_default, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(
    'BR-MAIN',
    'USR-SHOP-1',
    'Sri Lakshmi Kirana — Main Branch',
    'Kirana & General Store',
    'Plot 18, Ayyappa Society Main Road, Madhapur',
    'Hyderabad',
    'Rangareddy',
    'Telangana',
    '500081',
    '9848022334',
    '6:30 AM - 10:30 PM',
    now
  );

  // Seed Contractor / Supplier Demo Account (contractor@demo.com / Demo@123)
  const existingContractor = db.prepare(`SELECT id FROM users WHERE LOWER(email) = 'contractor@demo.com'`).get();
  if (!existingContractor) {
    const pwHash = hashSeedPassword('Demo@123');
    db.prepare(`
      INSERT OR IGNORE INTO users (id, email, password_hash, role, display_name, org_name, supplier_id, phone, address, items_supplied, preferred_language, created_at)
      VALUES (?, ?, ?, 'supplier', ?, ?, ?, ?, ?, ?, 'te-IN', ?)
    `).run(
      'USR-SUP-1',
      'contractor@demo.com',
      pwHash,
      'Rajesh Agarwal',
      'Sri Traders Wholesale & Contractors',
      'SUP-01',
      '9849011220',
      'Shop 14, Wholesale Grain Market, Vijayawada & Begum Bazar',
      'Rice, Dal, Sugar, Wheat Flour, Cooking Oils, Soaps & Shampoos',
      now
    );
  }

  // Enrich seeded suppliers with genuine business profile fields
  const supUpdates = [
    {
      id: 'SUP-01',
      owner: 'Rajesh Agarwal',
      type: 'Contractor & Wholesale Trader',
      desc: 'Multi-location kirana staple & FMCG wholesale distributor serving Vijayawada, Guntur, Tenali, and Hyderabad.',
      gstin: '37AABCS1429B1Z5',
      fssai: '10124001000412',
      ver: 'Verified',
      city: 'Vijayawada',
      dist: 'NTR District',
      state: 'Andhra Pradesh',
      pin: '520001',
      cov: 'Vijayawada, Guntur, Tenali, Hyderabad',
    },
    {
      id: 'SUP-07',
      owner: 'Venkateswara Rao',
      type: 'Wholesale Mill & Supplier',
      desc: 'Direct paddy mill & bulk grain contractor supplying Sona Masoori, BPT rice, and pulses.',
      gstin: '37AABCL2210K1Z2',
      fssai: '10124004000819',
      ver: 'Verified',
      city: 'Miryalaguda',
      dist: 'Nalgonda',
      state: 'Telangana',
      pin: '508207',
      cov: 'Nalgonda, Vijayawada, Hyderabad',
    },
    {
      id: 'SUP-08',
      owner: 'Srinivasulu Reddy',
      type: 'Distributor & Godown',
      desc: 'Fast-turnaround wholesale godown for edible oils, packaged snacks, soaps, and detergents.',
      gstin: '',
      fssai: '',
      ver: 'Pending',
      city: 'Hyderabad',
      dist: 'Medchal-Malkajgiri',
      state: 'Telangana',
      pin: '500072',
      cov: 'Greater Hyderabad Municipal Region',
    },
  ];
  const updSupStmt = db.prepare(`
    UPDATE suppliers SET
      owner_name = CASE WHEN owner_name = '' THEN ? ELSE owner_name END,
      business_type = CASE WHEN business_type = 'Wholesaler' THEN ? ELSE business_type END,
      description = CASE WHEN description = '' THEN ? ELSE description END,
      gstin = CASE WHEN gstin = '' THEN ? ELSE gstin END,
      fssai_licence = CASE WHEN fssai_licence = '' THEN ? ELSE fssai_licence END,
      verification_status = CASE WHEN verification_status = 'Not submitted' THEN ? ELSE verification_status END,
      city = CASE WHEN city = '' THEN ? ELSE city END,
      district = CASE WHEN district = '' THEN ? ELSE district END,
      state = CASE WHEN state = 'Telangana' THEN ? ELSE state END,
      pin_code = CASE WHEN pin_code = '' THEN ? ELSE pin_code END,
      delivery_coverage = CASE WHEN delivery_coverage = '' THEN ? ELSE delivery_coverage END
    WHERE id = ?
  `);
  for (const s of supUpdates) {
    updSupStmt.run(s.owner, s.type, s.desc, s.gstin, s.fssai, s.ver, s.city, s.dist, s.state, s.pin, s.cov, s.id);
  }

  // Seed Multi-Location Wholesale Shops & Godowns (Section 7 example)
  const locCount = (db.prepare(`SELECT COUNT(*) as c FROM wholesale_locations`).get() as { c: number }).c;
  if (locCount === 0) {
    const insLoc = db.prepare(`
      INSERT OR IGNORE INTO wholesale_locations (
        id, supplier_id, location_name, location_type, address_line, city, district, state, pin_code,
        contact_person, phone, operating_hours, delivery_coverage, delivery_charge, est_delivery_time, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insLoc.run(
      'LOC-SUP01-VJA', 'SUP-01', 'Main Wholesale Shop — Vijayawada', 'Wholesale Shop',
      'D.No 11-4-22, One Town Wholesale Grain Market', 'Vijayawada', 'NTR District', 'Andhra Pradesh', '520001',
      'Rajesh Agarwal', '9849011220', '6:30 AM - 9:00 PM', 'Vijayawada & Mangalagiri (15 km)', 40, '4 hours', now
    );
    insLoc.run(
      'LOC-SUP01-GNT', 'SUP-01', 'Godown 1 — Guntur', 'Godown',
      'Plot 9, Autonagar Phase 2 Yard', 'Guntur', 'Guntur', 'Andhra Pradesh', '522001',
      'Mahesh Babu', '9849011221', '7:00 AM - 7:00 PM', 'Guntur District & Amaravati', 60, '6 hours', now
    );
    insLoc.run(
      'LOC-SUP01-TNL', 'SUP-01', 'Godown 2 — Tenali', 'Godown',
      'Survey 48, Gandhi Chowk Road Warehouse', 'Tenali', 'Guntur', 'Andhra Pradesh', '522201',
      'Subba Rao', '9849011222', '7:30 AM - 6:30 PM', 'Tenali, Repalle & Ponnur', 50, '8 hours', now
    );
    insLoc.run(
      'LOC-SUP07-MLG', 'SUP-07', 'Lakshmi Rice Mill — Miryalaguda Hub', 'Wholesale Shop',
      'Plot 42, Rice Mill Industrial Estate', 'Miryalaguda', 'Nalgonda', 'Telangana', '508207',
      'Venkateswara Rao', '9849155442', '6:00 AM - 8:00 PM', 'Telangana & Coastal AP', 120, '18 hours', now
    );
    insLoc.run(
      'LOC-SUP08-KPH', 'SUP-08', 'Balaji Godown — Kukatpally', 'Godown',
      'Shed 7, Industrial Estate, Kukatpally', 'Hyderabad', 'Medchal-Malkajgiri', 'Telangana', '500072',
      'Srinivasulu Reddy', '9701244889', '7:00 AM - 9:00 PM', 'Greater Hyderabad', 30, '4 hours', now
    );
  }

  // Deterministic kirana ₹10 Soap & ₹1 Shampoo Sachet SKUs for Smart Price-Based Voice Billing
  db.prepare(`
    INSERT OR IGNORE INTO inventory (
      id, sku, barcode, name, brand, manufacturer, category, subcategory, variant, pack_size, unit,
      local_names, description, quantity, min_stock, max_stock, suggested_reorder_qty,
      purchase_price, selling_price, mrp, supplier_id, is_food, fssai_status, catalogue_source,
      verification_status, is_demo, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'Not Applicable', 'demo_seed', 'verified_seeded', 1, ?)
  `).run(
    'INV-SOAP-10', 'SKU-SOAP-10', '8901396100101', 'Mini Beauty Soap 10 Rs Pack', 'Santoor',
    'Wipro Consumer Care', 'Personal Care', 'Bathing Soaps', '10 Rupee Pack', '45 g', 'pieces',
    'sabbu,సబ్బు,साबुन,soap,10 rupees soap', '₹10 retail pack bathing soap', 60, 15, 200, 30,
    8.2, 10, 10, 'SUP-01', now
  );
  db.prepare(`
    INSERT OR IGNORE INTO inventory (
      id, sku, barcode, name, brand, manufacturer, category, subcategory, variant, pack_size, unit,
      local_names, description, quantity, min_stock, max_stock, suggested_reorder_qty,
      purchase_price, selling_price, mrp, supplier_id, is_food, fssai_status, catalogue_source,
      verification_status, is_demo, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'Not Applicable', 'demo_seed', 'verified_seeded', 1, ?)
  `).run(
    'INV-SHAMP-1', 'SKU-SHAMP-1', '8901030100011', 'Strong & Long Shampoo Sachet 1 Re', 'Clinic Plus',
    'Hindustan Unilever', 'Personal Care', 'Shampoos', '1 Rupee Sachet', '6 ml', 'pieces',
    'shampoo,షాంపూ,शैम्पू,sachet,1 rupee shampoo', '₹1 retail shampoo sachet', 120, 30, 400, 60,
    0.78, 1, 1, 'SUP-01', now
  );

  // Ensure Soap & Shampoo appear in supplier_catalog across godowns
  const insCat = db.prepare(`
    INSERT OR IGNORE INTO supplier_catalog (
      id, supplier_id, inventory_id, brand, product_name, variant, pack_size, unit, moq,
      purchase_rate, lead_time_days, delivery_hours, available_stock, location_id, mrp, category, delivery_charge, in_stock, is_demo, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 4, 240, ?, ?, 'Personal Care', ?, 1, 1, ?)
  `);
  insCat.run('SC-SUP-01-SOAP10', 'SUP-01', 'INV-SOAP-10', 'Santoor', 'Mini Beauty Soap 10 Rs Pack', '10 Rupee Pack', '45 g', 'pieces', 10, 8.2, 'LOC-SUP01-VJA', 10, 40, now);
  insCat.run('SC-SUP-08-SOAP10', 'SUP-08', 'INV-SOAP-10', 'Santoor', 'Mini Beauty Soap 10 Rs Pack', '10 Rupee Pack', '45 g', 'pieces', 12, 8.4, 'LOC-SUP08-KPH', 10, 30, now);
  insCat.run('SC-SUP-01-SHAMP1', 'SUP-01', 'INV-SHAMP-1', 'Clinic Plus', 'Strong & Long Shampoo Sachet 1 Re', '1 Rupee Sachet', '6 ml', 'pieces', 32, 0.78, 'LOC-SUP01-VJA', 1, 40, now);

  // Sync Location-wise Stock for Supplier Godowns if empty
  const locStockCount = (db.prepare(`SELECT COUNT(*) as c FROM location_stock`).get() as { c: number }).c;
  if (locStockCount === 0) {
    const supCats = db.prepare(`SELECT id, supplier_id, available_stock FROM supplier_catalog`).all() as Array<{ id: string; supplier_id: string; available_stock: number }>;
    const insLs = db.prepare(`
      INSERT OR IGNORE INTO location_stock (id, location_id, supplier_id, catalog_id, available_qty, reserved_qty, updated_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `);
    for (const c of supCats) {
      if (c.supplier_id === 'SUP-01') {
        insLs.run(`LS-VJA-${c.id}`, 'LOC-SUP01-VJA', 'SUP-01', c.id, Number(c.available_stock || 150), now);
        insLs.run(`LS-GNT-${c.id}`, 'LOC-SUP01-GNT', 'SUP-01', c.id, 90, now);
        insLs.run(`LS-TNL-${c.id}`, 'LOC-SUP01-TNL', 'SUP-01', c.id, 60, now);
      } else if (c.supplier_id === 'SUP-07') {
        insLs.run(`LS-MLG-${c.id}`, 'LOC-SUP07-MLG', 'SUP-07', c.id, Number(c.available_stock || 300), now);
      } else if (c.supplier_id === 'SUP-08') {
        insLs.run(`LS-KPH-${c.id}`, 'LOC-SUP08-KPH', 'SUP-08', c.id, Number(c.available_stock || 200), now);
      }
    }
  }

  // Seed Batch-Wise Expiry & FEFO data cleanly if empty or ensure milk/soap category alert samples exist
  const dayStr = (offsetDays: number) => new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);
  const batchCount = (db.prepare(`SELECT COUNT(*) as c FROM product_batches`).get() as { c: number }).c;
  if (batchCount === 0) {
    const insBatch = db.prepare(`
      INSERT OR IGNORE INTO product_batches (
        id, inventory_id, branch_id, batch_number, quantity, remaining_qty, purchase_date, expiry_date, expiry_time, purchase_price, supplier_name, status, created_at, updated_at
      ) VALUES (?, ?, 'BR-MAIN', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const seedBatches = [
      { id: 'BAT-AMUL-EXP3', inv: 'INV-0087', num: 'AMUL-26A', qty: 4, pDate: dayStr(-45), eDate: dayStr(2), eTime: '18:00', cost: 50, sup: 'Balaji Godown', st: 'active' },
      { id: 'BAT-AMUL-15D', inv: 'INV-0087', num: 'AMUL-26B', qty: 8, pDate: dayStr(-20), eDate: dayStr(12), eTime: '18:00', cost: 50, sup: 'Balaji Godown', st: 'active' },
      { id: 'BAT-AMUL-OLD', inv: 'INV-0087', num: 'AMUL-EXPIRED', qty: 2, pDate: dayStr(-90), eDate: dayStr(-3), eTime: '09:00', cost: 50, sup: 'Balaji Godown', st: 'expired' },
      { id: 'BAT-BRIT-7D', inv: 'INV-0092', num: 'BRIT-26M', qty: 12, pDate: dayStr(-30), eDate: dayStr(1), eTime: '20:00', cost: 26, sup: 'Sri Traders', st: 'active' },
      { id: 'BAT-BRIT-28D', inv: 'INV-0092', num: 'BRIT-26N', qty: 18, pDate: dayStr(-10), eDate: dayStr(26), eTime: '20:00', cost: 26, sup: 'Sri Traders', st: 'active' },
      { id: 'BAT-SOAP-1', inv: 'INV-SOAP-10', num: 'SANT-26A', qty: 24, pDate: dayStr(-15), eDate: dayStr(8), eTime: '18:00', cost: 8.2, sup: 'Sri Traders', st: 'active' },
      { id: 'BAT-SHAMP-1', inv: 'INV-SHAMP-1', num: 'CLIN-26A', qty: 120, pDate: dayStr(-12), eDate: dayStr(400), eTime: '18:00', cost: 0.78, sup: 'Sri Traders', st: 'active' },
    ];
    for (const b of seedBatches) {
      const exists = db.prepare(`SELECT id FROM inventory WHERE id = ?`).get(b.inv);
      if (exists) {
        insBatch.run(b.id, b.inv, b.num, b.qty, b.qty, b.pDate, b.eDate, b.eTime, b.cost, b.sup, b.st, now, now);
      }
    }
  }
  const milkInv = db
    .prepare(
      `SELECT id, purchase_price FROM inventory WHERE deleted_at IS NULL AND (LOWER(name) LIKE '%milk%' OR LOWER(category) LIKE '%dairy%') ORDER BY CASE WHEN LOWER(name) LIKE '%milk%' THEN 0 ELSE 1 END LIMIT 1`
    )
    .get() as { id: string; purchase_price?: number } | undefined;
  if (milkInv) {
    db.prepare(`
      INSERT OR IGNORE INTO product_batches (
        id, inventory_id, branch_id, batch_number, quantity, remaining_qty, purchase_date, expiry_date, expiry_time, purchase_price, supplier_name, status, created_at, updated_at
      ) VALUES (?, ?, 'BR-MAIN', 'MILK-2D-A1', 12, 12, ?, ?, '20:00', ?, 'Balaji Godown', 'active', ?, ?)
    `).run(`BAT-MILK-${milkInv.id.slice(-4)}`, milkInv.id, dayStr(-1), dayStr(1), milkInv.purchase_price ?? 28, now, now);
  }
  const soapInv = db
    .prepare(
      `SELECT id, purchase_price FROM inventory WHERE deleted_at IS NULL AND (LOWER(name) LIKE '%soap%' OR LOWER(category) LIKE '%personal%') LIMIT 1`
    )
    .get() as { id: string; purchase_price?: number } | undefined;
  if (soapInv) {
    db.prepare(`
      INSERT OR IGNORE INTO product_batches (
        id, inventory_id, branch_id, batch_number, quantity, remaining_qty, purchase_date, expiry_date, expiry_time, purchase_price, supplier_name, status, created_at, updated_at
      ) VALUES (?, ?, 'BR-MAIN', 'SOAP-10D-B1', 18, 18, ?, ?, '18:00', ?, 'Sri Traders', 'active', ?, ?)
    `).run(`BAT-SOAP-${soapInv.id.slice(-4)}`, soapInv.id, dayStr(-25), dayStr(8), soapInv.purchase_price ?? 9, now, now);
  }
}

// ── BRANCHES ──
export function listBranches() {
  const { db } = requireDeps();
  return db.prepare(`SELECT * FROM shop_branches ORDER BY is_default DESC, created_at ASC`).all();
}

export function createBranch(input: {
  user_id?: string;
  branch_name: string;
  shop_type?: string;
  address_line?: string;
  city?: string;
  district?: string;
  state?: string;
  pin_code?: string;
  phone?: string;
  gstin?: string;
  fssai_licence?: string;
  business_hours?: string;
}) {
  const { db } = requireDeps();
  const id = `BR-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO shop_branches (
      id, user_id, branch_name, shop_type, address_line, city, district, state, pin_code, phone, gstin, fssai_licence, business_hours, is_default, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    input.user_id || null,
    input.branch_name.trim(),
    input.shop_type || 'Kirana & General Store',
    input.address_line || '',
    input.city || '',
    input.district || '',
    input.state || 'Telangana',
    input.pin_code || '',
    input.phone || '',
    input.gstin || '',
    input.fssai_licence || '',
    input.business_hours || '7:00 AM - 10:00 PM',
    now
  );
  return db.prepare(`SELECT * FROM shop_branches WHERE id = ?`).get(id);
}

// ── CONTRACTORS DIRECTORY, COMPLETE PROFILES & GODOWNS ──
export function listContractorsDirectory(params: { q?: string; city?: string; verifiedOnly?: boolean }) {
  const { db } = requireDeps();
  const all = db.prepare(`SELECT * FROM suppliers WHERE deleted_at IS NULL ORDER BY name ASC`).all() as Array<Record<string, unknown>>;
  const locs = db.prepare(`SELECT * FROM wholesale_locations WHERE is_active = 1`).all() as Array<Record<string, unknown>>;
  const catCounts = db
    .prepare(`SELECT supplier_id, COUNT(*) as product_count FROM supplier_catalog WHERE in_stock = 1 GROUP BY supplier_id`)
    .all() as Array<{ supplier_id: string; product_count: number }>;
  const orderStats = db
    .prepare(`SELECT supplier_id, COUNT(*) as order_count FROM purchase_requests GROUP BY supplier_id`)
    .all() as Array<{ supplier_id: string; order_count: number }>;
  const conns = db.prepare(`SELECT supplier_id, status, is_favourite FROM supplier_connections`).all() as Array<{
    supplier_id: string;
    status: string;
    is_favourite: number;
  }>;

  const q = String(params.q || '').trim().toLowerCase();
  const city = String(params.city || '').trim().toLowerCase();

  return all
    .map((s) => {
      const sid = String(s.id);
      const myLocs = locs.filter((l) => String(l.supplier_id) === sid);
      const pCount = catCounts.find((c) => c.supplier_id === sid)?.product_count || 0;
      const oCount = orderStats.find((o) => o.supplier_id === sid)?.order_count || 0;
      const conn = conns.find((c) => c.supplier_id === sid);
      return {
        ...s,
        locations: myLocs,
        location_count: myLocs.length,
        product_count: pCount,
        platform_order_count: oCount,
        connection_status: conn?.status || null,
        is_favourite: Boolean(conn?.is_favourite),
      };
    })
    .filter((s: Record<string, unknown>) => {
      if (params.verifiedOnly && s.verification_status !== 'Verified') return false;
      if (city) {
        const hasCity =
          String(s.city || '').toLowerCase().includes(city) ||
          String(s.location || '').toLowerCase().includes(city) ||
          (s.locations as Array<Record<string, unknown>>).some((l) => String(l.city || '').toLowerCase().includes(city));
        if (!hasCity) return false;
      }
      if (!q) return true;
      const locHay = (s.locations as Array<Record<string, unknown>>)
        .map((l) => `${l.location_name} ${l.city} ${l.district} ${l.pin_code}`)
        .join(' ');
      const hay = `${s.name} ${s.owner_name} ${s.business_type} ${s.location} ${s.city} ${s.notes} ${locHay}`.toLowerCase();
      return hay.includes(q);
    });
}

export function getContractorFullProfile(supplierId: string) {
  const { db } = requireDeps();
  const supplier = db.prepare(`SELECT * FROM suppliers WHERE id = ? AND deleted_at IS NULL`).get(supplierId) as Record<string, unknown> | undefined;
  if (!supplier) return null;

  const locations = db
    .prepare(`SELECT * FROM wholesale_locations WHERE supplier_id = ? AND is_active = 1 ORDER BY created_at ASC`)
    .all(supplierId) as Array<Record<string, unknown>>;

  const catalog = db
    .prepare(`
      SELECT sc.*, wl.location_name, wl.city as location_city, wl.delivery_charge as location_delivery_charge, wl.est_delivery_time
      FROM supplier_catalog sc
      LEFT JOIN wholesale_locations wl ON sc.location_id = wl.id
      WHERE sc.supplier_id = ?
      ORDER BY sc.product_name ASC
    `)
    .all(supplierId) as Array<Record<string, unknown>>;

  const locStocks = db
    .prepare(`SELECT ls.*, wl.location_name, wl.city FROM location_stock ls JOIN wholesale_locations wl ON ls.location_id = wl.id WHERE ls.supplier_id = ?`)
    .all(supplierId) as Array<Record<string, unknown>>;

  const orderSummary = db
    .prepare(`SELECT COUNT(*) as total_orders, SUM(CASE WHEN status IN ('Delivered','Received') THEN 1 ELSE 0 END) as completed_orders FROM purchase_requests WHERE supplier_id = ?`)
    .get(supplierId) as { total_orders: number; completed_orders: number };

  const previousOrders = db
    .prepare(`SELECT id, brand, item_name, quantity, unit, total_amount, status, created_at FROM purchase_requests WHERE supplier_id = ? ORDER BY created_at DESC LIMIT 10`)
    .all(supplierId);

  const connection = db.prepare(`SELECT * FROM supplier_connections WHERE supplier_id = ? ORDER BY updated_at DESC LIMIT 1`).get(supplierId) || null;

  return {
    supplier,
    locations: locations.map((loc) => ({
      ...loc,
      stockItems: locStocks.filter((ls) => String(ls.location_id) === String(loc.id)),
    })),
    catalog: catalog.map((item) => ({
      ...item,
      locationBreakdown: locStocks.filter((ls) => String(ls.catalog_id) === String(item.id)),
    })),
    credibility: {
      verification_status: supplier.verification_status || 'Not submitted',
      total_platform_orders: Number(orderSummary?.total_orders || 0),
      completed_platform_orders: Number(orderSummary?.completed_orders || 0),
      rating: supplier.rating ?? null,
      rating_count: Number(supplier.rating_count || 0),
    },
    previousOrders,
    connection,
  };
}

// ── GODOWNS / LOCATIONS & INTER-GODOWN TRANSFERS ──
export function listLocationsForSupplier(supplierId: string) {
  const { db } = requireDeps();
  const locations = db.prepare(`SELECT * FROM wholesale_locations WHERE supplier_id = ? ORDER BY created_at ASC`).all(supplierId);
  const stocks = db
    .prepare(`
      SELECT ls.*, sc.brand, sc.product_name, sc.pack_size, sc.unit, sc.purchase_rate
      FROM location_stock ls
      JOIN supplier_catalog sc ON ls.catalog_id = sc.id
      WHERE ls.supplier_id = ?
    `)
    .all(supplierId);
  const transfers = db
    .prepare(`SELECT * FROM location_transfers WHERE supplier_id = ? ORDER BY created_at DESC LIMIT 40`)
    .all(supplierId);
  return { locations, stocks, transfers };
}

export function createWholesaleLocation(input: {
  supplier_id: string;
  location_name: string;
  location_type: string;
  address_line: string;
  city: string;
  district?: string;
  state?: string;
  pin_code?: string;
  contact_person?: string;
  phone?: string;
  operating_hours?: string;
  delivery_coverage?: string;
  delivery_charge?: number;
  est_delivery_time?: string;
}) {
  const { db } = requireDeps();
  const id = `LOC-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO wholesale_locations (
      id, supplier_id, location_name, location_type, address_line, city, district, state, pin_code,
      contact_person, phone, operating_hours, delivery_coverage, delivery_charge, est_delivery_time, is_active, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(
    id,
    input.supplier_id,
    input.location_name.trim(),
    input.location_type || 'Godown',
    input.address_line.trim(),
    input.city.trim(),
    input.district || '',
    input.state || 'Telangana',
    input.pin_code || '',
    input.contact_person || '',
    input.phone || '',
    input.operating_hours || '7:00 AM - 8:00 PM',
    input.delivery_coverage || 'Local',
    Number(input.delivery_charge || 0),
    input.est_delivery_time || 'Same day',
    now
  );
  return db.prepare(`SELECT * FROM wholesale_locations WHERE id = ?`).get(id);
}

export function transferGodownStock(input: {
  supplier_id: string;
  from_location_id: string;
  to_location_id: string;
  catalog_id: string;
  quantity: number;
  notes?: string;
}) {
  const { db, emitRealtimeEvent } = requireDeps();
  const qty = Number(input.quantity);
  if (!Number.isFinite(qty) || qty <= 0) return { ok: false, error: 'Quantity must be positive.' };
  if (input.from_location_id === input.to_location_id) return { ok: false, error: 'Choose different source and destination godowns.' };

  const src = db
    .prepare(`SELECT * FROM location_stock WHERE supplier_id = ? AND location_id = ? AND catalog_id = ?`)
    .get(input.supplier_id, input.from_location_id, input.catalog_id) as Record<string, unknown> | undefined;
  const srcAvail = Number(src?.available_qty || 0);
  if (srcAvail < qty) {
    return { ok: false, error: `Insufficient stock at source godown (${srcAvail} available).` };
  }
  const cat = db.prepare(`SELECT product_name, brand, unit FROM supplier_catalog WHERE id = ?`).get(input.catalog_id) as
    | { product_name: string; brand: string; unit: string }
    | undefined;
  if (!cat) return { ok: false, error: 'Catalog SKU not found.' };

  const now = new Date().toISOString();
  db.exec('BEGIN;');
  try {
    db.prepare(`UPDATE location_stock SET available_qty = available_qty - ?, updated_at = ? WHERE supplier_id = ? AND location_id = ? AND catalog_id = ?`).run(
      qty, now, input.supplier_id, input.from_location_id, input.catalog_id
    );
    db.prepare(`
      INSERT INTO location_stock (id, location_id, supplier_id, catalog_id, available_qty, reserved_qty, updated_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
      ON CONFLICT(location_id, catalog_id) DO UPDATE SET available_qty = available_qty + excluded.available_qty, updated_at = excluded.updated_at
    `).run(`LS-${crypto.randomUUID().slice(0, 8)}`, input.to_location_id, input.supplier_id, input.catalog_id, qty, now);

    const trId = `TRF-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    db.prepare(`
      INSERT INTO location_transfers (id, supplier_id, from_location_id, to_location_id, catalog_id, product_name, quantity, unit, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(trId, input.supplier_id, input.from_location_id, input.to_location_id, input.catalog_id, `${cat.brand} ${cat.product_name}`, qty, cat.unit, input.notes || 'Authorised godown transfer', now);
    db.exec('COMMIT;');
    emitRealtimeEvent('location_transfer', { supplier_id: input.supplier_id, transfer_id: trId });
    return { ok: true, transfer_id: trId };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

// ── CENTRAL PRODUCT MARKETPLACE ──
export function searchMarketplaceProducts(params: { q?: string; category?: string; city?: string; pinCode?: string }) {
  const { db } = requireDeps();
  const rows = db
    .prepare(`
      SELECT
        sc.*,
        s.name as supplier_name,
        s.verification_status,
        s.city as supplier_city,
        s.district as supplier_district,
        s.pin_code as supplier_pin,
        s.return_policy,
        s.payment_terms,
        COALESCE(wl.location_name, s.location) as godown_name,
        COALESCE(wl.city, s.city, s.location) as godown_city,
        COALESCE(wl.pin_code, s.pin_code, '') as godown_pin,
        COALESCE(wl.delivery_charge, sc.delivery_charge, 0) as calc_delivery_charge,
        COALESCE(wl.est_delivery_time, s.delivery_info, 'Same day') as calc_delivery_time,
        i.category as inv_category,
        i.barcode as inv_barcode,
        i.mrp as inv_mrp
      FROM supplier_catalog sc
      JOIN suppliers s ON sc.supplier_id = s.id AND s.deleted_at IS NULL
      LEFT JOIN wholesale_locations wl ON sc.location_id = wl.id
      LEFT JOIN inventory i ON sc.inventory_id = i.id
      WHERE sc.in_stock = 1
      ORDER BY sc.product_name ASC
    `)
    .all() as Array<Record<string, unknown>>;

  const q = String(params.q || '').trim().toLowerCase();
  const cat = String(params.category || '').trim().toLowerCase();
  const city = String(params.city || '').trim().toLowerCase();
  const pin = String(params.pinCode || '').trim().toLowerCase();

  const filtered = rows.filter((r) => {
    if (cat && cat !== 'all' && String(r.inv_category || r.category || '').toLowerCase() !== cat) return false;
    if (city && !`${r.godown_city} ${r.supplier_city} ${r.supplier_district}`.toLowerCase().includes(city)) return false;
    if (pin && !`${r.godown_pin} ${r.supplier_pin}`.toLowerCase().includes(pin)) return false;
    if (!q) return true;
    const hay = `${r.brand} ${r.product_name} ${r.variant} ${r.pack_size} ${r.supplier_name} ${r.godown_city} ${r.inv_barcode} ${r.inv_category}`.toLowerCase();
    return hay.includes(q);
  });

  // Sort listings by total landed value (unit rate + delivery per 10 units amortised + verified priority)
  const enriched: Array<Record<string, unknown>> = filtered.map((r) => {
    const unitRate = Number(r.purchase_rate || 0);
    const delCharge = Number(r.calc_delivery_charge || 0);
    const effectiveOrderCost10 = +(unitRate * Math.max(10, Number(r.moq || 1)) + delCharge).toFixed(2);
    return {
      ...r,
      purchase_rate: unitRate,
      total_cost_estimate: effectiveOrderCost10,
      mrp: r.mrp ?? r.inv_mrp ?? null,
    };
  });
  enriched.sort((a, b) => Number(a.purchase_rate || 0) - Number(b.purchase_rate || 0));

  return enriched;
}

// ── CONNECTIONS & QUOTATIONS ──
export function listConnections(supplierId?: string | null) {
  const { db } = requireDeps();
  if (supplierId) {
    return db
      .prepare(`SELECT sc.*, s.name as supplier_name FROM supplier_connections sc JOIN suppliers s ON sc.supplier_id = s.id WHERE sc.supplier_id = ? ORDER BY sc.updated_at DESC`)
      .all(supplierId);
  }
  return db
    .prepare(`SELECT sc.*, s.name as supplier_name, s.verification_status, s.city FROM supplier_connections sc JOIN suppliers s ON sc.supplier_id = s.id ORDER BY sc.updated_at DESC`)
    .all();
}

export function createOrToggleConnection(input: {
  shopkeeper_user_id?: string;
  shop_name: string;
  supplier_id: string;
  notes?: string;
  is_favourite?: boolean;
}) {
  const { db, emitRealtimeEvent } = requireDeps();
  const existing = db
    .prepare(`SELECT * FROM supplier_connections WHERE supplier_id = ?`)
    .get(input.supplier_id) as Record<string, unknown> | undefined;
  const now = new Date().toISOString();
  if (existing) {
    const nextFav = input.is_favourite !== undefined ? (input.is_favourite ? 1 : 0) : Number(existing.is_favourite || 0);
    db.prepare(`UPDATE supplier_connections SET is_favourite = ?, notes = COALESCE(?, notes), updated_at = ? WHERE id = ?`).run(
      nextFav,
      input.notes ?? null,
      now,
      String(existing.id)
    );
    return db.prepare(`SELECT * FROM supplier_connections WHERE id = ?`).get(String(existing.id));
  }
  const id = `CONN-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  db.prepare(`
    INSERT INTO supplier_connections (id, shopkeeper_user_id, shop_name, supplier_id, status, is_favourite, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'Pending', ?, ?, ?, ?)
  `).run(id, input.shopkeeper_user_id || null, input.shop_name, input.supplier_id, input.is_favourite ? 1 : 0, input.notes || '', now, now);
  emitRealtimeEvent('connection_requested', { supplier_id: input.supplier_id, id });
  return db.prepare(`SELECT * FROM supplier_connections WHERE id = ?`).get(id);
}

export function respondConnection(id: string, status: 'Accepted' | 'Rejected') {
  const { db, emitRealtimeEvent } = requireDeps();
  const now = new Date().toISOString();
  db.prepare(`UPDATE supplier_connections SET status = ?, updated_at = ? WHERE id = ?`).run(status, now, id);
  emitRealtimeEvent('connection_updated', { id, status });
  return db.prepare(`SELECT * FROM supplier_connections WHERE id = ?`).get(id);
}

export function listQuotations(supplierId?: string | null) {
  const { db } = requireDeps();
  const sql = supplierId
    ? `SELECT q.*, s.name as supplier_name FROM quotations q JOIN suppliers s ON q.supplier_id = s.id WHERE q.supplier_id = ? ORDER BY q.updated_at DESC`
    : `SELECT q.*, s.name as supplier_name FROM quotations q JOIN suppliers s ON q.supplier_id = s.id ORDER BY q.updated_at DESC`;
  const rows = (supplierId ? db.prepare(sql).all(supplierId) : db.prepare(sql).all()) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    ...r,
    items: (() => {
      try {
        return JSON.parse(String(r.items_json || '[]'));
      } catch {
        return [];
      }
    })(),
  }));
}

export function createQuotationRequest(input: {
  shopkeeper_user_id?: string;
  shop_name: string;
  supplier_id: string;
  location_id?: string;
  items: Array<{ brand?: string; item_name: string; quantity: number; unit: string }>;
  notes?: string;
}) {
  const { db, emitRealtimeEvent } = requireDeps();
  const id = `QUO-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO quotations (id, shopkeeper_user_id, shop_name, supplier_id, location_id, items_json, notes, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Requested', ?, ?)
  `).run(id, input.shopkeeper_user_id || null, input.shop_name, input.supplier_id, input.location_id || '', JSON.stringify(input.items), input.notes || '', now, now);
  emitRealtimeEvent('quotation_requested', { supplier_id: input.supplier_id, id });
  return db.prepare(`SELECT * FROM quotations WHERE id = ?`).get(id);
}

export function respondQuotation(id: string, input: { status: 'Quoted' | 'Rejected' | 'Accepted'; quoted_total?: number; supplier_reply?: string }) {
  const { db, emitRealtimeEvent } = requireDeps();
  const now = new Date().toISOString();
  db.prepare(`UPDATE quotations SET status = ?, quoted_total = COALESCE(?, quoted_total), supplier_reply = COALESCE(?, supplier_reply), updated_at = ? WHERE id = ?`).run(
    input.status,
    input.quoted_total ?? null,
    input.supplier_reply ?? null,
    now,
    id
  );
  emitRealtimeEvent('quotation_updated', { id, status: input.status });
  return db.prepare(`SELECT * FROM quotations WHERE id = ?`).get(id);
}

// ── BATCH EXPIRY (FEFO), CATEGORY LEAD-TIME ALERTS & DAILY SUMMARY ──
export function listExpiryRules(): Array<{ category_key: string; label: string; alert_days_before: number }> {
  const { db } = requireDeps();
  return db
    .prepare(`SELECT category_key, label, alert_days_before FROM category_expiry_rules ORDER BY alert_days_before ASC, label ASC`)
    .all() as Array<{ category_key: string; label: string; alert_days_before: number }>;
}

export function upsertExpiryRule(categoryKey: string, alertDaysBefore: number, label?: string) {
  const { db } = requireDeps();
  const cleanKey = categoryKey.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
  const days = Math.max(1, Math.min(90, Math.round(alertDaysBefore)));
  const now = new Date().toISOString();
  const existing = db.prepare(`SELECT label FROM category_expiry_rules WHERE category_key = ?`).get(cleanKey) as { label: string } | undefined;
  db.prepare(`
    INSERT INTO category_expiry_rules (category_key, label, alert_days_before, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(category_key) DO UPDATE SET
      label = COALESCE(excluded.label, category_expiry_rules.label),
      alert_days_before = excluded.alert_days_before,
      updated_at = excluded.updated_at
  `).run(cleanKey, label?.trim() || existing?.label || cleanKey, days, now);
  return listExpiryRules();
}

export function resolveAlertDaysForBatch(category: string, itemName: string): { key: string; label: string; alertDays: number } {
  const rules = listExpiryRules();
  const ruleMap = new Map(rules.map((r) => [r.category_key, r]));
  const hay = `${category} ${itemName}`.toLowerCase();

  let matchedKey = 'snacks';
  if (/milk|dairy|curd|paneer|butter|cheese|yogurt|lassi|dahi|fresh/.test(hay)) matchedKey = 'dairy';
  else if (/bakery|bread|bun|cake|rusk|pav/.test(hay)) matchedKey = 'bakery';
  else if (/soap|personal care|shampoo|conditioner|toothpaste|bath|wash|toilet|santoor|lux|dove|dettol/.test(hay)) matchedKey = 'personal_care';
  else if (/household|clean|detergent|surf|vim|harpic|lizol|phenyl|washing/.test(hay)) matchedKey = 'household';
  else if (/oil|ghee|mustard|sunflower|groundnut|vanaspati/.test(hay)) matchedKey = 'oils';
  else if (/grain|staple|rice|dal|pulse|atta|flour|sugar|salt|maida|sooji|rava|biyyam|pappu/.test(hay)) matchedKey = 'grains';
  else if (/spice|masala|turmeric|chilli|coriander|jeera|garam/.test(hay)) matchedKey = 'spices';
  else if (/beverage|drink|juice|tea|coffee|soda|cola|horlicks|boost/.test(hay)) matchedKey = 'beverages';
  else if (/snack|biscuit|parle|britannia|chips|namkeen|noodle|maggi|chocolate/.test(hay)) matchedKey = 'snacks';

  const rec = ruleMap.get(matchedKey);
  return {
    key: matchedKey,
    label: rec?.label || category || 'General',
    alertDays: rec?.alert_days_before ?? 7,
  };
}

export function listProductBatches(filter = 'all') {
  const { db } = requireDeps();
  const nowMs = Date.now();
  const rows = db
    .prepare(`
      SELECT pb.*, i.brand, i.name as item_name, i.unit, i.selling_price, i.category
      FROM product_batches pb
      JOIN inventory i ON pb.inventory_id = i.id AND i.deleted_at IS NULL
      ORDER BY pb.expiry_date ASC, pb.expiry_time ASC
    `)
    .all() as Array<Record<string, unknown>>;

  const rules = listExpiryRules();

  const enriched = rows.map((r) => {
    const expDate = String(r.expiry_date || '');
    const expTime = String(r.expiry_time || '18:00').slice(0, 5) || '18:00';
    const expIso = expDate ? `${expDate}T${expTime}:00` : '';
    const expMs = expIso ? Date.parse(expIso) : NaN;
    const diffMs = Number.isFinite(expMs) ? expMs - nowMs : null;
    const hoursLeft = diffMs !== null ? Math.round(diffMs / 3600000) : null;
    const daysLeft = diffMs !== null ? Math.ceil(diffMs / 86400000) : null;
    const isExpired = r.status === 'expired' || (diffMs !== null && diffMs <= 0);
    const rule = resolveAlertDaysForBatch(String(r.category || ''), String(r.item_name || ''));
    const qtyRisk = Number(r.remaining_qty || 0);
    const unitCost = r.purchase_price != null ? Number(r.purchase_price) : null;
    const valueAtRisk = unitCost !== null ? +(qtyRisk * unitCost).toFixed(2) : null;
    const withinWindow = !isExpired && hoursLeft !== null && hoursLeft <= rule.alertDays * 24 && qtyRisk > 0;
    const alertTriggerAt = Number.isFinite(expMs) ? new Date(expMs - rule.alertDays * 86400000).toISOString() : null;

    return {
      ...r,
      expiry_time: expTime,
      expiry_at: expIso,
      remaining_qty: qtyRisk,
      days_left: daysLeft,
      hours_left: hoursLeft,
      is_expired: isExpired,
      alert_days_before: rule.alertDays,
      category_rule_label: rule.label,
      is_within_alert_window: withinWindow,
      alert_trigger_at: alertTriggerAt,
      value_at_risk: valueAtRisk,
    };
  });

  const summary = {
    expiredCount: enriched.filter((b) => b.is_expired && Number(b.remaining_qty) > 0).length,
    alertingNowCount: enriched.filter((b) => b.is_within_alert_window && Number(b.remaining_qty) > 0).length,
    within1Day: enriched.filter((b) => !b.is_expired && b.days_left !== null && b.days_left <= 1 && Number(b.remaining_qty) > 0).length,
    within3Days: enriched.filter((b) => !b.is_expired && b.days_left !== null && b.days_left <= 3 && Number(b.remaining_qty) > 0).length,
    within7Days: enriched.filter((b) => !b.is_expired && b.days_left !== null && b.days_left <= 7 && Number(b.remaining_qty) > 0).length,
    within15Days: enriched.filter((b) => !b.is_expired && b.days_left !== null && b.days_left <= 15 && Number(b.remaining_qty) > 0).length,
    within30Days: enriched.filter((b) => !b.is_expired && b.days_left !== null && b.days_left <= 30 && Number(b.remaining_qty) > 0).length,
    totalValueAtRisk: +enriched
      .filter((b) => (b.is_expired || b.is_within_alert_window || (b.days_left !== null && b.days_left <= 30)) && Number(b.remaining_qty) > 0)
      .reduce((s, b) => s + Number(b.value_at_risk || 0), 0)
      .toFixed(2),
    rules,
  };

  const filtered = enriched.filter((b) => {
    if (filter === 'expired') return b.is_expired;
    if (filter === 'alert_now') return b.is_within_alert_window;
    if (filter === 'expiring_1') return !b.is_expired && b.days_left !== null && b.days_left <= 1;
    if (filter === 'expiring_3') return !b.is_expired && b.days_left !== null && b.days_left <= 3;
    if (filter === 'expiring_7') return !b.is_expired && b.days_left !== null && b.days_left <= 7;
    if (filter === 'expiring_15') return !b.is_expired && b.days_left !== null && b.days_left <= 15;
    if (filter === 'expiring_30') return !b.is_expired && b.days_left !== null && b.days_left <= 30;
    return true;
  });

  return { batches: filtered, summary };
}

export function syncCategoryExpiryNotifications(): Array<Record<string, unknown>> {
  const { db } = requireDeps();
  const { batches } = listProductBatches('all');
  const activeAlerts = batches.filter((b) => (b.is_expired || b.is_within_alert_window) && Number(b.remaining_qty) > 0);
  const now = new Date().toISOString();

  for (const b of activeAlerts) {
    const row = b as Record<string, unknown>;
    const batchId = String(row.id);
    const notifId = `NTF-EXP-${batchId}`;
    const exists = db.prepare(`SELECT id FROM notifications WHERE id = ?`).get(notifId) as { id: string } | undefined;
    const itemName = `${String(row.brand || '')} ${String(row.item_name || '')}`.trim();
    const hrs = Number(row.hours_left ?? 0);
    const timeText = hrs <= 0
      ? `expired (${row.expiry_date} ${row.expiry_time})`
      : hrs < 48
        ? `expires in ${hrs}h (${row.expiry_date} at ${row.expiry_time})`
        : `expires in ${row.days_left}d (${row.expiry_date} at ${row.expiry_time})`;
    const title = row.is_expired ? `Expired: ${itemName}` : `Expiring (${row.alert_days_before}d rule): ${itemName}`;
    const message = `Batch ${row.batch_number} (${row.remaining_qty} ${row.unit}) ${timeText} · ${row.category_rule_label} alerts ${row.alert_days_before}d prior.`;

    if (!exists) {
      db.prepare(`
        INSERT INTO notifications (id, target_role, event_type, title, message, request_id, is_read, created_at)
        VALUES (?, 'shopkeeper', 'category_expiry_alert', ?, ?, ?, 0, ?)
      `).run(notifId, title, message, batchId, now);
    }
  }
  return activeAlerts as Array<Record<string, unknown>>;
}

export function addProductBatch(input: {
  inventory_id: string;
  batch_number: string;
  quantity: number;
  expiry_date: string;
  expiry_time?: string;
  purchase_date?: string;
  purchase_price?: number;
  supplier_name?: string;
}) {
  const { db } = requireDeps();
  const id = `BAT-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const cleanTime = (input.expiry_time || '18:00').slice(0, 5) || '18:00';
  const st = input.expiry_date < today ? 'expired' : 'active';
  db.prepare(`
    INSERT INTO product_batches (
      id, inventory_id, branch_id, batch_number, quantity, remaining_qty, purchase_date, expiry_date, expiry_time, purchase_price, supplier_name, status, created_at, updated_at
    ) VALUES (?, ?, 'BR-MAIN', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.inventory_id,
    input.batch_number.trim(),
    Number(input.quantity),
    Number(input.quantity),
    input.purchase_date || today,
    input.expiry_date,
    cleanTime,
    input.purchase_price ?? null,
    input.supplier_name || '',
    st,
    now,
    now
  );
  syncCategoryExpiryNotifications();
  return db.prepare(`SELECT * FROM product_batches WHERE id = ?`).get(id);
}

/**
 * First-Expiry, First-Out (FEFO) batch allocator.
 * Strictly excludes expired batches (`expiry_date < today` or `status = 'expired'`).
 */
export function allocateFefoBatches(inventoryId: string, qtyNeeded: number): Array<{ batch_id: string; batch_number: string; deducted: number; expiry_date: string }> {
  const { db } = requireDeps();
  const today = new Date().toISOString().slice(0, 10);
  const eligible = db
    .prepare(`
      SELECT * FROM product_batches
      WHERE inventory_id = ?
        AND status IN ('active', 'clearance')
        AND remaining_qty > 0
        AND expiry_date >= ?
      ORDER BY expiry_date ASC, created_at ASC
    `)
    .all(inventoryId, today) as Array<Record<string, unknown>>;

  let remainingToTake = Number(qtyNeeded);
  const allocations: Array<{ batch_id: string; batch_number: string; deducted: number; expiry_date: string }> = [];
  const now = new Date().toISOString();

  for (const bat of eligible) {
    if (remainingToTake <= 0) break;
    const avail = Number(bat.remaining_qty || 0);
    const take = Math.min(avail, remainingToTake);
    db.prepare(`UPDATE product_batches SET remaining_qty = remaining_qty - ?, updated_at = ? WHERE id = ?`).run(
      take,
      now,
      String(bat.id)
    );
    allocations.push({
      batch_id: String(bat.id),
      batch_number: String(bat.batch_number),
      deducted: take,
      expiry_date: String(bat.expiry_date),
    });
    remainingToTake = +(remainingToTake - take).toFixed(2);
  }
  return allocations;
}

export function updateBatchStatus(batchId: string, action: 'clearance' | 'damaged' | 'expired', notes?: string) {
  const { db, recordStockMovement, emitRealtimeEvent } = requireDeps();
  const bat = db.prepare(`SELECT * FROM product_batches WHERE id = ?`).get(batchId) as Record<string, unknown> | undefined;
  if (!bat) return null;
  const inv = db.prepare(`SELECT * FROM inventory WHERE id = ?`).get(String(bat.inventory_id)) as Record<string, unknown> | undefined;
  const now = new Date().toISOString();

  if (action === 'clearance') {
    db.prepare(`UPDATE product_batches SET status = 'clearance', updated_at = ? WHERE id = ?`).run(now, batchId);
  } else {
    const qtyToWriteOff = Number(bat.remaining_qty || 0);
    db.prepare(`UPDATE product_batches SET status = ?, remaining_qty = 0, updated_at = ? WHERE id = ?`).run(action, now, batchId);
    if (inv && qtyToWriteOff > 0) {
      const prevQty = Number(inv.quantity || 0);
      const nextQty = Math.max(0, +(prevQty - qtyToWriteOff).toFixed(2));
      db.prepare(`UPDATE inventory SET quantity = ?, updated_at = ? WHERE id = ?`).run(nextQty, now, String(inv.id));
      recordStockMovement({
        inventory_id: String(inv.id),
        brand: String(inv.brand || ''),
        item_name: String(inv.name),
        previous_qty: prevQty,
        updated_qty: nextQty,
        action_type: action === 'damaged' ? 'damage' : 'expired',
        actor_role: 'shopkeeper',
        actor_name: 'Batch Expiry Action',
        related_id: batchId,
        notes: notes || `Batch ${bat.batch_number} marked ${action}`,
      });
      emitRealtimeEvent('inventory_updated', { inventory_id: inv.id, quantity: nextQty });
    }
  }
  return db.prepare(`SELECT * FROM product_batches WHERE id = ?`).get(batchId);
}

export function getDailyBusinessSummary() {
  const { db } = requireDeps();
  const today = new Date().toISOString().slice(0, 10);

  const salesToday = db
    .prepare(`SELECT COUNT(*) as bills, COALESCE(SUM(total_amount), 0) as revenue, COALESCE(SUM(quantity), 0) as units FROM sales_log WHERE substr(created_at, 1, 10) = ?`)
    .get(today) as { bills: number; revenue: number; units: number };

  const payToday = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN payment_method = 'Cash' AND status = 'Completed' THEN amount ELSE 0 END), 0) as cash_total,
        COALESCE(SUM(CASE WHEN payment_method = 'UPI' AND status = 'Completed' THEN amount ELSE 0 END), 0) as upi_total,
        COALESCE(SUM(CASE WHEN status = 'Pending' THEN amount ELSE 0 END), 0) as pending_total
      FROM payments
    `)
    .get() as { cash_total: number; upi_total: number; pending_total: number };

  const profitRows = db
    .prepare(`
      SELECT sl.quantity, sl.total_amount, i.purchase_price
      FROM sales_log sl
      LEFT JOIN inventory i ON sl.inventory_id = i.id
      WHERE substr(sl.created_at, 1, 10) = ?
    `)
    .all(today) as Array<{ quantity: number; total_amount: number; purchase_price: number | null }>;
  let estProfit: number | null = 0;
  let hasReliableCost = false;
  for (const r of profitRows) {
    if (r.purchase_price != null && Number(r.purchase_price) > 0) {
      hasReliableCost = true;
      estProfit = +(Number(estProfit || 0) + (Number(r.total_amount || 0) - Number(r.purchase_price) * Number(r.quantity || 0))).toFixed(2);
    }
  }

  const fastMoving = db
    .prepare(`SELECT brand, item_name, SUM(quantity) as qty, unit, SUM(total_amount) as revenue FROM sales_log GROUP BY inventory_id ORDER BY qty DESC LIMIT 5`)
    .all();

  const lowStockCount = (
    db.prepare(`SELECT COUNT(*) as c FROM inventory WHERE deleted_at IS NULL AND quantity <= min_stock`).get() as { c: number }
  ).c;
  const pendingOrdersCount = (
    db.prepare(`SELECT COUNT(*) as c FROM purchase_requests WHERE status IN ('Draft', 'Awaiting Confirmation', 'Sent', 'Confirmed', 'Accepted', 'Dispatched')`).get() as { c: number }
  ).c;
  const batchesInfo = listProductBatches('all').summary;

  return {
    date: today,
    totalSales: +Number(salesToday.revenue || 0).toFixed(2),
    billCount: Number(salesToday.bills || 0),
    unitsSold: +Number(salesToday.units || 0).toFixed(2),
    cashCollections: +Number(payToday.cash_total || 0).toFixed(2),
    upiCollections: +Number(payToday.upi_total || 0).toFixed(2),
    pendingPayments: +Number(payToday.pending_total || 0).toFixed(2),
    estimatedGrossProfit: hasReliableCost ? estProfit : null,
    fastMovingProducts: fastMoving,
    lowStockCount,
    expiringSoonCount: batchesInfo.within15Days,
    expiredCount: batchesInfo.expiredCount,
    pendingOrdersCount,
  };
}

export function recordEodReconciliation(input: {
  entries: Array<{
    inventory_id: string;
    physical_qty: number;
    reason: 'missed_sale' | 'damage' | 'expiry' | 'personal_use' | 'supplier_discrepancy' | 'other';
    notes?: string;
  }>;
  actor_name?: string;
}) {
  const { db, recordStockMovement, emitRealtimeEvent } = requireDeps();
  const now = new Date().toISOString();
  const results: Array<{ inventory_id: string; item_name: string; previous_qty: number; updated_qty: number; reason: string }> = [];

  for (const entry of input.entries) {
    const item = db.prepare(`SELECT * FROM inventory WHERE id = ? AND deleted_at IS NULL`).get(entry.inventory_id) as Record<string, unknown> | undefined;
    if (!item) continue;
    const prevQty = Number(item.quantity || 0);
    const nextQty = Math.max(0, +Number(entry.physical_qty).toFixed(2));
    if (prevQty === nextQty) continue;

    db.prepare(`UPDATE inventory SET quantity = ?, updated_at = ? WHERE id = ?`).run(nextQty, now, entry.inventory_id);
    const actionType: 'sale' | 'damage' | 'expired' | 'manual_adjustment' =
      entry.reason === 'missed_sale'
        ? 'sale'
        : entry.reason === 'damage'
          ? 'damage'
          : entry.reason === 'expiry'
            ? 'expired'
            : 'manual_adjustment';

    recordStockMovement({
      inventory_id: entry.inventory_id,
      brand: String(item.brand || ''),
      item_name: String(item.name),
      previous_qty: prevQty,
      updated_qty: nextQty,
      action_type: actionType,
      actor_role: 'shopkeeper',
      actor_name: input.actor_name || 'EOD Reconciliation',
      notes: `EOD (${entry.reason}): ${entry.notes || 'Physical count reconciliation'}`,
    });
    results.push({
      inventory_id: entry.inventory_id,
      item_name: `${item.brand} ${item.name}`,
      previous_qty: prevQty,
      updated_qty: nextQty,
      reason: entry.reason,
    });
  }

  emitRealtimeEvent('inventory_updated', { source: 'eod_reconciliation', count: results.length });
  return { adjustedCount: results.length, adjustments: results };
}
