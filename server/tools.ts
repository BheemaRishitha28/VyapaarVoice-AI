import { Type, type FunctionDeclaration } from '@google/genai';
import { GEMINI_PREBUILT_VOICES, INDIAN_LANGUAGES, resolveLanguageOption, resolveVoiceOption } from './catalog.js';
import {
  checkBrandPreference,
  computeDemandForecast,
  computeStockPredictions,
  computeStockStatus,
  createNotification,
  db,
  emitRealtimeEvent,
  getSetting,
  logActivity,
  recordActionHistory,
  recordStockMovement,
  setSetting,
  upsertPreferredBrand,
  validateIndianPhone,
  validateIndianPinCode,
} from './db.js';
import { extractPackSizeFromText, matchProductDeterministically, searchProductsUnified } from './productMatcher.js';
import { getFinancialReport, listPayments, recordPayment } from './payments.js';
import { allocateFefoBatches, getDailyBusinessSummary } from './ecosystem.js';

export interface ToolContext {
  sessionId: string;
  instruction?: string;
  isDemoMode?: boolean;
  autonomyConfirmed?: boolean;
  onPurchaseUpdated?: (request: Record<string, unknown>) => void;
  onSaleDraftUpdated?: (draft: Record<string, unknown> | null) => void;
  onInventoryUpdated?: () => void;
  onSuppliersUpdated?: () => void;
  onReceiversUpdated?: () => void;
  onGoodsReceivedUpdated?: () => void;
  onPreferencesUpdated?: (settings: Record<string, unknown>) => void;
  onVoiceSwitch?: (voiceName: string) => void;
  onLanguageSwitch?: (languageCode: string) => void;
  onActivityLogged?: () => void;
}

export function detectLanguageFromText(text: string): string {
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te-IN';
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta-IN';
  if (/[\u0980-\u09FF]/.test(text)) return 'bn-BD';
  if (/[\u0A80-\u0AFF]/.test(text)) return 'gu';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn';
  if (/[\u0D00-\u0D7F]/.test(text)) return 'ml';
  if (/[\u0A00-\u0A7F]/.test(text)) return 'pa';
  if (/[\u0B00-\u0B7F]/.test(text)) return 'or';
  if (/[\u0600-\u06FF]/.test(text)) return 'ur';

  if (/\b(entha|undi|unte|lekapothe|cheyyi|cheyyana|avunu|kadu|biyyam|pappu|nune|chakkera|kavali|vachindi|pampu|inka|anna|andi|garu|ledhu|ledu|marchu)\b/i.test(text)) {
    return 'te-IN';
  }
  if (/\b(chawal|kilo|kitna|hai|karo|bhai|chahiye|kam|daal|tel|cheeni|ab|mera|badlo|hatao)\b/i.test(text)) {
    return 'hi-IN';
  }
  return 'en-IN';
}

function checkAutonomyGate(
  toolName: string,
  requiresExplicitConfirmation: boolean,
  explicitFlag: boolean,
  ctx: ToolContext
): Record<string, unknown> | null {
  const mode = getSetting('autonomy_mode') || 'trusted';
  const confirmed = explicitFlag || ctx.autonomyConfirmed === true;

  if (requiresExplicitConfirmation && !confirmed) {
    return {
      executed: false,
      requires_confirmation: true,
      safeguard: 'mandatory',
      message: `Confirmation required before executing ${toolName}. Ask the shop owner for explicit confirmation.`,
    };
  }
  if (mode === 'assist') {
    return {
      executed: false,
      requires_confirmation: true,
      autonomy_mode: 'assist',
      message: `Assist Mode active: propose ${toolName} and get confirmation first.`,
    };
  }
  if (mode === 'confirmation' && !confirmed) {
    return {
      executed: false,
      requires_confirmation: true,
      autonomy_mode: 'confirmation',
      message: `Confirmation Mode active: ask owner confirmation for ${toolName}.`,
    };
  }
  return null;
}

export const vyapaarToolDeclarations: FunctionDeclaration[] = [
  {
    name: 'search_catalogue',
    description: 'Search kirana products by brand, product name, category, pack size, supplier, SKU, barcode, or low-stock/expiring status.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Product/keyword or "low" for low-stock' },
        brand: { type: Type.STRING, description: 'Exact brand filter e.g. Aashirvaad, Amul, Fortune, Britannia, Maggi, Surf Excel' },
        category: { type: Type.STRING, description: 'Category filter e.g. Biscuits, Oils, Grains' },
        supplier: { type: Type.STRING, description: 'Supplier name filter' },
        pack_size: { type: Type.STRING, description: 'Pack size filter e.g. 5 kg, 1 L, 500 g' },
        availability: { type: Type.STRING, description: 'all, low, out, available, or expiring' },
        barcode: { type: Type.STRING, description: 'Exact barcode lookup' },
      },
    },
  },
  {
    name: 'add_inventory_item',
    description: 'Add a new product SKU or add stock to an existing brand/product.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING },
        brand: { type: Type.STRING },
        variant: { type: Type.STRING },
        pack_size: { type: Type.STRING },
        quantity: { type: Type.NUMBER },
        unit: { type: Type.STRING },
        min_stock: { type: Type.NUMBER },
        category: { type: Type.STRING },
        supplier_name: { type: Type.STRING },
      },
      required: ['name', 'quantity', 'unit'],
    },
  },
  {
    name: 'adjust_stock',
    description: 'Increase, decrease, or set stock quantity for an inventory product (supports exact brand/variant/pack size).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        brand: { type: Type.STRING },
        item_name: { type: Type.STRING },
        variant: { type: Type.STRING },
        pack_size: { type: Type.STRING },
        mode: { type: Type.STRING, description: 'add, subtract, or set' },
        quantity: { type: Type.NUMBER },
      },
      required: ['item_name', 'mode', 'quantity'],
    },
  },
  {
    name: 'update_inventory_item',
    description: 'Update item name, description, unit, minimum stock, maximum stock, or reorder quantity.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        brand: { type: Type.STRING },
        item_name: { type: Type.STRING },
        new_name: { type: Type.STRING },
        min_stock: { type: Type.NUMBER },
        max_stock: { type: Type.NUMBER },
        unit: { type: Type.STRING },
        suggested_reorder_qty: { type: Type.NUMBER },
      },
      required: ['item_name'],
    },
  },
  {
    name: 'delete_inventory_item',
    description: 'Archive/remove an inventory item. Requires confirmed=true.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        brand: { type: Type.STRING },
        item_name: { type: Type.STRING },
        confirmed: { type: Type.BOOLEAN },
      },
      required: ['item_name', 'confirmed'],
    },
  },
  {
    name: 'manage_supplier',
    description: 'Search, add, update, delete, or link suppliers to products, or inspect supplier catalogues.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: 'search, add, update, delete, link, or catalog' },
        supplier_name: { type: Type.STRING },
        new_name: { type: Type.STRING },
        phone: { type: Type.STRING },
        channel: { type: Type.STRING },
        location: { type: Type.STRING },
        item_name: { type: Type.STRING },
        brand: { type: Type.STRING },
        confirmed: { type: Type.BOOLEAN },
      },
      required: ['action'],
    },
  },
  {
    name: 'create_purchase_draft',
    description: 'Draft a purchase order matching EXACT brand, variant, pack size, and supplier availability. Never substitutes brands.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        brand: { type: Type.STRING, description: 'Exact brand requested e.g. Aashirvaad, Fortune, Amul, Britannia, Maggi' },
        item_name: { type: Type.STRING, description: 'Product name e.g. Select Atta, Sunflower Oil, Butter' },
        variant: { type: Type.STRING, description: 'Exact variant e.g. Select, Shudh Chakki, Sunlite, Gold' },
        pack_size: { type: Type.STRING, description: 'Exact pack size e.g. 5 kg, 1 L, 500 g' },
        quantity: { type: Type.NUMBER },
        unit: { type: Type.STRING, description: 'packets, cans, bottles, boxes, kg, L' },
        supplier_name: { type: Type.STRING },
        receiver_name: { type: Type.STRING, description: 'Saved receiver/shop name or city e.g. Vijayawada' },
        requested_delivery_date: { type: Type.STRING },
      },
      required: ['item_name', 'quantity'],
    },
  },
  {
    name: 'update_purchase_draft',
    description: 'Update quantity, unit, supplier, or delivery receiver on a pending draft purchase order.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        request_id: { type: Type.STRING },
        quantity: { type: Type.NUMBER },
        unit: { type: Type.STRING },
        supplier_name: { type: Type.STRING },
        receiver_name: { type: Type.STRING, description: 'Receiver name or city e.g. Vijayawada' },
        requested_delivery_date: { type: Type.STRING },
      },
    },
  },
  {
    name: 'list_purchase_orders',
    description: 'List pending, confirmed, or cancelled purchase orders.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: { type: Type.STRING, description: 'all, pending, Confirmed, Cancelled' },
      },
    },
  },
  {
    name: 'confirm_purchase_order',
    description: 'Confirm a purchase order ONLY after explicit owner confirmation (owner_confirmed=true).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        request_id: { type: Type.STRING },
        owner_confirmed: { type: Type.BOOLEAN },
      },
      required: ['owner_confirmed'],
    },
  },
  {
    name: 'cancel_purchase_draft',
    description: 'Cancel a pending purchase draft.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        request_id: { type: Type.STRING },
      },
    },
  },
  {
    name: 'customize_ui_or_settings',
    description: 'Change light/dark/system theme, accent colour, text size, dashboard layout, language, AI voice, speaking style/speed, autonomy mode, or notifications.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        theme_mode: { type: Type.STRING, description: 'light, dark, or system' },
        accent_colour: { type: Type.STRING, description: 'blue, lavender, cyan, emerald, or rose' },
        text_size: { type: Type.STRING, description: 'compact, normal, or large' },
        layout_action: { type: Type.STRING, description: 'move_to_top, hide, show, show_only, reset' },
        layout_widget: { type: Type.STRING, description: 'summary, hero, alerts, activity' },
        language: { type: Type.STRING, description: 'Any of 15 Indian languages or Indian English' },
        ui_language: { type: Type.STRING },
        input_language: { type: Type.STRING },
        spoken_language: { type: Type.STRING },
        voice_preference: { type: Type.STRING, description: 'Voice name or style e.g. Aoede, Charon, soft female, warm' },
        speaking_style: { type: Type.STRING },
        speaking_speed: { type: Type.STRING },
        voice_output_enabled: { type: Type.BOOLEAN },
        auto_play_speech: { type: Type.BOOLEAN },
        response_style: { type: Type.STRING },
        autonomy_mode: { type: Type.STRING, description: 'assist, trusted, or confirmation' },
        low_stock_alerts_enabled: { type: Type.BOOLEAN },
      },
    },
  },
  {
    name: 'manage_receiver',
    description: 'List, add, update, set default, or associate delivery receiver addresses with orders.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: 'list, add, update, set_default, delete, or select_for_order' },
        receiver_name: { type: Type.STRING },
        shop_name: { type: Type.STRING },
        phone: { type: Type.STRING },
        address_line: { type: Type.STRING },
        city: { type: Type.STRING },
        state: { type: Type.STRING },
        pin_code: { type: Type.STRING },
        delivery_instructions: { type: Type.STRING },
        request_id: { type: Type.STRING },
        confirmed: { type: Type.BOOLEAN },
      },
      required: ['action'],
    },
  },
  {
    name: 'record_goods_received',
    description: 'Record goods delivered/received (and any damaged or missing quantity) and update stock ONLY for accepted quantity.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        purchase_request_id: { type: Type.STRING },
        brand: { type: Type.STRING },
        item_name: { type: Type.STRING },
        variant: { type: Type.STRING },
        pack_size: { type: Type.STRING },
        received_qty: { type: Type.NUMBER, description: 'Accepted good quantity added to inventory' },
        damaged_qty: { type: Type.NUMBER },
        missing_qty: { type: Type.NUMBER },
        delivery_otp: { type: Type.STRING, description: '4-digit OTP shared by receiver on dispatch' },
        invoice_ref: { type: Type.STRING },
        delivery_notes: { type: Type.STRING },
      },
    },
  },
  {
    name: 'list_goods_received',
    description: 'View goods received / delivery records (all, today, yesterday, or discrepancies).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        filter: { type: Type.STRING, description: 'all, today, yesterday, discrepancy' },
      },
    },
  },
  {
    name: 'generate_business_report',
    description: 'Generate a real report from stored inventory, purchases, duplicates, or daily activities.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        report_type: { type: Type.STRING, description: 'stock, purchase, daily_activity, duplicates, or business_summary' },
      },
      required: ['report_type'],
    },
  },
  {
    name: 'prepare_sale',
    description: 'Validate and prepare a Quick Sale confirmation draft WITHOUT deducting stock yet. Supports single or multiple items (e.g. "5 Parle-G packets and 2 kg sugar sold").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          description: 'Array of items to sell',
          items: {
            type: Type.OBJECT,
            properties: {
              brand: { type: Type.STRING },
              item_name: { type: Type.STRING },
              quantity: { type: Type.NUMBER },
              unit: { type: Type.STRING },
              unit_price_hint: { type: Type.NUMBER, description: 'Exact price mentioned by shopkeeper e.g. 10 for 10 rupee soap' },
            },
          },
        },
        brand: { type: Type.STRING },
        item_name: { type: Type.STRING },
        quantity: { type: Type.NUMBER },
        unit: { type: Type.STRING },
        unit_price_hint: { type: Type.NUMBER },
        customer_name: { type: Type.STRING },
        override_stock: { type: Type.BOOLEAN },
      },
    },
  },
  {
    name: 'get_daily_summary',
    description: 'Retrieve complete Daily Business Summary (sales, bills, Cash/UPI collections, profit, low stock, expiring batches, pending orders).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'confirm_sale',
    description: 'Confirm a prepared Quick Sale draft after owner confirmation, deducting stock in an atomic DB transaction and preventing duplicates.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        sale_draft_id: { type: Type.STRING },
        owner_confirmed: { type: Type.BOOLEAN },
        override_stock: { type: Type.BOOLEAN },
      },
    },
  },
  {
    name: 'get_sales_summary',
    description: 'Retrieve actual sales totals for today and this week ("Today sales entha?").',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'record_sale',
    description: 'Record a confirmed shop sale, verifying available stock before deducting unless override_stock=true.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        brand: { type: Type.STRING },
        item_name: { type: Type.STRING },
        variant: { type: Type.STRING },
        pack_size: { type: Type.STRING },
        quantity: { type: Type.NUMBER },
        unit: { type: Type.STRING },
        customer_name: { type: Type.STRING },
        override_stock: { type: Type.BOOLEAN },
      },
      required: ['item_name', 'quantity'],
    },
  },
  {
    name: 'compare_suppliers',
    description: 'Compare supplier/godown rates, delivery speed, and smart 30-day reorder suggestion for a product ("cheaper one" or "fastest one").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        item_name: { type: Type.STRING },
        brand: { type: Type.STRING },
        preference: { type: Type.STRING, description: 'cheapest, fastest, or all' },
      },
      required: ['item_name'],
    },
  },
  {
    name: 'record_khata',
    description: 'Record customer credit/udhar ("Ramesh ki 200 udhar add cheyyi"), list dues, or mark a due settled.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: 'add, list, or settle' },
        customer_name: { type: Type.STRING },
        amount: { type: Type.NUMBER },
        phone: { type: Type.STRING },
        note: { type: Type.STRING },
      },
      required: ['action'],
    },
  },
  {
    name: 'generate_invoice',
    description: 'Generate a printable GST-style kirana customer bill/invoice ("Bill ready cheyyi").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customer_name: { type: Type.STRING },
        customer_phone: { type: Type.STRING },
        item_name: { type: Type.STRING },
        quantity: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'get_weekly_summary',
    description: 'Return this week summary: orders placed, stock-outs avoided, sales revenue, and low-stock count.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_demand_forecast',
    description: 'Run Smart Demand Forecasting (7, 14, or 30 days) using weighted historical sales, current stock, safety stock, and confirmed incoming orders.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        period_days: { type: Type.NUMBER, description: '7, 14, or 30 days' },
        item_name: { type: Type.STRING, description: 'Optional specific product name e.g. Sona Masoori Rice' },
        focus: { type: Type.STRING, description: 'all, increasing, or replenish' },
      },
    },
  },
  {
    name: 'predict_stock',
    description: 'Predict which kirana items will run out soon using current stock, average daily sales, and supplier delivery time ("Next week lo ye items ayipoye chance undi?").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        days: { type: Type.NUMBER, description: 'Lookahead days window (default 10)' },
        item_name: { type: Type.STRING, description: 'Optional specific item filter' },
      },
    },
  },
  {
    name: 'get_order_status',
    description: 'Check purchase order status and delivery progress for an order ID or recent orders.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: { type: Type.STRING, description: 'Optional purchase request ID e.g. PR-1001' },
      },
    },
  },
  {
    name: 'get_payment_status',
    description: 'Check pending supplier payments, completed payments, total paid, and outstanding balances.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: { type: Type.STRING, description: 'all, Pending, Completed, Failed' },
        supplier_name: { type: Type.STRING },
      },
    },
  },
  {
    name: 'record_payment',
    description: 'Record a payment to a supplier (Cash, UPI, Bank Transfer). Requires confirmed=true.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        amount: { type: Type.NUMBER },
        supplier_name: { type: Type.STRING },
        order_id: { type: Type.STRING },
        payment_method: { type: Type.STRING, description: 'Cash, UPI, or Bank Transfer' },
        reference_number: { type: Type.STRING },
        confirmed: { type: Type.BOOLEAN },
      },
      required: ['amount', 'confirmed'],
    },
  },
  {
    name: 'undo_last_action',
    description: 'Safely reverse the last reversible inventory, supplier, draft, or settings change.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action_id: { type: Type.STRING },
      },
    },
  },
];

function getSettingsSnapshot(): Record<string, unknown> {
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{ key: string; value: string }>;
  const out: Record<string, unknown> = {};
  for (const r of rows) {
    if (['gemini_api_key_secret', 'live_model', 'reasoning_model'].includes(r.key)) continue;
    if (r.key === 'supported_languages' || r.key === 'dashboard_layout') {
      try {
        out[r.key] = JSON.parse(r.value);
      } catch {
        out[r.key] = r.value;
      }
    } else {
      out[r.key] = r.value;
    }
  }
  return out;
}

function computeTotalMeasure(qty: number, unit: string, packSize: string): string {
  const m = packSize.match(/^(\d+(?:\.\d+)?)\s*(kg|g|l|ml)/i);
  if (!m) return `${qty} ${unit}`;
  const perPack = Number(m[1]);
  const pUnit = m[2].toLowerCase();
  if (['packets', 'packs', 'cans', 'bottles', 'jars', 'boxes', 'loaves', 'bars', 'pouches'].includes(unit.toLowerCase())) {
    const total = +(qty * perPack).toFixed(2);
    if (pUnit === 'g' && total >= 1000) return `${total / 1000} kg`;
    if (pUnit === 'ml' && total >= 1000) return `${total / 1000} L`;
    return `${total} ${m[2]}`;
  }
  return `${qty} ${unit}`;
}

function resolveReceiverRecord(nameOrCityOrId?: string): Record<string, unknown> | null {
  const clean = (nameOrCityOrId || '').trim();
  if (clean) {
    const byHint = db
      .prepare(
        `SELECT * FROM receivers
         WHERE deleted_at IS NULL
           AND (LOWER(id) = LOWER(?) OR LOWER(receiver_name) LIKE LOWER(?) OR LOWER(shop_name) LIKE LOWER(?) OR LOWER(city) LIKE LOWER(?) OR LOWER(address_line) LIKE LOWER(?))
         ORDER BY is_default DESC LIMIT 1`
      )
      .get(clean, `%${clean}%`, `%${clean}%`, `%${clean}%`, `%${clean}%`) as Record<string, unknown> | undefined;
    if (byHint) return byHint;
    return null;
  }
  const def = db
    .prepare(`SELECT * FROM receivers WHERE deleted_at IS NULL ORDER BY is_default DESC, updated_at DESC LIMIT 1`)
    .get() as Record<string, unknown> | undefined;
  return def || null;
}

function formatReceiverAddress(r: Record<string, unknown>): string {
  return [r.shop_name, r.address_line, r.city, r.state, r.pin_code].filter(Boolean).join(', ');
}

export function executeTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolContext
): Record<string, unknown> {
  const tStart = Date.now();
  const res = executeToolInner(name, args, ctx);
  res._dbExecMs = Date.now() - tStart;
  return res;
}

const TOOL_ALIASES: Record<string, string> = {
  check_inventory: 'search_catalogue',
  draft_purchase: 'create_purchase_draft',
  confirm_order: 'confirm_purchase_order',
  update_stock: 'adjust_stock',
  update_inventory: 'adjust_stock',
  find_suppliers: 'compare_suppliers',
  set_theme: 'customize_ui_or_settings',
};

function executeToolInner(
  rawName: string,
  rawArgs: Record<string, unknown>,
  ctx: ToolContext
): Record<string, unknown> {
  const name = TOOL_ALIASES[rawName] || rawName;
  const args =
    rawName === 'check_inventory' && typeof rawArgs.item === 'string' && !rawArgs.query
      ? { ...rawArgs, query: rawArgs.item }
      : rawName === 'draft_purchase'
        ? {
            ...rawArgs,
            item_name: rawArgs.item_name || rawArgs.item,
            supplier_name: rawArgs.supplier_name || rawArgs.supplier,
          }
        : rawName === 'confirm_order'
          ? {
              ...rawArgs,
              request_id: rawArgs.request_id || rawArgs.order_id,
              owner_confirmed: rawArgs.owner_confirmed !== undefined ? rawArgs.owner_confirmed : true,
            }
          : rawName === 'set_theme'
            ? { ...rawArgs, theme_mode: rawArgs.theme_mode || rawArgs.theme }
            : rawArgs;

  const now = new Date().toISOString();
  const maxQty = Number(getSetting('max_single_order_qty') || '500');
  const isDemo = ctx.isDemoMode ? 1 : 0;
  const instruction = ctx.instruction || name;

  // 1. SEARCH CATALOGUE (Unified Search: Brands, Variants, Pack sizes, Categories, Barcodes, Expiring, Fuzzy)
  if (name === 'search_catalogue') {
    const availRaw = String(args.availability || 'all').toLowerCase();
    const avail = (['all', 'low', 'out', 'available', 'expiring'].includes(availRaw)
      ? availRaw
      : 'all') as 'all' | 'low' | 'out' | 'available' | 'expiring';

    const res = searchProductsUnified({
      query: typeof args.query === 'string' ? args.query : undefined,
      brand: typeof args.brand === 'string' ? args.brand : undefined,
      category: typeof args.category === 'string' ? args.category : undefined,
      supplier: typeof args.supplier === 'string' ? args.supplier : undefined,
      packSize: typeof args.pack_size === 'string' ? args.pack_size : undefined,
      availability: avail,
      barcode: typeof args.barcode === 'string' ? args.barcode : undefined,
      limit: 15,
    });

    const compact = res.items.map((r) => ({
      id: r.id,
      sku: r.sku,
      barcode: r.barcode,
      brand: r.brand,
      name: r.name,
      variant: r.variant,
      pack_size: r.pack_size,
      quantity: r.quantity,
      unit: r.unit,
      min_stock: r.min_stock,
      status: r.status,
      supplier: r.supplier_name,
      purchase_price: r.purchase_price,
      selling_price: r.selling_price,
      recommended_reorder_qty: r.recommended_reorder_qty,
      expiry_date: r.expiry_date,
      expiring_soon: r.expiring_soon,
    }));

    return {
      total_matches: res.total,
      fuzzy_used: res.fuzzyUsed,
      suggestions: res.suggestions,
      items: compact,
    };
  }

  // 2. ADD INVENTORY ITEM
  if (name === 'add_inventory_item') {
    const gate = checkAutonomyGate(name, false, false, ctx);
    if (gate) return gate;

    const itemName = String(args.name || '').trim();
    const brand = String(args.brand || 'Generic').trim();
    const variant = String(args.variant || '').trim();
    const packSize = String(args.pack_size || extractPackSizeFromText(itemName) || '1 unit').trim();
    const qty = Number(args.quantity);
    const unit = String(args.unit || getSetting('default_unit') || 'packets').trim();

    if (!itemName || Number.isNaN(qty) || qty < 0) {
      return { executed: false, error: 'Valid product name and non-negative quantity are required.' };
    }

    const match = matchProductDeterministically({ brand: args.brand ? brand : undefined, itemName, variant: variant || undefined, packSize: args.pack_size ? packSize : undefined });
    if (match.matched && match.product) {
      const ex = match.product;
      const prevQty = Number(ex.quantity);
      const nextQty = prevQty + qty;
      db.prepare('UPDATE inventory SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, now, String(ex.id));
      const actionId = recordActionHistory({
        instruction,
        toolName: 'add_inventory_item',
        targetTable: 'inventory',
        targetId: String(ex.id),
        previousValue: { quantity: prevQty },
        updatedValue: { quantity: nextQty },
        executionResult: `Added ${qty} ${ex.unit} to ${ex.brand} ${ex.name} (${ex.pack_size}).`,
        reversible: true,
      });
      logActivity({
        eventType: 'stock_updated',
        title: `Stock Added: ${ex.brand} ${ex.name}`,
        details: `Increased by ${qty} ${ex.unit} (now ${nextQty} ${ex.unit}).`,
        itemName: String(ex.name),
        isDemo,
      });
      ctx.onInventoryUpdated?.();
      ctx.onActivityLogged?.();
      return { executed: true, action_id: actionId, merged_existing: true, brand: ex.brand, item_name: ex.name, pack_size: ex.pack_size, quantity: nextQty, unit: ex.unit };
    }

    let supplierId: string | null = null;
    if (typeof args.supplier_name === 'string' && args.supplier_name.trim()) {
      const sup = db
        .prepare('SELECT id FROM suppliers WHERE deleted_at IS NULL AND LOWER(name) LIKE LOWER(?) LIMIT 1')
        .get(`%${args.supplier_name.trim()}%`) as { id: string } | undefined;
      supplierId = sup?.id || null;
    }

    const id = `INV-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    const sku = `VV-SKU-${Math.floor(1000 + Math.random() * 8999)}`;
    const minStock = args.min_stock !== undefined ? Number(args.min_stock) : Math.max(4, Math.round(qty * 0.4));
    const category = String(args.category || 'Grains & Staples').trim();
    const isFood = /personal care|home care|household|cleaning/i.test(category) ? 0 : 1;

    db.prepare(
      `INSERT INTO inventory (
        id, sku, name, brand, manufacturer, category, subcategory, variant, pack_size, unit,
        local_names, description, quantity, min_stock, max_stock, suggested_reorder_qty,
        supplier_id, is_food, fssai_status, catalogue_source, verification_status, is_demo, updated_at
      ) VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, 'owner_added', 'owner_entered', ?, ?)`
    ).run(
      id,
      sku,
      itemName,
      brand,
      category,
      category,
      variant,
      packSize,
      unit,
      `${brand} ${itemName} (${packSize})`,
      qty,
      minStock,
      Math.max(50, qty * 3),
      Math.max(10, minStock * 2),
      supplierId,
      isFood,
      isFood ? 'Unverified' : 'Not Applicable',
      isDemo,
      now
    );

    const actionId = recordActionHistory({
      instruction,
      toolName: 'add_inventory_item',
      targetTable: 'inventory',
      targetId: id,
      previousValue: null,
      updatedValue: { id, brand, name: itemName, quantity: qty, unit },
      executionResult: `Added new item ${brand} ${itemName} (${packSize}): ${qty} ${unit}.`,
      reversible: true,
    });
    logActivity({
      eventType: 'inventory_added',
      title: `Inventory Added: ${brand} ${itemName}`,
      details: `Added ${qty} ${unit} (${packSize}).`,
      itemName,
      isDemo,
    });
    ctx.onInventoryUpdated?.();
    ctx.onActivityLogged?.();
    return { executed: true, action_id: actionId, id, sku, brand, item_name: itemName, pack_size: packSize, quantity: qty, unit };
  }

  // 3. ADJUST STOCK
  if (name === 'adjust_stock') {
    const gate = checkAutonomyGate(name, false, false, ctx);
    if (gate) return gate;

    const match = matchProductDeterministically({
      brand: args.brand ? String(args.brand) : undefined,
      itemName: String(args.item_name || ''),
      variant: args.variant ? String(args.variant) : undefined,
      packSize: args.pack_size ? String(args.pack_size) : undefined,
    });

    if (!match.matched || !match.product) {
      return {
        executed: false,
        needs_clarification: true,
        error: match.unavailableMessage || `Item "${args.item_name}" not found.`,
        alternatives: match.alternatives?.slice(0, 3),
      };
    }

    const item = match.product;
    const mode = String(args.mode || 'set').toLowerCase();
    const qty = Number(args.quantity);
    if (Number.isNaN(qty) || qty < 0) return { executed: false, error: 'Quantity must be non-negative.' };

    const prevQty = Number(item.quantity);
    let nextQty = qty;
    if (mode === 'add' || mode === 'increase') nextQty = prevQty + qty;
    else if (mode === 'subtract' || mode === 'decrease') nextQty = Math.max(0, prevQty - qty);

    db.prepare('UPDATE inventory SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, now, String(item.id));
    recordStockMovement({
      inventory_id: String(item.id),
      brand: String(item.brand),
      item_name: String(item.name),
      previous_qty: prevQty,
      updated_qty: nextQty,
      action_type: 'manual_adjustment',
      notes: 'Voice / AI stock adjustment',
    });
    const status = computeStockStatus(nextQty, Number(item.min_stock));

    const actionId = recordActionHistory({
      instruction,
      toolName: 'adjust_stock',
      targetTable: 'inventory',
      targetId: String(item.id),
      previousValue: { quantity: prevQty },
      updatedValue: { quantity: nextQty },
      executionResult: `${item.brand} ${item.name} (${item.pack_size}) stock changed from ${prevQty} to ${nextQty} ${item.unit}.`,
      reversible: true,
    });
    logActivity({
      eventType: 'stock_updated',
      title: `Stock Updated: ${item.brand} ${item.name}`,
      details: `${prevQty} → ${nextQty} ${item.unit} (${status}).`,
      itemName: String(item.name),
      isDemo,
    });
    ctx.onInventoryUpdated?.();
    ctx.onActivityLogged?.();
    return { executed: true, action_id: actionId, brand: item.brand, item_name: item.name, pack_size: item.pack_size, previous_quantity: prevQty, quantity: nextQty, unit: item.unit, status };
  }

  // 4. UPDATE INVENTORY METADATA
  if (name === 'update_inventory_item') {
    const gate = checkAutonomyGate(name, false, false, ctx);
    if (gate) return gate;

    const match = matchProductDeterministically({
      brand: args.brand ? String(args.brand) : undefined,
      itemName: String(args.item_name || ''),
    });
    if (!match.matched || !match.product) {
      return { executed: false, error: match.unavailableMessage || `Item "${args.item_name}" not found.` };
    }
    const item = match.product;
    const prevSnap = { name: item.name, min_stock: item.min_stock, max_stock: item.max_stock, unit: item.unit };

    const nextName = args.new_name ? String(args.new_name).trim() : String(item.name);
    const nextMin = args.min_stock !== undefined ? Number(args.min_stock) : Number(item.min_stock);
    const nextMax = args.max_stock !== undefined ? Number(args.max_stock) : Number(item.max_stock || 100);
    const nextUnit = args.unit ? String(args.unit).trim() : String(item.unit);
    const nextReorder = args.suggested_reorder_qty !== undefined ? Number(args.suggested_reorder_qty) : Number(item.suggested_reorder_qty);

    db.prepare(
      `UPDATE inventory SET name = ?, min_stock = ?, max_stock = ?, unit = ?, suggested_reorder_qty = ?, updated_at = ? WHERE id = ?`
    ).run(nextName, nextMin, nextMax, nextUnit, nextReorder, now, String(item.id));

    const actionId = recordActionHistory({
      instruction,
      toolName: 'update_inventory_item',
      targetTable: 'inventory',
      targetId: String(item.id),
      previousValue: prevSnap,
      updatedValue: { name: nextName, min_stock: nextMin, max_stock: nextMax, unit: nextUnit },
      executionResult: `Updated ${item.brand} ${nextName} (min ${nextMin} ${nextUnit}).`,
      reversible: true,
    });
    ctx.onInventoryUpdated?.();
    return { executed: true, action_id: actionId, brand: item.brand, item_name: nextName, min_stock: nextMin, unit: nextUnit };
  }

  // 5. DELETE INVENTORY ITEM (Mandatory confirmation)
  if (name === 'delete_inventory_item') {
    const gate = checkAutonomyGate(name, true, args.confirmed === true, ctx);
    if (gate) return gate;

    const match = matchProductDeterministically({
      brand: args.brand ? String(args.brand) : undefined,
      itemName: String(args.item_name || ''),
    });
    if (!match.matched || !match.product) return { executed: false, error: match.unavailableMessage || 'Item not found.' };
    const item = match.product;

    db.prepare('UPDATE inventory SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, String(item.id));
    const actionId = recordActionHistory({
      instruction,
      toolName: 'delete_inventory_item',
      targetTable: 'inventory',
      targetId: String(item.id),
      previousValue: { deleted_at: null },
      updatedValue: { deleted_at: now },
      executionResult: `Removed ${item.brand} ${item.name} (${item.pack_size}).`,
      confirmationStatus: 'confirmed',
      reversible: true,
    });
    ctx.onInventoryUpdated?.();
    return { executed: true, action_id: actionId, deleted: `${item.brand} ${item.name}` };
  }

  // 6. MANAGE SUPPLIER
  if (name === 'manage_supplier') {
    const act = String(args.action || 'search').toLowerCase();
    const supName = String(args.supplier_name || '').trim();

    if (act === 'search' || act === 'catalog') {
      if (args.item_name || args.brand) {
        const m = matchProductDeterministically({
          brand: args.brand ? String(args.brand) : undefined,
          itemName: args.item_name ? String(args.item_name) : undefined,
          supplierName: supName || undefined,
        });
        return {
          matched: m.matched,
          product: m.product ? `${m.product.brand} ${m.product.name} (${m.product.pack_size})` : null,
          suppliers: m.availableSuppliers || [],
          message: m.unavailableMessage,
        };
      }
      if (supName) {
        const sup = db
          .prepare('SELECT * FROM suppliers WHERE deleted_at IS NULL AND LOWER(name) LIKE LOWER(?) LIMIT 1')
          .get(`%${supName}%`) as Record<string, unknown> | undefined;
        if (!sup) return { found: false, suppliers: [] };
        const catalog = db
          .prepare('SELECT brand, product_name, variant, pack_size, purchase_rate, moq, in_stock FROM supplier_catalog WHERE supplier_id = ? LIMIT 25')
          .all(String(sup.id));
        return { found: true, supplier: sup, catalog };
      }
      const all = db.prepare('SELECT id, name, phone, channel, location, delivery_info FROM suppliers WHERE deleted_at IS NULL ORDER BY name ASC').all();
      return { count: all.length, suppliers: all };
    }

    if (act === 'add') {
      const gate = checkAutonomyGate('add_supplier', false, false, ctx);
      if (gate) return gate;
      if (!supName) return { executed: false, error: 'Supplier name is required.' };

      const existing = db
        .prepare('SELECT * FROM suppliers WHERE deleted_at IS NULL AND LOWER(name) = LOWER(?)')
        .get(supName) as Record<string, unknown> | undefined;
      const supplierId = existing ? String(existing.id) : `SUP-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

      if (!existing) {
        db.prepare(
          `INSERT INTO suppliers (id, name, phone, email, channel, location, delivery_info, notes, is_demo, created_at)
           VALUES (?, ?, ?, '', ?, ?, 'Standard wholesale dispatch', '', ?, ?)`
        ).run(
          supplierId,
          supName,
          String(args.phone || '+91 98480 00000').trim(),
          String(args.channel || 'WhatsApp').trim(),
          String(args.location || 'Hyderabad Wholesale Market').trim(),
          isDemo,
          now
        );
        recordActionHistory({
          instruction,
          toolName: 'add_supplier',
          targetTable: 'suppliers',
          targetId: supplierId,
          previousValue: null,
          updatedValue: { id: supplierId, name: supName },
          executionResult: `Added supplier ${supName}.`,
          reversible: true,
        });
      }

      let linkedItem: string | null = null;
      if (args.item_name) {
        const m = matchProductDeterministically({
          brand: args.brand ? String(args.brand) : undefined,
          itemName: String(args.item_name),
        });
        if (m.matched && m.product) {
          db.prepare('UPDATE inventory SET supplier_id = ?, updated_at = ? WHERE id = ?').run(
            supplierId,
            now,
            String(m.product.id)
          );
          db.prepare(
            `INSERT OR IGNORE INTO supplier_catalog (id, supplier_id, inventory_id, brand, product_name, variant, pack_size, unit, moq, purchase_rate, in_stock, is_demo, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?)`
          ).run(
            `SC-${supplierId}-${m.product.id}`,
            supplierId,
            String(m.product.id),
            String(m.product.brand),
            String(m.product.name),
            String(m.product.variant || ''),
            String(m.product.pack_size || ''),
            String(m.product.unit),
            m.product.purchase_price !== null && m.product.purchase_price !== undefined ? Number(m.product.purchase_price) : null,
            isDemo,
            now
          );
          linkedItem = `${m.product.brand} ${m.product.name}`;
          ctx.onInventoryUpdated?.();
        }
      }
      ctx.onSuppliersUpdated?.();
      return { executed: true, supplier_id: supplierId, supplier_name: supName, linked_item: linkedItem };
    }

    if (act === 'update') {
      const gate = checkAutonomyGate('update_supplier', false, false, ctx);
      if (gate) return gate;
      const existing = db
        .prepare('SELECT * FROM suppliers WHERE deleted_at IS NULL AND LOWER(name) LIKE LOWER(?) LIMIT 1')
        .get(`%${supName}%`) as Record<string, unknown> | undefined;
      if (!existing) return { executed: false, error: `Supplier "${supName}" not found.` };

      const nextName = args.new_name ? String(args.new_name).trim() : String(existing.name);
      const nextPhone = args.phone ? String(args.phone).trim() : String(existing.phone);
      const nextChan = args.channel ? String(args.channel).trim() : String(existing.channel);
      const nextLoc = args.location ? String(args.location).trim() : String(existing.location);
      db.prepare('UPDATE suppliers SET name = ?, phone = ?, channel = ?, location = ? WHERE id = ?').run(
        nextName,
        nextPhone,
        nextChan,
        nextLoc,
        String(existing.id)
      );
      ctx.onSuppliersUpdated?.();
      return { executed: true, supplier_name: nextName, phone: nextPhone, channel: nextChan, location: nextLoc };
    }

    if (act === 'delete') {
      const gate = checkAutonomyGate('delete_supplier', true, args.confirmed === true, ctx);
      if (gate) return gate;
      const existing = db
        .prepare('SELECT * FROM suppliers WHERE deleted_at IS NULL AND LOWER(name) LIKE LOWER(?) LIMIT 1')
        .get(`%${supName}%`) as Record<string, unknown> | undefined;
      if (!existing) return { executed: false, error: `Supplier "${supName}" not found.` };
      db.prepare('UPDATE suppliers SET deleted_at = ? WHERE id = ?').run(now, String(existing.id));
      ctx.onSuppliersUpdated?.();
      return { executed: true, deleted: existing.name };
    }

    if (act === 'link' && args.item_name) {
      const m = matchProductDeterministically({ brand: args.brand ? String(args.brand) : undefined, itemName: String(args.item_name) });
      const sup = db
        .prepare('SELECT * FROM suppliers WHERE deleted_at IS NULL AND LOWER(name) LIKE LOWER(?) LIMIT 1')
        .get(`%${supName}%`) as Record<string, unknown> | undefined;
      if (!m.matched || !m.product || !sup) return { executed: false, error: 'Product or supplier not found.' };
      db.prepare('UPDATE inventory SET supplier_id = ?, updated_at = ? WHERE id = ?').run(String(sup.id), now, String(m.product.id));
      ctx.onInventoryUpdated?.();
      return { executed: true, product: `${m.product.brand} ${m.product.name}`, supplier_name: sup.name };
    }
  }

  // 7. CREATE PURCHASE DRAFT (EXACT BRAND + VARIANT + PACK SIZE + SUPPLIER CATALOG MATCHING)
  if (name === 'create_purchase_draft') {
    const qty = Number(args.quantity);
    if (Number.isNaN(qty) || qty <= 0 || qty > maxQty) {
      return { created: false, error: `Quantity must be between 1 and ${maxQty}.` };
    }

    const match = matchProductDeterministically({
      brand: args.brand ? String(args.brand) : undefined,
      itemName: String(args.item_name || ''),
      variant: args.variant ? String(args.variant) : undefined,
      packSize: args.pack_size ? String(args.pack_size) : undefined,
      unit: args.unit ? String(args.unit) : undefined,
      supplierName: args.supplier_name ? String(args.supplier_name) : undefined,
    });

    if (!match.matched || !match.product) {
      return {
        created: false,
        exact_match_failed: true,
        unavailable_message: match.unavailableMessage || 'Requested exact brand/variant/pack size is unavailable.',
        alternatives: (match.alternatives || []).slice(0, 4).map((a) => ({
          brand: a.brand,
          name: a.name || a.product_name,
          variant: a.variant,
          pack_size: a.pack_size,
          supplier: a.supplier_name,
        })),
      };
    }

    const p = match.product;
    const supEntry = match.supplierCatalogEntry;
    const unit = String(args.unit || p.unit || 'packets').trim();
    const packSize = String(p.pack_size || '').trim();
    const totalMeasure = computeTotalMeasure(qty, unit, packSize);

    const supplierId = supEntry ? String(supEntry.supplier_id) : (p.supplier_id as string | null);
    const supplierName = supEntry
      ? String(supEntry.supplier_name)
      : String(p.supplier_name || 'Sri Traders');
    const unitPrice = supEntry?.purchase_rate !== undefined && supEntry?.purchase_rate !== null
      ? Number(supEntry.purchase_rate)
      : p.purchase_price !== undefined && p.purchase_price !== null
        ? Number(p.purchase_price)
        : null;
    const totalAmount = unitPrice !== null ? +(unitPrice * qty).toFixed(2) : null;

    const requestId = `PR-${Math.floor(1000 + Math.random() * 9000)}`;
    const source = ctx.isDemoMode ? 'demo_voice' : 'voice_ai';
    const receiverHint = typeof args.receiver_name === 'string' ? args.receiver_name.trim() : '';
    const receiver = resolveReceiverRecord(receiverHint || undefined);
    if (receiverHint && !receiver) {
      return {
        created: false,
        error: `Receiver "${receiverHint}" was not found. Please add or select a valid saved receiver first.`,
      };
    }
    const receiverId = receiver ? String(receiver.id) : null;
    const receiverName = receiver ? String(receiver.receiver_name) : '';
    const deliveryAddress = receiver ? formatReceiverAddress(receiver) : '';
    const requestedDeliveryDate = typeof args.requested_delivery_date === 'string' ? args.requested_delivery_date.trim() : '';

    db.prepare(
      `INSERT INTO purchase_requests (
        id, inventory_id, brand, item_name, variant, pack_size, quantity, unit, total_measure,
        supplier_id, supplier_name, unit_price, total_amount, status, source,
        supplier_notification_status, notes, receiver_id, receiver_name, delivery_address, requested_delivery_date,
        is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Awaiting Confirmation', ?, 'not_sent', ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      requestId,
      String(p.id),
      String(p.brand),
      String(p.name),
      String(p.variant || ''),
      packSize,
      qty,
      unit,
      totalMeasure,
      supplierId,
      supplierName,
      unitPrice,
      totalAmount,
      source,
      `Exact SKU ${p.sku || p.id} · Stock ${p.quantity} ${p.unit}`,
      receiverId,
      receiverName,
      deliveryAddress,
      requestedDeliveryDate,
      isDemo,
      now,
      now
    );

    const created = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(requestId) as Record<string, unknown>;
    recordActionHistory({
      instruction,
      toolName: 'create_purchase_draft',
      targetTable: 'purchase_requests',
      targetId: requestId,
      previousValue: null,
      updatedValue: { id: requestId, brand: p.brand, item_name: p.name, pack_size: packSize, quantity: qty, unit, receiver_name: receiverName },
      executionResult: `Drafted ${requestId}: ${qty} ${unit} ${p.brand} ${p.name} (${packSize}) from ${supplierName}${receiverName ? ` -> ${receiverName}` : ''}.`,
      confirmationStatus: 'pending',
      reversible: true,
    });
    logActivity({
      eventType: 'purchase_created',
      title: `Purchase Draft: ${p.brand} ${p.name} (${requestId})`,
      details: `${qty} ${unit} (${packSize}${totalMeasure ? `, total ${totalMeasure}` : ''}) from ${supplierName}${receiver ? ` · Deliver to ${receiver.shop_name} (${receiver.city})` : ''} — Awaiting confirmation.`,
      itemName: String(p.name),
      requestId,
      isDemo,
    });
    ctx.onPurchaseUpdated?.(created);
    ctx.onActivityLogged?.();

    const brandPref = checkBrandPreference(String(p.category || ''), String(p.name || ''), String(p.brand || ''));
    const comparisonAlternatives = (match.availableSuppliers || []).map((s) => ({
      supplier_name: s.supplier_name,
      purchase_rate: s.purchase_rate,
      moq: s.moq,
    }));

    return {
      created: true,
      requires_owner_confirmation: true,
      request: created,
      brand_preference: brandPref,
      available_suppliers: comparisonAlternatives,
    };
  }

  // 8. UPDATE PURCHASE DRAFT
  if (name === 'update_purchase_draft') {
    const reqId = String(args.request_id || '').trim().toUpperCase();
    const existing = (
      reqId
        ? db.prepare('SELECT * FROM purchase_requests WHERE UPPER(id) = ?').get(reqId)
        : db
            .prepare(
              `SELECT * FROM purchase_requests WHERE status IN ('Draft', 'Awaiting Confirmation') ORDER BY created_at DESC LIMIT 1`
            )
            .get()
    ) as Record<string, unknown> | undefined;

    if (!existing) return { updated: false, error: 'No pending purchase draft found.' };
    if (!['Draft', 'Awaiting Confirmation'].includes(String(existing.status))) {
      return { updated: false, error: `Cannot modify ${existing.id} (${existing.status}).` };
    }

    const nextQty = args.quantity !== undefined ? Number(args.quantity) : Number(existing.quantity);
    if (Number.isNaN(nextQty) || nextQty <= 0 || nextQty > maxQty) {
      return { updated: false, error: `Quantity must be between 1 and ${maxQty}.` };
    }
    const nextUnit = args.unit ? String(args.unit).trim() : String(existing.unit);
    let nextSupId = existing.supplier_id ? String(existing.supplier_id) : null;
    let nextSupName = String(existing.supplier_name);
    let nextUnitPrice = existing.unit_price !== null ? Number(existing.unit_price) : null;

    if (typeof args.supplier_name === 'string' && args.supplier_name.trim() && existing.inventory_id) {
      const supCat = db
        .prepare(
          `SELECT sc.*, s.name as supplier_name FROM supplier_catalog sc
           JOIN suppliers s ON sc.supplier_id = s.id
           WHERE sc.inventory_id = ? AND s.deleted_at IS NULL AND LOWER(s.name) LIKE LOWER(?) LIMIT 1`
        )
        .get(String(existing.inventory_id), `%${args.supplier_name.trim()}%`) as Record<string, unknown> | undefined;

      if (!supCat) {
        return {
          updated: false,
          error: `${existing.brand} ${existing.item_name} (${existing.pack_size}) is unavailable from "${args.supplier_name}".`,
        };
      }
      nextSupId = String(supCat.supplier_id);
      nextSupName = String(supCat.supplier_name);
      if (supCat.purchase_rate !== null) nextUnitPrice = Number(supCat.purchase_rate);
    }

    let nextReceiverId = existing.receiver_id ? String(existing.receiver_id) : null;
    let nextReceiverName = String(existing.receiver_name || '');
    let nextDeliveryAddress = String(existing.delivery_address || '');
    if (typeof args.receiver_name === 'string' && args.receiver_name.trim()) {
      const rec = resolveReceiverRecord(args.receiver_name.trim());
      if (!rec) {
        return { updated: false, error: `Saved receiver "${args.receiver_name}" not found.` };
      }
      nextReceiverId = String(rec.id);
      nextReceiverName = String(rec.receiver_name);
      nextDeliveryAddress = formatReceiverAddress(rec);
    }
    const nextDeliveryDate =
      typeof args.requested_delivery_date === 'string'
        ? args.requested_delivery_date.trim()
        : String(existing.requested_delivery_date || '');

    const nextTotalMeasure = computeTotalMeasure(nextQty, nextUnit, String(existing.pack_size || ''));
    const nextTotalAmt = nextUnitPrice !== null ? +(nextUnitPrice * nextQty).toFixed(2) : null;

    db.prepare(
      `UPDATE purchase_requests
       SET quantity = ?, unit = ?, total_measure = ?, supplier_id = ?, supplier_name = ?,
           unit_price = ?, total_amount = ?, receiver_id = ?, receiver_name = ?, delivery_address = ?,
           requested_delivery_date = ?, status = 'Awaiting Confirmation', updated_at = ?
       WHERE id = ?`
    ).run(
      nextQty,
      nextUnit,
      nextTotalMeasure,
      nextSupId,
      nextSupName,
      nextUnitPrice,
      nextTotalAmt,
      nextReceiverId,
      nextReceiverName,
      nextDeliveryAddress,
      nextDeliveryDate,
      now,
      String(existing.id)
    );

    const updated = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(String(existing.id)) as Record<string, unknown>;
    recordActionHistory({
      instruction,
      toolName: 'update_purchase_draft',
      targetTable: 'purchase_requests',
      targetId: String(existing.id),
      previousValue: {
        quantity: existing.quantity,
        unit: existing.unit,
        supplier_name: existing.supplier_name,
        receiver_name: existing.receiver_name,
      },
      updatedValue: {
        quantity: nextQty,
        unit: nextUnit,
        supplier_name: nextSupName,
        receiver_name: nextReceiverName,
      },
      executionResult: `Updated ${existing.id} (${existing.brand} ${existing.item_name}) to ${nextQty} ${nextUnit}${nextReceiverName ? ` · Receiver: ${nextReceiverName}` : ''}.`,
      reversible: true,
    });
    ctx.onPurchaseUpdated?.(updated);
    return { updated: true, requires_owner_confirmation: true, request: updated };
  }

  // 9. LIST / CONFIRM / CANCEL PURCHASES
  if (name === 'list_purchase_orders') {
    const st = String(args.status || 'all').trim();
    const rows =
      st === 'pending'
        ? db.prepare(`SELECT * FROM purchase_requests WHERE status IN ('Draft', 'Awaiting Confirmation') ORDER BY created_at DESC`).all()
        : st !== 'all'
          ? db.prepare('SELECT * FROM purchase_requests WHERE LOWER(status) = LOWER(?) ORDER BY created_at DESC').all(st)
          : db.prepare('SELECT * FROM purchase_requests ORDER BY created_at DESC LIMIT 15').all();
    return { count: rows.length, requests: rows };
  }

  if (name === 'cancel_purchase_draft') {
    const reqId = String(args.request_id || '').trim().toUpperCase();
    const existing = (
      reqId
        ? db.prepare('SELECT * FROM purchase_requests WHERE UPPER(id) = ?').get(reqId)
        : db.prepare(`SELECT * FROM purchase_requests WHERE status IN ('Draft', 'Awaiting Confirmation') ORDER BY created_at DESC LIMIT 1`).get()
    ) as Record<string, unknown> | undefined;
    if (!existing) return { cancelled: false, error: 'No pending purchase draft found.' };

    const prevStatus = String(existing.status);
    db.prepare(`UPDATE purchase_requests SET status = 'Cancelled', updated_at = ? WHERE id = ?`).run(now, String(existing.id));
    const updated = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(String(existing.id)) as Record<string, unknown>;
    recordActionHistory({
      instruction,
      toolName: 'cancel_purchase_draft',
      targetTable: 'purchase_requests',
      targetId: String(existing.id),
      previousValue: { status: prevStatus },
      updatedValue: { status: 'Cancelled' },
      executionResult: `Cancelled ${existing.id}.`,
      reversible: true,
    });
    ctx.onPurchaseUpdated?.(updated);
    return { cancelled: true, request: updated };
  }

  if (name === 'confirm_purchase_order') {
    const gate = checkAutonomyGate(name, true, args.owner_confirmed === true, ctx);
    if (gate) return gate;

    const reqId = String(args.request_id || '').trim().toUpperCase();
    const existing = (
      reqId
        ? db.prepare('SELECT * FROM purchase_requests WHERE UPPER(id) = ?').get(reqId)
        : db.prepare(`SELECT * FROM purchase_requests WHERE status IN ('Draft', 'Awaiting Confirmation') ORDER BY created_at DESC LIMIT 1`).get()
    ) as Record<string, unknown> | undefined;

    if (!existing) return { confirmed: false, error: 'No pending purchase request found.' };
    if (existing.status === 'Confirmed' || existing.status === 'Sent') {
      return { confirmed: false, duplicate_blocked: true, error: `${existing.id} is already ${existing.status}.` };
    }
    if (existing.status === 'Cancelled') return { confirmed: false, error: `${existing.id} was cancelled.` };

    db.prepare(
      `UPDATE purchase_requests SET status = 'Sent', supplier_notification_status = 'simulated_sent', updated_at = ?, confirmed_at = ? WHERE id = ?`
    ).run(now, now, String(existing.id));

    if (existing.brand && existing.item_name) {
      upsertPreferredBrand(
        String(existing.item_name),
        String(existing.brand),
        existing.inventory_id ? String(existing.inventory_id) : null
      );
    }

    const updated = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(String(existing.id)) as Record<string, unknown>;
    recordActionHistory({
      instruction,
      toolName: 'confirm_purchase_order',
      targetTable: 'purchase_requests',
      targetId: String(existing.id),
      previousValue: { status: existing.status },
      updatedValue: { status: 'Sent' },
      executionResult: `Confirmed & Sent ${existing.id}: ${existing.quantity} ${existing.unit} ${existing.brand} ${existing.item_name} (${existing.pack_size}) → ${existing.supplier_name}.`,
      confirmationStatus: 'confirmed',
      reversible: true,
    });
    logActivity({
      eventType: 'purchase_confirmed',
      title: `Order Sent to ${existing.supplier_name}: ${existing.id}`,
      details: `Confirmed ${existing.quantity} ${existing.unit} ${existing.brand} ${existing.item_name} (${existing.pack_size}) → WhatsApp/SMS sent (simulated) & live in Receiver Portal.`,
      itemName: String(existing.item_name),
      requestId: String(existing.id),
      isDemo,
    });
    createNotification({
      targetRole: 'receiver',
      eventType: 'new_order',
      title: `New Incoming Order: ${existing.id}`,
      message: `${existing.quantity} ${existing.unit} ${existing.brand} ${existing.item_name} (${existing.pack_size || ''}) requested from ${existing.supplier_name}.`,
      requestId: String(existing.id),
    });
    emitRealtimeEvent('order_updated', { request: updated });
    ctx.onPurchaseUpdated?.(updated);
    ctx.onActivityLogged?.();
    return {
      confirmed: true,
      supplier_notification: 'simulated_sent',
      whatsapp_card: `WhatsApp/SMS sent to ${existing.supplier_name}: Please dispatch ${existing.quantity} ${existing.unit} ${existing.brand} ${existing.item_name} (${existing.id}).`,
      request: updated,
    };
  }

  // 10. CUSTOMIZE UI OR SETTINGS
  if (name === 'customize_ui_or_settings') {
    const gate = checkAutonomyGate(name, false, false, ctx);
    if (gate) return gate;

    const changed: Record<string, unknown> = {};
    const prevSnapshot: Record<string, unknown> = {};

    if (typeof args.theme_mode === 'string') {
      const raw = args.theme_mode.toLowerCase();
      const next = raw.includes('dark') ? 'dark' : raw.includes('sys') ? 'system' : 'light';
      prevSnapshot.theme_mode = getSetting('theme_mode') || 'light';
      setSetting('theme_mode', next);
      changed.theme_mode = next;
    }
    if (typeof args.accent_colour === 'string') {
      const valid = ['blue', 'lavender', 'cyan', 'emerald', 'rose'].find((c) => String(args.accent_colour).toLowerCase().includes(c)) || 'blue';
      prevSnapshot.accent_colour = getSetting('accent_colour') || 'blue';
      setSetting('accent_colour', valid);
      changed.accent_colour = valid;
    }
    if (typeof args.text_size === 'string') {
      const raw = args.text_size.toLowerCase();
      const next = raw.includes('large') || raw.includes('big') ? 'large' : raw.includes('compact') || raw.includes('small') ? 'compact' : 'normal';
      prevSnapshot.text_size = getSetting('text_size') || 'normal';
      setSetting('text_size', next);
      changed.text_size = next;
    }
    if (typeof args.layout_action === 'string') {
      const prevL = getSetting('dashboard_layout') || '{"order":["summary","hero","alerts","activity"],"hidden":[]}';
      const layout = JSON.parse(prevL) as { order: string[]; hidden: string[] };
      const act = args.layout_action;
      const widget = String(args.layout_widget || '');
      if (act === 'move_to_top' && widget && layout.order.includes(widget)) {
        layout.order = [widget, ...layout.order.filter((w) => w !== widget)];
        layout.hidden = layout.hidden.filter((w) => w !== widget);
      } else if (act === 'hide' && widget && !layout.hidden.includes(widget)) {
        layout.hidden.push(widget);
      } else if (act === 'show' && widget) {
        layout.hidden = layout.hidden.filter((w) => w !== widget);
      } else if (act === 'reset') {
        layout.order = ['summary', 'hero', 'alerts', 'activity'];
        layout.hidden = [];
      }
      prevSnapshot.dashboard_layout = prevL;
      setSetting('dashboard_layout', JSON.stringify(layout));
      changed.dashboard_layout = layout;
    }
    if (typeof args.language === 'string') {
      const lang = resolveLanguageOption(args.language);
      if (lang) {
        prevSnapshot.default_language = getSetting('default_language') || 'te-IN';
        prevSnapshot.input_language = getSetting('input_language') || 'te-IN';
        prevSnapshot.spoken_language = getSetting('spoken_language') || 'te-IN';
        setSetting('default_language', lang.code);
        setSetting('input_language', lang.code);
        setSetting('spoken_language', lang.code);
        changed.language = lang;
        changed.input_language = lang.code;
        changed.spoken_language = lang.code;
        ctx.onLanguageSwitch?.(lang.code);
      }
    }
    if (typeof args.ui_language === 'string') {
      const lang = resolveLanguageOption(args.ui_language);
      if (lang) {
        prevSnapshot.ui_language = getSetting('ui_language') || 'en-IN';
        setSetting('ui_language', lang.code);
        changed.ui_language = lang.code;
      }
    }
    if (typeof args.input_language === 'string') {
      const lang = resolveLanguageOption(args.input_language);
      if (lang) {
        prevSnapshot.input_language = getSetting('input_language') || 'te-IN';
        setSetting('input_language', lang.code);
        setSetting('default_language', lang.code);
        changed.input_language = lang.code;
        ctx.onLanguageSwitch?.(lang.code);
      }
    }
    if (typeof args.spoken_language === 'string') {
      const lang = resolveLanguageOption(args.spoken_language);
      if (lang) {
        prevSnapshot.spoken_language = getSetting('spoken_language') || 'te-IN';
        setSetting('spoken_language', lang.code);
        setSetting('default_language', lang.code);
        changed.spoken_language = lang.code;
        ctx.onLanguageSwitch?.(lang.code);
      }
    }
    if (typeof args.voice_preference === 'string') {
      const prevVoice = getSetting('voice_name') || 'Aoede';
      const chosen = resolveVoiceOption(args.voice_preference, prevVoice);
      prevSnapshot.voice_name = prevVoice;
      setSetting('voice_name', chosen.name);
      changed.voice_name = chosen.name;
      ctx.onVoiceSwitch?.(chosen.name);
    }
    if (typeof args.speaking_style === 'string') { setSetting('speaking_style', args.speaking_style); changed.speaking_style = args.speaking_style; }
    if (typeof args.speaking_speed === 'string') { setSetting('speaking_speed', args.speaking_speed); changed.speaking_speed = args.speaking_speed; }
    if (args.voice_output_enabled !== undefined) {
      prevSnapshot.voice_output_enabled = getSetting('voice_output_enabled') || 'true';
      setSetting('voice_output_enabled', String(Boolean(args.voice_output_enabled)));
      changed.voice_output_enabled = Boolean(args.voice_output_enabled);
    }
    if (args.auto_play_speech !== undefined) {
      prevSnapshot.auto_play_speech = getSetting('auto_play_speech') || 'true';
      setSetting('auto_play_speech', String(Boolean(args.auto_play_speech)));
      changed.auto_play_speech = Boolean(args.auto_play_speech);
    }
    if (typeof args.response_style === 'string') { setSetting('response_style', args.response_style); changed.response_style = args.response_style; }
    if (typeof args.autonomy_mode === 'string' && ['assist', 'trusted', 'confirmation'].includes(args.autonomy_mode.toLowerCase())) {
      setSetting('autonomy_mode', args.autonomy_mode.toLowerCase());
      changed.autonomy_mode = args.autonomy_mode.toLowerCase();
    }
    if (args.low_stock_alerts_enabled !== undefined) {
      setSetting('low_stock_alerts_enabled', String(Boolean(args.low_stock_alerts_enabled)));
      changed.low_stock_alerts_enabled = Boolean(args.low_stock_alerts_enabled);
    }

    if (Object.keys(prevSnapshot).length > 0) {
      recordActionHistory({
        instruction,
        toolName: 'customize_ui_or_settings',
        targetTable: 'app_settings',
        targetId: Object.keys(prevSnapshot).join(','),
        previousValue: prevSnapshot,
        updatedValue: changed,
        executionResult: `Updated preferences: ${Object.keys(changed).join(', ')}.`,
        reversible: true,
      });
    }
    ctx.onPreferencesUpdated?.(getSettingsSnapshot());
    return { executed: true, changed, available_voices: GEMINI_PREBUILT_VOICES.map((v) => v.name), languages_count: INDIAN_LANGUAGES.length };
  }

  // 10B. RECEIVERS & DELIVERY MANAGEMENT
  if (name === 'manage_receiver') {
    const act = String(args.action || 'list').toLowerCase();
    if (act === 'list') {
      const receivers = db.prepare('SELECT * FROM receivers WHERE deleted_at IS NULL ORDER BY is_default DESC, created_at ASC').all();
      return { count: receivers.length, receivers };
    }

    const rName = String(args.receiver_name || '').trim();
    if (act === 'add') {
      const gate = checkAutonomyGate(name, false, false, ctx);
      if (gate) return gate;
      const phone = validateIndianPhone(String(args.phone || ''));
      const pin = validateIndianPinCode(String(args.pin_code || ''));
      if (!rName || !String(args.shop_name || '').trim() || !String(args.address_line || '').trim() || !String(args.city || '').trim()) {
        return { executed: false, error: 'Receiver name, shop name, address line, and city are required.' };
      }
      if (!phone.valid) return { executed: false, error: phone.error };
      if (!pin.valid) return { executed: false, error: pin.error };

      const id = `REC-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      db.prepare(
        `INSERT INTO receivers (
          id, receiver_name, shop_name, phone, address_line, city, state, pin_code,
          delivery_instructions, is_default, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
      ).run(
        id,
        rName,
        String(args.shop_name).trim(),
        phone.normalized,
        String(args.address_line).trim(),
        String(args.city).trim(),
        String(args.state || 'Telangana').trim(),
        pin.normalized,
        String(args.delivery_instructions || '').trim(),
        isDemo,
        now,
        now
      );
      const created = db.prepare('SELECT * FROM receivers WHERE id = ?').get(id) as Record<string, unknown>;
      logActivity({
        eventType: 'receiver_updated',
        title: `Receiver Added: ${rName}`,
        details: `${created.shop_name}, ${created.city} (${pin.normalized}).`,
        isDemo,
      });
      ctx.onReceiversUpdated?.();
      ctx.onActivityLogged?.();
      return { executed: true, receiver: created };
    }

    if (act === 'set_default') {
      const rec = resolveReceiverRecord(rName || String(args.city || args.shop_name || ''));
      if (!rec) return { executed: false, error: 'Matching receiver not found.' };
      db.prepare('UPDATE receivers SET is_default = 0, updated_at = ? WHERE deleted_at IS NULL').run(now);
      db.prepare('UPDATE receivers SET is_default = 1, updated_at = ? WHERE id = ?').run(now, String(rec.id));
      ctx.onReceiversUpdated?.();
      return { executed: true, default_receiver: db.prepare('SELECT * FROM receivers WHERE id = ?').get(String(rec.id)) };
    }

    if (act === 'delete') {
      const gate = checkAutonomyGate('delete_receiver', true, args.confirmed === true, ctx);
      if (gate) return gate;
      const rec = resolveReceiverRecord(rName || String(args.city || args.shop_name || ''));
      if (!rec) return { executed: false, error: 'Receiver not found.' };
      db.prepare('UPDATE receivers SET deleted_at = ?, is_default = 0, updated_at = ? WHERE id = ?').run(now, now, String(rec.id));
      ctx.onReceiversUpdated?.();
      return { executed: true, deleted: rec.receiver_name };
    }

    if (act === 'select_for_order') {
      const rec = resolveReceiverRecord(rName || String(args.city || args.shop_name || ''));
      if (!rec) return { executed: false, error: `Receiver "${rName || args.city || ''}" not found.` };
      const reqId = String(args.request_id || '').trim().toUpperCase();
      const targetOrder = (
        reqId
          ? db.prepare('SELECT * FROM purchase_requests WHERE UPPER(id) = ?').get(reqId)
          : db.prepare(`SELECT * FROM purchase_requests WHERE status IN ('Draft', 'Awaiting Confirmation') ORDER BY created_at DESC LIMIT 1`).get()
      ) as Record<string, unknown> | undefined;
      if (!targetOrder) return { executed: false, error: 'No pending purchase draft found to assign delivery receiver.' };

      const addr = formatReceiverAddress(rec);
      db.prepare(`UPDATE purchase_requests SET receiver_id = ?, receiver_name = ?, delivery_address = ?, updated_at = ? WHERE id = ?`).run(
        String(rec.id),
        String(rec.receiver_name),
        addr,
        now,
        String(targetOrder.id)
      );
      const updated = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(String(targetOrder.id)) as Record<string, unknown>;
      ctx.onPurchaseUpdated?.(updated);
      return { executed: true, receiver: rec, request: updated };
    }

    if (act === 'update') {
      const rec = resolveReceiverRecord(rName || String(args.city || args.shop_name || ''));
      if (!rec) return { executed: false, error: 'Receiver not found.' };
      let nextPhone = String(rec.phone);
      if (typeof args.phone === 'string' && args.phone.trim()) {
        const pv = validateIndianPhone(args.phone);
        if (!pv.valid) return { executed: false, error: pv.error };
        nextPhone = pv.normalized;
      }
      let nextPin = String(rec.pin_code);
      if (typeof args.pin_code === 'string' && args.pin_code.trim()) {
        const pinv = validateIndianPinCode(args.pin_code);
        if (!pinv.valid) return { executed: false, error: pinv.error };
        nextPin = pinv.normalized;
      }
      db.prepare(
        `UPDATE receivers SET shop_name = ?, phone = ?, address_line = ?, city = ?, state = ?, pin_code = ?, delivery_instructions = ?, updated_at = ? WHERE id = ?`
      ).run(
        args.shop_name ? String(args.shop_name).trim() : String(rec.shop_name),
        nextPhone,
        args.address_line ? String(args.address_line).trim() : String(rec.address_line),
        args.city ? String(args.city).trim() : String(rec.city),
        args.state ? String(args.state).trim() : String(rec.state),
        nextPin,
        args.delivery_instructions !== undefined ? String(args.delivery_instructions).trim() : String(rec.delivery_instructions || ''),
        now,
        String(rec.id)
      );
      ctx.onReceiversUpdated?.();
      return { executed: true, receiver: db.prepare('SELECT * FROM receivers WHERE id = ?').get(String(rec.id)) };
    }
  }

  // 10C. GOODS RECEIVED MANAGEMENT (Transactional: inventory increases ONLY by accepted received_qty)
  if (name === 'record_goods_received') {
    const gate = checkAutonomyGate(name, false, false, ctx);
    if (gate) return gate;

    const reqId = typeof args.purchase_request_id === 'string' ? args.purchase_request_id.trim().toUpperCase() : '';
    const linkedPo = (
      reqId
        ? db.prepare('SELECT * FROM purchase_requests WHERE UPPER(id) = ?').get(reqId)
        : args.item_name
          ? db
              .prepare(
                `SELECT * FROM purchase_requests
                 WHERE status IN ('Confirmed', 'Sent', 'Accepted', 'Dispatched', 'Delivered', 'Partially Received')
                   AND LOWER(item_name) LIKE LOWER(?)
                 ORDER BY created_at DESC LIMIT 1`
              )
              .get(`%${String(args.item_name).trim()}%`)
          : undefined
    ) as Record<string, unknown> | undefined;

    if (linkedPo && linkedPo.status === 'Received') {
      return {
        executed: false,
        already_received: true,
        error: `Order ${linkedPo.id} was already received and added to stock. Duplicate stock updates are prevented.`,
      };
    }

    if (linkedPo && linkedPo.delivery_otp && String(linkedPo.delivery_otp).trim()) {
      const providedOtp = String(args.delivery_otp || '').trim();
      if (!providedOtp || providedOtp !== String(linkedPo.delivery_otp).trim()) {
        return {
          executed: false,
          otp_required: true,
          error: `Valid 4-digit Delivery OTP is required for order ${linkedPo.id} before updating stock.`,
        };
      }
    }

    let invProduct: Record<string, unknown> | undefined;
    if (linkedPo?.inventory_id) {
      invProduct = db
        .prepare('SELECT * FROM inventory WHERE id = ? AND deleted_at IS NULL')
        .get(String(linkedPo.inventory_id)) as Record<string, unknown> | undefined;
    }
    if (!invProduct && args.item_name) {
      const m = matchProductDeterministically({
        brand: args.brand ? String(args.brand) : undefined,
        itemName: String(args.item_name),
        variant: args.variant ? String(args.variant) : undefined,
        packSize: args.pack_size ? String(args.pack_size) : undefined,
      });
      if (m.matched && m.product) invProduct = m.product;
    }

    if (!invProduct && !linkedPo) {
      return { executed: false, error: 'Could not identify the ordered item or product in inventory for goods receipt.' };
    }

    const orderedQty = linkedPo ? Number(linkedPo.quantity) : Number(args.received_qty || 0) + Number(args.damaged_qty || 0) + Number(args.missing_qty || 0);
    const damagedQty = Math.max(0, Number(args.damaged_qty || 0));
    const missingQty = Math.max(0, Number(args.missing_qty || 0));
    const receivedQty =
      args.received_qty !== undefined && !Number.isNaN(Number(args.received_qty))
        ? Math.max(0, Number(args.received_qty))
        : Math.max(0, orderedQty - damagedQty - missingQty);

    if (receivedQty === 0 && damagedQty === 0 && missingQty === 0) {
      return { executed: false, error: 'Specify at least received, damaged, or missing quantity.' };
    }

    const brand = String(invProduct?.brand || linkedPo?.brand || args.brand || 'Generic');
    const itemName = String(invProduct?.name || linkedPo?.item_name || args.item_name);
    const variant = String(invProduct?.variant || linkedPo?.variant || args.variant || '');
    const packSize = String(invProduct?.pack_size || linkedPo?.pack_size || args.pack_size || '');
    const unit = String(invProduct?.unit || linkedPo?.unit || 'packets');
    const supplierId = linkedPo?.supplier_id ? String(linkedPo.supplier_id) : invProduct?.supplier_id ? String(invProduct.supplier_id) : null;
    const supplierName = String(linkedPo?.supplier_name || invProduct?.supplier_name || '');

    const defRec = resolveReceiverRecord(linkedPo?.receiver_name ? String(linkedPo.receiver_name) : undefined);
    const receiverId = linkedPo?.receiver_id ? String(linkedPo.receiver_id) : defRec ? String(defRec.id) : null;
    const receiverName = String(linkedPo?.receiver_name || defRec?.receiver_name || '');

    let grnStatus = 'Received';
    if (damagedQty > 0 || missingQty > 0) {
      grnStatus = receivedQty > 0 ? 'Delivery Discrepancy' : 'Delivery Discrepancy';
    } else if (linkedPo && receivedQty < orderedQty) {
      grnStatus = 'Partially Received';
    }

    const grnId = `GRN-${Math.floor(1000 + Math.random() * 9000)}`;
    const prevStock = invProduct ? Number(invProduct.quantity) : 0;
    const nextStock = prevStock + receivedQty;

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO goods_received (
          id, purchase_request_id, inventory_id, supplier_id, supplier_name, brand, item_name, variant, pack_size, unit,
          ordered_qty, received_qty, damaged_qty, missing_qty, receiver_id, receiver_name,
          received_date, invoice_ref, delivery_notes, status, is_demo, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        grnId,
        linkedPo ? String(linkedPo.id) : null,
        invProduct ? String(invProduct.id) : null,
        supplierId,
        supplierName,
        brand,
        itemName,
        variant,
        packSize,
        unit,
        orderedQty,
        receivedQty,
        damagedQty,
        missingQty,
        receiverId,
        receiverName,
        now.slice(0, 10),
        typeof args.invoice_ref === 'string' ? args.invoice_ref.trim() : '',
        typeof args.delivery_notes === 'string' ? args.delivery_notes.trim() : '',
        grnStatus,
        isDemo,
        now
      );

      if (invProduct && receivedQty > 0) {
        db.prepare('UPDATE inventory SET quantity = ?, updated_at = ? WHERE id = ?').run(nextStock, now, String(invProduct.id));
        recordStockMovement({
          inventory_id: String(invProduct.id),
          brand: String(invProduct.brand),
          item_name: String(invProduct.name),
          previous_qty: prevStock,
          updated_qty: nextStock,
          action_type: 'purchase_received',
          related_id: String(grnId),
          notes: `Goods received (${grnStatus})`,
        });
      }

      if (linkedPo) {
        const poNextStatus =
          grnStatus === 'Delivery Discrepancy' || grnStatus === 'Partially Received' ? grnStatus : 'Received';
        db.prepare(`UPDATE purchase_requests SET status = ?, received_at = ?, updated_at = ? WHERE id = ?`).run(
          poNextStatus,
          now,
          now,
          String(linkedPo.id)
        );
      }
      db.exec('COMMIT');
    } catch (txErr) {
      db.exec('ROLLBACK');
      throw txErr;
    }

    recordActionHistory({
      instruction,
      toolName: 'record_goods_received',
      targetTable: 'goods_received',
      targetId: grnId,
      previousValue: { inventory_id: invProduct?.id || null, prev_quantity: prevStock, po_id: linkedPo?.id || null, po_status: linkedPo?.status || null },
      updatedValue: { inventory_id: invProduct?.id || null, next_quantity: nextStock, received_qty: receivedQty, damaged_qty: damagedQty, missing_qty: missingQty },
      executionResult: `GRN ${grnId}: accepted ${receivedQty} ${unit} of ${brand} ${itemName} (damaged: ${damagedQty}, missing: ${missingQty}). Stock ${prevStock} -> ${nextStock}.`,
      reversible: true,
    });
    logActivity({
      eventType: 'goods_received',
      title: `Goods Received (${grnStatus}): ${brand} ${itemName}`,
      details: `Accepted ${receivedQty} ${unit} added to stock (${prevStock} -> ${nextStock})${damagedQty ? `, damaged ${damagedQty}` : ''}${missingQty ? `, missing ${missingQty}` : ''}.`,
      itemName,
      requestId: linkedPo ? String(linkedPo.id) : undefined,
      isDemo,
    });

    if (linkedPo) {
      const poRow = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(String(linkedPo.id)) as Record<string, unknown>;
      ctx.onPurchaseUpdated?.(poRow);
      emitRealtimeEvent('order_updated', { request: poRow });
    }
    emitRealtimeEvent('inventory_updated', { item: itemName, stockAfter: nextStock });
    ctx.onInventoryUpdated?.();
    ctx.onGoodsReceivedUpdated?.();
    ctx.onActivityLogged?.();

    return {
      executed: true,
      grn: db.prepare('SELECT * FROM goods_received WHERE id = ?').get(grnId),
      stock_before: prevStock,
      stock_after: nextStock,
      accepted_qty: receivedQty,
      damaged_qty: damagedQty,
      missing_qty: missingQty,
    };
  }

  if (name === 'list_goods_received') {
    const f = String(args.filter || 'all').toLowerCase();
    const today = new Date().toISOString().slice(0, 10);
    const yday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    let rows = db.prepare('SELECT * FROM goods_received ORDER BY created_at DESC LIMIT 30').all() as Array<Record<string, unknown>>;
    if (f === 'today') rows = rows.filter((r) => String(r.received_date) === today);
    else if (f === 'yesterday') rows = rows.filter((r) => String(r.received_date) === yday);
    else if (f === 'discrepancy') rows = rows.filter((r) => Number(r.damaged_qty) > 0 || Number(r.missing_qty) > 0 || r.status === 'Delivery Discrepancy');
    return { count: rows.length, records: rows };
  }

  // 11. REPORTS
  if (name === 'generate_business_report') {
    const rType = String(args.report_type || 'business_summary');
    const items = db
      .prepare('SELECT brand, name, variant, pack_size, quantity, unit, min_stock FROM inventory WHERE deleted_at IS NULL ORDER BY name ASC')
      .all() as Array<Record<string, unknown>>;
    const low = items.filter((i) => Number(i.quantity) < Number(i.min_stock));
    if (rType === 'duplicates') {
      const seen = new Map<string, Array<Record<string, unknown>>>();
      for (const r of items) {
        const key = `${String(r.brand).toLowerCase()}::${String(r.name).toLowerCase()}::${String(r.pack_size).toLowerCase()}`;
        const arr = seen.get(key) || [];
        arr.push(r);
        seen.set(key, arr);
      }
      const dups = Array.from(seen.values()).filter((g) => g.length > 1);
      return { report_type: 'duplicates', duplicate_groups: dups.length, duplicates: dups };
    }
    const orders = db.prepare('SELECT id, brand, item_name, pack_size, quantity, unit, status, supplier_name FROM purchase_requests ORDER BY created_at DESC LIMIT 8').all();
    const activities = db.prepare('SELECT title, details, created_at FROM activity_log ORDER BY created_at DESC LIMIT 8').all();
    return {
      report_type: rType,
      total_skus: items.length,
      low_stock_count: low.length,
      low_stock_sample: low.slice(0, 8),
      recent_orders: orders,
      recent_activities: activities,
    };
  }

  // 11B-0. QUICK SALE DRAFT & ATOMIC CONFIRMATION (No stock deduction prior to confirm, duplicate safe, over-stock check)
  if (name === 'prepare_sale') {
    const rawItems = Array.isArray(args.items) && args.items.length > 0
      ? (args.items as Array<Record<string, unknown>>)
      : args.item_name
        ? [{ brand: args.brand, item_name: args.item_name, quantity: args.quantity, unit: args.unit }]
        : [];
    if (rawItems.length === 0) {
      return { prepared: false, error: 'Specify at least one product and quantity to sell.' };
    }
    const customerName = typeof args.customer_name === 'string' && args.customer_name.trim() ? args.customer_name.trim() : 'Walk-in Customer';
    const allowOverride = args.override_stock === true;

    const resolvedItems: Array<Record<string, unknown>> = [];
    const insufficientItems: Array<Record<string, unknown>> = [];
    let grandTotal = 0;

    for (const entry of rawItems) {
      const qty = Number(entry.quantity || 1);
      if (Number.isNaN(qty) || qty <= 0 || qty > maxQty) {
        return { prepared: false, error: `Quantity for "${entry.item_name}" must be between 1 and ${maxQty}.` };
      }
      let matchedProduct: Record<string, unknown> | undefined;
      const priceHint = entry.unit_price_hint !== undefined ? Number(entry.unit_price_hint) : undefined;
      if (priceHint !== undefined && !Number.isNaN(priceHint) && priceHint > 0) {
        const kw = String(entry.item_name || '').trim().toLowerCase().replace(/s$/, '');
        const priceCandidates = db
          .prepare(`SELECT * FROM inventory WHERE deleted_at IS NULL AND ABS(COALESCE(selling_price, 0) - ?) < 0.01`)
          .all(priceHint) as Array<Record<string, unknown>>;
        matchedProduct =
          priceCandidates.find((r) => `${r.brand} ${r.name} ${r.category} ${r.local_names}`.toLowerCase().includes(kw)) ||
          priceCandidates[0];
      }
      if (!matchedProduct) {
        const m = matchProductDeterministically({
          brand: entry.brand ? String(entry.brand) : undefined,
          itemName: String(entry.item_name || ''),
        });
        if (m.matched && m.product) {
          matchedProduct = m.product as unknown as Record<string, unknown>;
        } else {
          return { prepared: false, error: m.unavailableMessage || `Product "${entry.item_name}" not found in inventory.` };
        }
      }
      const p = matchedProduct;
      const available = Number(p.quantity || 0);
      if (qty > available && !allowOverride) {
        insufficientItems.push({
          brand: p.brand,
          name: p.name,
          requested_qty: qty,
          available_qty: available,
          unit: p.unit,
        });
      }
      const unitPrice = p.selling_price !== null && p.selling_price !== undefined ? Number(p.selling_price) : 0;
      const lineTotal = +(unitPrice * qty).toFixed(2);
      grandTotal += lineTotal;
      resolvedItems.push({
        inventory_id: p.id,
        brand: p.brand,
        item_name: p.name,
        variant: p.variant || '',
        pack_size: p.pack_size || '',
        quantity: qty,
        unit: String(entry.unit || p.unit),
        available_qty: available,
        unit_price: unitPrice,
        line_total: lineTotal,
      });
    }

    if (insufficientItems.length > 0 && !allowOverride) {
      return {
        prepared: false,
        stock_exceeded: true,
        insufficient_items: insufficientItems,
        error: insufficientItems
          .map((i) => `${i.brand} ${i.name}: requested ${i.requested_qty} ${i.unit}, only ${i.available_qty} ${i.unit} in stock`)
          .join('; '),
      };
    }

    const draftId = `SD-${Math.floor(1000 + Math.random() * 9000)}`;
    db.prepare(
      `INSERT INTO sale_drafts (id, items_json, customer_name, total_amount, status, source_instruction, created_at)
       VALUES (?, ?, ?, ?, 'Pending', ?, ?)`
    ).run(draftId, JSON.stringify(resolvedItems), customerName, +grandTotal.toFixed(2), instruction, now);

    const draft = db.prepare('SELECT * FROM sale_drafts WHERE id = ?').get(draftId) as Record<string, unknown>;
    const enrichedDraft = { ...draft, items: resolvedItems };
    ctx.onSaleDraftUpdated?.(enrichedDraft);

    const summaryStr = resolvedItems
      .map((i) => `${i.quantity} ${i.unit} ${i.brand} ${i.item_name}`)
      .join(' and ');
    return {
      prepared: true,
      requires_confirmation: true,
      sale_draft_id: draftId,
      draft: enrichedDraft,
      message: `Quick Sale ready: ${summaryStr} (Total ₹${+grandTotal.toFixed(2)}). Confirm to update stock?`,
    };
  }

  if (name === 'confirm_sale') {
    if (args.owner_confirmed === false) {
      return { executed: false, requires_confirmation: true, error: 'Explicit confirmation required before deducting stock.' };
    }
    const targetId = typeof args.sale_draft_id === 'string' && args.sale_draft_id.trim()
      ? args.sale_draft_id.trim().toUpperCase()
      : '';
    const draft = (
      targetId
        ? db.prepare('SELECT * FROM sale_drafts WHERE UPPER(id) = ?').get(targetId)
        : db.prepare(`SELECT * FROM sale_drafts WHERE status = 'Pending' ORDER BY created_at DESC LIMIT 1`).get()
    ) as Record<string, unknown> | undefined;

    if (!draft) {
      return { executed: false, error: 'No pending Quick Sale draft found to confirm.' };
    }
    if (draft.status === 'Confirmed') {
      return {
        executed: false,
        already_confirmed: true,
        error: `Sale ${draft.id} was already recorded. Duplicate transaction prevented.`,
      };
    }
    if (draft.status === 'Cancelled') {
      return { executed: false, error: `Sale draft ${draft.id} was cancelled.` };
    }

    const items = JSON.parse(String(draft.items_json || '[]')) as Array<Record<string, unknown>>;
    const allowOverride = args.override_stock === true;
    const customerName = String(draft.customer_name || 'Walk-in Customer');
    const saleIds: string[] = [];

    db.exec('BEGIN');
    try {
      for (const item of items) {
        const inv = db.prepare('SELECT * FROM inventory WHERE id = ? AND deleted_at IS NULL').get(String(item.inventory_id)) as Record<string, unknown> | undefined;
        if (!inv) throw new Error(`Inventory item ${item.item_name} not found.`);
        const qty = Number(item.quantity);
        const prevQty = Number(inv.quantity || 0);
        if (qty > prevQty && !allowOverride) {
          throw new Error(`Insufficient stock for ${inv.brand} ${inv.name}: only ${prevQty} ${inv.unit} left.`);
        }
        const nextQty = Math.max(0, +(prevQty - qty).toFixed(2));
        const unitPrice = Number(item.unit_price || inv.selling_price || 0);
        const lineTotal = +(unitPrice * qty).toFixed(2);
        const saleId = `SAL-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
        saleIds.push(saleId);

        db.prepare('UPDATE inventory SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, now, String(inv.id));
        const fefo = allocateFefoBatches(String(inv.id), qty);
        const batNote = fefo.length > 0 ? ` · FEFO: ${fefo.map((b) => `${b.batch_number}(${b.deducted})`).join(', ')}` : '';
        recordStockMovement({
          inventory_id: String(inv.id),
          brand: String(inv.brand),
          item_name: String(inv.name),
          previous_qty: prevQty,
          updated_qty: nextQty,
          action_type: 'sale',
          related_id: saleId,
          notes: `Quick sale confirmed (${qty} ${item.unit || inv.unit})${batNote}`,
        });
        db.prepare(
          `INSERT INTO sales_log (id, inventory_id, brand, item_name, variant, pack_size, quantity, unit, unit_price, total_amount, customer_name, source, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          saleId,
          String(inv.id),
          String(inv.brand),
          String(inv.name),
          String(inv.variant || ''),
          String(inv.pack_size || ''),
          qty,
          String(item.unit || inv.unit),
          unitPrice,
          lineTotal,
          customerName,
          ctx.isDemoMode ? 'demo_voice' : 'voice_ai',
          now
        );

        if (nextQty < Number(inv.min_stock)) {
          createNotification({
            targetRole: 'shopkeeper',
            eventType: 'low_stock',
            title: `Low Stock Alert: ${inv.brand} ${inv.name}`,
            message: `${nextQty} ${inv.unit} remaining (min ${inv.min_stock} ${inv.unit}) after Quick Sale.`,
          });
        }
      }
      db.prepare(`UPDATE sale_drafts SET status = 'Confirmed', confirmed_at = ? WHERE id = ?`).run(now, String(draft.id));
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      return { executed: false, error: e instanceof Error ? e.message : 'Quick Sale transaction failed.' };
    }

    const summaryStr = items.map((i) => `${i.quantity} ${i.unit} ${i.brand} ${i.item_name}`).join(' and ');
    logActivity({
      eventType: 'sale_recorded',
      title: `Quick Sale Recorded (${draft.id})`,
      details: `${summaryStr} sold to ${customerName} (Total ₹${draft.total_amount}).`,
      itemName: String(items[0]?.item_name || ''),
      isDemo,
    });
    emitRealtimeEvent('sale_recorded', { draftId: draft.id, saleIds });
    emitRealtimeEvent('inventory_updated', { source: 'quick_sale' });
    ctx.onSaleDraftUpdated?.({ ...draft, status: 'Confirmed', items });
    ctx.onInventoryUpdated?.();
    ctx.onActivityLogged?.();

    return {
      executed: true,
      sale_draft_id: draft.id,
      sale_ids: saleIds,
      items,
      total_amount: draft.total_amount,
      summary: `${summaryStr} sale recorded successfully.`,
    };
  }

  if (name === 'get_daily_summary') {
    return getDailyBusinessSummary();
  }

  if (name === 'get_sales_summary') {
    const today = new Date().toISOString().slice(0, 10);
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const todayAgg = db
      .prepare(`SELECT COUNT(*) as tx, COALESCE(SUM(total_amount), 0) as rev, COALESCE(SUM(quantity), 0) as qty FROM sales_log WHERE substr(created_at, 1, 10) = ?`)
      .get(today) as { tx: number; rev: number; qty: number };
    const weekAgg = db
      .prepare(`SELECT COUNT(*) as tx, COALESCE(SUM(total_amount), 0) as rev FROM sales_log WHERE created_at >= ?`)
      .get(weekAgo) as { tx: number; rev: number };
    const todayItems = db
      .prepare(`SELECT brand, item_name, SUM(quantity) as qty, unit, SUM(total_amount) as rev FROM sales_log WHERE substr(created_at, 1, 10) = ? GROUP BY inventory_id, LOWER(item_name) LIMIT 5`)
      .all(today);
    return {
      today_transactions: Number(todayAgg?.tx || 0),
      today_revenue: +Number(todayAgg?.rev || 0).toFixed(2),
      today_units: Number(todayAgg?.qty || 0),
      week_transactions: Number(weekAgg?.tx || 0),
      week_revenue: +Number(weekAgg?.rev || 0).toFixed(2),
      today_items: todayItems,
    };
  }

  // 11B. VOICE SALES ENTRY (Direct confirmed sale with stock over-limit protection)
  if (name === 'record_sale') {
    const qty = Number(args.quantity);
    if (Number.isNaN(qty) || qty <= 0 || qty > maxQty) {
      return { executed: false, error: `Valid sale quantity between 1 and ${maxQty} is required.` };
    }
    const m = matchProductDeterministically({
      brand: args.brand ? String(args.brand) : undefined,
      itemName: String(args.item_name || ''),
      variant: args.variant ? String(args.variant) : undefined,
      packSize: args.pack_size ? String(args.pack_size) : undefined,
    });
    if (!m.matched || !m.product) {
      return { executed: false, error: m.unavailableMessage || `Product "${args.item_name}" not found.` };
    }
    const p = m.product;
    const prevQty = Number(p.quantity);
    if (qty > prevQty && args.override_stock !== true) {
      return {
        executed: false,
        stock_exceeded: true,
        available_qty: prevQty,
        error: `Cannot sell ${qty} ${p.unit} of ${p.brand} ${p.name} because only ${prevQty} ${p.unit} is in stock. Enable stock override if physical shelf count differs.`,
      };
    }
    const nextQty = Math.max(0, +(prevQty - qty).toFixed(2));
    const unitPrice = p.selling_price !== null && p.selling_price !== undefined ? Number(p.selling_price) : 0;
    const totalAmt = +(unitPrice * qty).toFixed(2);
    const saleId = `SAL-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const customerName = typeof args.customer_name === 'string' ? args.customer_name.trim() : 'Walk-in Customer';

    db.exec('BEGIN');
    try {
      db.prepare('UPDATE inventory SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, now, String(p.id));
      allocateFefoBatches(String(p.id), qty);
      recordStockMovement({
        inventory_id: String(p.id),
        brand: String(p.brand),
        item_name: String(p.name),
        previous_qty: prevQty,
        updated_qty: nextQty,
        action_type: 'sale',
        related_id: saleId,
        notes: `Sale to ${customerName} (${qty} ${args.unit || p.unit})`,
      });
      db.prepare(
        `INSERT INTO sales_log (id, inventory_id, brand, item_name, variant, pack_size, quantity, unit, unit_price, total_amount, customer_name, source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        saleId,
        String(p.id),
        String(p.brand),
        String(p.name),
        String(p.variant || ''),
        String(p.pack_size || ''),
        qty,
        String(args.unit || p.unit),
        unitPrice,
        totalAmt,
        customerName,
        ctx.isDemoMode ? 'demo_voice' : 'voice_ai',
        now
      );
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }

    if (nextQty < Number(p.min_stock)) {
      createNotification({
        targetRole: 'shopkeeper',
        eventType: 'low_stock',
        title: `Low Stock Alert: ${p.brand} ${p.name}`,
        message: `${nextQty} ${p.unit} remaining (min ${p.min_stock} ${p.unit}) after recent sale.`,
      });
    }

    recordActionHistory({
      instruction,
      toolName: 'record_sale',
      targetTable: 'sales_log',
      targetId: saleId,
      previousValue: { inventory_id: p.id, prev_quantity: prevQty },
      updatedValue: { inventory_id: p.id, next_quantity: nextQty, quantity: qty },
      executionResult: `Sold ${qty} ${p.unit} ${p.brand} ${p.name}${customerName ? ` to ${customerName}` : ''} (₹${totalAmt}). Stock ${prevQty} -> ${nextQty}.`,
      reversible: true,
    });
    logActivity({
      eventType: 'sale_recorded',
      title: `Sale Recorded: ${p.brand} ${p.name}`,
      details: `Sold ${qty} ${p.unit} to ${customerName} (₹${totalAmt}). Remaining stock: ${nextQty} ${p.unit}.`,
      itemName: String(p.name),
      isDemo,
    });
    emitRealtimeEvent('sale_recorded', { saleId, itemName: p.name });
    emitRealtimeEvent('inventory_updated', { item: p.name, stockAfter: nextQty });
    ctx.onInventoryUpdated?.();
    ctx.onActivityLogged?.();
    return {
      executed: true,
      sale_id: saleId,
      item_name: p.name,
      brand: p.brand,
      sold_qty: qty,
      unit: p.unit,
      total_amount: totalAmt,
      stock_before: prevQty,
      stock_after: nextQty,
      low_stock_now: nextQty < Number(p.min_stock),
    };
  }

  // 11C. SUPPLIER COMPARISON + SMART REORDER SUGGESTION
  if (name === 'compare_suppliers') {
    const m = matchProductDeterministically({
      brand: args.brand ? String(args.brand) : undefined,
      itemName: String(args.item_name || ''),
    });
    if (!m.matched || !m.product) {
      return { found: false, error: m.unavailableMessage || 'Product not found for comparison.' };
    }
    const p = m.product;
    const offers = db
      .prepare(
        `SELECT sc.supplier_id, s.name as supplier_name, s.location, sc.purchase_rate, sc.lead_time_days, sc.delivery_hours, sc.moq
         FROM supplier_catalog sc
         JOIN suppliers s ON sc.supplier_id = s.id
         WHERE sc.inventory_id = ? AND s.deleted_at IS NULL AND sc.in_stock = 1
         ORDER BY sc.purchase_rate ASC`
      )
      .all(String(p.id)) as Array<Record<string, unknown>>;

    const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString();
    const salesAgg = db
      .prepare(
        `SELECT COALESCE(SUM(quantity), 0) as sold_30d
         FROM sales_log
         WHERE (inventory_id = ? OR LOWER(item_name) LIKE LOWER(?)) AND created_at >= ?`
      )
      .get(String(p.id), `%${String(p.name)}%`, thirtyDaysAgo) as { sold_30d: number };

    const sold30d = Number(salesAgg?.sold_30d || 0);
    const avgDaily = sold30d / 30;
    const fastestOffer = [...offers].sort((a, b) => Number(a.delivery_hours || 24) - Number(b.delivery_hours || 24))[0] || null;
    const cheapestOffer = [...offers].sort((a, b) => Number(a.purchase_rate || 99999) - Number(b.purchase_rate || 99999))[0] || null;
    const leadDays = Number(fastestOffer?.lead_time_days || 2);
    const smartReorderQty = Math.max(Number(p.suggested_reorder_qty || 10), Math.ceil(avgDaily * (leadDays + 20) / 5) * 5);

    const pref = String(args.preference || 'all').toLowerCase();
    const recommended = pref.includes('fast') ? fastestOffer : cheapestOffer;

    return {
      found: true,
      product: { id: p.id, brand: p.brand, name: p.name, pack_size: p.pack_size, quantity: p.quantity, min_stock: p.min_stock, unit: p.unit },
      offers,
      cheapest: cheapestOffer,
      fastest: fastestOffer,
      recommended,
      smart_reorder: {
        sold_last_30_days: sold30d,
        avg_daily_sale: +avgDaily.toFixed(2),
        lead_time_days: leadDays,
        suggested_qty: smartReorderQty,
        explanation:
          sold30d > 0
            ? `Last 30 days you sold about ${sold30d} ${p.unit}, so based on lead time I suggest ${smartReorderQty} ${p.unit}.`
            : `Recommended reorder quantity: ${smartReorderQty} ${p.unit}.`,
      },
    };
  }

  // 11D. KHATA / UDHAR LEDGER
  if (name === 'record_khata') {
    const act = String(args.action || 'list').toLowerCase();
    if (act === 'list') {
      const entries = db.prepare(`SELECT * FROM khata_ledger ORDER BY created_at DESC LIMIT 30`).all() as Array<Record<string, unknown>>;
      const pendingTotal = entries
        .filter((e) => e.status === 'Pending')
        .reduce((acc, e) => acc + Number(e.amount || 0), 0);
      return { count: entries.length, pending_total: pendingTotal, entries };
    }
    const cust = String(args.customer_name || '').trim();
    if (act === 'add') {
      const amt = Number(args.amount);
      if (!cust || Number.isNaN(amt) || amt <= 0) {
        return { executed: false, error: 'Customer name and positive udhar amount are required.' };
      }
      const id = `KH-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      db.prepare(
        `INSERT INTO khata_ledger (id, customer_name, phone, amount, entry_type, note, status, created_at)
         VALUES (?, ?, ?, ?, 'udhar', ?, 'Pending', ?)`
      ).run(id, cust, String(args.phone || '').trim(), amt, String(args.note || 'Kirana credit').trim(), now);
      logActivity({
        eventType: 'khata_added',
        title: `Khata Udhar Added: ${cust}`,
        details: `Recorded ₹${amt} credit due for ${cust}.`,
        isDemo,
      });
      emitRealtimeEvent('khata_updated', { id });
      ctx.onActivityLogged?.();
      return { executed: true, entry: db.prepare('SELECT * FROM khata_ledger WHERE id = ?').get(id) };
    }
    if (act === 'settle') {
      const row = db
        .prepare(`SELECT * FROM khata_ledger WHERE status = 'Pending' AND LOWER(customer_name) LIKE LOWER(?) ORDER BY created_at DESC LIMIT 1`)
        .get(`%${cust}%`) as Record<string, unknown> | undefined;
      if (!row) return { executed: false, error: `No pending khata entry found for "${cust}".` };
      db.prepare(`UPDATE khata_ledger SET status = 'Settled', settled_at = ? WHERE id = ?`).run(now, String(row.id));
      emitRealtimeEvent('khata_updated', { id: row.id });
      ctx.onActivityLogged?.();
      return { executed: true, entry: db.prepare('SELECT * FROM khata_ledger WHERE id = ?').get(String(row.id)) };
    }
  }

  // 11E. VOICE INVOICE / GST BILL GENERATOR
  if (name === 'generate_invoice') {
    const cust = String(args.customer_name || 'Walk-in Customer').trim();
    const itemName = String(args.item_name || '').trim();
    const qty = Math.max(1, Number(args.quantity || 1));
    let lineItems: Array<{ name: string; brand: string; qty: number; unit: string; rate: number; gstPct: number; amount: number }> = [];

    if (itemName) {
      const m = matchProductDeterministically({ itemName });
      const p = m.product;
      const rate = p && p.selling_price ? Number(p.selling_price) : 60;
      const gstPct = p && p.is_food ? 5 : 18;
      lineItems.push({
        name: p ? String(p.name) : itemName,
        brand: p ? String(p.brand) : 'Kirana',
        qty,
        unit: p ? String(p.unit) : 'pcs',
        rate,
        gstPct,
        amount: +(rate * qty).toFixed(2),
      });
    } else {
      const recentSales = db.prepare(`SELECT * FROM sales_log ORDER BY created_at DESC LIMIT 3`).all() as Array<Record<string, unknown>>;
      lineItems = recentSales.map((s) => ({
        name: String(s.item_name),
        brand: String(s.brand || 'Kirana'),
        qty: Number(s.quantity),
        unit: String(s.unit),
        rate: Number(s.unit_price || 50),
        gstPct: 5,
        amount: Number(s.total_amount || Number(s.quantity) * 50),
      }));
    }

    const subtotal = +lineItems.reduce((a, b) => a + b.amount, 0).toFixed(2);
    const gstTotal = +lineItems.reduce((a, b) => a + b.amount * (b.gstPct / 100), 0).toFixed(2);
    const grandTotal = +(subtotal + gstTotal).toFixed(2);
    const id = `INVCE-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    const invNo = `VV-GST-${Math.floor(1000 + Math.random() * 8999)}`;

    db.prepare(
      `INSERT INTO invoices (id, invoice_no, customer_name, customer_phone, items_json, subtotal, gst_total, grand_total, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, invNo, cust, String(args.customer_phone || ''), JSON.stringify(lineItems), subtotal, gstTotal, grandTotal, ctx.isDemoMode ? 'demo_voice' : 'voice_ai', now);

    emitRealtimeEvent('invoice_created', { id, invoice_no: invNo });
    return {
      executed: true,
      invoice: {
        id,
        invoice_no: invNo,
        customer_name: cust,
        items: lineItems,
        subtotal,
        gst_total: gstTotal,
        grand_total: grandTotal,
        created_at: now,
      },
    };
  }

  // 11F. WEEKLY SUMMARY
  if (name === 'get_weekly_summary') {
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const ordersWeek = (db.prepare(`SELECT COUNT(*) c FROM purchase_requests WHERE created_at >= ?`).get(weekAgo) as { c: number }).c;
    const receivedWeek = (db.prepare(`SELECT COUNT(*) c FROM purchase_requests WHERE status IN ('Sent','Accepted','Dispatched','Delivered','Received','Confirmed') AND created_at >= ?`).get(weekAgo) as { c: number }).c;
    const salesSum = (db.prepare(`SELECT COALESCE(SUM(total_amount), 0) s FROM sales_log WHERE created_at >= ?`).get(weekAgo) as { s: number }).s;
    const lowCount = (db.prepare(`SELECT COUNT(*) c FROM inventory WHERE deleted_at IS NULL AND quantity < min_stock`).get() as { c: number }).c;
    const pendingUdhar = (db.prepare(`SELECT COALESCE(SUM(amount), 0) a FROM khata_ledger WHERE status = 'Pending'`).get() as { a: number }).a;
    return {
      orders_this_week: ordersWeek,
      stock_outs_avoided: receivedWeek,
      sales_revenue_week: +Number(salesSum || 0).toFixed(2),
      low_stock_count: lowCount,
      pending_khata_total: +Number(pendingUdhar || 0).toFixed(2),
      summary_text: `This week: ${ordersWeek} orders placed, ${receivedWeek} stock-outs avoided, ₹${Number(salesSum || 0).toFixed(0)} in sales.`,
    };
  }

  // 11G-0. SMART DEMAND FORECASTING
  if (name === 'get_demand_forecast') {
    const period = Number(args.period_days || 7);
    const forecast = computeDemandForecast(period);
    const filterName = String(args.item_name || '').trim().toLowerCase();
    const focus = String(args.focus || 'all').toLowerCase();
    let list = forecast.products;
    if (filterName) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(filterName) ||
          p.brand.toLowerCase().includes(filterName) ||
          (filterName === 'rice' && p.name.toLowerCase().includes('sona masoori rice'))
      );
    } else if (focus === 'increasing') {
      const inc = list.filter((p) => p.demand_trend === 'Increasing');
      list = inc.length > 0 ? inc : list.filter((p) => p.estimated_daily_demand > 0);
    } else if (focus === 'replenish') {
      list = list.filter((p) => p.needs_replenishment || p.suggested_reorder_qty > 0);
    } else {
      list = list.filter((p) => p.confidence !== 'Insufficient Data' || p.needs_replenishment);
    }
    return {
      period_days: forecast.periodDays,
      formula: forecast.formula,
      summary: forecast.summary,
      products: list.slice(0, 10),
    };
  }

  // 11G. SMART STOCK PREDICTION
  if (name === 'predict_stock') {
    const days = Math.max(1, Math.min(60, Number(args.days || 10)));
    const filterName = String(args.item_name || '').trim().toLowerCase();
    let predictions = computeStockPredictions(days);
    if (filterName) {
      predictions = predictions.filter(
        (p) => p.name.toLowerCase().includes(filterName) || p.brand.toLowerCase().includes(filterName)
      );
    }
    const atRisk = predictions.filter(
      (p) => p.urgency === 'Critical' || p.urgency === 'Soon' || (p.days_remaining !== null && p.days_remaining <= days)
    );
    return {
      days_window: days,
      at_risk_count: atRisk.length,
      at_risk_items: atRisk.slice(0, 12),
      all_count: predictions.length,
      formula: 'Days Remaining = Current Stock / Average Daily Sales (30d)',
    };
  }

  // 11H. ORDER STATUS LOOKUP
  if (name === 'get_order_status') {
    const oid = String(args.order_id || '').trim().toUpperCase();
    if (oid) {
      const order = db.prepare('SELECT * FROM purchase_requests WHERE UPPER(id) = ?').get(oid);
      if (!order) return { found: false, error: `Order ${oid} not found.` };
      return { found: true, order };
    }
    const orders = db.prepare('SELECT * FROM purchase_requests ORDER BY updated_at DESC LIMIT 8').all();
    return { found: true, count: orders.length, orders };
  }

  // 11I. SHOPKEEPER PAYMENT STATUS & RECORDING
  if (name === 'get_payment_status') {
    const status = typeof args.status === 'string' ? args.status : 'all';
    const sup = typeof args.supplier_name === 'string' ? args.supplier_name : undefined;
    const txns = listPayments({ role: 'shopkeeper', status, supplier: sup });
    const summary = getFinancialReport('shopkeeper');
    return {
      totalSupplierPayments: summary.totalSupplierPayments,
      pendingPaymentsTotal: summary.pendingPaymentsTotal,
      outstandingBalance: summary.outstandingBalance,
      failedCount: summary.failedCount,
      recentTransactions: txns.slice(0, 8),
    };
  }

  if (name === 'record_payment') {
    const amt = Number(args.amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) {
      return { executed: false, error: 'Payment amount must be greater than zero.' };
    }
    if (args.confirmed !== true) {
      return {
        executed: false,
        requires_confirmation: true,
        pending_action: {
          amount: amt,
          supplier_name: args.supplier_name || 'Sri Traders',
          payment_method: args.payment_method || 'UPI',
          order_id: args.order_id,
        },
        message: `Confirm recording ₹${amt} ${args.payment_method || 'UPI'} payment${args.supplier_name ? ` to ${args.supplier_name}` : ''}?`,
      };
    }
    const res = recordPayment({
      role: 'shopkeeper',
      purchase_request_id: args.order_id ? String(args.order_id) : undefined,
      supplier_name: args.supplier_name ? String(args.supplier_name) : undefined,
      amount: amt,
      payment_method: args.payment_method ? String(args.payment_method) : 'UPI',
      reference_number: args.reference_number ? String(args.reference_number) : '',
      notes: 'Recorded via Shopkeeper Voice Assistant',
    });
    return { executed: res.ok, payment: res.payment, error: res.error };
  }

  // 12. UNDO
  if (name === 'undo_last_action') {
    const targetId = typeof args.action_id === 'string' ? args.action_id.trim() : '';
    const action = (
      targetId
        ? db.prepare('SELECT * FROM action_history WHERE id = ?').get(targetId)
        : db.prepare(`SELECT * FROM action_history WHERE reversible = 1 AND undone_at IS NULL ORDER BY created_at DESC LIMIT 1`).get()
    ) as Record<string, unknown> | undefined;

    if (!action) return { undone: false, error: 'No reversible action found to undo.' };
    if (action.undone_at) return { undone: false, error: `Action ${action.id} was already undone.` };

    const prev = action.previous_value_json ? (JSON.parse(String(action.previous_value_json)) as Record<string, unknown> | null) : null;
    const upd = action.updated_value_json ? (JSON.parse(String(action.updated_value_json)) as Record<string, unknown> | null) : null;
    const tbl = String(action.target_table);
    const recId = action.target_id ? String(action.target_id) : '';

    if (tbl === 'inventory' && recId) {
      if (prev === null) {
        db.prepare('UPDATE inventory SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, recId);
      } else {
        const current = db.prepare('SELECT * FROM inventory WHERE id = ?').get(recId) as Record<string, unknown> | undefined;
        if (!current) return { undone: false, error: 'Target inventory record no longer exists.' };
        if (upd && upd.quantity !== undefined && Number(current.quantity) !== Number(upd.quantity)) {
          return { undone: false, conflict: true, error: `Cannot safely undo because ${current.name} was modified again.` };
        }
        if (prev.deleted_at === null) db.prepare('UPDATE inventory SET deleted_at = NULL, updated_at = ? WHERE id = ?').run(now, recId);
        if (prev.quantity !== undefined) db.prepare('UPDATE inventory SET quantity = ?, updated_at = ? WHERE id = ?').run(Number(prev.quantity), now, recId);
        if (prev.min_stock !== undefined) db.prepare('UPDATE inventory SET min_stock = ?, updated_at = ? WHERE id = ?').run(Number(prev.min_stock), now, recId);
      }
      ctx.onInventoryUpdated?.();
    } else if (tbl === 'purchase_requests' && recId) {
      if (prev === null) {
        db.prepare(`UPDATE purchase_requests SET status = 'Cancelled', updated_at = ? WHERE id = ?`).run(now, recId);
      } else {
        if (prev.quantity !== undefined) db.prepare('UPDATE purchase_requests SET quantity = ?, updated_at = ? WHERE id = ?').run(Number(prev.quantity), now, recId);
        if (prev.status !== undefined) db.prepare('UPDATE purchase_requests SET status = ?, updated_at = ? WHERE id = ?').run(String(prev.status), now, recId);
      }
      ctx.onPurchaseUpdated?.(db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(recId) as Record<string, unknown>);
    } else if (tbl === 'app_settings' && prev) {
      for (const [k, v] of Object.entries(prev)) setSetting(k, String(v));
      ctx.onPreferencesUpdated?.(getSettingsSnapshot());
    } else if (tbl === 'suppliers' && recId) {
      if (prev === null) db.prepare('UPDATE suppliers SET deleted_at = ? WHERE id = ?').run(now, recId);
      else if (prev.deleted_at === null) db.prepare('UPDATE suppliers SET deleted_at = NULL WHERE id = ?').run(recId);
      ctx.onSuppliersUpdated?.();
    } else if (tbl === 'goods_received' && recId && prev) {
      if (prev.inventory_id && prev.prev_quantity !== undefined) {
        db.prepare('UPDATE inventory SET quantity = ?, updated_at = ? WHERE id = ?').run(Number(prev.prev_quantity), now, String(prev.inventory_id));
        ctx.onInventoryUpdated?.();
      }
      if (prev.po_id && prev.po_status) {
        db.prepare('UPDATE purchase_requests SET status = ?, updated_at = ? WHERE id = ?').run(String(prev.po_status), now, String(prev.po_id));
      }
      db.prepare(`UPDATE goods_received SET status = 'Cancelled' WHERE id = ?`).run(recId);
      ctx.onGoodsReceivedUpdated?.();
    } else if (tbl === 'sales_log' && recId && prev) {
      if (prev.inventory_id && prev.prev_quantity !== undefined) {
        db.prepare('UPDATE inventory SET quantity = ?, updated_at = ? WHERE id = ?').run(Number(prev.prev_quantity), now, String(prev.inventory_id));
        ctx.onInventoryUpdated?.();
      }
      db.prepare('DELETE FROM sales_log WHERE id = ?').run(recId);
    }

    db.prepare(`UPDATE action_history SET confirmation_status = 'undone', undone_at = ? WHERE id = ?`).run(now, String(action.id));
    logActivity({ eventType: 'stock_updated', title: `Action Undone: ${action.tool_name}`, details: `Reversed ${action.execution_result}`, isDemo });
    ctx.onActivityLogged?.();
    return { undone: true, action_id: action.id, reversed: action.execution_result };
  }

  return { error: `Unknown tool: ${name}` };
}
