import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SEED_BRANDS, SEED_PRODUCTS, SEED_SUPPLIERS } from './seedCatalog.js';
import { initEcosystemSchema, updateEcosystemDb } from './ecosystem.js';

export const eventBus = new EventEmitter();
eventBus.setMaxListeners(50);

export function emitRealtimeEvent(type: string, data: Record<string, unknown> = {}): void {
  eventBus.emit('event', { type, ...data, timestamp: new Date().toISOString() });
}

export function hashSeedPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export const isServerlessRuntime = Boolean(
  process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.LAMBDA_TASK_ROOT ||
    (process.env.NETLIFY && process.env.NETLIFY !== 'false' && !process.env.NETLIFY_DEV)
);

const DATA_DIR = process.env.VYAPAAR_DATA_DIR?.trim()
  ? path.resolve(process.env.VYAPAAR_DATA_DIR.trim())
  : isServerlessRuntime
    ? path.join(os.tmpdir(), 'vyapaarvoice-data')
    : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const DB_PATH = path.join(DATA_DIR, 'vyapaarvoice.db');
export let db = new DatabaseSync(DB_PATH);

db.exec(isServerlessRuntime ? 'PRAGMA journal_mode = DELETE;' : 'PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function reloadDatabaseFromDisk(): void {
  try {
    db.close();
  } catch {
    // Ignore if already closed
  }
  db = new DatabaseSync(DB_PATH);
  db.exec(isServerlessRuntime ? 'PRAGMA journal_mode = DELETE;' : 'PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS revoked_tokens (
      token_hash TEXT PRIMARY KEY,
      revoked_at TEXT NOT NULL
    );
  `);
  updateEcosystemDb(db);
}

export function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS brands (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      manufacturer TEXT NOT NULL,
      parent_company TEXT NOT NULL,
      category_focus TEXT NOT NULL DEFAULT '',
      is_food INTEGER NOT NULL DEFAULT 1,
      fssai_licence TEXT,
      fssai_holder TEXT,
      fssai_status TEXT NOT NULL DEFAULT 'Unverified',
      fssai_source TEXT NOT NULL DEFAULT 'https://foscos.fssai.gov.in/',
      fssai_verified_at TEXT,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT DEFAULT '',
      channel TEXT NOT NULL DEFAULT 'WhatsApp',
      location TEXT NOT NULL,
      delivery_info TEXT DEFAULT '',
      notes TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory (
      id TEXT PRIMARY KEY,
      sku TEXT,
      barcode TEXT,
      name TEXT NOT NULL,
      brand TEXT NOT NULL DEFAULT 'Generic',
      manufacturer TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Grains & Staples',
      subcategory TEXT NOT NULL DEFAULT '',
      variant TEXT NOT NULL DEFAULT '',
      pack_size TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'kg',
      local_names TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL,
      min_stock REAL NOT NULL,
      max_stock REAL NOT NULL DEFAULT 100,
      suggested_reorder_qty REAL NOT NULL DEFAULT 10,
      purchase_price REAL,
      selling_price REAL,
      supplier_id TEXT,
      is_food INTEGER NOT NULL DEFAULT 1,
      fssai_licence TEXT,
      fssai_status TEXT NOT NULL DEFAULT 'Unverified',
      catalogue_source TEXT NOT NULL DEFAULT 'demo_seed',
      verification_status TEXT NOT NULL DEFAULT 'demo_illustrative',
      is_demo INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS supplier_catalog (
      id TEXT PRIMARY KEY,
      supplier_id TEXT NOT NULL,
      inventory_id TEXT NOT NULL,
      brand TEXT NOT NULL,
      product_name TEXT NOT NULL,
      variant TEXT NOT NULL DEFAULT '',
      pack_size TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL,
      moq INTEGER NOT NULL DEFAULT 1,
      purchase_rate REAL,
      in_stock INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE CASCADE,
      FOREIGN KEY (inventory_id) REFERENCES inventory(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS purchase_requests (
      id TEXT PRIMARY KEY,
      inventory_id TEXT,
      brand TEXT NOT NULL DEFAULT '',
      item_name TEXT NOT NULL,
      variant TEXT NOT NULL DEFAULT '',
      pack_size TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      total_measure TEXT DEFAULT '',
      supplier_id TEXT,
      supplier_name TEXT NOT NULL,
      unit_price REAL,
      total_amount REAL,
      status TEXT NOT NULL DEFAULT 'Awaiting Confirmation',
      source TEXT NOT NULL DEFAULT 'voice_ai',
      supplier_notification_status TEXT NOT NULL DEFAULT 'not_sent',
      notes TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      confirmed_at TEXT,
      receiver_id TEXT,
      receiver_name TEXT DEFAULT '',
      delivery_address TEXT DEFAULT '',
      requested_delivery_date TEXT DEFAULT '',
      FOREIGN KEY (inventory_id) REFERENCES inventory(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS receivers (
      id TEXT PRIMARY KEY,
      receiver_name TEXT NOT NULL,
      shop_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      alternate_phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      address_line TEXT NOT NULL,
      landmark TEXT DEFAULT '',
      city TEXT NOT NULL,
      district TEXT DEFAULT '',
      state TEXT NOT NULL DEFAULT 'Telangana',
      pin_code TEXT NOT NULL,
      delivery_instructions TEXT DEFAULT '',
      preferred_delivery_time TEXT DEFAULT '9:00 AM - 1:00 PM',
      contact_preference TEXT NOT NULL DEFAULT 'Phone / WhatsApp',
      is_default INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS goods_received (
      id TEXT PRIMARY KEY,
      purchase_request_id TEXT,
      inventory_id TEXT,
      supplier_id TEXT,
      supplier_name TEXT NOT NULL DEFAULT '',
      brand TEXT NOT NULL DEFAULT '',
      item_name TEXT NOT NULL,
      variant TEXT NOT NULL DEFAULT '',
      pack_size TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'packets',
      ordered_qty REAL NOT NULL DEFAULT 0,
      received_qty REAL NOT NULL DEFAULT 0,
      damaged_qty REAL NOT NULL DEFAULT 0,
      missing_qty REAL NOT NULL DEFAULT 0,
      receiver_id TEXT,
      receiver_name TEXT NOT NULL DEFAULT '',
      received_date TEXT NOT NULL,
      invoice_ref TEXT DEFAULT '',
      delivery_notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Received',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recent_searches (
      id TEXT PRIMARY KEY,
      query TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_imports (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      total_rows INTEGER NOT NULL,
      imported_count INTEGER NOT NULL,
      updated_count INTEGER NOT NULL,
      skipped_count INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_log (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      details TEXT NOT NULL,
      item_name TEXT,
      request_id TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS action_history (
      id TEXT PRIMARY KEY,
      instruction TEXT NOT NULL,
      tool_name TEXT NOT NULL,
      target_table TEXT NOT NULL,
      target_id TEXT,
      previous_value_json TEXT,
      updated_value_json TEXT,
      execution_result TEXT NOT NULL,
      confirmation_status TEXT NOT NULL DEFAULT 'executed',
      reversible INTEGER NOT NULL DEFAULT 0,
      undone_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS voice_transcripts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      text TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'te-IN',
      mode TEXT NOT NULL DEFAULT 'live',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('shopkeeper', 'supplier', 'receiver')),
      display_name TEXT NOT NULL,
      org_name TEXT NOT NULL DEFAULT '',
      supplier_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS revoked_tokens (
      token_hash TEXT PRIMARY KEY,
      revoked_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sales_log (
      id TEXT PRIMARY KEY,
      inventory_id TEXT,
      brand TEXT NOT NULL DEFAULT '',
      item_name TEXT NOT NULL,
      variant TEXT NOT NULL DEFAULT '',
      pack_size TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      unit_price REAL,
      total_amount REAL,
      customer_name TEXT DEFAULT '',
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sale_drafts (
      id TEXT PRIMARY KEY,
      items_json TEXT NOT NULL,
      customer_name TEXT DEFAULT 'Walk-in Customer',
      total_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Pending',
      source_instruction TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      confirmed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS khata_ledger (
      id TEXT PRIMARY KEY,
      customer_name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      amount REAL NOT NULL,
      entry_type TEXT NOT NULL DEFAULT 'udhar',
      note TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending',
      settled_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      invoice_no TEXT NOT NULL UNIQUE,
      customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
      customer_phone TEXT DEFAULT '',
      items_json TEXT NOT NULL,
      subtotal REAL NOT NULL,
      gst_total REAL NOT NULL,
      grand_total REAL NOT NULL,
      source TEXT NOT NULL DEFAULT 'voice_ai',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      target_role TEXT NOT NULL DEFAULT 'shopkeeper',
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      request_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);

  // Safe migrations for existing databases
  ensureColumn('suppliers', 'email', "TEXT DEFAULT ''");
  ensureColumn('suppliers', 'delivery_info', "TEXT DEFAULT ''");
  ensureColumn('suppliers', 'deleted_at', 'TEXT');

  ensureColumn('inventory', 'sku', 'TEXT');
  ensureColumn('inventory', 'barcode', 'TEXT');
  ensureColumn('inventory', 'brand', "TEXT NOT NULL DEFAULT 'Generic'");
  ensureColumn('inventory', 'manufacturer', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('inventory', 'subcategory', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('inventory', 'variant', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('inventory', 'pack_size', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('inventory', 'description', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('inventory', 'max_stock', 'REAL NOT NULL DEFAULT 100');
  ensureColumn('inventory', 'purchase_price', 'REAL');
  ensureColumn('inventory', 'selling_price', 'REAL');
  ensureColumn('inventory', 'mrp', 'REAL');
  ensureColumn('inventory', 'is_food', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('inventory', 'fssai_licence', 'TEXT');
  ensureColumn('inventory', 'fssai_status', "TEXT NOT NULL DEFAULT 'Unverified'");
  ensureColumn('inventory', 'catalogue_source', "TEXT NOT NULL DEFAULT 'demo_seed'");
  ensureColumn('inventory', 'verification_status', "TEXT NOT NULL DEFAULT 'demo_illustrative'");
  ensureColumn('inventory', 'batch_number', "TEXT DEFAULT ''");
  ensureColumn('inventory', 'expiry_date', "TEXT DEFAULT ''");
  ensureColumn('inventory', 'image_url', "TEXT DEFAULT ''");
  ensureColumn('inventory', 'deleted_at', 'TEXT');

  ensureColumn('purchase_requests', 'brand', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('purchase_requests', 'variant', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('purchase_requests', 'pack_size', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('purchase_requests', 'total_measure', "TEXT DEFAULT ''");
  ensureColumn('purchase_requests', 'unit_price', 'REAL');
  ensureColumn('purchase_requests', 'total_amount', 'REAL');
  ensureColumn('purchase_requests', 'receiver_id', 'TEXT');
  ensureColumn('purchase_requests', 'receiver_name', "TEXT DEFAULT ''");
  ensureColumn('purchase_requests', 'delivery_address', "TEXT DEFAULT ''");
  ensureColumn('purchase_requests', 'requested_delivery_date', "TEXT DEFAULT ''");
  ensureColumn('purchase_requests', 'delivery_otp', "TEXT DEFAULT ''");
  ensureColumn('purchase_requests', 'expected_delivery_time', "TEXT DEFAULT ''");
  ensureColumn('purchase_requests', 'accepted_at', 'TEXT');
  ensureColumn('purchase_requests', 'dispatched_at', 'TEXT');
  ensureColumn('purchase_requests', 'delivered_at', 'TEXT');
  ensureColumn('purchase_requests', 'received_at', 'TEXT');
  ensureColumn('purchase_requests', 'receiver_notes', "TEXT DEFAULT ''");

  ensureColumn('supplier_catalog', 'lead_time_days', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('supplier_catalog', 'delivery_hours', 'INTEGER NOT NULL DEFAULT 18');
  ensureColumn('supplier_catalog', 'available_stock', 'REAL NOT NULL DEFAULT 250');
  ensureColumn('supplier_catalog', 'bulk_slabs_json', "TEXT DEFAULT '[]'");

  ensureColumn('users', 'phone', "TEXT DEFAULT ''");
  ensureColumn('users', 'address', "TEXT DEFAULT ''");
  ensureColumn('users', 'items_supplied', "TEXT DEFAULT ''");

  ensureColumn('suppliers', 'rating', 'REAL');
  ensureColumn('suppliers', 'rating_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('suppliers', 'distance_km', 'REAL');
  ensureColumn('suppliers', 'contact_person', "TEXT DEFAULT ''");

  ensureColumn('purchase_requests', 'driver_name', "TEXT DEFAULT ''");
  ensureColumn('purchase_requests', 'vehicle_number', "TEXT DEFAULT ''");
  ensureColumn('purchase_requests', 'delivery_slot', "TEXT DEFAULT ''");
  ensureColumn('purchase_requests', 'payment_status', "TEXT NOT NULL DEFAULT 'Pending'");
  ensureColumn('purchase_requests', 'payment_method', "TEXT DEFAULT ''");
  ensureColumn('purchase_requests', 'paid_amount', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('purchase_requests', 'counter_offer_json', 'TEXT');
  ensureColumn('purchase_requests', 'urgency', "TEXT DEFAULT 'Normal'");

  db.exec(`
    CREATE TABLE IF NOT EXISTS preferred_brands (
      category_or_item TEXT PRIMARY KEY,
      preferred_brand TEXT NOT NULL,
      inventory_id TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      purchase_request_id TEXT,
      shop_id TEXT,
      shop_name TEXT NOT NULL DEFAULT 'Sri Lakshmi Kirana',
      supplier_id TEXT,
      supplier_name TEXT NOT NULL DEFAULT '',
      direction TEXT NOT NULL DEFAULT 'shopkeeper_to_supplier',
      amount REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'UPI',
      status TEXT NOT NULL DEFAULT 'Pending',
      reference_number TEXT DEFAULT '',
      gateway_provider TEXT NOT NULL DEFAULT 'manual',
      gateway_order_id TEXT DEFAULT '',
      gateway_payment_id TEXT DEFAULT '',
      verified_by_server INTEGER NOT NULL DEFAULT 0,
      verified_by_role TEXT DEFAULT '',
      idempotency_key TEXT UNIQUE,
      notes TEXT DEFAULT '',
      receipt_number TEXT DEFAULT '',
      created_by_role TEXT NOT NULL DEFAULT 'shopkeeper',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS payment_webhooks_log (
      webhook_id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS whatsapp_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      role TEXT NOT NULL DEFAULT 'shopkeeper',
      phone_number TEXT NOT NULL UNIQUE,
      display_name TEXT DEFAULT '',
      opted_in INTEGER NOT NULL DEFAULT 1,
      notify_order_updates INTEGER NOT NULL DEFAULT 1,
      notify_payments INTEGER NOT NULL DEFAULT 1,
      notify_low_stock INTEGER NOT NULL DEFAULT 1,
      notify_dispatch INTEGER NOT NULL DEFAULT 1,
      preferred_language TEXT NOT NULL DEFAULT 'te-IN',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS whatsapp_messages (
      id TEXT PRIMARY KEY,
      wa_message_id TEXT UNIQUE,
      user_id TEXT,
      role TEXT NOT NULL DEFAULT 'shopkeeper',
      phone_number TEXT NOT NULL,
      direction TEXT NOT NULL,
      message_text TEXT NOT NULL,
      template_name TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'received',
      error_message TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      inventory_id TEXT,
      brand TEXT NOT NULL DEFAULT '',
      item_name TEXT NOT NULL,
      previous_qty REAL NOT NULL DEFAULT 0,
      updated_qty REAL NOT NULL DEFAULT 0,
      delta REAL NOT NULL DEFAULT 0,
      action_type TEXT NOT NULL,
      actor_role TEXT NOT NULL DEFAULT 'shopkeeper',
      actor_name TEXT NOT NULL DEFAULT '',
      related_id TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_stock_movements_inv ON stock_movements(inventory_id);
    CREATE INDEX IF NOT EXISTS idx_payments_pr ON payments(purchase_request_id);
    CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
    CREATE INDEX IF NOT EXISTS idx_wa_phone ON whatsapp_accounts(phone_number);
    CREATE INDEX IF NOT EXISTS idx_wa_msgs_phone ON whatsapp_messages(phone_number);
    CREATE INDEX IF NOT EXISTS idx_inventory_brand ON inventory(brand);
    CREATE INDEX IF NOT EXISTS idx_inventory_category ON inventory(category);
    CREATE INDEX IF NOT EXISTS idx_inventory_sku ON inventory(sku);
    CREATE INDEX IF NOT EXISTS idx_supcat_supplier ON supplier_catalog(supplier_id);
    CREATE INDEX IF NOT EXISTS idx_supcat_inv ON supplier_catalog(inventory_id);
  `);

  seedInitialData();
  ensureExtendedKiranaFeatures();
  ensurePaymentsAndWhatsApp();
  initEcosystemSchema({ db, ensureColumn, hashSeedPassword, recordStockMovement, emitRealtimeEvent });
}

function seedInitialData(): void {
  const now = new Date().toISOString();

  const defaultSettings: Record<string, string> = {
    shop_name: 'Sri Lakshmi Kirana',
    owner_name: 'Ramesh Gupta',
    owner_phone: '+91 98480 22334',
    shop_location: 'Madhapur, Hyderabad',
    business_category: 'Kirana & Supermarket',
    currency: 'INR',
    default_unit: 'kg',
    account_email: 'ramesh@srilakshmikirana.in',
    default_language: 'en-IN',
    ui_language: 'en-IN',
    input_language: 'en-IN',
    spoken_language: 'en-IN',
    supported_languages: JSON.stringify(['te-IN', 'en-IN', 'hi-IN', 'ta-IN', 'mr-IN']),
    auto_language_detect: 'true',
    voice_name: 'Aoede',
    speaking_style: 'Warm',
    speaking_speed: 'Normal',
    voice_output_enabled: 'true',
    auto_play_speech: 'true',
    preferred_mic_id: '',
    preferred_speaker_id: '',
    onboarding_completed: 'false',
    response_style: 'Short',
    greeting_preference: 'Namaskaram! How can I help your shop today?',
    autonomy_mode: 'trusted',
    theme_mode: 'light',
    accent_colour: 'blue',
    text_size: 'normal',
    density: 'comfortable',
    animations_enabled: 'true',
    dashboard_layout: JSON.stringify({
      order: ['summary', 'hero', 'alerts', 'activity'],
      hidden: [],
    }),
    save_conversation_history: 'true',
    live_model: process.env.GEMINI_LIVE_MODEL || 'gemini-2.5-flash-native-audio-preview-12-2025',
    reasoning_model: process.env.GEMINI_REASONING_MODEL || 'gemini-3.5-flash-lite',
    barge_in_enabled: 'true',
    low_stock_alerts_enabled: 'true',
    out_of_stock_alerts_enabled: 'true',
    demand_forecast_alerts_enabled: 'true',
    purchase_updates_enabled: 'true',
    purchase_confirmations_enabled: 'true',
    daily_summary_enabled: 'false',
    default_min_stock_threshold: '10',
    supplier_preference_mode: 'balanced',
    sales_allow_override: 'false',
    supplier_channel_mode: 'simulated',
    max_single_order_qty: '500',
  };

  const insertSetting = db.prepare(`
    INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
  `);
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, v, now);
  }
  db.prepare(
    `UPDATE app_settings SET value = ?, updated_at = ? WHERE key = 'reasoning_model' AND value = 'gemini-2.5-flash'`
  ).run(process.env.GEMINI_REASONING_MODEL || 'gemini-3.5-flash-lite', now);
  db.prepare(`UPDATE app_settings SET value = 'Sri Lakshmi Kirana', updated_at = ? WHERE key = 'shop_name' AND value LIKE '%Sri Lakshmi Kirana & General Store%'`).run(now);
  db.prepare(`UPDATE users SET org_name = 'Sri Lakshmi Kirana' WHERE org_name LIKE '%Sri Lakshmi Kirana & General Store%'`).run();
  db.prepare(`UPDATE receivers SET shop_name = 'Sri Lakshmi Kirana' WHERE shop_name LIKE '%Sri Lakshmi Kirana & General Store%'`).run();
  db.prepare(`UPDATE payments SET shop_name = 'Sri Lakshmi Kirana' WHERE shop_name LIKE '%Sri Lakshmi Kirana & General Store%'`).run();
  db.prepare(`UPDATE purchase_requests SET receiver_name = 'Sri Lakshmi Kirana' WHERE receiver_name LIKE '%Sri Lakshmi Kirana & General Store%'`).run();
  db.prepare(`UPDATE purchase_requests SET delivery_address = REPLACE(delivery_address, 'Sri Lakshmi Kirana & General Store', 'Sri Lakshmi Kirana') WHERE delivery_address LIKE '%Sri Lakshmi Kirana & General Store%'`).run();
  db.prepare(`UPDATE notifications SET message = REPLACE(message, 'Sri Lakshmi Kirana & General Store', 'Sri Lakshmi Kirana') WHERE message LIKE '%Sri Lakshmi Kirana & General Store%'`).run();
  db.prepare(`UPDATE whatsapp_accounts SET display_name = 'Ramesh Gupta · Sri Lakshmi Kirana' WHERE display_name LIKE '%Sri Lakshmi Kirana & General Store%'`).run();
  db.prepare(`UPDATE activity_log SET details = REPLACE(details, 'Sri Lakshmi Kirana & General Store', 'Sri Lakshmi Kirana') WHERE details LIKE '%Sri Lakshmi Kirana & General Store%'`).run();
  if (getSetting('ui_language') === 'en-IN' && getSetting('input_language') === 'te-IN') {
    setSetting('input_language', 'en-IN');
    setSetting('spoken_language', 'en-IN');
    setSetting('default_language', 'en-IN');
  }

  // Seed Receivers (Demo default shop receiver + second branch for voice destination switching)
  const recCount = (db.prepare('SELECT COUNT(*) as cnt FROM receivers WHERE deleted_at IS NULL').get() as { cnt: number }).cnt;
  if (recCount === 0) {
    const insertRec = db.prepare(`
      INSERT OR IGNORE INTO receivers (
        id, receiver_name, shop_name, phone, alternate_phone, email, address_line, landmark,
        city, district, state, pin_code, delivery_instructions, preferred_delivery_time,
        contact_preference, is_default, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    insertRec.run(
      'REC-01',
      'Ramesh Gupta',
      'Sri Lakshmi Kirana',
      '9848022334',
      '9848022335',
      'ramesh@srilakshmikirana.in',
      'Plot 18, Ayyappa Society Main Road, Madhapur',
      'Near Metro Pillar 1742',
      'Hyderabad',
      'Rangareddy',
      'Telangana',
      '500081',
      'Unload dry staples near side shutter; call 15 mins before arrival.',
      '8:00 AM - 12:00 PM',
      'WhatsApp & Call',
      1,
      now,
      now
    );
    insertRec.run(
      'REC-02',
      'Lakshmi Rice Mill',
      'Lakshmi Rice Mill — Wholesale Mill & Godown',
      '9849155442',
      '',
      'dispatch@lakshmiricemill.in',
      'Plot 42, Rice Mill Industrial Estate, Miryalaguda Road',
      'Near Grain Market Gate',
      'Vijayawada',
      'NTR District',
      'Andhra Pradesh',
      '520002',
      'Mill dispatch counter; verify gunny bag weight.',
      '9:00 AM - 3:00 PM',
      'WhatsApp & Call',
      0,
      now,
      now
    );
    insertRec.run(
      'REC-03',
      'Balaji Godown',
      'Balaji Godown & Express Bulk Hub',
      '9701244889',
      '',
      'ops@balajigodown.in',
      'Shed 7, Industrial Estate, Kukatpally',
      'Opposite Metro Cargo Gate',
      'Hyderabad',
      'Medchal-Malkajgiri',
      'Telangana',
      '500072',
      'Express 4-hour city van dispatch.',
      '7:00 AM - 8:00 PM',
      'WhatsApp & Call',
      0,
      now,
      now
    );
  }

  // Ensure the 3 core Receiver/Godown organizations exist cleanly in suppliers + receivers
  const coreGodowns = [
    {
      id: 'SUP-01',
      name: 'Sri Traders',
      phone: '+91 98490 11220',
      email: 'orders@sritraders.in',
      channel: 'WhatsApp',
      location: 'Begum Bazar, Hyderabad',
      deliveryInfo: '6 hours · Same-day dispatch',
      notes: 'Staples, grains, pulses, atta, sugar & spices wholesale',
    },
    {
      id: 'SUP-07',
      name: 'Lakshmi Rice Mill',
      phone: '+91 98491 55442',
      email: 'dispatch@lakshmiricemill.in',
      channel: 'WhatsApp',
      location: 'Miryalaguda / Vijayawada Highway',
      deliveryInfo: '18 hours · Lowest wholesale mill pricing',
      notes: 'Sona Masoori rice, idli rice & paddy mill direct',
    },
    {
      id: 'SUP-08',
      name: 'Balaji Godown',
      phone: '+91 97012 44889',
      email: 'ops@balajigodown.in',
      channel: 'WhatsApp',
      location: 'Kukatpally, Hyderabad',
      deliveryInfo: '4 hours · Fastest express delivery',
      notes: 'Fast-moving kirana bulk staples & edible oils godown',
    },
  ];
  const upsertSup = db.prepare(`
    INSERT OR IGNORE INTO suppliers (id, name, phone, email, channel, location, delivery_info, notes, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const g of coreGodowns) {
    upsertSup.run(g.id, g.name, g.phone, g.email, g.channel, g.location, g.deliveryInfo, g.notes, now);
  }
  // Ensure REC-03 Balaji Godown exists even on previously seeded DBs
  db.prepare(`
    INSERT OR IGNORE INTO receivers (
      id, receiver_name, shop_name, phone, alternate_phone, email, address_line, landmark,
      city, district, state, pin_code, delivery_instructions, preferred_delivery_time,
      contact_preference, is_default, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'WhatsApp & Call', 0, 1, ?, ?)
  `).run(
    'REC-03',
    'Balaji Godown',
    'Balaji Godown & Express Bulk Hub',
    '9701244889',
    'ops@balajigodown.in',
    'Shed 7, Industrial Estate, Kukatpally',
    'Opposite Metro Cargo Gate',
    'Hyderabad',
    'Medchal-Malkajgiri',
    'Telangana',
    '500072',
    'Express 4-hour city van dispatch.',
    '7:00 AM - 8:00 PM',
    now,
    now
  );

  // Seed Suppliers
  const insertSupplier = db.prepare(`
    INSERT OR IGNORE INTO suppliers (id, name, phone, email, channel, location, delivery_info, notes, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const s of SEED_SUPPLIERS) {
    insertSupplier.run(s.id, s.name, s.phone, s.email, s.channel, s.location, s.deliveryInfo, s.notes, now);
  }

  // Seed Brands (Food brands carry honest Unverified FSSAI status; zero invented licence numbers)
  const insertBrand = db.prepare(`
    INSERT OR IGNORE INTO brands (id, name, manufacturer, parent_company, category_focus, is_food, fssai_status, fssai_source, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'https://foscos.fssai.gov.in/', 1, ?)
  `);
  for (const b of SEED_BRANDS) {
    insertBrand.run(
      b.id,
      b.name,
      b.manufacturer,
      b.parentCompany,
      b.categoryFocus,
      b.isFood ? 1 : 0,
      b.isFood ? 'Unverified' : 'Not Applicable',
      now
    );
  }

  // Upgrade or seed full 155+ SKU kirana/supermarket catalogue
  const existingSkuCount = (db.prepare('SELECT COUNT(*) as cnt FROM inventory WHERE sku IS NOT NULL').get() as { cnt: number }).cnt;
  if (existingSkuCount < 50) {
    const insertInv = db.prepare(`
      INSERT OR IGNORE INTO inventory (
        id, sku, barcode, name, brand, manufacturer, category, subcategory, variant, pack_size, unit,
        local_names, description, quantity, min_stock, max_stock, suggested_reorder_qty,
        purchase_price, selling_price, supplier_id, is_food, fssai_licence, fssai_status,
        catalogue_source, verification_status, is_demo, updated_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'demo_seed', 'demo_illustrative', 1, ?)
    `);

    const insertSupCat = db.prepare(`
      INSERT OR IGNORE INTO supplier_catalog (
        id, supplier_id, inventory_id, brand, product_name, variant, pack_size, unit,
        moq, purchase_rate, in_stock, is_demo, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)
    `);

    db.exec('BEGIN');
    try {
      for (const p of SEED_PRODUCTS) {
        const invId = p.sku.replace('VV-SKU-', 'INV-');
        insertInv.run(
          invId,
          p.sku,
          p.name,
          p.brand,
          p.manufacturer,
          p.category,
          p.subcategory,
          p.variant,
          p.packSize,
          p.unit,
          p.localNames,
          `${p.brand} ${p.name} (${p.variant}, ${p.packSize})`,
          p.quantity,
          p.minStock,
          p.maxStock,
          p.reorderQty,
          p.purchasePrice,
          p.sellingPrice,
          p.supplierId,
          p.isFood ? 1 : 0,
          p.isFood ? 'Unverified' : 'Not Applicable',
          now
        );

        insertSupCat.run(
          `SC-${p.supplierId}-${invId}`,
          p.supplierId,
          invId,
          p.brand,
          p.name,
          p.variant,
          p.packSize,
          p.unit,
          2,
          p.purchasePrice,
          now
        );

        if (p.altSupplierId) {
          insertSupCat.run(
            `SC-${p.altSupplierId}-${invId}`,
            p.altSupplierId,
            invId,
            p.brand,
            p.name,
            p.variant,
            p.packSize,
            p.unit,
            3,
            Math.round(p.purchasePrice * 1.02),
            now
          );
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  // Align Rice (INV-0006) min_stock = 10 cleanly for demo scenario & ensure 3-godown comparison offers exist
  db.prepare(`UPDATE inventory SET min_stock = 10 WHERE id = 'INV-0006' AND min_stock = 15`).run();
  // Seed realistic supplier comparison offers (cheapest vs fastest) on Rice & Atta
  const riceCompOffers = [
    { id: 'SC-SUP-01-INV-0006', sup: 'SUP-01', inv: 'INV-0006', rate: 52, leadDays: 1, hours: 6, brand: 'Sri Kirana Loose', prod: 'Sona Masoori Rice', varName: 'Sona Masoori', pack: '1 kg', unit: 'kg' },
    { id: 'SC-SUP-07-INV-0006', sup: 'SUP-07', inv: 'INV-0006', rate: 48, leadDays: 1, hours: 18, brand: 'Sri Kirana Loose', prod: 'Sona Masoori Rice', varName: 'Sona Masoori', pack: '1 kg', unit: 'kg' },
    { id: 'SC-SUP-08-INV-0006', sup: 'SUP-08', inv: 'INV-0006', rate: 54, leadDays: 1, hours: 4, brand: 'Sri Kirana Loose', prod: 'Sona Masoori Rice', varName: 'Sona Masoori', pack: '1 kg', unit: 'kg' },
    { id: 'SC-SUP-08-INV-0001', sup: 'SUP-08', inv: 'INV-0001', rate: 259, leadDays: 1, hours: 4, brand: 'Aashirvaad', prod: 'Select Atta', varName: 'Select', pack: '5 kg', unit: 'packets' },
    { id: 'SC-SUP-07-INV-0001', sup: 'SUP-07', inv: 'INV-0001', rate: 249, leadDays: 2, hours: 20, brand: 'Aashirvaad', prod: 'Select Atta', varName: 'Select', pack: '5 kg', unit: 'packets' },
  ];
  const upsertCatalogComp = db.prepare(`
    INSERT INTO supplier_catalog (id, supplier_id, inventory_id, brand, product_name, variant, pack_size, unit, moq, purchase_rate, lead_time_days, delivery_hours, in_stock, is_demo, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 1, 1, ?)
    ON CONFLICT(id) DO UPDATE SET purchase_rate = excluded.purchase_rate, lead_time_days = excluded.lead_time_days, delivery_hours = excluded.delivery_hours
  `);
  for (const o of riceCompOffers) {
    upsertCatalogComp.run(o.id, o.sup, o.inv, o.brand, o.prod, o.varName, o.pack, o.unit, o.rate, o.leadDays, o.hours, now);
  }

  // Seed sample near-expiry batch dates on 2 perishable items (Tier 2 Expiry Tracking)
  const soonDate = new Date(Date.now() + 9 * 86400000).toISOString().slice(0, 10);
  const laterDate = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
  db.prepare(`UPDATE inventory SET batch_number = 'AMUL-26B', expiry_date = ? WHERE id = 'INV-0087' AND (expiry_date IS NULL OR expiry_date = '')`).run(soonDate);
  db.prepare(`UPDATE inventory SET batch_number = 'BRIT-26M', expiry_date = ? WHERE id = 'INV-0092' AND (expiry_date IS NULL OR expiry_date = '')`).run(laterDate);

  // Seed Demo Role-Based Accounts (Shopkeeper + Receiver/Godown Portal)
  const demoUsersCount = (db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }).cnt;
  if (demoUsersCount === 0) {
    const pwHash = hashSeedPassword('Demo@123');
    const insUser = db.prepare(`
      INSERT OR IGNORE INTO users (id, email, password_hash, role, display_name, org_name, supplier_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insUser.run('USR-SHOP-1', 'shopkeeper@demo.com', pwHash, 'shopkeeper', 'Ramesh Gupta', 'Sri Lakshmi Kirana', null, now);
    insUser.run('USR-REC-1', 'receiver@demo.com', pwHash, 'receiver', 'Sri Traders Godown Manager', 'Sri Traders & Linked Godowns', null, now);
    insUser.run('USR-REC-2', 'lakshmi.mill@demo.com', pwHash, 'receiver', 'Lakshmi Rice Mill Dispatch', 'Lakshmi Rice Mill', 'SUP-07', now);
    insUser.run('USR-REC-3', 'balaji.godown@demo.com', pwHash, 'receiver', 'Balaji Godown Ops', 'Balaji Godown', 'SUP-08', now);
  }

  // Seed 30-day realistic sales history (supports Smart Reorder Suggestions & Analytics)
  const salesCount = (db.prepare('SELECT COUNT(*) as cnt FROM sales_log').get() as { cnt: number }).cnt;
  if (salesCount === 0) {
    const insSale = db.prepare(`
      INSERT INTO sales_log (id, inventory_id, brand, item_name, variant, pack_size, quantity, unit, unit_price, total_amount, customer_name, source, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'seed', ?)
    `);
    const sampleSales = [
      { inv: 'INV-0006', brand: 'Sri Kirana Loose', name: 'Sona Masoori Rice', varName: 'Sona Masoori', pack: '1 kg', qty: 18, unit: 'kg', price: 62, cust: 'Walk-in Customers', daysAgo: 20 },
      { inv: 'INV-0006', brand: 'Sri Kirana Loose', name: 'Sona Masoori Rice', varName: 'Sona Masoori', pack: '1 kg', qty: 17, unit: 'kg', price: 62, cust: 'Hostel Mess Order', daysAgo: 7 },
      { inv: 'INV-0001', brand: 'Aashirvaad', name: 'Select Atta', varName: 'Select', pack: '5 kg', qty: 12, unit: 'packets', price: 295, cust: 'Regular Customers', daysAgo: 12 },
      { inv: 'INV-0037', brand: 'Fortune', name: 'Sunlite Refined Sunflower Oil', varName: 'Sunlite', pack: '1 L', qty: 16, unit: 'packets', price: 155, cust: 'Retail Counter', daysAgo: 9 },
      { inv: 'INV-0087', brand: 'Amul', name: 'Pasteurised Butter', varName: 'Salted', pack: '100 g', qty: 14, unit: 'packs', price: 58, cust: 'Morning Bakery Buyers', daysAgo: 4 },
      { inv: 'INV-0002', brand: 'Sri Kirana Loose', name: 'Sugar', varName: 'Refined', pack: '1 kg', qty: 24, unit: 'kg', price: 46, cust: 'Daily Sales', daysAgo: 5 },
    ];
    sampleSales.forEach((s, idx) => {
      const ts = new Date(Date.now() - s.daysAgo * 86400000).toISOString();
      insSale.run(
        `SAL-SEED-${idx + 1}`,
        s.inv,
        s.brand,
        s.name,
        s.varName,
        s.pack,
        s.qty,
        s.unit,
        s.price,
        s.qty * s.price,
        s.cust,
        ts
      );
    });
  }

  // Seed initial Khata entries
  const khataCount = (db.prepare('SELECT COUNT(*) as cnt FROM khata_ledger').get() as { cnt: number }).cnt;
  if (khataCount === 0) {
    const insKhata = db.prepare(`
      INSERT INTO khata_ledger (id, customer_name, phone, amount, entry_type, note, status, created_at)
      VALUES (?, ?, ?, ?, 'udhar', ?, 'Pending', ?)
    `);
    insKhata.run('KH-101', 'Srinivas Rao', '9848011223', 450, 'Monthly groceries balance', new Date(Date.now() - 3 * 86400000).toISOString());
    insKhata.run('KH-102', 'Padma Garu', '9849077665', 280, 'Toor dal & cooking oil', new Date(Date.now() - 86400000).toISOString());
  }

  // Seed initial notifications
  const notifCount = (db.prepare('SELECT COUNT(*) as cnt FROM notifications').get() as { cnt: number }).cnt;
  if (notifCount === 0) {
    createNotification({
      targetRole: 'shopkeeper',
      eventType: 'low_stock',
      title: 'Low Stock Alert: Sona Masoori Rice',
      message: '6 kg left (minimum 10 kg). Recommended reorder: 20 kg.',
    });
    createNotification({
      targetRole: 'receiver',
      eventType: 'system_ready',
      title: 'Receiver Portal Connected',
      message: 'Incoming shopkeeper orders appear here live for Accept, Dispatch (+OTP), and Delivery.',
    });
  }

  // Seed initial purchase order & alerts only if activity_log is empty
  const actCount = (db.prepare('SELECT COUNT(*) as cnt FROM activity_log').get() as { cnt: number }).cnt;
  if (actCount === 0) {
    const oneHourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
    const fiftyMinAgo = new Date(Date.now() - 3000 * 1000).toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO purchase_requests (
        id, inventory_id, brand, item_name, variant, pack_size, quantity, unit, total_measure,
        supplier_id, supplier_name, unit_price, total_amount, status, source,
        supplier_notification_status, notes, is_demo, created_at, updated_at, confirmed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
    ).run(
      'PR-1001',
      'INV-0024',
      'Tata Sampann',
      'Unpolished Toor Dal',
      'Unpolished',
      '1 kg',
      15,
      'packets',
      '15 kg',
      'SUP-01',
      'Sri Traders',
      148,
      2220,
      'Confirmed',
      'demo_voice',
      'simulated_sent',
      'Seeded demo order for Tata Sampann Toor Dal',
      oneHourAgo,
      fiftyMinAgo,
      fiftyMinAgo
    );

    const insertLog = db.prepare(`
      INSERT OR IGNORE INTO activity_log (id, event_type, title, details, item_name, request_id, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertLog.run(
      'ACT-D01',
      'low_stock_alert',
      'Low Stock: Aashirvaad Select Atta (5 kg)',
      '4 packets left — below minimum 8 packets',
      'Select Atta',
      null,
      oneHourAgo
    );
    insertLog.run(
      'ACT-D02',
      'low_stock_alert',
      'Low Stock: Fortune Sunlite Sunflower Oil (1 L)',
      '3 packets left — below minimum 10 packets',
      'Sunlite Refined Sunflower Oil',
      null,
      oneHourAgo
    );
    insertLog.run(
      'ACT-D03',
      'purchase_confirmed',
      'Purchase Confirmed: PR-1001',
      'Confirmed 15 packets Tata Sampann Unpolished Toor Dal (1 kg) to Sri Traders (Simulated)',
      'Unpolished Toor Dal',
      'PR-1001',
      fiftyMinAgo
    );
  }
}

export function getSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(key, value, now);
}

export function getGeminiApiKey(): string | null {
  const envKey = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim();
  return envKey || null;
}

export function computeStockStatus(quantity: number, minStock: number): 'Available' | 'Low Stock' | 'Out of Stock' {
  if (quantity <= 0) return 'Out of Stock';
  if (quantity < minStock) return 'Low Stock';
  return 'Available';
}

export function validateIndianPhone(raw: string): { valid: boolean; normalized: string; error?: string } {
  const digits = String(raw || '').replace(/[\s\-()]/g, '');
  const stripped = digits.startsWith('+91') ? digits.slice(3) : digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits;
  if (!/^[6-9]\d{9}$/.test(stripped)) {
    return { valid: false, normalized: stripped, error: 'Enter a valid 10-digit Indian mobile number starting with 6-9.' };
  }
  return { valid: true, normalized: stripped };
}

export function validateIndianPinCode(raw: string): { valid: boolean; normalized: string; error?: string } {
  const pin = String(raw || '').trim();
  if (!/^[1-9]\d{5}$/.test(pin)) {
    return { valid: false, normalized: pin, error: 'Enter a valid 6-digit Indian PIN code (e.g. 500081).' };
  }
  return { valid: true, normalized: pin };
}

export function redactSensitiveOtp(text: string): string {
  return String(text || '')
    .replace(/(OTP[:\s]*)\d{4}\b/gi, '$1****')
    .replace(/\bwith OTP \d{4}\b/gi, 'with OTP ****');
}

export function createNotification(params: {
  targetRole: 'shopkeeper' | 'receiver' | 'all';
  eventType: string;
  title: string;
  message: string;
  requestId?: string | null;
}): void {
  const id = `NTF-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO notifications (id, target_role, event_type, title, message, request_id, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(id, params.targetRole, params.eventType, redactSensitiveOtp(params.title), redactSensitiveOtp(params.message), params.requestId ?? null, now);
  emitRealtimeEvent('notification_created', { id, targetRole: params.targetRole, title: redactSensitiveOtp(params.title) });
}

export function logActivity(params: {
  eventType: string;
  title: string;
  details: string;
  itemName?: string | null;
  requestId?: string | null;
  isDemo?: number;
}): void {
  const id = `ACT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO activity_log (id, event_type, title, details, item_name, request_id, is_demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.eventType,
    redactSensitiveOtp(params.title),
    redactSensitiveOtp(params.details),
    params.itemName ?? null,
    params.requestId ?? null,
    params.isDemo ?? 0,
    now
  );
}

export function recordActionHistory(params: {
  instruction: string;
  toolName: string;
  targetTable: string;
  targetId?: string | null;
  previousValue?: unknown;
  updatedValue?: unknown;
  executionResult: string;
  confirmationStatus?: 'executed' | 'confirmed' | 'pending';
  reversible?: boolean;
}): string {
  const id = `AH-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO action_history (
      id, instruction, tool_name, target_table, target_id,
      previous_value_json, updated_value_json, execution_result,
      confirmation_status, reversible, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.instruction,
    params.toolName,
    params.targetTable,
    params.targetId ?? null,
    params.previousValue !== undefined ? JSON.stringify(params.previousValue) : null,
    params.updatedValue !== undefined ? JSON.stringify(params.updatedValue) : null,
    redactSensitiveOtp(params.executionResult),
    params.confirmationStatus ?? 'executed',
    params.reversible ? 1 : 0,
    now
  );
  return id;
}

export interface StockPredictionRow {
  inventory_id: string;
  brand: string;
  name: string;
  variant: string;
  pack_size: string;
  category: string;
  unit: string;
  current_stock: number;
  min_stock: number;
  sold_last_30_days: number;
  sales_records_count: number;
  avg_daily_sales: number;
  supplier_id: string | null;
  supplier_name: string;
  supplier_delivery_days: number;
  days_remaining: number | null;
  expected_stockout_date: string | null;
  recommended_reorder_qty: number;
  prediction_confidence: 'High' | 'Medium' | 'Low';
  urgency: 'Critical' | 'Soon' | 'Healthy' | 'Insufficient Data';
}

export function computeStockPredictions(daysWindow = 10): StockPredictionRow[] {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString();
  const invRows = db
    .prepare(
      `SELECT i.*, s.name as supplier_name,
              COALESCE((SELECT MIN(sc.lead_time_days) FROM supplier_catalog sc WHERE sc.inventory_id = i.id AND sc.in_stock = 1), 1) as lead_days
       FROM inventory i
       LEFT JOIN suppliers s ON i.supplier_id = s.id
       WHERE i.deleted_at IS NULL`
    )
    .all() as Array<Record<string, unknown>>;

  const salesAggRows = db
    .prepare(
      `SELECT inventory_id, COALESCE(SUM(quantity), 0) as sold_qty, COUNT(*) as tx_count
       FROM sales_log
       WHERE inventory_id IS NOT NULL AND created_at >= ?
       GROUP BY inventory_id`
    )
    .all(thirtyDaysAgo) as Array<{ inventory_id: string; sold_qty: number; tx_count: number }>;

  const salesMap = new Map(salesAggRows.map((r) => [r.inventory_id, r]));

  const rows: StockPredictionRow[] = invRows.map((i) => {
    const id = String(i.id);
    const currentStock = Number(i.quantity || 0);
    const minStock = Number(i.min_stock || 0);
    const leadDays = Math.max(1, Number(i.lead_days || 1));
    const agg = salesMap.get(id);
    const sold30 = Number(agg?.sold_qty || 0);
    const txCount = Number(agg?.tx_count || 0);
    const avgDaily = sold30 > 0 ? +(sold30 / 30).toFixed(2) : 0;
    const daysRemaining = avgDaily > 0 ? +(currentStock / avgDaily).toFixed(1) : null;
    const expectedDate =
      daysRemaining !== null ? new Date(Date.now() + daysRemaining * 86400000).toISOString().slice(0, 10) : null;

    const confidence: 'High' | 'Medium' | 'Low' =
      txCount >= 2 || sold30 >= 10 ? 'High' : txCount >= 1 ? 'Medium' : 'Low';

    let urgency: StockPredictionRow['urgency'] = 'Healthy';
    if (currentStock <= 0 || (daysRemaining !== null && daysRemaining <= leadDays)) {
      urgency = 'Critical';
    } else if ((daysRemaining !== null && daysRemaining <= daysWindow) || currentStock < minStock) {
      urgency = 'Soon';
    } else if (avgDaily === 0) {
      urgency = 'Insufficient Data';
    }

    const recommendedReorder =
      avgDaily > 0
        ? Math.max(0, Math.ceil(avgDaily * (leadDays + 14) - currentStock))
        : currentStock < minStock
          ? Math.max(Number(i.suggested_reorder_qty || 10), Math.ceil(minStock * 2 - currentStock))
          : 0;

    return {
      inventory_id: id,
      brand: String(i.brand || 'Generic'),
      name: String(i.name),
      variant: String(i.variant || ''),
      pack_size: String(i.pack_size || ''),
      category: String(i.category || ''),
      unit: String(i.unit || 'kg'),
      current_stock: currentStock,
      min_stock: minStock,
      sold_last_30_days: sold30,
      sales_records_count: txCount,
      avg_daily_sales: avgDaily,
      supplier_id: i.supplier_id ? String(i.supplier_id) : null,
      supplier_name: String(i.supplier_name || 'Unassigned'),
      supplier_delivery_days: leadDays,
      days_remaining: daysRemaining,
      expected_stockout_date: expectedDate,
      recommended_reorder_qty: recommendedReorder,
      prediction_confidence: confidence,
      urgency,
    };
  });

  const rank: Record<StockPredictionRow['urgency'], number> = {
    Critical: 0,
    Soon: 1,
    Healthy: 2,
    'Insufficient Data': 3,
  };
  return rows.sort((a, b) => {
    const rDiff = rank[a.urgency] - rank[b.urgency];
    if (rDiff !== 0) return rDiff;
    const da = a.days_remaining ?? 9999;
    const dbv = b.days_remaining ?? 9999;
    return da - dbv;
  });
}

export interface DemandForecastProduct {
  inventory_id: string;
  brand: string;
  name: string;
  variant: string;
  pack_size: string;
  category: string;
  unit: string;
  current_stock: number;
  safety_stock: number;
  confirmed_incoming_stock: number;
  sold_last_7_days: number;
  sold_last_30_days: number;
  sales_records_count: number;
  estimated_daily_demand: number;
  predicted_demand: number;
  forecast_period_days: number;
  days_remaining: number | null;
  expected_stockout_date: string | null;
  suggested_reorder_qty: number;
  demand_trend: 'Increasing' | 'Decreasing' | 'Stable' | 'Insufficient Data';
  confidence: 'High' | 'Medium' | 'Insufficient Data';
  supplier_id: string | null;
  supplier_name: string;
  lead_time_days: number;
  needs_replenishment: boolean;
}

export interface DemandForecastPayload {
  periodDays: number;
  formula: string;
  summary: {
    increasingCount: number;
    decreasingCount: number;
    replenishmentCount: number;
    insufficientDataCount: number;
    totalExpectedUnits: number;
  };
  weeklyChart: Array<{ label: string; historicalQty: number; predictedDailyQty: number }>;
  products: DemandForecastProduct[];
}

export function computeDemandForecast(periodDays = 7): DemandForecastPayload {
  const safePeriod = periodDays === 14 ? 14 : periodDays === 30 ? 30 : 7;
  const nowMs = Date.now();
  const sevenDaysAgo = new Date(nowMs - 7 * 86400000).toISOString();
  const thirtyDaysAgo = new Date(nowMs - 30 * 86400000).toISOString();

  const invRows = db
    .prepare(
      `SELECT i.*, s.name as supplier_name,
              COALESCE((SELECT MIN(sc.lead_time_days) FROM supplier_catalog sc WHERE sc.inventory_id = i.id AND sc.in_stock = 1), 1) as lead_days
       FROM inventory i
       LEFT JOIN suppliers s ON i.supplier_id = s.id
       WHERE i.deleted_at IS NULL`
    )
    .all() as Array<Record<string, unknown>>;

  const salesRows = db
    .prepare(
      `SELECT inventory_id,
              COALESCE(SUM(quantity), 0) as sold_30d,
              COALESCE(SUM(CASE WHEN created_at >= ? THEN quantity ELSE 0 END), 0) as sold_7d,
              COUNT(*) as tx_count
       FROM sales_log
       WHERE inventory_id IS NOT NULL AND created_at >= ?
       GROUP BY inventory_id`
    )
    .all(sevenDaysAgo, thirtyDaysAgo) as Array<{
    inventory_id: string;
    sold_30d: number;
    sold_7d: number;
    tx_count: number;
  }>;

  const incomingRows = db
    .prepare(
      `SELECT inventory_id, COALESCE(SUM(quantity), 0) as incoming_qty
       FROM purchase_requests
       WHERE inventory_id IS NOT NULL
         AND status IN ('Confirmed', 'Sent', 'Accepted', 'Dispatched', 'Delivered')
       GROUP BY inventory_id`
    )
    .all() as Array<{ inventory_id: string; incoming_qty: number }>;

  const salesMap = new Map(salesRows.map((r) => [r.inventory_id, r]));
  const incomingMap = new Map(incomingRows.map((r) => [r.inventory_id, Number(r.incoming_qty || 0)]));

  const products: DemandForecastProduct[] = invRows.map((i) => {
    const id = String(i.id);
    const currentStock = Number(i.quantity || 0);
    const safetyStock = Number(i.min_stock || 0);
    const leadDays = Math.max(1, Number(i.lead_days || 1));
    const confirmedIncoming = incomingMap.get(id) || 0;

    const sAgg = salesMap.get(id);
    const sold30 = Number(sAgg?.sold_30d || 0);
    const sold7 = Number(sAgg?.sold_7d || 0);
    const txCount = Number(sAgg?.tx_count || 0);

    let estDaily = 0;
    let trend: DemandForecastProduct['demand_trend'] = 'Insufficient Data';
    let confidence: DemandForecastProduct['confidence'] = 'Insufficient Data';

    if (sold30 > 0) {
      const avg30 = sold30 / 30;
      const recentDaily = sold7 > 0 ? sold7 / 7 : avg30;
      // Weighted moving average: recent 7-day pace (60%) + 30-day baseline (40%)
      estDaily = +(recentDaily * 0.6 + avg30 * 0.4).toFixed(2);
      const prior23Daily = Math.max(0, sold30 - sold7) / 23;
      if (sold7 > 0 && prior23Daily > 0) {
        if (recentDaily > prior23Daily * 1.15) trend = 'Increasing';
        else if (recentDaily < prior23Daily * 0.85) trend = 'Decreasing';
        else trend = 'Stable';
      } else {
        trend = 'Stable';
      }
      confidence = txCount >= 2 || sold30 >= 12 ? 'High' : 'Medium';
    }

    const predictedDemand = +(estDaily * safePeriod).toFixed(1);
    const suggestedReorder =
      estDaily > 0
        ? Math.max(0, Math.ceil(predictedDemand + safetyStock - currentStock - confirmedIncoming))
        : currentStock < safetyStock
          ? Math.max(0, Math.ceil(safetyStock * 2 - currentStock - confirmedIncoming))
          : 0;

    const daysRemaining = estDaily > 0 ? +(currentStock / estDaily).toFixed(1) : null;
    const expectedDate =
      daysRemaining !== null ? new Date(nowMs + daysRemaining * 86400000).toISOString().slice(0, 10) : null;

    const needsReplenishment =
      suggestedReorder > 0 && (currentStock < safetyStock || (daysRemaining !== null && daysRemaining <= safePeriod + leadDays));

    return {
      inventory_id: id,
      brand: String(i.brand || 'Generic'),
      name: String(i.name),
      variant: String(i.variant || ''),
      pack_size: String(i.pack_size || ''),
      category: String(i.category || ''),
      unit: String(i.unit || 'kg'),
      current_stock: currentStock,
      safety_stock: safetyStock,
      confirmed_incoming_stock: confirmedIncoming,
      sold_last_7_days: sold7,
      sold_last_30_days: sold30,
      sales_records_count: txCount,
      estimated_daily_demand: estDaily,
      predicted_demand: predictedDemand,
      forecast_period_days: safePeriod,
      days_remaining: daysRemaining,
      expected_stockout_date: expectedDate,
      suggested_reorder_qty: suggestedReorder,
      demand_trend: trend,
      confidence,
      supplier_id: i.supplier_id ? String(i.supplier_id) : null,
      supplier_name: String(i.supplier_name || 'Unassigned'),
      lead_time_days: leadDays,
      needs_replenishment: needsReplenishment,
    };
  });

  // Sort high-confidence / replenishment items first
  products.sort((a, b) => {
    const scoreA = (a.confidence === 'Insufficient Data' ? 1 : 0) * 10000 - a.predicted_demand - (a.needs_replenishment ? 500 : 0);
    const scoreB = (b.confidence === 'Insufficient Data' ? 1 : 0) * 10000 - b.predicted_demand - (b.needs_replenishment ? 500 : 0);
    return scoreA - scoreB;
  });

  const totalDailyForecastUnits = +products.reduce((acc, p) => acc + p.estimated_daily_demand, 0).toFixed(1);
  const weeklyChart: DemandForecastPayload['weeklyChart'] = [];
  for (let d = 6; d >= 0; d--) {
    const dt = new Date(nowMs - d * 86400000).toISOString().slice(0, 10);
    const agg = db
      .prepare(`SELECT COALESCE(SUM(quantity), 0) as q FROM sales_log WHERE substr(created_at, 1, 10) = ?`)
      .get(dt) as { q: number };
    weeklyChart.push({
      label: dt.slice(5),
      historicalQty: Number(agg?.q || 0),
      predictedDailyQty: totalDailyForecastUnits,
    });
  }

  return {
    periodDays: safePeriod,
    formula: 'Predicted Demand = Weighted Daily Sales × Period | Suggested Reorder = Predicted + Safety Stock − Current − Confirmed Incoming',
    summary: {
      increasingCount: products.filter((p) => p.demand_trend === 'Increasing').length,
      decreasingCount: products.filter((p) => p.demand_trend === 'Decreasing').length,
      replenishmentCount: products.filter((p) => p.needs_replenishment).length,
      insufficientDataCount: products.filter((p) => p.confidence === 'Insufficient Data').length,
      totalExpectedUnits: Math.round(products.reduce((acc, p) => acc + p.predicted_demand, 0)),
    },
    weeklyChart,
    products,
  };
}

// ── KIRANA SMART FEATURES: MRP BACKFILL, BABY/STATIONERY SEED, PREFERRED BRANDS, REORDER LIST, PRICING & BEST PRODUCTS ──

export function ensureExtendedKiranaFeatures(): void {
  const now = new Date().toISOString();
  // Backfill MRP safely for seeded demo items missing mrp
  db.prepare(`UPDATE inventory SET mrp = ROUND(selling_price * 1.1, 0) WHERE mrp IS NULL AND selling_price IS NOT NULL AND is_demo = 1`).run();

  // Ensure Baby & Family + Stationery essentials exist idempotently
  const extraItems: Array<[string, string, string, string, string, string, string, number, number, number, number, number]> = [
    ['INV-EX-01', 'Active Baby Diapers (M)', 'Pampers', 'Baby & Family', 'Diapers', '22 pcs', 'packets', 12, 5, 290, 349, 399],
    ['INV-EX-02', 'Baby Soap', "Johnson's", 'Baby & Family', 'Baby Care', '100 g', 'pcs', 14, 6, 48, 58, 65],
    ['INV-EX-03', 'Gentle Baby Wipes', "Johnson's", 'Baby & Family', 'Baby Wipes', '72 pcs', 'packets', 8, 4, 145, 179, 199],
    ['INV-EX-04', 'Fine Carburett Ball Pens', 'Reynolds', 'Stationery & Essentials', 'Pens', '5 pcs', 'packets', 20, 8, 40, 50, 55],
    ['INV-EX-05', 'Platinum Dark Pencils', 'Apsara', 'Stationery & Essentials', 'Pencils', '10 pcs', 'boxes', 16, 6, 42, 55, 60],
    ['INV-EX-06', 'Unruled Long Notebook', 'Classmate', 'Stationery & Essentials', 'Notebooks', '172 pages', 'pcs', 24, 8, 44, 58, 65],
    ['INV-EX-07', 'Safety Matchboxes Pack', 'Home Lite', 'Stationery & Essentials', 'Matchboxes', '10 pcs', 'packets', 30, 10, 14, 20, 22],
    ['INV-EX-08', 'White Household Candles', 'Cycle', 'Stationery & Essentials', 'Candles', '6 pcs', 'packets', 18, 6, 26, 35, 40],
  ];
  const ins = db.prepare(
    `INSERT OR IGNORE INTO inventory (
      id, sku, name, brand, category, subcategory, pack_size, unit, quantity, min_stock,
      purchase_price, selling_price, mrp, supplier_id, is_food, fssai_status, catalogue_source, verification_status, is_demo, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUP-06', 0, 'Not Applicable', 'kirana_seed', 'demo_illustrative', 1, ?)`
  );
  for (const [id, name, brand, cat, sub, pack, unit, qty, minStock, pur, sel, mrp] of extraItems) {
    ins.run(id, `VV-${id}`, name, brand, cat, sub, pack, unit, qty, minStock, pur, sel, mrp, now);
  }

  // Default learned shopkeeper preferred brands (saved & updated whenever shopkeeper confirms orders)
  const defaults: Array<[string, string]> = [
    ['atta', 'Aashirvaad'],
    ['cooking oil', 'Fortune'],
    ['sunflower oil', 'Fortune'],
    ['salt', 'Tata'],
    ['rice', 'India Gate'],
  ];
  const insPref = db.prepare(`INSERT OR IGNORE INTO preferred_brands (category_or_item, preferred_brand, updated_at) VALUES (?, ?, ?)`);
  for (const [key, br] of defaults) {
    insPref.run(key, br, now);
  }
}

export function getPreferredBrands(): Array<{ category_or_item: string; preferred_brand: string; inventory_id: string | null; updated_at: string }> {
  ensureExtendedKiranaFeatures();
  return db.prepare(`SELECT * FROM preferred_brands ORDER BY category_or_item ASC`).all() as Array<{
    category_or_item: string;
    preferred_brand: string;
    inventory_id: string | null;
    updated_at: string;
  }>;
}

export function upsertPreferredBrand(categoryOrItem: string, preferredBrand: string, inventoryId?: string | null): void {
  const key = categoryOrItem.trim().toLowerCase();
  const brand = preferredBrand.trim();
  if (!key || !brand) return;
  db.prepare(
    `INSERT INTO preferred_brands (category_or_item, preferred_brand, inventory_id, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(category_or_item) DO UPDATE SET preferred_brand = excluded.preferred_brand, inventory_id = excluded.inventory_id, updated_at = excluded.updated_at`
  ).run(key, brand, inventoryId || null, new Date().toISOString());
}

export function checkBrandPreference(
  category: string,
  itemName: string,
  selectedBrand: string
): {
  hasUsualBrand: boolean;
  usualBrand: string | null;
  differsFromUsual: boolean;
  warningMessage: string | null;
} {
  ensureExtendedKiranaFeatures();
  const prefs = getPreferredBrands();
  const hay = `${category} ${itemName}`.toLowerCase();
  const match = prefs.find(
    (p) => hay.includes(p.category_or_item) || p.category_or_item === itemName.toLowerCase()
  );
  if (!match) return { hasUsualBrand: false, usualBrand: null, differsFromUsual: false, warningMessage: null };
  const differs = match.preferred_brand.toLowerCase() !== selectedBrand.trim().toLowerCase();
  return {
    hasUsualBrand: true,
    usualBrand: match.preferred_brand,
    differsFromUsual: differs,
    warningMessage: differs
      ? `Your usual brand is ${match.preferred_brand}. You selected ${selectedBrand}. Compare verified quality info, FSSAI status, expiry & price before ordering?`
      : null,
  };
}

export function getSmartReorderList() {
  ensureExtendedKiranaFeatures();
  const forecast = computeDemandForecast(14);
  const prefs = getPreferredBrands();
  const invAll = db
    .prepare(`SELECT i.*, s.name as supplier_name FROM inventory i LEFT JOIN suppliers s ON i.supplier_id = s.id WHERE i.deleted_at IS NULL`)
    .all() as Array<Record<string, unknown>>;
  const invMap = new Map(invAll.map((r) => [String(r.id), r]));

  return forecast.products
    .filter((p) => p.needs_replenishment || p.current_stock <= p.safety_stock)
    .slice(0, 35)
    .map((p) => {
      const inv = invMap.get(p.inventory_id);
      const hay = `${p.category} ${p.name}`.toLowerCase();
      const prefMatch = prefs.find((pr) => hay.includes(pr.category_or_item) || pr.inventory_id === p.inventory_id);
      const preferredBrand = prefMatch?.preferred_brand || p.brand;
      const unitPurchasePrice = inv?.purchase_price != null ? Number(inv.purchase_price) : null;
      const alts = invAll
        .filter((x) => String(x.category) === p.category && String(x.id) !== p.inventory_id)
        .slice(0, 3)
        .map((x) => ({
          inventory_id: String(x.id),
          brand: String(x.brand),
          name: String(x.name),
          pack_size: String(x.pack_size || ''),
          purchase_price: x.purchase_price != null ? Number(x.purchase_price) : null,
          fssai_status: x.is_food === 1 ? (String(x.fssai_status) === 'Verified by Owner' ? 'Verified' : 'Not verified') : 'Not Applicable',
          supplier_name: String(x.supplier_name || 'Unassigned'),
        }));

      const qty = Math.max(1, p.suggested_reorder_qty || Math.max(5, Math.ceil(p.safety_stock * 2 - p.current_stock)));
      return {
        inventory_id: p.inventory_id,
        product_name: `${p.brand} ${p.name}`,
        brand: p.brand,
        preferred_brand: preferredBrand,
        category: p.category,
        pack_size: p.pack_size,
        unit: p.unit,
        current_stock: p.current_stock,
        min_stock: p.safety_stock,
        avg_daily_sales: p.estimated_daily_demand,
        estimated_stockout_date: p.expected_stockout_date,
        suggested_qty: qty,
        preferred_supplier: p.supplier_name,
        supplier_id: p.supplier_id,
        already_ordered_qty: p.confirmed_incoming_stock,
        unit_cost: unitPurchasePrice,
        estimated_purchase_cost: unitPurchasePrice !== null ? +(unitPurchasePrice * qty).toFixed(2) : null,
        alternative_brands: alts,
      };
    });
}

export function getPricingInsights() {
  ensureExtendedKiranaFeatures();
  const rows = db
    .prepare(`SELECT i.*, s.name as supplier_name FROM inventory i LEFT JOIN suppliers s ON i.supplier_id = s.id WHERE i.deleted_at IS NULL ORDER BY i.name ASC`)
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => {
    const cost = r.purchase_price != null ? Number(r.purchase_price) : null;
    const selling = r.selling_price != null ? Number(r.selling_price) : null;
    const mrp = r.mrp != null ? Number(r.mrp) : null;

    const grossProfit = cost !== null && selling !== null ? +(selling - cost).toFixed(2) : null;
    const marginPct = cost !== null && selling !== null && selling > 0 ? +(((selling - cost) / selling) * 100).toFixed(1) : null;

    // Target 18% healthy kirana gross margin, strictly capped <= MRP whenever MRP is known
    let suggestedSelling: number | null = null;
    if (cost !== null && cost > 0) {
      const target = +(cost * 1.18).toFixed(0);
      suggestedSelling = mrp !== null ? Math.min(target, mrp) : target;
    } else if (selling !== null) {
      suggestedSelling = mrp !== null ? Math.min(selling, mrp) : selling;
    }

    const estProfitAtSuggested =
      cost !== null && suggestedSelling !== null ? +(suggestedSelling - cost).toFixed(2) : null;

    return {
      inventory_id: String(r.id),
      brand: String(r.brand),
      name: String(r.name),
      pack_size: String(r.pack_size || ''),
      unit: String(r.unit || 'pcs'),
      category: String(r.category || ''),
      purchase_cost: cost,
      current_selling_price: selling,
      mrp,
      gross_profit_per_unit: grossProfit,
      margin_pct: marginPct,
      suggested_selling_price: suggestedSelling,
      estimated_profit_at_suggested: estProfitAtSuggested,
      above_mrp_prevented: mrp !== null && cost !== null && cost * 1.18 > mrp,
      is_estimate: true,
    };
  });
}

export function getBestProductsToStock() {
  ensureExtendedKiranaFeatures();
  const salesCount = (db.prepare(`SELECT COUNT(*) as c FROM sales_log`).get() as { c: number })?.c || 0;
  const forecast = computeDemandForecast(30);
  const pricing = new Map(getPricingInsights().map((p) => [p.inventory_id, p]));
  const invRows = db
    .prepare(`SELECT i.*, s.name as supplier_name FROM inventory i LEFT JOIN suppliers s ON i.supplier_id = s.id WHERE i.deleted_at IS NULL`)
    .all() as Array<Record<string, unknown>>;
  const invMap = new Map(invRows.map((r) => [String(r.id), r]));
  const todayStr = new Date().toISOString().slice(0, 10);

  const scored = forecast.products
    .map((f) => {
      const inv = invMap.get(f.inventory_id);
      const pr = pricing.get(f.inventory_id);
      const exp = String(inv?.expiry_date || '');
      if (exp && exp < todayStr) return null; // Never recommend expired SKUs
      const margin = pr?.margin_pct ?? 12;
      const hasSupplier = Boolean(f.supplier_id);
      const velocityScore = f.sold_last_30_days * 2.5 + (f.needs_replenishment ? 8 : 0);
      const balancedScore = velocityScore + Math.min(margin, 25) * 0.6 + (hasSupplier ? 10 : 0);

      return {
        inventory_id: f.inventory_id,
        brand: f.brand,
        name: f.name,
        category: f.category,
        pack_size: f.pack_size,
        unit: f.unit,
        current_stock: f.current_stock,
        sold_last_30_days: f.sold_last_30_days,
        gross_margin_pct: pr?.margin_pct ?? null,
        purchase_cost: pr?.purchase_cost ?? null,
        mrp: pr?.mrp ?? null,
        supplier_name: f.supplier_name,
        fssai_status:
          inv?.is_food === 1
            ? String(inv.fssai_status) === 'Verified by Owner'
              ? 'Verified'
              : 'Not verified'
            : 'Not Applicable',
        reason:
          f.sold_last_30_days > 0
            ? `Fast-moving (${f.sold_last_30_days} sold in 30d)${pr?.margin_pct != null ? ` · ~${pr.margin_pct}% gross margin` : ''}`
            : 'General Kirana Catalogue Suggestion (insufficient store sales history)',
        is_general_suggestion: f.sold_last_30_days === 0,
        score: balancedScore,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  return {
    hasSufficientSalesHistory: salesCount >= 5,
    note:
      salesCount >= 5
        ? 'Ranked from store sales velocity, balanced gross margin, verified expiry, and supplier reliability.'
        : 'New shop or limited sales logs: includes clearly labelled General Kirana Catalogue Suggestions alongside recorded sales.',
    recommendations: scored,
  };
}

export function ensurePaymentsAndWhatsApp(): void {
  const now = new Date().toISOString();
  const insSetting = db.prepare(`INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)`);
  insSetting.run('store_upi_id', 'srilakshmikirana@upi', now);
  insSetting.run('receiver_upi_id', 'sritraders@upi', now);
  insSetting.run('whatsapp_business_number', '', now);
  insSetting.run('whatsapp_verify_token', 'vyapaarvoice_wa_verify', now);

  const countPay = (db.prepare(`SELECT COUNT(*) as c FROM payments`).get() as { c: number }).c;
  if (countPay === 0) {
    // Sync initial transactions from existing purchase_requests + seed representative states cleanly
    const paidOrders = db
      .prepare(`SELECT * FROM purchase_requests WHERE COALESCE(paid_amount, 0) > 0 OR payment_status = 'Paid' LIMIT 10`)
      .all() as Array<Record<string, unknown>>;
    const insPay = db.prepare(
      `INSERT OR IGNORE INTO payments (
        id, purchase_request_id, shop_id, shop_name, supplier_id, supplier_name, direction,
        amount, payment_method, status, reference_number, gateway_provider, verified_by_server,
        verified_by_role, idempotency_key, notes, receipt_number, created_by_role, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'shopkeeper_to_supplier', ?, ?, ?, ?, 'manual', ?, ?, ?, ?, ?, 'shopkeeper', ?, ?)`
    );
    let idx = 1;
    for (const po of paidOrders) {
      const amt = Number(po.paid_amount || po.total_amount || 0);
      if (amt <= 0) continue;
      const st = String(po.payment_status) === 'Paid' ? 'Completed' : 'Partially Paid';
        insPay.run(
        `TXN-${1000 + idx}`,
        String(po.id),
        'USER-SHOP-01',
        'Sri Lakshmi Kirana',
        po.supplier_id ? String(po.supplier_id) : null,
        String(po.supplier_name || 'Sri Traders'),
        amt,
        String(po.payment_method || 'UPI'),
        st,
        `UTR${900100 + idx}`,
        st === 'Completed' ? 1 : 0,
        st === 'Completed' ? 'receiver' : '',
        `SEED-TXN-${po.id}`,
        `Synced payment for order ${po.id}`,
        `RCPT-${1000 + idx}`,
        String(po.updated_at || now),
        now
      );
      idx++;
    }

    // Seed baseline pending & completed kirana supplier payments if still empty
    const afterSync = (db.prepare(`SELECT COUNT(*) as c FROM payments`).get() as { c: number }).c;
    if (afterSync === 0) {
      const firstPr = db.prepare(`SELECT id, supplier_id, supplier_name, total_amount FROM purchase_requests WHERE status != 'Cancelled' ORDER BY created_at DESC LIMIT 1`).get() as Record<string, unknown> | undefined;
      insPay.run(
        'TXN-1001',
        firstPr ? String(firstPr.id) : null,
        'USER-SHOP-01',
        'Sri Lakshmi Kirana',
        firstPr?.supplier_id ? String(firstPr.supplier_id) : 'SUP-01',
        firstPr ? String(firstPr.supplier_name) : 'Sri Traders',
        1250,
        'UPI',
        'Completed',
        'UTR4029184421',
        1,
        'receiver',
        'SEED-TXN-1001',
        'Initial settled godown payment',
        'RCPT-1001',
        new Date(Date.now() - 86400000).toISOString(),
        now
      );
      insPay.run(
        'TXN-1002',
        null,
        'USER-SHOP-01',
        'Sri Lakshmi Kirana',
        'SUP-02',
        'Lakshmi Rice Mill',
        950,
        'Bank Transfer',
        'Pending',
        'NEFT882103',
        0,
        '',
        'SEED-TXN-1002',
        'Awaiting godown verification',
        'RCPT-1002',
        new Date(Date.now() - 43200000).toISOString(),
        now
      );
    }
  }

  // Link demo Shopkeeper & Receiver WhatsApp profiles idempotently (respecting role isolation)
  const insWa = db.prepare(
    `INSERT OR IGNORE INTO whatsapp_accounts (id, user_id, role, phone_number, display_name, opted_in, preferred_language, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`
  );
  insWa.run('WA-SHOP-01', 'USER-SHOP-01', 'shopkeeper', '+919848022334', 'Ramesh Gupta (Sri Lakshmi Kirana)', 'te-IN', now, now);
  insWa.run('WA-REC-01', 'USER-REC-01', 'receiver', '+919848011111', 'Sri Traders Godown', 'te-IN', now, now);
}

export function recordStockMovement(input: {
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
}): void {
  const id = `MOV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const delta = +(Number(input.updated_qty) - Number(input.previous_qty)).toFixed(2);
  db.prepare(
    `INSERT INTO stock_movements (
      id, inventory_id, brand, item_name, previous_qty, updated_qty, delta,
      action_type, actor_role, actor_name, related_id, notes, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.inventory_id || null,
    String(input.brand || '').trim(),
    String(input.item_name).trim(),
    Number(input.previous_qty),
    Number(input.updated_qty),
    delta,
    input.action_type,
    input.actor_role || 'shopkeeper',
    input.actor_name || 'Shopkeeper',
    input.related_id || '',
    input.notes || '',
    new Date().toISOString()
  );
}

export function listStockMovements(limit = 100) {
  return db.prepare(`SELECT * FROM stock_movements ORDER BY created_at DESC LIMIT ?`).all(limit);
}
