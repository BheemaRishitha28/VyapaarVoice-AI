import type {
  ActionHistoryEntry,
  ActivityEntry,
  AgentTurnResponse,
  AnalyticsPayload,
  AppPreferences,
  AuthUser,
  BatchSummary,
  BestProductRecommendation,
  BrandPreferenceInfo,
  BrandRecord,
  ContractorSummary,
  DailyBusinessSummary,
  DemandForecastPayload,
  ExpiryRuleRecord,
  FinancialSummary,
  GeminiVoiceOption,
  GoodsReceivedRecord,
  HealthStatus,
  InventoryItem,
  InvoiceRecord,
  KhataEntry,
  MarketplaceListing,
  NotificationItem,
  OverviewData,
  ParsedImportRow,
  PaymentRecord,
  PricingInsightRow,
  ProductBatchRecord,
  ProductSearchResponse,
  PurchaseRequest,
  ReceiverCatalogueItem,
  ReceiverRecord,
  SaleDraft,
  SaleEntry,
  SalesSummaryPayload,
  SettingsPayload,
  ShopBranch,
  SmartReorderRow,
  StockMovementRecord,
  StockPredictionRow,
  SupplierCatalogEntry,
  SupplierCompareResult,
  SupplierDiscoverOffer,
  SupplierRecord,
  SupportedLanguage,
  UserRole,
  WholesaleLocation,
  WeeklySummary,
  WhatsAppStatusPayload,
} from '../types';

const TOKEN_KEY = 'vv_auth_token';
const OFFLINE_QUEUE_KEY = 'vv_offline_queue';

export const API_BASE = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_URL || '').replace(/\/$/, '');

export function apiUrl(path: string): string {
  return path.startsWith('http://') || path.startsWith('https://') ? path : `${API_BASE}${path}`;
}

const GET_CACHE = new Map<string, { ts: number; data: unknown }>();
const IN_FLIGHT_GET = new Map<string, Promise<unknown>>();
const GET_CACHE_TTL_MS = 8000;

export function clearApiCache(): void {
  GET_CACHE.clear();
  IN_FLIGHT_GET.clear();
}

export function getAuthToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token: string | null, rememberMe = true): void {
  clearApiCache();
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    if (token) {
      if (rememberMe) localStorage.setItem(TOKEN_KEY, token);
      else sessionStorage.setItem(TOKEN_KEY, token);
    }
  } catch {
    // ignore storage errors
  }
}

export interface QueuedAction {
  url: string;
  method: string;
  body: string;
  createdAt: string;
}

export function getOfflineQueue(): QueuedAction[] {
  try {
    return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]') as QueuedAction[];
  } catch {
    return [];
  }
}

export async function flushOfflineQueue(): Promise<number> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;
  const queue = getOfflineQueue();
  if (queue.length === 0) return 0;
  const remaining: QueuedAction[] = [];
  let synced = 0;
  for (const item of queue) {
    try {
      const token = getAuthToken();
      const res = await fetch(apiUrl(item.url), {
        method: item.method,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: item.body,
      });
      if (res.ok) synced++;
      else remaining.push(item);
    } catch {
      remaining.push(item);
    }
  }
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
  return synced;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const method = (init?.method || 'GET').toUpperCase();
  const cacheKey = `${token.slice(-12)}::${url}`;

  if (
    method === 'GET' &&
    init?.cache !== 'no-store' &&
    !url.startsWith('/api/auth/me')
  ) {
    const cached = GET_CACHE.get(cacheKey);
    if (cached && Date.now() - cached.ts < GET_CACHE_TTL_MS) {
      return cached.data as T;
    }
    const inflight = IN_FLIGHT_GET.get(cacheKey);
    if (inflight) {
      return (await inflight) as T;
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    !navigator.onLine &&
    method !== 'GET' &&
    !url.startsWith('/api/auth')
  ) {
    const queue = getOfflineQueue();
    queue.push({ url, method, body: String(init?.body || '{}'), createdAt: new Date().toISOString() });
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
    throw new Error('Offline mode: Action saved locally and will sync automatically when back online.');
  }

  const execFetch = async (): Promise<T> => {
    const res = await fetch(apiUrl(url), {
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers || {}),
      },
      ...init,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        (data as { error?: string; message?: string }).error ||
          (data as { message?: string }).message ||
          `Request failed (${res.status})`
      );
    }
    if (method === 'GET' && init?.cache !== 'no-store' && !url.startsWith('/api/auth/me')) {
      GET_CACHE.set(cacheKey, { ts: Date.now(), data });
    } else if (method !== 'GET') {
      GET_CACHE.clear();
    }
    return data as T;
  };

  if (method === 'GET' && init?.cache !== 'no-store' && !url.startsWith('/api/auth/me')) {
    const p = execFetch().finally(() => IN_FLIGHT_GET.delete(cacheKey));
    IN_FLIGHT_GET.set(cacheKey, p);
    return p;
  }
  return execFetch();
}

export const api = {
  health: () => request<HealthStatus>('/api/health'),
  catalog: () => request<{ languages: SupportedLanguage[]; voices: GeminiVoiceOption[] }>('/api/catalog'),
  auth: {
    login: (payload: { email?: string; identifier?: string; password: string; role?: UserRole; remember_me?: boolean }) =>
      request<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    signup: (payload: {
      email: string;
      password: string;
      role: UserRole;
      display_name: string;
      org_name: string;
      phone?: string;
      address?: string;
      items_supplied?: string;
      preferred_language?: string;
      business_type?: string;
      city?: string;
      district?: string;
      state?: string;
      pin_code?: string;
      gstin?: string;
      fssai_licence?: string;
      operating_hours?: string;
      shop_type?: string;
      remember_me?: boolean;
    }) =>
      request<{ token: string; user: AuthUser }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    forgotPassword: (payload: { identifier: string; new_password: string }) =>
      request<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    changePassword: (payload: { current_password: string; new_password: string }) =>
      request<{ ok: boolean; message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    me: () => request<{ user: AuthUser }>('/api/auth/me'),
    logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  },
  notifications: () => request<{ notifications: NotificationItem[]; unreadCount: number }>('/api/notifications'),
  markNotificationRead: (id: string) =>
    request<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  markAllNotificationsRead: () => request<{ ok: boolean }>('/api/notifications/read-all', { method: 'POST' }),

  receiverOverview: () =>
    request<{
      orgName: string;
      godowns: SupplierRecord[];
      summary: {
        incomingCount: number;
        acceptedCount: number;
        dispatchedCount: number;
        deliveredCount: number;
        deliveredThisWeek?: number;
        pendingPaymentsTotal?: number;
      };
      orders: PurchaseRequest[];
    }>('/api/receiver-portal/overview'),
  receiverOrders: (status = 'all', godown = 'all') =>
    request<{ orders: PurchaseRequest[] }>(
      `/api/receiver-portal/orders?status=${encodeURIComponent(status)}&godown=${encodeURIComponent(godown)}`
    ),
  acceptOrder: (id: string, payload: { expected_delivery_time?: string; receiver_notes?: string }) =>
    request<{ ok: boolean; request: PurchaseRequest }>(
      `/api/receiver-portal/orders/${encodeURIComponent(id)}/accept`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  rejectOrder: (id: string, reason: string) =>
    request<{ ok: boolean; request: PurchaseRequest }>(
      `/api/receiver-portal/orders/${encodeURIComponent(id)}/reject`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    ),
  partialAcceptOrder: (id: string, payload: { accepted_qty: number; expected_delivery_time?: string; receiver_notes?: string }) =>
    request<{ ok: boolean; request: PurchaseRequest }>(
      `/api/receiver-portal/orders/${encodeURIComponent(id)}/partial-accept`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  counterOfferOrder: (
    id: string,
    payload: { proposed_qty?: number; proposed_unit_price?: number; proposed_eta?: string; note?: string }
  ) =>
    request<{ ok: boolean; request: PurchaseRequest }>(
      `/api/receiver-portal/orders/${encodeURIComponent(id)}/counter-offer`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  dispatchOrder: (
    id: string,
    payload: {
      expected_delivery_time?: string;
      receiver_notes?: string;
      driver_name?: string;
      vehicle_number?: string;
      delivery_slot?: string;
    }
  ) =>
    request<{ ok: boolean; otp: string; request: PurchaseRequest }>(
      `/api/receiver-portal/orders/${encodeURIComponent(id)}/dispatch`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  deliverOrder: (id: string) =>
    request<{ ok: boolean; otp: string; request: PurchaseRequest }>(
      `/api/receiver-portal/orders/${encodeURIComponent(id)}/deliver`,
      { method: 'POST' }
    ),
  receiverCatalogue: () => request<{ items: ReceiverCatalogueItem[] }>('/api/receiver-portal/catalogue'),
  updateReceiverCatalogue: (
    id: string,
    payload: {
      purchase_rate?: number;
      available_stock?: number;
      moq?: number;
      delivery_hours?: number;
      in_stock?: number;
      bulk_slabs?: Array<{ min_qty: number; rate: number }>;
    }
  ) =>
    request<{ ok: boolean; entry: ReceiverCatalogueItem }>(`/api/receiver-portal/catalogue/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  receiverCustomers: () =>
    request<{
      customers: Array<{ shop_name: string; address: string; order_count: number; total_spend: number; last_order_at: string }>;
    }>('/api/receiver-portal/customers'),
  receiverPayments: () =>
    request<{
      summary: { pendingTotal: number; collectedTotal: number };
      orders: PurchaseRequest[];
    }>('/api/receiver-portal/payments'),
  recordReceiverPayment: (id: string, payload: { payment_status: string; payment_method: string; paid_amount?: number }) =>
    request<{ ok: boolean; request: PurchaseRequest }>(`/api/receiver-portal/orders/${encodeURIComponent(id)}/payment`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  receiverAnalytics: () =>
    request<{
      mostOrdered: Array<{ item_name: string; brand: string; total_qty: number; total_revenue: number; orders: number }>;
      totalRevenue: number;
      totalOrders: number;
      deliveryRatePct: number;
      demandForecast: Array<{ item_name: string; brand: string; urgency: string; days_remaining: number | null; recommended_reorder_qty: number; unit: string }>;
    }>('/api/receiver-portal/analytics'),

  overview: () => request<OverviewData>('/api/overview'),

  searchProducts: (params: {
    q?: string;
    brand?: string;
    category?: string;
    supplier?: string;
    packSize?: string;
    availability?: string;
    barcode?: string;
    limit?: number;
    recordHistory?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.brand && params.brand !== 'all') qs.set('brand', params.brand);
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    if (params.supplier && params.supplier !== 'all') qs.set('supplier', params.supplier);
    if (params.packSize && params.packSize !== 'all') qs.set('packSize', params.packSize);
    if (params.availability && params.availability !== 'all') qs.set('availability', params.availability);
    if (params.barcode) qs.set('barcode', params.barcode);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.recordHistory) qs.set('recordHistory', '1');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<ProductSearchResponse>(`/api/search${suffix}`);
  },
  searchHistory: () => request<{ recentSearches: Array<{ query: string; created_at: string }> }>('/api/search/history'),
  clearSearchHistory: () => request<{ cleared: boolean }>('/api/search/history', { method: 'DELETE' }),

  inventory: (params?: { search?: string; status?: string; category?: string; brand?: string; supplier?: string; packSize?: string; barcode?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.barcode) qs.set('barcode', params.barcode);
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.category && params.category !== 'all') qs.set('category', params.category);
    if (params?.brand && params.brand !== 'all') qs.set('brand', params.brand);
    if (params?.supplier && params.supplier !== 'all') qs.set('supplier', params.supplier);
    if (params?.packSize && params.packSize !== 'all') qs.set('packSize', params.packSize);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
      items: InventoryItem[];
      categories: string[];
      brands: string[];
      suppliers: string[];
      packSizes: string[];
      totalCatalogCount: number;
    }>(`/api/inventory${suffix}`);
  },
  addInventoryItem: (payload: Record<string, unknown>) =>
    request<{ item: InventoryItem }>('/api/inventory', { method: 'POST', body: JSON.stringify(payload) }),
  updateInventoryItem: (id: string, payload: Partial<InventoryItem>) =>
    request<{ item: InventoryItem }>(`/api/inventory/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteInventoryItem: (id: string) =>
    request<{ deleted: boolean }>(`/api/inventory/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  parseVoiceProduct: (text: string) =>
    request<{
      draft: {
        name: string;
        brand: string;
        category: string;
        pack_size: string;
        quantity: number;
        unit: string;
        purchase_price: number | null;
        selling_price: number | null;
        min_stock: number;
        source: 'gemini' | 'fallback';
      };
    }>('/api/inventory/parse-voice', { method: 'POST', body: JSON.stringify({ text }) }),
  analyzeProductImage: (imageBase64: string, mimeType = 'image/jpeg') =>
    request<{
      available: boolean;
      suggestion: { barcode?: string; name: string; brand: string; category: string; pack_size: string; unit: string } | null;
      message: string;
    }>('/api/inventory/analyze-image', { method: 'POST', body: JSON.stringify({ imageBase64, mimeType }) }),

  brands: () => request<{ brands: BrandRecord[]; officialPortal: string }>('/api/brands'),
  updateBrandFssai: (id: string, payload: { fssai_licence?: string; fssai_holder?: string; fssai_status?: string }) =>
    request<{ brand: BrandRecord }>(`/api/brands/${encodeURIComponent(id)}/fssai`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  previewImport: (csvText: string, columnMap?: Record<string, string>) =>
    request<{
      headers: string[];
      preview: ParsedImportRow[];
      summary: { total: number; inserts: number; updates: number; errors: number };
    }>('/api/inventory/import/preview', {
      method: 'POST',
      body: JSON.stringify({ csvText, columnMap }),
    }),
  commitImport: (filename: string, rows: ParsedImportRow[]) =>
    request<{ imported: number; updated: number; skipped: number }>('/api/inventory/import/commit', {
      method: 'POST',
      body: JSON.stringify({ filename, rows }),
    }),

  suppliers: (search = '') =>
    request<{ suppliers: SupplierRecord[] }>(
      search ? `/api/suppliers?search=${encodeURIComponent(search)}` : '/api/suppliers'
    ),
  addSupplier: (payload: {
    name: string;
    contact_person?: string;
    phone: string;
    email?: string;
    channel?: string;
    location?: string;
    delivery_info?: string;
    notes?: string;
    product_id?: string;
    product_price?: number | null;
    moq?: number;
    delivery_hours?: number;
  }) => request<{ supplier: SupplierRecord }>('/api/suppliers', { method: 'POST', body: JSON.stringify(payload) }),
  updateSupplier: (id: string, payload: Partial<SupplierRecord>) =>
    request<{ supplier: SupplierRecord }>(`/api/suppliers/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteSupplier: (id: string) =>
    request<{ deleted: boolean }>(`/api/suppliers/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  supplierCatalog: (supplierId: string) =>
    request<{ items: SupplierCatalogEntry[] }>(`/api/suppliers/${encodeURIComponent(supplierId)}/catalog`),
  addToSupplierCatalog: (
    supplierId: string,
    payload: { inventory_id: string; moq?: number; purchase_rate?: number | null; in_stock?: number }
  ) =>
    request<{ entry: SupplierCatalogEntry }>(`/api/suppliers/${encodeURIComponent(supplierId)}/catalog`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  purchases: (status = 'all') => {
    const suffix = status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
    return request<{ requests: PurchaseRequest[] }>(`/api/purchases${suffix}`);
  },
  createPurchase: (payload: {
    brand?: string;
    item_name: string;
    variant?: string;
    pack_size?: string;
    quantity: number;
    unit?: string;
    supplier?: string;
    receiver_name?: string;
    requested_delivery_date?: string;
  }) =>
    request<{ created: boolean; request: PurchaseRequest; brand_preference?: BrandPreferenceInfo }>('/api/purchases', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  editPurchase: (
    id: string,
    payload: {
      quantity?: number;
      unit?: string;
      supplier_name?: string;
      receiver_name?: string;
      requested_delivery_date?: string;
    }
  ) =>
    request<{ updated: boolean; request: PurchaseRequest }>(`/api/purchases/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  confirmPurchase: (id: string) =>
    request<{ confirmed: boolean; supplier_notification: string; request: PurchaseRequest }>(
      `/api/purchases/${encodeURIComponent(id)}/confirm`,
      {
        method: 'POST',
        body: JSON.stringify({ ownerConfirmed: true }),
      }
    ),
  cancelPurchase: (id: string) =>
    request<{ cancelled: boolean; request: PurchaseRequest }>(`/api/purchases/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
    }),
  markPurchaseSent: (id: string) =>
    request<{ sent: boolean; request: PurchaseRequest }>(`/api/purchases/${encodeURIComponent(id)}/mark-sent`, {
      method: 'POST',
    }),

  receivers: (search = '') =>
    request<{ receivers: ReceiverRecord[] }>(
      search ? `/api/receivers?search=${encodeURIComponent(search)}` : '/api/receivers'
    ),
  addReceiver: (payload: Partial<ReceiverRecord>) =>
    request<{ receiver: ReceiverRecord }>('/api/receivers', { method: 'POST', body: JSON.stringify(payload) }),
  updateReceiver: (id: string, payload: Partial<ReceiverRecord>) =>
    request<{ receiver: ReceiverRecord }>(`/api/receivers/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  setDefaultReceiver: (id: string) =>
    request<{ receiver: ReceiverRecord }>(`/api/receivers/${encodeURIComponent(id)}/default`, { method: 'POST' }),
  deleteReceiver: (id: string) =>
    request<{ deleted: boolean }>(`/api/receivers/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  receiverHistory: (id: string) =>
    request<{ orders: PurchaseRequest[]; receipts: GoodsReceivedRecord[] }>(
      `/api/receivers/${encodeURIComponent(id)}/history`
    ),

  goodsReceived: () =>
    request<{ records: GoodsReceivedRecord[]; pendingPurchaseOrders: PurchaseRequest[] }>('/api/goods-received'),
  recordGoodsReceived: (payload: {
    purchase_request_id?: string;
    brand?: string;
    item_name?: string;
    variant?: string;
    pack_size?: string;
    received_qty: number;
    damaged_qty?: number;
    missing_qty?: number;
    delivery_otp?: string;
    invoice_ref?: string;
    delivery_notes?: string;
  }) =>
    request<{ executed: boolean; grn: GoodsReceivedRecord; stock_before: number; stock_after: number }>(
      '/api/goods-received',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  updateGoodsReceived: (id: string, payload: { invoice_ref?: string; delivery_notes?: string }) =>
    request<{ record: GoodsReceivedRecord }>(`/api/goods-received/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  activity: (eventType = 'all') => {
    const suffix = eventType !== 'all' ? `?eventType=${encodeURIComponent(eventType)}` : '';
    return request<{ activities: ActivityEntry[]; actionHistory: ActionHistoryEntry[] }>(`/api/activity${suffix}`);
  },
  undoAction: (actionId?: string) =>
    request<{ undone: boolean; action_id: string; reversed: string }>('/api/actions/undo', {
      method: 'POST',
      body: JSON.stringify({ actionId }),
    }),

  agentCommand: (payload: { text: string; sessionId?: string; confirmed?: boolean }) =>
    request<AgentTurnResponse>('/api/agent/command', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  previewVoice: (voiceName: string, text?: string, languageCode?: string) =>
    request<{ available: boolean; audioBase64: string; mimeType: string; voiceName: string; languageCode?: string }>(
      '/api/voice/preview',
      {
        method: 'POST',
        body: JSON.stringify({ voiceName, text, languageCode }),
      }
    ),

  getSettings: () => request<SettingsPayload>('/api/settings'),
  updateSettings: (payload: Partial<AppPreferences> | Record<string, unknown>) =>
    request<{ ok: boolean; settings: AppPreferences }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  exportData: () => request<Record<string, unknown>>('/api/export'),
  clearPrivacyData: (scope: 'history' | 'business_data', confirmationPhrase?: string) =>
    request<{ cleared: string }>('/api/privacy/clear-data', {
      method: 'POST',
      body: JSON.stringify({ scope, confirmationPhrase }),
    }),

  sales: () => request<{ sales: SaleEntry[]; summary: SalesSummaryPayload }>('/api/sales'),
  draftSale: (payload: {
    items?: Array<{ brand?: string; item_name: string; quantity: number; unit?: string }>;
    item_name?: string;
    brand?: string;
    quantity?: number;
    customer_name?: string;
    override_stock?: boolean;
  }) =>
    request<{ prepared: boolean; sale_draft_id: string; draft: SaleDraft; message: string }>('/api/sales/draft', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  confirmSale: (payload: { sale_draft_id: string; override_stock?: boolean }) =>
    request<{ executed: boolean; sale_draft_id: string; sale_ids: string[]; total_amount: number; summary: string }>(
      '/api/sales/confirm',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  cancelSaleDraft: (id: string) =>
    request<{ ok: boolean }>(`/api/sales/drafts/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
  recordSale: (payload: {
    item_name: string;
    brand?: string;
    quantity: number;
    customer_name?: string;
    override_stock?: boolean;
    idempotency_key?: string;
  }) =>
    request<{ executed: boolean; sale_id: string; stock_after: number; total_amount: number }>('/api/sales', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  compareSuppliers: (inventoryId: string) =>
    request<SupplierCompareResult>(`/api/compare-suppliers/${encodeURIComponent(inventoryId)}`),
  analytics: () => request<AnalyticsPayload>('/api/analytics'),
  predictions: (days = 10) =>
    request<{
      formula: string;
      daysWindow: number;
      criticalCount: number;
      soonCount: number;
      atRiskCount: number;
      predictions: StockPredictionRow[];
    }>(`/api/predictions?days=${days}`),
  forecasting: (period: 7 | 14 | 30 = 7) => request<DemandForecastPayload>(`/api/forecasting?period=${period}`),
  prepareForecastReorder: (payload: { inventory_id: string; period_days?: number; supplier_name?: string }) =>
    request<{ created: boolean; request: PurchaseRequest; brand_preference?: BrandPreferenceInfo }>('/api/forecasting/prepare-reorder', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  preferredBrands: () =>
    request<{ preferences: Array<{ category_or_item: string; preferred_brand: string; inventory_id: string | null; updated_at: string }> }>(
      '/api/preferred-brands'
    ),
  savePreferredBrand: (payload: { category_or_item: string; preferred_brand: string; inventory_id?: string | null }) =>
    request<{ ok: boolean }>('/api/preferred-brands', { method: 'POST', body: JSON.stringify(payload) }),
  reorderList: () => request<{ items: SmartReorderRow[] }>('/api/reorder-list'),
  confirmReorderList: (items: Array<{ inventory_id: string; quantity: number; supplier_name?: string }>) =>
    request<{ created: number; orders: PurchaseRequest[]; skippedDuplicates: string[] }>('/api/reorder-list/confirm', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
  pricingInsights: () => request<{ note: string; items: PricingInsightRow[] }>('/api/pricing-insights'),
  bestProductsToStock: () =>
    request<{ hasSufficientSalesHistory: boolean; note: string; recommendations: BestProductRecommendation[] }>(
      '/api/recommendations/best-products'
    ),
  discoverSuppliers: (params?: { q?: string; inventoryId?: string }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.inventoryId) qs.set('inventoryId', params.inventoryId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ suppliers: SupplierRecord[]; offers: SupplierDiscoverOffer[] }>(`/api/suppliers/discover${suffix}`);
  },
  setPreferredSupplier: (inventoryId: string, supplierId: string) =>
    request<{ ok: boolean; supplier: SupplierRecord }>(`/api/inventory/${encodeURIComponent(inventoryId)}/preferred-supplier`, {
      method: 'POST',
      body: JSON.stringify({ supplier_id: supplierId }),
    }),
  weeklySummary: () => request<WeeklySummary>('/api/weekly-summary'),
  khata: () => request<{ count: number; pending_total: number; entries: KhataEntry[] }>('/api/khata'),
  addKhata: (payload: { customer_name: string; amount: number; phone?: string; note?: string }) =>
    request<{ executed: boolean; entry: KhataEntry }>('/api/khata', { method: 'POST', body: JSON.stringify(payload) }),
  settleKhata: (id: string) =>
    request<{ ok: boolean; entry: KhataEntry }>(`/api/khata/${encodeURIComponent(id)}/settle`, { method: 'POST' }),
  invoices: () => request<{ invoices: InvoiceRecord[] }>('/api/invoices'),
  generateInvoice: (payload: { customer_name?: string; customer_phone?: string; item_name?: string; quantity?: number }) =>
    request<{ executed: boolean; invoice: InvoiceRecord }>('/api/invoices', { method: 'POST', body: JSON.stringify(payload) }),
  payments: (params?: { status?: string; method?: string; search?: string; dateFrom?: string; dateTo?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status && params.status !== 'all') qs.set('status', params.status);
    if (params?.method && params.method !== 'all') qs.set('method', params.method);
    if (params?.search) qs.set('search', params.search);
    if (params?.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params?.dateTo) qs.set('dateTo', params.dateTo);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{
      payments: PaymentRecord[];
      gateway: { razorpayConfigured: boolean; webhookSecretConfigured: boolean; storeUpiId: string; receiverUpiId: string; upiMode: string };
    }>(`/api/payments${suffix}`);
  },
  paymentSummary: () =>
    request<{
      summary: FinancialSummary;
      gateway: { razorpayConfigured: boolean; webhookSecretConfigured: boolean; storeUpiId: string; receiverUpiId: string; upiMode: string };
    }>('/api/payments/summary'),
  recordPayment: (payload: {
    purchase_request_id?: string;
    supplier_name?: string;
    shop_name?: string;
    direction?: string;
    amount: number;
    payment_method: string;
    status?: string;
    reference_number?: string;
    idempotency_key?: string;
    notes?: string;
  }) => request<{ ok: boolean; duplicate?: boolean; payment: PaymentRecord }>('/api/payments', { method: 'POST', body: JSON.stringify(payload) }),
  createPaymentIntent: (payload: { purchase_request_id?: string; supplier_name?: string; amount: number; method: 'UPI' | 'Razorpay' }) =>
    request<{
      ok: boolean;
      gatewayConfigured: boolean;
      requiresCredentials?: boolean;
      requiresVerification?: boolean;
      upiUri?: string;
      payeeVpa?: string;
      txnRef?: string;
      payment?: PaymentRecord;
      message: string;
    }>('/api/payments/intent', { method: 'POST', body: JSON.stringify(payload) }),
  verifyPayment: (id: string, payload: { status: 'Completed' | 'Partially Paid' | 'Failed'; reference_number?: string }) =>
    request<{ ok: boolean; payment: PaymentRecord }>(`/api/payments/${encodeURIComponent(id)}/verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  paymentReceipt: (id: string) => request<{ payment: PaymentRecord; html: string }>(`/api/payments/${encodeURIComponent(id)}/receipt`),
  receiverAgentCommand: (payload: { text: string; sessionId: string; confirmed?: boolean }) =>
    request<AgentTurnResponse>('/api/receiver-portal/agent/command', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  whatsappStatus: () => request<WhatsAppStatusPayload>('/api/whatsapp/status'),
  updateWhatsappPreferences: (payload: {
    phone_number?: string;
    opted_in?: boolean;
    notify_order_updates?: boolean;
    notify_payments?: boolean;
    notify_low_stock?: boolean;
    notify_dispatch?: boolean;
    preferred_language?: string;
  }) => request<{ ok: boolean; account: WhatsAppStatusPayload['account']; env: WhatsAppStatusPayload['env'] }>('/api/whatsapp/preferences', {
    method: 'PUT',
    body: JSON.stringify(payload),
  }),
  sendWhatsappTest: (text?: string) =>
    request<{ delivered: boolean; status: string; error?: string; messageId: string }>('/api/whatsapp/send-test', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  retryWhatsappMessage: (id: string) =>
    request<{ ok: boolean; delivered: boolean; status: string; error?: string }>(`/api/whatsapp/retry/${encodeURIComponent(id)}`, {
      method: 'POST',
    }),
  stockMovements: () => request<{ movements: StockMovementRecord[] }>('/api/inventory/movements'),
  branches: () => request<{ branches: ShopBranch[] }>('/api/branches'),
  createBranch: (payload: Partial<ShopBranch> & { branch_name: string }) =>
    request<{ branch: ShopBranch }>('/api/branches', { method: 'POST', body: JSON.stringify(payload) }),
  onboardingProgress: () =>
    request<{
      step: number;
      shopProfileCompleted: boolean;
      ownerAddedProducts: number;
      totalInventoryItems: number;
      suppliersAvailable: number;
      connectionsCount: number;
      completed: boolean;
    }>('/api/onboarding/progress'),
  saveOnboardingProgress: (payload: { step?: number; completed?: boolean }) =>
    request<{ ok: boolean }>('/api/onboarding/progress', { method: 'PUT', body: JSON.stringify(payload) }),
  marketplaceContractors: (params?: { q?: string; city?: string; verified?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.city) qs.set('city', params.city);
    if (params?.verified) qs.set('verified', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ contractors: ContractorSummary[] }>(`/api/marketplace/contractors${suffix}`);
  },
  contractorProfile: (id: string) =>
    request<{
      supplier: ContractorSummary;
      locations: WholesaleLocation[];
      catalog: Array<Record<string, unknown>>;
      credibility: {
        verification_status: string;
        total_platform_orders: number;
        completed_platform_orders: number;
        rating: number | null;
        rating_count: number;
      };
      previousOrders: PurchaseRequest[];
      connection: Record<string, unknown> | null;
    }>(`/api/marketplace/contractors/${encodeURIComponent(id)}`),
  marketplaceProducts: (params?: { q?: string; category?: string; city?: string; pinCode?: string }) => {
    const qs = new URLSearchParams();
    if (params?.q) qs.set('q', params.q);
    if (params?.category) qs.set('category', params.category);
    if (params?.city) qs.set('city', params.city);
    if (params?.pinCode) qs.set('pin_code', params.pinCode);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ listings: MarketplaceListing[] }>(`/api/marketplace/products${suffix}`);
  },
  godowns: (supplierId?: string) =>
    request<{
      locations: WholesaleLocation[];
      stocks: Array<Record<string, unknown>>;
      transfers: Array<Record<string, unknown>>;
    }>(`/api/godowns${supplierId ? `?supplier_id=${encodeURIComponent(supplierId)}` : ''}`),
  createGodown: (payload: Partial<WholesaleLocation> & { location_name: string; city: string }) =>
    request<{ location: WholesaleLocation }>('/api/godowns', { method: 'POST', body: JSON.stringify(payload) }),
  transferGodownStock: (payload: {
    from_location_id: string;
    to_location_id: string;
    catalog_id: string;
    quantity: number;
    notes?: string;
  }) => request<{ ok: boolean; transfer_id: string }>('/api/godowns/transfer', { method: 'POST', body: JSON.stringify(payload) }),
  addGodownCatalogItem: (payload: {
    brand: string;
    product_name: string;
    variant?: string;
    pack_size?: string;
    unit?: string;
    purchase_rate: number;
    mrp?: number;
    available_stock?: number;
    moq?: number;
    location_id?: string;
    delivery_charge?: number;
    offer_text?: string;
  }) => request<{ entry: Record<string, unknown> }>('/api/godowns/catalog', { method: 'POST', body: JSON.stringify(payload) }),
  connections: () => request<{ connections: Array<Record<string, unknown>> }>('/api/connections'),
  requestConnection: (payload: { supplier_id: string; notes?: string; is_favourite?: boolean }) =>
    request<{ connection: Record<string, unknown> }>('/api/connections', { method: 'POST', body: JSON.stringify(payload) }),
  respondConnection: (id: string, status: 'Accepted' | 'Rejected') =>
    request<{ connection: Record<string, unknown> }>(`/api/connections/${encodeURIComponent(id)}/respond`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),
  quotations: () => request<{ quotations: Array<Record<string, unknown>> }>('/api/quotations'),
  requestQuotation: (payload: {
    supplier_id: string;
    location_id?: string;
    items: Array<{ brand?: string; item_name: string; quantity: number; unit: string }>;
    notes?: string;
  }) => request<{ quotation: Record<string, unknown> }>('/api/quotations', { method: 'POST', body: JSON.stringify(payload) }),
  respondQuotation: (id: string, payload: { status: 'Quoted' | 'Rejected' | 'Accepted'; quoted_total?: number; supplier_reply?: string }) =>
    request<{ quotation: Record<string, unknown> }>(`/api/quotations/${encodeURIComponent(id)}/respond`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  batches: (filter = 'all') =>
    request<{ batches: ProductBatchRecord[]; summary: BatchSummary }>(`/api/batches?filter=${encodeURIComponent(filter)}`),
  addBatch: (payload: {
    inventory_id: string;
    batch_number: string;
    quantity: number;
    expiry_date: string;
    expiry_time?: string;
    purchase_date?: string;
    purchase_price?: number;
    supplier_name?: string;
  }) => request<{ batch: ProductBatchRecord }>('/api/batches', { method: 'POST', body: JSON.stringify(payload) }),
  expiryRules: () => request<{ rules: ExpiryRuleRecord[] }>('/api/expiry-rules'),
  updateExpiryRule: (payload: { category_key: string; alert_days_before: number; label?: string }) =>
    request<{ ok: boolean; rules: ExpiryRuleRecord[] }>('/api/expiry-rules', { method: 'PUT', body: JSON.stringify(payload) }),
  batchAction: (id: string, action: 'clearance' | 'damaged' | 'expired', notes?: string) =>
    request<{ ok: boolean; batch: ProductBatchRecord }>(`/api/batches/${encodeURIComponent(id)}/action`, {
      method: 'POST',
      body: JSON.stringify({ action, notes }),
    }),
  dailySummary: () => request<{ summary: DailyBusinessSummary }>('/api/reports/daily-summary'),
  eodReconcile: (
    entries: Array<{
      inventory_id: string;
      physical_qty: number;
      reason: 'missed_sale' | 'damage' | 'expiry' | 'personal_use' | 'supplier_discrepancy' | 'other';
      notes?: string;
    }>
  ) => request<{ adjustedCount: number; adjustments: Array<Record<string, unknown>> }>('/api/sales/eod-reconcile', {
    method: 'POST',
    body: JSON.stringify({ entries }),
  }),
  recordReturnOrAdjustment: (payload: {
    inventory_id: string;
    quantity: number;
    reason: 'return' | 'damage' | 'expired';
    notes?: string;
    idempotency_key?: string;
  }) =>
    request<{ ok: boolean; action_type: string; stock_before: number; stock_after: number }>('/api/sales/return', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  downloadCsv: async (type: 'inventory' | 'orders' | 'activity') => {
    const token = getAuthToken();
    const res = await fetch(`/api/export/csv/${type}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('CSV export failed');
    const text = await res.text();
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vyapaarvoice-${type}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },
};
