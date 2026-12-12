export type UserRole = 'shopkeeper' | 'supplier' | 'receiver';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  display_name: string;
  org_name: string;
  supplier_id: string | null;
  phone?: string;
  address?: string;
  preferred_language?: string;
}

export type NavTab =
  | 'overview'
  | 'voice'
  | 'inventory'
  | 'sales'
  | 'forecasting'
  | 'predictions'
  | 'marketplace'
  | 'find_suppliers'
  | 'suppliers'
  | 'purchases'
  | 'receivers'
  | 'receiving'
  | 'reports'
  | 'payments'
  | 'analytics'
  | 'khata'
  | 'activity'
  | 'settings'
  | 'rec_overview'
  | 'rec_voice'
  | 'rec_incoming'
  | 'rec_dispatch'
  | 'rec_godowns'
  | 'rec_catalogue'
  | 'rec_customers'
  | 'rec_payments'
  | 'rec_analytics'
  | 'rec_history';

export type VoiceState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'interrupted'
  | 'awaiting_confirm'
  | 'confirmed'
  | 'error';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface SupportedLanguage {
  code: string;
  name: string;
  nativeName: string;
  speechMode: 'native_live' | 'reasoning_tts_fallback';
  note: string;
}

export interface GeminiVoiceOption {
  name: string;
  tone: string;
  description: string;
  styleTags: string[];
}

export interface DashboardLayout {
  order: Array<'summary' | 'hero' | 'alerts' | 'activity'>;
  hidden: string[];
}

export interface AppPreferences {
  shop_name: string;
  owner_name: string;
  owner_phone: string;
  shop_location: string;
  business_category: string;
  currency: string;
  default_unit: string;
  account_email: string;
  default_language: string;
  ui_language?: string;
  input_language?: string;
  spoken_language?: string;
  supported_languages: string[];
  auto_language_detect: string;
  voice_name: string;
  speaking_style: string;
  speaking_speed: string;
  voice_output_enabled?: string;
  auto_play_speech?: string;
  preferred_mic_id?: string;
  preferred_speaker_id?: string;
  onboarding_completed?: string;
  response_style: string;
  greeting_preference: string;
  autonomy_mode: 'assist' | 'trusted' | 'confirmation';
  theme_mode: ThemeMode;
  accent_colour: 'blue' | 'lavender' | 'cyan' | 'emerald' | 'rose';
  text_size: 'compact' | 'normal' | 'large';
  density: 'comfortable' | 'compact';
  animations_enabled: string;
  dashboard_layout: DashboardLayout;
  save_conversation_history: string;
  barge_in_enabled: string;
  low_stock_alerts_enabled: string;
  out_of_stock_alerts_enabled: string;
  demand_forecast_alerts_enabled?: string;
  purchase_updates_enabled: string;
  purchase_confirmations_enabled: string;
  daily_summary_enabled: string;
  default_min_stock_threshold?: string;
  supplier_preference_mode?: string;
  sales_allow_override?: string;
}

export interface HealthStatus {
  ok: boolean;
  product: string;
  team: string;
  assistantStatus: 'available' | 'temporarily_unavailable';
  geminiConfigured: boolean;
  liveWebsocketSupported?: boolean;
  mode: 'live' | 'demo';
  voiceName: string;
  defaultLanguage: string;
  shopName: string;
  autonomyMode: 'assist' | 'trusted' | 'confirmation';
  preferences: AppPreferences;
}

export interface BrandRecord {
  id: string;
  name: string;
  manufacturer: string;
  parent_company: string;
  category_focus: string;
  is_food: number;
  fssai_licence: string | null;
  fssai_holder: string | null;
  fssai_status: string;
  fssai_source: string;
  fssai_verified_at: string | null;
  is_demo: number;
}

export interface SupplierRecord {
  id: string;
  name: string;
  contact_person?: string;
  phone: string;
  email?: string;
  channel: string;
  location: string;
  delivery_info?: string;
  notes?: string;
  rating?: number | null;
  rating_count?: number;
  distance_km?: number | null;
  catalogCount?: number;
  is_demo: number;
  created_at: string;
}

export interface SupplierCatalogEntry {
  id: string;
  supplier_id: string;
  inventory_id: string;
  brand: string;
  product_name: string;
  variant: string;
  pack_size: string;
  unit: string;
  moq: number;
  purchase_rate: number | null;
  in_stock: number;
  category?: string;
  shop_stock?: number;
  min_stock?: number;
}

export interface InventoryItem {
  id: string;
  sku?: string;
  barcode?: string | null;
  name: string;
  brand: string;
  manufacturer?: string;
  category: string;
  subcategory?: string;
  variant?: string;
  pack_size?: string;
  unit: string;
  local_names: string;
  description?: string;
  quantity: number;
  min_stock: number;
  max_stock?: number;
  suggested_reorder_qty: number;
  purchase_price?: number | null;
  selling_price?: number | null;
  mrp?: number | null;
  supplier_id: string | null;
  supplier_name?: string;
  supplier_phone?: string;
  supplier_channel?: string;
  is_food?: number;
  fssai_licence?: string | null;
  fssai_status?: string;
  batch_number?: string;
  expiry_date?: string;
  image_url?: string;
  expiring_soon?: boolean;
  is_expired?: boolean;
  pending_order_qty?: number;
  has_pending_order?: boolean;
  recommended_reorder_qty?: number;
  catalogue_source?: string;
  verification_status?: string;
  status: 'Available' | 'Low Stock' | 'Out of Stock';
  is_demo: number;
  updated_at: string;
}

export type PurchaseStatus =
  | 'Draft'
  | 'Awaiting Confirmation'
  | 'Confirmed'
  | 'Sent'
  | 'Accepted'
  | 'Dispatched'
  | 'Delivered'
  | 'Partially Received'
  | 'Received'
  | 'Delivery Discrepancy'
  | 'Cancelled';

export interface PurchaseRequest {
  id: string;
  inventory_id: string | null;
  brand?: string;
  item_name: string;
  variant?: string;
  pack_size?: string;
  quantity: number;
  unit: string;
  total_measure?: string;
  supplier_id: string | null;
  supplier_name: string;
  unit_price?: number | null;
  total_amount?: number | null;
  status: PurchaseStatus;
  source: string;
  supplier_notification_status: 'not_sent' | 'simulated_sent' | 'sent';
  notes: string | null;
  receiver_id?: string | null;
  receiver_name?: string;
  delivery_address?: string;
  requested_delivery_date?: string;
  delivery_otp?: string;
  expected_delivery_time?: string;
  driver_name?: string;
  vehicle_number?: string;
  delivery_slot?: string;
  payment_status?: 'Pending' | 'Partially Paid' | 'Paid';
  payment_method?: string;
  paid_amount?: number;
  counter_offer_json?: string | null;
  urgency?: string;
  accepted_at?: string | null;
  dispatched_at?: string | null;
  delivered_at?: string | null;
  received_at?: string | null;
  receiver_notes?: string;
  is_demo: number;
  created_at: string;
  updated_at: string;
  confirmed_at: string | null;
}

export interface ReceiverRecord {
  id: string;
  receiver_name: string;
  shop_name: string;
  phone: string;
  alternate_phone?: string;
  email?: string;
  address_line: string;
  landmark?: string;
  city: string;
  district?: string;
  state: string;
  pin_code: string;
  delivery_instructions?: string;
  preferred_delivery_time?: string;
  contact_preference?: string;
  is_default: number;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export interface GoodsReceivedRecord {
  id: string;
  purchase_request_id: string | null;
  inventory_id: string | null;
  supplier_id: string | null;
  supplier_name: string;
  brand: string;
  item_name: string;
  variant: string;
  pack_size: string;
  unit: string;
  ordered_qty: number;
  received_qty: number;
  damaged_qty: number;
  missing_qty: number;
  receiver_id: string | null;
  receiver_name: string;
  received_date: string;
  invoice_ref?: string;
  delivery_notes?: string;
  status: string;
  is_demo: number;
  created_at: string;
}

export interface ProductSearchResponse {
  items: InventoryItem[];
  total: number;
  fuzzyUsed: boolean;
  suggestions: string[];
  facets: {
    brands: string[];
    categories: string[];
    suppliers: string[];
    packSizes: string[];
  };
  recentSearches: Array<{ query: string; created_at: string }>;
}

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

export interface ActivityEntry {
  id: string;
  event_type: string;
  title: string;
  details: string;
  item_name: string | null;
  request_id: string | null;
  is_demo: number;
  created_at: string;
}

export interface ActionHistoryEntry {
  id: string;
  instruction: string;
  tool_name: string;
  target_table: string;
  target_id: string | null;
  previous_value_json: string | null;
  updated_value_json: string | null;
  execution_result: string;
  confirmation_status: string;
  reversible: number;
  undone_at: string | null;
  created_at: string;
}

export interface TranscriptMessage {
  id?: number;
  role: 'owner' | 'ai' | 'system';
  text: string;
  language?: string;
  latency_ms?: number | null;
  created_at: string;
}

export interface OverviewData {
  geminiConfigured: boolean;
  assistantStatus: 'available' | 'temporarily_unavailable';
  mode: 'live' | 'demo';
  shopName: string;
  summary: {
    totalInventoryItems: number;
    lowStockCount: number;
    pendingPurchaseRequests: number;
    completedOrdersCount: number;
    demoInventoryCount: number;
    liveInventoryCount: number;
    expiringCount?: number;
    alertingExpiryCount?: number;
    receiversCount?: number;
    goodsReceivedCount?: number;
  };
  lowStockItems: InventoryItem[];
  expiringAlerts?: ProductBatchRecord[];
  pendingRequests: PurchaseRequest[];
  recentCompletedOrders: PurchaseRequest[];
  recentActivity: ActivityEntry[];
}

export interface SettingsPayload {
  settings: AppPreferences;
  suppliers: SupplierRecord[];
  languages: SupportedLanguage[];
  voices: GeminiVoiceOption[];
  assistantService: {
    status: 'available' | 'temporarily_unavailable';
    label: string;
  };
}

export interface LatencyMetrics {
  totalMs?: number;
  firstAudioMs?: number;
  connectMs?: number;
  toolExecMs?: number;
  dbExecMs?: number;
  totalTurnMs?: number;
}

export interface AgentTurnResponse {
  mode: 'live' | 'demo';
  speechMode: 'native_live' | 'reasoning_tts_fallback' | 'demo';
  sessionId: string;
  detectedLanguage: string;
  reply: string;
  toolTrace: Array<{ tool: string; args: Record<string, unknown>; result: Record<string, unknown> }>;
  activeRequest: PurchaseRequest | null;
  pendingSaleDraft?: SaleDraft | null;
  preferencesUpdated: AppPreferences | null;
  inventoryChanged: boolean;
  suppliersChanged: boolean;
  voiceSwitchedTo: string | null;
  latencyMetrics?: LatencyMetrics;
}

export interface SaleDraftItem {
  inventory_id: string;
  brand: string;
  item_name: string;
  variant?: string;
  pack_size?: string;
  quantity: number;
  unit: string;
  available_qty: number;
  unit_price: number;
  line_total: number;
}

export interface SaleDraft {
  id: string;
  items: SaleDraftItem[];
  customer_name: string;
  total_amount: number;
  status: 'Pending' | 'Confirmed' | 'Cancelled';
  source_instruction?: string;
  created_at: string;
  confirmed_at?: string | null;
}

export interface SalesSummaryPayload {
  todayRevenue: number;
  todayTransactions: number;
  todayUnits: number;
  weekRevenue: number;
  weekTransactions: number;
  productWise: Array<{
    brand: string;
    item_name: string;
    unit: string;
    total_qty: number;
    total_revenue: number;
    tx_count: number;
  }>;
  pendingDrafts: SaleDraft[];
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

export interface NotificationItem {
  id: string;
  target_role: string;
  event_type: string;
  title: string;
  message: string;
  request_id: string | null;
  is_read: number;
  created_at: string;
}

export interface SaleEntry {
  id: string;
  inventory_id: string | null;
  brand: string;
  item_name: string;
  variant: string;
  pack_size: string;
  quantity: number;
  unit: string;
  unit_price: number | null;
  total_amount: number | null;
  customer_name: string;
  source: string;
  created_at: string;
}

export interface KhataEntry {
  id: string;
  customer_name: string;
  phone: string;
  amount: number;
  entry_type: string;
  note: string;
  status: 'Pending' | 'Settled';
  settled_at: string | null;
  created_at: string;
}

export interface InvoiceItemLine {
  name: string;
  brand: string;
  qty: number;
  unit: string;
  rate: number;
  gstPct: number;
  amount: number;
}

export interface InvoiceRecord {
  id: string;
  invoice_no: string;
  customer_name: string;
  customer_phone: string;
  items: InvoiceItemLine[];
  subtotal: number;
  gst_total: number;
  grand_total: number;
  created_at: string;
}

export interface SupplierOffer {
  supplier_id: string;
  supplier_name: string;
  location: string;
  purchase_rate: number;
  lead_time_days: number;
  delivery_hours: number;
  moq: number;
}

export interface SupplierCompareResult {
  found: boolean;
  offers: SupplierOffer[];
  cheapest: SupplierOffer | null;
  fastest: SupplierOffer | null;
  smart_reorder: {
    sold_last_30_days: number;
    avg_daily_sale: number;
    lead_time_days: number;
    suggested_qty: number;
    explanation: string;
  };
}

export interface AnalyticsPayload {
  topSelling: Array<{ item_name: string; brand: string; unit: string; total_qty: number; total_revenue: number }>;
  spendBySupplier: Array<{ supplier_name: string; order_count: number; total_spend: number }>;
  stockOutRisk: Array<{ id: string; brand: string; name: string; quantity: number; min_stock: number; unit: string; expiry_date?: string }>;
  salesByDay: Array<{ day: string; revenue: number; qty: number }>;
  ordersByWeek: Array<{ status: string; count: number }>;
}

export interface WeeklySummary {
  orders_this_week: number;
  stock_outs_avoided: number;
  sales_revenue_week: number;
  low_stock_count: number;
  pending_khata_total: number;
  summary_text: string;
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

export interface SupplierDiscoverOffer {
  id: string;
  supplier_id: string;
  inventory_id: string;
  brand: string;
  product_name: string;
  variant: string;
  pack_size: string;
  unit: string;
  moq: number;
  purchase_rate: number | null;
  lead_time_days: number;
  delivery_hours: number;
  in_stock: number;
  supplier_name: string;
  supplier_phone: string;
  location: string;
  delivery_info?: string;
  channel: string;
  rating?: number | null;
  rating_count?: number;
  distance_km?: number | null;
  category: string;
  shop_stock: number;
  min_stock: number;
  preferred_supplier_id: string | null;
}

export interface BrandPreferenceInfo {
  hasUsualBrand: boolean;
  usualBrand: string | null;
  differsFromUsual: boolean;
  warningMessage: string | null;
}

export interface SmartReorderRow {
  inventory_id: string;
  product_name: string;
  brand: string;
  preferred_brand: string;
  category: string;
  pack_size: string;
  unit: string;
  current_stock: number;
  min_stock: number;
  avg_daily_sales: number;
  estimated_stockout_date: string | null;
  suggested_qty: number;
  preferred_supplier: string;
  supplier_id: string | null;
  already_ordered_qty: number;
  unit_cost: number | null;
  estimated_purchase_cost: number | null;
  alternative_brands: Array<{
    inventory_id: string;
    brand: string;
    name: string;
    pack_size: string;
    purchase_price: number | null;
    fssai_status: string;
    supplier_name: string;
  }>;
}

export interface PricingInsightRow {
  inventory_id: string;
  brand: string;
  name: string;
  pack_size: string;
  unit: string;
  category: string;
  purchase_cost: number | null;
  current_selling_price: number | null;
  mrp: number | null;
  gross_profit_per_unit: number | null;
  margin_pct: number | null;
  suggested_selling_price: number | null;
  estimated_profit_at_suggested: number | null;
  above_mrp_prevented: boolean;
  is_estimate: boolean;
}

export interface BestProductRecommendation {
  inventory_id: string;
  brand: string;
  name: string;
  category: string;
  pack_size: string;
  unit: string;
  current_stock: number;
  sold_last_30_days: number;
  gross_margin_pct: number | null;
  purchase_cost: number | null;
  mrp: number | null;
  supplier_name: string;
  fssai_status: string;
  reason: string;
  is_general_suggestion: boolean;
}

export interface ReceiverCatalogueItem {
  id: string;
  supplier_id: string;
  supplier_name: string;
  inventory_id: string;
  brand: string;
  product_name: string;
  variant: string;
  pack_size: string;
  unit: string;
  category: string;
  moq: number;
  purchase_rate: number | null;
  available_stock: number;
  lead_time_days: number;
  delivery_hours: number;
  in_stock: number;
  bulk_slabs: Array<{ min_qty: number; rate: number }>;
}

export interface PaymentRecord {
  id: string;
  purchase_request_id: string | null;
  shop_id: string | null;
  shop_name: string;
  supplier_id: string | null;
  supplier_name: string;
  direction: string;
  amount: number;
  payment_method: string;
  status: 'Pending' | 'Partially Paid' | 'Completed' | 'Failed' | 'Refunded';
  reference_number: string;
  gateway_provider: string;
  verified_by_server: number;
  verified_by_role: string;
  idempotency_key: string | null;
  notes: string;
  receipt_number: string;
  created_by_role: string;
  created_at: string;
  updated_at: string;
}

export interface FinancialSummary {
  role: UserRole;
  totalSalesRevenue: number;
  totalCollections: number;
  totalSupplierPayments: number;
  pendingPaymentsTotal: number;
  outstandingBalance: number;
  failedCount: number;
  estimatedGrossProfit: number | null;
  profitNote: string;
  methodBreakdown: Record<string, number>;
  orderBalances: Array<{
    id: string;
    item_name: string;
    brand: string;
    supplier_name: string;
    total_amount: number | null;
    paid_amount: number | null;
    payment_status: string;
    payment_method: string;
    created_at: string;
  }>;
}

export interface WhatsAppStatusPayload {
  env: {
    connected: boolean;
    signatureEnforcementEnabled: boolean;
    verifyTokenConfigured: boolean;
    verifyToken: string;
    phoneNumberIdMasked: string | null;
    missingCredentials: string[];
    apiVersion: string;
  };
  account: {
    id: string;
    phone_number: string;
    display_name: string;
    opted_in: number;
    notify_order_updates: number;
    notify_payments: number;
    notify_low_stock: number;
    notify_dispatch: number;
    preferred_language: string;
  } | null;
  messages: Array<{
    id: string;
    direction: 'inbound' | 'outbound';
    phone_number: string;
    message_text: string;
    status: string;
    error_message: string;
    created_at: string;
  }>;
}

export interface StockMovementRecord {
  id: string;
  inventory_id: string | null;
  brand: string;
  item_name: string;
  previous_qty: number;
  updated_qty: number;
  delta: number;
  action_type: string;
  actor_role: string;
  actor_name: string;
  related_id: string;
  notes: string;
  created_at: string;
}

export interface ShopBranch {
  id: string;
  branch_name: string;
  shop_type: string;
  address_line: string;
  city: string;
  district: string;
  state: string;
  pin_code: string;
  phone: string;
  gstin: string;
  fssai_licence: string;
  business_hours: string;
  is_default: number;
}

export interface WholesaleLocation {
  id: string;
  supplier_id: string;
  location_name: string;
  location_type: string;
  address_line: string;
  city: string;
  district: string;
  state: string;
  pin_code: string;
  contact_person: string;
  phone: string;
  operating_hours: string;
  delivery_coverage: string;
  delivery_charge: number;
  est_delivery_time: string;
  stockItems?: Array<Record<string, unknown>>;
}

export interface ContractorSummary extends SupplierRecord {
  owner_name?: string;
  business_type?: string;
  description?: string;
  gstin?: string;
  fssai_licence?: string;
  verification_status?: string;
  operating_hours?: string;
  delivery_coverage?: string;
  return_policy?: string;
  payment_terms?: string;
  cancellation_policy?: string;
  city?: string;
  district?: string;
  state?: string;
  pin_code?: string;
  locations?: WholesaleLocation[];
  location_count?: number;
  product_count?: number;
  platform_order_count?: number;
  connection_status?: string | null;
  is_favourite?: boolean;
}

export interface MarketplaceListing {
  id: string;
  supplier_id: string;
  inventory_id: string;
  brand: string;
  product_name: string;
  variant: string;
  pack_size: string;
  unit: string;
  moq: number;
  purchase_rate: number;
  mrp: number | null;
  available_stock: number;
  supplier_name: string;
  verification_status: string;
  godown_name: string;
  godown_city: string;
  godown_pin: string;
  calc_delivery_charge: number;
  calc_delivery_time: string;
  total_cost_estimate: number;
  offer_text?: string;
  inv_category?: string;
  return_policy?: string;
}

export interface ExpiryRuleRecord {
  category_key: string;
  label: string;
  alert_days_before: number;
}

export interface ProductBatchRecord {
  id: string;
  inventory_id: string;
  batch_number: string;
  brand: string;
  item_name: string;
  unit: string;
  category: string;
  quantity: number;
  remaining_qty: number;
  purchase_date: string;
  expiry_date: string;
  expiry_time?: string;
  expiry_at?: string;
  purchase_price: number | null;
  selling_price: number | null;
  supplier_name: string;
  status: string;
  days_left: number | null;
  hours_left?: number | null;
  is_expired: boolean;
  alert_days_before?: number;
  category_rule_label?: string;
  is_within_alert_window?: boolean;
  alert_trigger_at?: string | null;
  value_at_risk: number | null;
}

export interface BatchSummary {
  expiredCount: number;
  alertingNowCount?: number;
  within1Day: number;
  within3Days: number;
  within7Days: number;
  within15Days: number;
  within30Days: number;
  totalValueAtRisk: number;
  rules?: ExpiryRuleRecord[];
}

export interface DailyBusinessSummary {
  date: string;
  totalSales: number;
  billCount: number;
  unitsSold: number;
  cashCollections: number;
  upiCollections: number;
  pendingPayments: number;
  estimatedGrossProfit: number | null;
  fastMovingProducts: Array<{ brand: string; item_name: string; qty: number; unit: string; revenue: number }>;
  lowStockCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  pendingOrdersCount: number;
}
