import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { analyzeProductImage, generateVoicePreviewAudio, parseProductFromVoice, runAutonomousAgentTurn } from './agentEngine.js';
import { GEMINI_PREBUILT_VOICES, INDIAN_LANGUAGES } from './catalog.js';
import {
  createSessionToken,
  extractBearerOrQueryToken,
  hashPassword,
  requireAuth,
  requireRole,
  revokeSessionToken,
  verifyPassword,
  type UserRole,
} from './auth.js';
import {
  computeDemandForecast,
  computeStockPredictions,
  computeStockStatus,
  createNotification,
  db,
  emitRealtimeEvent,
  eventBus,
  getBestProductsToStock,
  getGeminiApiKey,
  getPreferredBrands,
  getPricingInsights,
  getSetting,
  getSmartReorderList,
  initDatabase,
  isServerlessRuntime,
  listStockMovements,
  logActivity,
  recordStockMovement,
  setSetting,
  upsertPreferredBrand,
  validateIndianPhone,
  validateIndianPinCode,
} from './db.js';
import { attachLiveVoiceWebSocket } from './geminiLive.js';
import { commitCsvImport, previewCsvImport, type ParsedImportRow } from './importParser.js';
import {
  createUpiLinkOrOrder,
  getFinancialReport,
  getPaymentGatewayConfig,
  getPaymentReceipt,
  listPayments,
  processPaymentWebhook,
  recordPayment,
  verifyPaymentStatus,
} from './payments.js';
import { searchProductsUnified } from './productMatcher.js';
import { runReceiverAgentTurn } from './receiverAgent.js';
import { executeTool } from './tools.js';
import {
  getWhatsAppAccountForUser,
  getWhatsAppEnvStatus,
  handleInboundWhatsAppMessage,
  listWhatsAppMessagesForUser,
  retryWhatsAppMessage,
  sendWhatsAppMessage,
  upsertWhatsAppAccount,
  verifyWhatsAppSignature,
} from './whatsapp.js';
import {
  addProductBatch,
  createBranch,
  createOrToggleConnection,
  createQuotationRequest,
  createWholesaleLocation,
  getContractorFullProfile,
  getDailyBusinessSummary,
  listBranches,
  listConnections,
  listContractorsDirectory,
  listExpiryRules,
  listLocationsForSupplier,
  listProductBatches,
  listQuotations,
  recordEodReconciliation,
  respondConnection,
  respondQuotation,
  searchMarketplaceProducts,
  syncCategoryExpiryNotifications,
  transferGodownStock,
  updateBatchStatus,
  upsertExpiryRule,
} from './ecosystem.js';

initDatabase();

export const app = express();
app.use(cors());
app.use(
  express.json({
    limit: '5mb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  })
);

function buildSafeSettings() {
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{ key: string; value: string }>;
  const map: Record<string, unknown> = {};
  const blockedKeys = new Set(['gemini_api_key_secret', 'live_model', 'reasoning_model', 'session_secret']);

  for (const r of rows) {
    if (blockedKeys.has(r.key)) continue;
    if (r.key === 'supported_languages' || r.key === 'dashboard_layout') {
      try {
        map[r.key] = JSON.parse(r.value);
      } catch {
        map[r.key] = r.value;
      }
    } else {
      map[r.key] = r.value;
    }
  }
  return map;
}

// 1. Health & Service Availability (Zero API keys or developer internals exposed)
app.get('/api/health', (_req, res) => {
  const configured = Boolean(getGeminiApiKey());
  res.json({
    ok: true,
    product: 'VyapaarVoice AI',
    team: 'VoxNova',
    assistantStatus: configured ? 'available' : 'temporarily_unavailable',
    geminiConfigured: configured,
    liveWebsocketSupported: !isServerlessRuntime,
    mode: configured ? 'live' : 'demo',
    voiceName: getSetting('voice_name') || 'Aoede',
    defaultLanguage: getSetting('default_language') || 'en-IN',
    shopName: getSetting('shop_name') || 'Sri Lakshmi Kirana',
    autonomyMode: getSetting('autonomy_mode') || 'trusted',
    preferences: buildSafeSettings(),
  });
});

// 2. Catalog (15 Indian Languages + Indian English, 8 Verified Gemini Voices)
app.get('/api/catalog', (_req, res) => {
  res.json({
    languages: INDIAN_LANGUAGES,
    voices: GEMINI_PREBUILT_VOICES,
  });
});

// 2B. Role-Based Authentication (Shopkeeper & Receiver Godown/Mill)
app.post('/api/auth/login', (req, res) => {
  const { email, identifier, password, role, remember_me } = (req.body || {}) as {
    email?: string;
    identifier?: string;
    password?: string;
    role?: UserRole;
    remember_me?: boolean;
  };
  const rawIdent = String(identifier || email || '').trim();
  const cleanEmail = rawIdent.toLowerCase();
  const cleanPhone = rawIdent.replace(/[\s\-+]/g, '').replace(/^91(?=\d{10}$)/, '');
  if (!cleanEmail || !password) {
    res.status(400).json({ error: 'Email/mobile and password are required.' });
    return;
  }
  const userRow = db
    .prepare("SELECT * FROM users WHERE LOWER(email) = ? OR (phone IS NOT NULL AND phone != '' AND phone = ?)")
    .get(cleanEmail, cleanPhone) as (Record<string, unknown> & { password_hash: string; role: UserRole }) | undefined;

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'Invalid credentials. Please check your email/mobile and password.' });
    return;
  }
  if (role && userRow.role !== role) {
    res.status(403).json({
      error: `This account is registered as "${userRow.role}". Switch the role card to sign in.`,
    });
    return;
  }

  const user = {
    id: String(userRow.id),
    email: String(userRow.email),
    role: userRow.role,
    display_name: String(userRow.display_name),
    org_name: String(userRow.org_name),
    supplier_id: userRow.supplier_id ? String(userRow.supplier_id) : null,
    phone: userRow.phone ? String(userRow.phone) : '',
    address: userRow.address ? String(userRow.address) : '',
    preferred_language: userRow.preferred_language ? String(userRow.preferred_language) : 'te-IN',
  };
  const token = createSessionToken(user, remember_me !== false);
  res.json({ token, user });
});

app.post('/api/auth/signup', (req, res) => {
  const {
    email,
    password,
    role,
    display_name,
    org_name,
    phone,
    address,
    items_supplied,
    preferred_language,
    business_type,
    city,
    district,
    state,
    pin_code,
    gstin,
    fssai_licence,
    operating_hours,
    shop_type,
    remember_me,
  } = (req.body || {}) as {
    email?: string;
    password?: string;
    role?: UserRole;
    display_name?: string;
    org_name?: string;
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
  };
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@') || !password || password.length < 6) {
    res.status(400).json({ error: 'Valid email and password (at least 6 characters) are required.' });
    return;
  }
  const cleanPhone = String(phone || '').trim();
  if (cleanPhone) {
    const pCheck = validateIndianPhone(cleanPhone);
    if (!pCheck.valid) {
      res.status(400).json({ error: pCheck.error });
      return;
    }
  }
  const chosenRole: UserRole = role === 'receiver' ? 'receiver' : role === 'supplier' ? 'supplier' : 'shopkeeper';
  const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  const id = `USR-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const displayName = String(display_name || cleanEmail.split('@')[0]).trim();
  const orgName = String(
    org_name || (chosenRole === 'shopkeeper' ? `${displayName} Kirana` : `${displayName} Wholesale Traders`)
  ).trim();
  const cleanAddress = String(address || '').trim();
  const cleanItems = String(items_supplied || '').trim();
  const cleanLang = String(preferred_language || 'te-IN').trim();
  let supplierId: string | null = null;

  if (chosenRole === 'receiver' || chosenRole === 'supplier') {
    supplierId = `SUP-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const verStatus = gstin || fssai_licence ? 'Pending' : 'Not submitted';
    db.prepare(
      `INSERT INTO suppliers (
        id, name, phone, email, channel, location, delivery_info, notes,
        owner_name, business_type, gstin, fssai_licence, verification_status,
        operating_hours, city, district, state, pin_code, is_demo, created_at
      ) VALUES (?, ?, ?, ?, 'WhatsApp', ?, 'Same-day dispatch', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      supplierId,
      orgName,
      cleanPhone || '9848000000',
      cleanEmail,
      cleanAddress || (city ? `${city}, ${state || 'Telangana'}` : 'Local Wholesale Hub'),
      cleanItems ? `Supplies: ${cleanItems}` : `Registered ${chosenRole} business`,
      displayName,
      business_type || (chosenRole === 'supplier' ? 'Contractor & Wholesaler' : 'Distributor / Godown'),
      gstin || '',
      fssai_licence || '',
      verStatus,
      operating_hours || '7:00 AM - 8:00 PM',
      city || '',
      district || '',
      state || 'Telangana',
      pin_code || '',
      now
    );

    createWholesaleLocation({
      supplier_id: supplierId,
      location_name: `${orgName} — Main Location`,
      location_type: chosenRole === 'supplier' ? 'Wholesale Shop' : 'Godown',
      address_line: cleanAddress || 'Main Market Road',
      city: city || 'Vijayawada',
      district: district || '',
      state: state || 'Telangana',
      pin_code: pin_code || '',
      contact_person: displayName,
      phone: cleanPhone || '9848000000',
      operating_hours: operating_hours || '7:00 AM - 8:00 PM',
    });
  } else {
    if (org_name?.trim()) setSetting('shop_name', orgName);
    if (cleanAddress) setSetting('shop_location', cleanAddress);
    if (displayName) setSetting('owner_name', displayName);
    if (cleanPhone) setSetting('owner_phone', cleanPhone);
    if (shop_type || city || pin_code) {
      createBranch({
        user_id: id,
        branch_name: orgName,
        shop_type: shop_type || 'Kirana & General Store',
        address_line: cleanAddress,
        city: city || '',
        district: district || '',
        state: state || 'Telangana',
        pin_code: pin_code || '',
        phone: cleanPhone,
        gstin: gstin || '',
        fssai_licence: fssai_licence || '',
      });
    }
  }

  db.prepare(
    `INSERT INTO users (id, email, password_hash, role, display_name, org_name, supplier_id, phone, address, items_supplied, preferred_language, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, cleanEmail, hashPassword(password), chosenRole, displayName, orgName, supplierId, cleanPhone, cleanAddress, cleanItems, cleanLang, now);

  const user = {
    id,
    email: cleanEmail,
    role: chosenRole,
    display_name: displayName,
    org_name: orgName,
    supplier_id: supplierId,
    phone: cleanPhone,
    address: cleanAddress,
    preferred_language: cleanLang,
  };
  const token = createSessionToken(user, remember_me !== false);
  res.status(201).json({ token, user });
});

app.post('/api/auth/forgot-password', (req, res) => {
  const { identifier, new_password } = (req.body || {}) as { identifier?: string; new_password?: string };
  const clean = String(identifier || '').trim().toLowerCase();
  if (!clean) {
    res.status(400).json({ error: 'Enter your registered email address.' });
    return;
  }
  const userRow = db
    .prepare("SELECT id, email FROM users WHERE LOWER(email) = ? OR (phone IS NOT NULL AND phone != '' AND phone = ?)")
    .get(clean, clean) as { id: string; email: string } | undefined;
  if (!userRow) {
    res.status(404).json({ error: 'No account found with that email or mobile number.' });
    return;
  }
  if (userRow.email.endsWith('@demo.com')) {
    res.status(400).json({ error: 'Demo accounts keep password Demo@123 so judges can always sign in.' });
    return;
  }
  if (!new_password || new_password.length < 6) {
    res.status(400).json({ error: 'Provide a new password of at least 6 characters.' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(new_password), userRow.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userRow.id);
  res.json({ ok: true, message: 'Password updated cleanly. Please sign in with your new password.' });
});

app.post('/api/auth/change-password', requireAuth, (req, res) => {
  const { current_password, new_password } = (req.body || {}) as { current_password?: string; new_password?: string };
  if (!current_password || !new_password || new_password.length < 6) {
    res.status(400).json({ error: 'Current password and new password (at least 6 characters) are required.' });
    return;
  }
  const userRow = db
    .prepare('SELECT id, email, password_hash FROM users WHERE id = ?')
    .get(req.authUser!.id) as { id: string; email: string; password_hash: string } | undefined;
  if (!userRow || !verifyPassword(current_password, userRow.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  if (userRow.email.endsWith('@demo.com')) {
    res.status(400).json({ error: 'Demo account passwords remain Demo@123 so hackathon reviewers can always log in.' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(new_password), userRow.id);
  res.json({ ok: true, message: 'Password updated securely.' });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.authUser });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearerOrQueryToken(req);
  if (token) revokeSessionToken(token);
  res.json({ ok: true });
});

// 2C. Real-Time SSE Stream for Live Cross-Role Updates
app.get('/api/events', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`data: ${JSON.stringify({ type: 'connected', role: req.authUser?.role })}\n\n`);
  const onEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };
  eventBus.on('event', onEvent);
  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 15000);

  req.on('close', () => {
    clearInterval(keepAlive);
    eventBus.off('event', onEvent);
  });
});

// 2D. Role-Scoped In-App Notifications
app.get('/api/notifications', requireAuth, (req, res) => {
  const role = req.authUser!.role;
  if (role === 'shopkeeper') {
    try {
      syncCategoryExpiryNotifications();
    } catch {
      // ignore if batches not yet initialized
    }
  }
  const rows = db
    .prepare(
      `SELECT * FROM notifications
       WHERE target_role = ? OR target_role = 'all'
       ORDER BY created_at DESC LIMIT 30`
    )
    .all(role) as Array<Record<string, unknown>>;
  const unreadCount = rows.filter((r) => Number(r.is_read) === 0).length;
  res.json({ notifications: rows, unreadCount });
});

app.post('/api/notifications/:id/read', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

app.post('/api/notifications/read-all', requireAuth, (req, res) => {
  const role = req.authUser!.role;
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE target_role = ? OR target_role = 'all'`).run(role);
  res.json({ ok: true });
});

// 2D-PAYMENTS & WHATSAPP SHARED AUTHENTICATED + WEBHOOK ENDPOINTS
app.get('/api/payments', requireAuth, (req, res) => {
  const user = req.authUser!;
  const items = listPayments({
    role: user.role,
    supplierId: user.supplier_id,
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
    method: typeof req.query.method === 'string' ? req.query.method : undefined,
    supplier: typeof req.query.supplier === 'string' ? req.query.supplier : undefined,
    search: typeof req.query.search === 'string' ? req.query.search : undefined,
    dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
    dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
  });
  res.json({ payments: items, gateway: getPaymentGatewayConfig() });
});

app.get('/api/payments/summary', requireAuth, (req, res) => {
  const user = req.authUser!;
  res.json({ summary: getFinancialReport(user.role, user.supplier_id), gateway: getPaymentGatewayConfig() });
});

app.post('/api/payments', requireAuth, (req, res) => {
  const user = req.authUser!;
  const b = (req.body || {}) as Record<string, unknown>;
  const result = recordPayment({
    role: user.role,
    user,
    purchase_request_id: b.purchase_request_id ? String(b.purchase_request_id) : undefined,
    supplier_name: b.supplier_name ? String(b.supplier_name) : undefined,
    shop_name: b.shop_name ? String(b.shop_name) : undefined,
    direction: b.direction ? String(b.direction) : undefined,
    amount: Number(b.amount || 0),
    payment_method: b.payment_method ? String(b.payment_method) : 'UPI',
    status: b.status ? String(b.status) : undefined,
    reference_number: b.reference_number ? String(b.reference_number) : undefined,
    idempotency_key: b.idempotency_key ? String(b.idempotency_key) : undefined,
    notes: b.notes ? String(b.notes) : undefined,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(result.duplicate ? 200 : 201).json(result);
});

app.post('/api/payments/intent', requireAuth, (req, res) => {
  const user = req.authUser!;
  const b = (req.body || {}) as Record<string, unknown>;
  const method = String(b.method || 'UPI') === 'Razorpay' ? 'Razorpay' : 'UPI';
  const result = createUpiLinkOrOrder({
    role: user.role,
    user,
    purchase_request_id: b.purchase_request_id ? String(b.purchase_request_id) : undefined,
    supplier_name: b.supplier_name ? String(b.supplier_name) : undefined,
    amount: Number(b.amount || 0),
    method,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(201).json(result);
});

app.post('/api/payments/:id/verify', requireAuth, (req, res) => {
  const user = req.authUser!;
  const paymentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const b = (req.body || {}) as { status?: 'Completed' | 'Partially Paid' | 'Failed'; reference_number?: string };
  const targetStatus =
    b.status === 'Failed' ? 'Failed' : b.status === 'Partially Paid' ? 'Partially Paid' : 'Completed';
  const result = verifyPaymentStatus({
    paymentId,
    verifierRole: user.role,
    targetStatus,
    reference_number: b.reference_number,
  });
  if (!result.ok) {
    res.status(403).json({ error: result.error });
    return;
  }
  res.json(result);
});

app.get('/api/payments/:id/receipt', requireAuth, (req, res) => {
  const paymentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const rec = getPaymentReceipt(paymentId);
  if (!rec) {
    res.status(404).json({ error: 'Receipt not found.' });
    return;
  }
  if (req.query.format === 'html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(rec.html);
    return;
  }
  res.json(rec);
});

app.post('/api/payments/webhook', (req, res) => {
  const rawBody = (req as express.Request & { rawBody?: string }).rawBody || JSON.stringify(req.body || {});
  const sig = typeof req.headers['x-razorpay-signature'] === 'string' ? req.headers['x-razorpay-signature'] : undefined;
  const out = processPaymentWebhook({
    provider: 'razorpay',
    rawBody,
    signatureHeader: sig,
    payload: (req.body || {}) as Record<string, unknown>,
  });
  res.status(out.status).json(out.body);
});

// Official WhatsApp Cloud API Webhook + User Configuration
app.get('/api/whatsapp/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const envStatus = getWhatsAppEnvStatus();
  if (mode === 'subscribe' && token === envStatus.verifyToken) {
    res.status(200).send(String(challenge || ''));
    return;
  }
  res.status(403).json({ error: 'Invalid WhatsApp webhook verification token.' });
});

app.post('/api/whatsapp/webhook', async (req, res) => {
  const rawBody = (req as express.Request & { rawBody?: string }).rawBody || JSON.stringify(req.body || {});
  const sig = typeof req.headers['x-hub-signature-256'] === 'string' ? req.headers['x-hub-signature-256'] : undefined;
  if (!verifyWhatsAppSignature(rawBody, sig)) {
    res.status(401).json({ error: 'Invalid X-Hub-Signature-256 signature.' });
    return;
  }
  const b = (req.body || {}) as Record<string, unknown>;
  // Support official Meta Cloud API nested entry[].changes[].value.messages[] OR flat normalized payload
  let waMessageId = String(b.wa_message_id || '');
  let fromPhone = String(b.from || '');
  let text = String(b.text || '');

  const entries = Array.isArray(b.entry) ? (b.entry as Array<Record<string, unknown>>) : [];
  const changeVal = (entries[0]?.changes as Array<Record<string, unknown>> | undefined)?.[0]?.value as Record<string, unknown> | undefined;
  const waMsg = (changeVal?.messages as Array<Record<string, unknown>> | undefined)?.[0];
  if (waMsg) {
    waMessageId = String(waMsg.id || waMessageId);
    fromPhone = String(waMsg.from || fromPhone);
    text = String((waMsg.text as Record<string, unknown> | undefined)?.body || text);
  }
  if (!waMessageId) waMessageId = `WA-${crypto.randomUUID()}`;
  const out = await handleInboundWhatsAppMessage({ waMessageId, fromPhone, text });
  res.status(out.status).json(out);
});

app.get('/api/whatsapp/status', requireAuth, (req, res) => {
  const user = req.authUser!;
  res.json({
    env: getWhatsAppEnvStatus(),
    account: getWhatsAppAccountForUser(user),
    messages: listWhatsAppMessagesForUser(user),
  });
});

app.put('/api/whatsapp/preferences', requireAuth, (req, res) => {
  const user = req.authUser!;
  try {
    const updated = upsertWhatsAppAccount(user, (req.body || {}) as Record<string, never>);
    res.json({ ok: true, account: updated, env: getWhatsAppEnvStatus() });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update WhatsApp settings.' });
  }
});

app.post('/api/whatsapp/send-test', requireAuth, async (req, res) => {
  const user = req.authUser!;
  const acct = getWhatsAppAccountForUser(user);
  if (!acct) {
    res.status(400).json({ error: 'Save a WhatsApp mobile number first in Settings → WhatsApp Integration.' });
    return;
  }
  const text = String((req.body as { text?: string })?.text || `VyapaarVoice AI test alert for ${user.org_name}`);
  const out = await sendWhatsAppMessage({
    userId: user.id,
    role: user.role,
    phoneNumber: String(acct.phone_number),
    text,
    eventType: 'reply',
  });
  res.json(out);
});

app.post('/api/whatsapp/retry/:id', requireAuth, async (req, res) => {
  const user = req.authUser!;
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const out = await retryWhatsAppMessage(user, id);
  if (!out.ok) {
    res.status(404).json({ error: out.error });
    return;
  }
  res.json(out);
});

// Enforce strict backend role isolation for Shopkeeper vs Receiver routes
app.use(
  [
    '/api/overview',
    '/api/search',
    '/api/inventory',
    '/api/brands',
    '/api/suppliers',
    '/api/purchases',
    '/api/receivers',
    '/api/goods-received',
    '/api/activity',
    '/api/actions',
    '/api/agent',
    '/api/sales',
    '/api/compare-suppliers',
    '/api/khata',
    '/api/invoices',
    '/api/analytics',
    '/api/predictions',
    '/api/forecasting',
    '/api/preferred-brands',
    '/api/reorder-list',
    '/api/pricing-insights',
    '/api/recommendations',
    '/api/weekly-summary',
    '/api/export',
    '/api/privacy',
    '/api/branches',
    '/api/onboarding',
    '/api/batches',
    '/api/reports',
  ],
  requireRole('shopkeeper')
);

app.use('/api/receiver-portal', requireRole('receiver', 'supplier'));

// 2E. RECEIVER (GODOWN / MILL) PORTAL ENDPOINTS (Strictly Receiver Role)
function getReceiverOrderScopeClause(supplierId: string | null): { where: string; params: string[] } {
  if (supplierId) {
    return { where: 'WHERE (supplier_id = ? OR LOWER(supplier_name) = (SELECT LOWER(name) FROM suppliers WHERE id = ?))', params: [supplierId, supplierId] };
  }
  return { where: '', params: [] };
}

app.get('/api/receiver-portal/overview', (req, res) => {
  const scope = getReceiverOrderScopeClause(req.authUser?.supplier_id || null);
  const orders = db
    .prepare(`SELECT * FROM purchase_requests ${scope.where} ORDER BY created_at DESC`)
    .all(...scope.params) as Array<Record<string, unknown>>;
  const godowns = db.prepare(`SELECT * FROM suppliers WHERE deleted_at IS NULL ORDER BY id ASC`).all();
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const pendingPaymentsTotal = orders
    .filter((o) => o.status !== 'Cancelled' && o.payment_status !== 'Paid')
    .reduce((acc, o) => acc + Math.max(0, Number(o.total_amount || 0) - Number(o.paid_amount || 0)), 0);

  res.json({
    orgName: req.authUser?.org_name || 'Receiver Portal',
    godowns,
    summary: {
      incomingCount: orders.filter((o) => o.status === 'Sent' || o.status === 'Confirmed').length,
      acceptedCount: orders.filter((o) => o.status === 'Accepted').length,
      dispatchedCount: orders.filter((o) => o.status === 'Dispatched').length,
      deliveredCount: orders.filter((o) => o.status === 'Delivered' || o.status === 'Received').length,
      deliveredThisWeek: orders.filter((o) => (o.status === 'Delivered' || o.status === 'Received') && String(o.updated_at || '') >= weekAgo).length,
      pendingPaymentsTotal: +pendingPaymentsTotal.toFixed(2),
    },
    orders: orders.slice(0, 20),
  });
});

app.get('/api/receiver-portal/orders', (req, res) => {
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
  const godownFilter = typeof req.query.godown === 'string' ? req.query.godown : 'all';
  const scope = getReceiverOrderScopeClause(req.authUser?.supplier_id || null);
  let orders = db
    .prepare(`SELECT * FROM purchase_requests ${scope.where} ORDER BY updated_at DESC`)
    .all(...scope.params) as Array<Record<string, unknown>>;

  if (godownFilter !== 'all') {
    orders = orders.filter((o) => String(o.supplier_name).toLowerCase() === godownFilter.toLowerCase());
  }
  if (statusFilter === 'incoming') {
    orders = orders.filter((o) => ['Sent', 'Confirmed', 'Accepted'].includes(String(o.status)));
  } else if (statusFilter === 'dispatch') {
    orders = orders.filter((o) => ['Accepted', 'Dispatched'].includes(String(o.status)));
  } else if (statusFilter === 'history') {
    orders = orders.filter((o) => ['Delivered', 'Received', 'Partially Received', 'Delivery Discrepancy', 'Cancelled'].includes(String(o.status)));
  } else if (statusFilter !== 'all') {
    orders = orders.filter((o) => String(o.status).toLowerCase() === statusFilter.toLowerCase());
  }
  res.json({ orders });
});

app.post('/api/receiver-portal/orders/:id/accept', (req, res) => {
  const existing = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (!['Sent', 'Confirmed'].includes(String(existing.status))) {
    res.status(400).json({ error: `Cannot accept order in status "${existing.status}".` });
    return;
  }
  const now = new Date().toISOString();
  const { expected_delivery_time = 'Today 5:00 PM', receiver_notes = '' } = (req.body || {}) as {
    expected_delivery_time?: string;
    receiver_notes?: string;
  };
  db.prepare(
    `UPDATE purchase_requests SET status = 'Accepted', accepted_at = ?, expected_delivery_time = ?, receiver_notes = ?, updated_at = ? WHERE id = ?`
  ).run(now, String(expected_delivery_time).trim(), String(receiver_notes).trim(), now, req.params.id);

  const updated = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  logActivity({
    eventType: 'order_accepted',
    title: `Order Accepted by ${existing.supplier_name}: ${existing.id}`,
    details: `${existing.quantity} ${existing.unit} ${existing.item_name} accepted · ETA: ${expected_delivery_time}.`,
    itemName: String(existing.item_name),
    requestId: String(existing.id),
  });
  createNotification({
    targetRole: 'shopkeeper',
    eventType: 'order_accepted',
    title: `Order Accepted: ${existing.id}`,
    message: `${existing.supplier_name} accepted ${existing.quantity} ${existing.unit} ${existing.item_name} (ETA: ${expected_delivery_time}).`,
    requestId: String(existing.id),
  });
  emitRealtimeEvent('order_updated', { request: updated });
  res.json({ ok: true, request: updated });
});

app.post('/api/receiver-portal/orders/:id/reject', (req, res) => {
  const existing = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (!['Sent', 'Confirmed', 'Accepted'].includes(String(existing.status))) {
    res.status(400).json({ error: `Cannot reject order in status "${existing.status}".` });
    return;
  }
  const now = new Date().toISOString();
  const reason = String(((req.body || {}) as { reason?: string }).reason || 'Out of godown stock').trim();
  db.prepare(`UPDATE purchase_requests SET status = 'Cancelled', receiver_notes = ?, updated_at = ? WHERE id = ?`).run(
    `Rejected by godown: ${reason}`,
    now,
    req.params.id
  );
  const updated = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  logActivity({
    eventType: 'purchase_cancelled',
    title: `Order Rejected by ${existing.supplier_name}: ${existing.id}`,
    details: `Reason: ${reason}`,
    itemName: String(existing.item_name),
    requestId: String(existing.id),
  });
  createNotification({
    targetRole: 'shopkeeper',
    eventType: 'order_rejected',
    title: `Order Rejected: ${existing.id}`,
    message: `${existing.supplier_name} declined ${existing.item_name}: ${reason}`,
    requestId: String(existing.id),
  });
  emitRealtimeEvent('order_updated', { request: updated });
  res.json({ ok: true, request: updated });
});

app.post('/api/receiver-portal/orders/:id/partial-accept', (req, res) => {
  const existing = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (!['Sent', 'Confirmed'].includes(String(existing.status))) {
    res.status(400).json({ error: `Cannot partial-accept order in status "${existing.status}".` });
    return;
  }
  const b = (req.body || {}) as { accepted_qty?: number; expected_delivery_time?: string; receiver_notes?: string };
  const nextQty = Number(b.accepted_qty);
  if (Number.isNaN(nextQty) || nextQty <= 0) {
    res.status(400).json({ error: 'Positive accepted_qty is required.' });
    return;
  }
  const now = new Date().toISOString();
  const unitPrice = existing.unit_price !== null ? Number(existing.unit_price) : null;
  const totalAmt = unitPrice !== null ? +(unitPrice * nextQty).toFixed(2) : null;
  const eta = String(b.expected_delivery_time || 'Today 5:00 PM').trim();
  const note = String(b.receiver_notes || `Partial accept: ${nextQty} of ${existing.quantity} ${existing.unit} available`).trim();

  db.prepare(
    `UPDATE purchase_requests
     SET quantity = ?, total_amount = ?, status = 'Accepted', accepted_at = ?, expected_delivery_time = ?, receiver_notes = ?, updated_at = ?
     WHERE id = ?`
  ).run(nextQty, totalAmt, now, eta, note, now, req.params.id);

  const updated = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  logActivity({
    eventType: 'order_accepted',
    title: `Order Partially Accepted: ${existing.id}`,
    details: `${existing.supplier_name} accepted ${nextQty} ${existing.unit} (requested ${existing.quantity}) · ${note}`,
    itemName: String(existing.item_name),
    requestId: String(existing.id),
  });
  createNotification({
    targetRole: 'shopkeeper',
    eventType: 'order_accepted',
    title: `Partial Accept (${nextQty} ${existing.unit}): ${existing.id}`,
    message: `${existing.supplier_name} can fulfill ${nextQty} ${existing.unit} of ${existing.item_name}.`,
    requestId: String(existing.id),
  });
  emitRealtimeEvent('order_updated', { request: updated });
  res.json({ ok: true, request: updated });
});

app.post('/api/receiver-portal/orders/:id/counter-offer', (req, res) => {
  const existing = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  const b = (req.body || {}) as { proposed_qty?: number; proposed_unit_price?: number; proposed_eta?: string; note?: string };
  const proposedQty = Number(b.proposed_qty || existing.quantity);
  const proposedPrice = Number(b.proposed_unit_price || existing.unit_price || 0);
  const proposedEta = String(b.proposed_eta || 'Tomorrow 9:00 AM').trim();
  const note = String(b.note || `Counter-offer: ${proposedQty} ${existing.unit} @ ₹${proposedPrice}/${existing.unit}`).trim();
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE purchase_requests
     SET counter_offer_json = ?, receiver_notes = ?, expected_delivery_time = ?, updated_at = ?
     WHERE id = ?`
  ).run(JSON.stringify({ proposed_qty: proposedQty, proposed_unit_price: proposedPrice, proposed_eta: proposedEta, note }), note, proposedEta, now, req.params.id);

  const updated = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  createNotification({
    targetRole: 'shopkeeper',
    eventType: 'counter_offer',
    title: `Supplier Counter-Offer: ${existing.id}`,
    message: `${existing.supplier_name}: ${note} (ETA: ${proposedEta})`,
    requestId: String(existing.id),
  });
  emitRealtimeEvent('order_updated', { request: updated });
  res.json({ ok: true, request: updated });
});

app.post('/api/receiver-portal/orders/:id/dispatch', (req, res) => {
  const existing = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (!['Sent', 'Confirmed', 'Accepted'].includes(String(existing.status))) {
    res.status(400).json({ error: `Cannot dispatch order in status "${existing.status}".` });
    return;
  }
  const now = new Date().toISOString();
  const otp = String(Math.floor(1000 + Math.random() * 9000));
  const { expected_delivery_time, receiver_notes, driver_name, vehicle_number, delivery_slot } = (req.body || {}) as {
    expected_delivery_time?: string;
    receiver_notes?: string;
    driver_name?: string;
    vehicle_number?: string;
    delivery_slot?: string;
  };
  const eta = String(expected_delivery_time || existing.expected_delivery_time || 'Within 4 hours').trim();
  db.prepare(
    `UPDATE purchase_requests
     SET status = 'Dispatched', delivery_otp = ?, dispatched_at = ?, expected_delivery_time = ?,
         receiver_notes = ?, driver_name = ?, vehicle_number = ?, delivery_slot = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    otp,
    now,
    eta,
    String(receiver_notes || existing.receiver_notes || '').trim(),
    String(driver_name || existing.driver_name || '').trim(),
    String(vehicle_number || existing.vehicle_number || '').trim(),
    String(delivery_slot || existing.delivery_slot || 'Same-day Slot').trim(),
    now,
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  logActivity({
    eventType: 'order_dispatched',
    title: `Order Dispatched: ${existing.id}`,
    details: `${existing.supplier_name} dispatched ${existing.quantity} ${existing.unit} ${existing.item_name} (ETA: ${eta}${driver_name ? ` · Driver: ${driver_name}` : ''} · OTP: ****).`,
    itemName: String(existing.item_name),
    requestId: String(existing.id),
  });
  createNotification({
    targetRole: 'shopkeeper',
    eventType: 'order_dispatched',
    title: `Order Dispatched (${eta}): ${existing.id}`,
    message: `${existing.supplier_name} dispatched ${existing.item_name}. Check Order / Goods Received screen for Delivery OTP verification.`,
    requestId: String(existing.id),
  });
  emitRealtimeEvent('order_updated', { request: updated });
  res.json({ ok: true, otp, request: updated });
});

app.post('/api/receiver-portal/orders/:id/deliver', (req, res) => {
  const existing = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (!['Dispatched', 'Accepted', 'Sent', 'Confirmed'].includes(String(existing.status))) {
    res.status(400).json({ error: `Cannot mark delivered in status "${existing.status}".` });
    return;
  }
  const now = new Date().toISOString();
  const otp = String(existing.delivery_otp || Math.floor(1000 + Math.random() * 9000));
  db.prepare(
    `UPDATE purchase_requests SET status = 'Delivered', delivery_otp = ?, delivered_at = ?, updated_at = ? WHERE id = ?`
  ).run(otp, now, now, req.params.id);

  const updated = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  logActivity({
    eventType: 'order_delivered',
    title: `Order Delivered: ${existing.id}`,
    details: `${existing.supplier_name} arrived with ${existing.quantity} ${existing.unit} ${existing.item_name}. Confirm Goods Received with OTP ****.`,
    itemName: String(existing.item_name),
    requestId: String(existing.id),
  });
  createNotification({
    targetRole: 'shopkeeper',
    eventType: 'order_delivered',
    title: `Goods Arrived — Verify Delivery OTP: ${existing.id}`,
    message: `${existing.item_name} delivered by ${existing.supplier_name}. Confirm in Goods Received to update stock.`,
    requestId: String(existing.id),
  });
  emitRealtimeEvent('order_updated', { request: updated });
  res.json({ ok: true, otp, request: updated });
});

app.get('/api/receiver-portal/catalogue', (req, res) => {
  const supplierId = req.authUser?.supplier_id || null;
  const rows = db
    .prepare(
      `SELECT sc.*, s.name as supplier_name, i.category, i.quantity as shop_stock
       FROM supplier_catalog sc
       JOIN suppliers s ON sc.supplier_id = s.id
       LEFT JOIN inventory i ON sc.inventory_id = i.id
       ${supplierId ? 'WHERE sc.supplier_id = ?' : ''}
       ORDER BY sc.product_name ASC LIMIT 80`
    )
    .all(...(supplierId ? [supplierId] : [])) as Array<Record<string, unknown>>;
  res.json({
    items: rows.map((r) => ({
      ...r,
      bulk_slabs: (() => {
        try {
          return JSON.parse(String(r.bulk_slabs_json || '[]'));
        } catch {
          return [];
        }
      })(),
    })),
  });
});

app.put('/api/receiver-portal/catalogue/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM supplier_catalog WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Catalogue entry not found.' });
    return;
  }
  const b = (req.body || {}) as {
    purchase_rate?: number;
    available_stock?: number;
    moq?: number;
    delivery_hours?: number;
    in_stock?: number;
    bulk_slabs?: Array<{ min_qty: number; rate: number }>;
  };
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE supplier_catalog
     SET purchase_rate = ?, available_stock = ?, moq = ?, delivery_hours = ?, in_stock = ?, bulk_slabs_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    b.purchase_rate !== undefined ? Number(b.purchase_rate) : (existing.purchase_rate !== null ? Number(existing.purchase_rate) : null),
    b.available_stock !== undefined ? Number(b.available_stock) : Number(existing.available_stock ?? 250),
    b.moq !== undefined ? Number(b.moq) : Number(existing.moq ?? 1),
    b.delivery_hours !== undefined ? Number(b.delivery_hours) : Number(existing.delivery_hours ?? 18),
    b.in_stock !== undefined ? (b.in_stock ? 1 : 0) : Number(existing.in_stock ?? 1),
    b.bulk_slabs !== undefined ? JSON.stringify(b.bulk_slabs) : String(existing.bulk_slabs_json || '[]'),
    now,
    req.params.id
  );
  emitRealtimeEvent('catalogue_updated', { id: req.params.id });
  res.json({ ok: true, entry: db.prepare('SELECT * FROM supplier_catalog WHERE id = ?').get(req.params.id) });
});

app.get('/api/receiver-portal/customers', (req, res) => {
  const scope = getReceiverOrderScopeClause(req.authUser?.supplier_id || null);
  const rows = db
    .prepare(
      `SELECT COALESCE(NULLIF(receiver_name, ''), 'Sri Lakshmi Kirana') as shop_name,
              COALESCE(NULLIF(delivery_address, ''), 'Madhapur, Hyderabad') as address,
              COUNT(*) as order_count,
              COALESCE(SUM(total_amount), 0) as total_spend,
              MAX(created_at) as last_order_at
       FROM purchase_requests
       ${scope.where}
       GROUP BY shop_name
       ORDER BY order_count DESC`
    )
    .all(...scope.params);
  res.json({ customers: rows });
});

app.get('/api/receiver-portal/payments', (req, res) => {
  const scope = getReceiverOrderScopeClause(req.authUser?.supplier_id || null);
  const orders = db
    .prepare(`SELECT * FROM purchase_requests ${scope.where} ORDER BY created_at DESC LIMIT 60`)
    .all(...scope.params) as Array<Record<string, unknown>>;
  const active = orders.filter((o) => o.status !== 'Cancelled');
  const pendingTotal = active
    .filter((o) => o.payment_status !== 'Paid')
    .reduce((acc, o) => acc + Math.max(0, Number(o.total_amount || 0) - Number(o.paid_amount || 0)), 0);
  const collectedTotal = active.reduce((acc, o) => acc + Number(o.paid_amount || 0), 0);
  res.json({
    summary: { pendingTotal: +pendingTotal.toFixed(2), collectedTotal: +collectedTotal.toFixed(2) },
    orders: active,
  });
});

app.post('/api/receiver-portal/orders/:id/payment', (req, res) => {
  const existing = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  const b = (req.body || {}) as { payment_status?: string; payment_method?: string; paid_amount?: number };
  const status = ['Pending', 'Partially Paid', 'Paid'].includes(String(b.payment_status))
    ? String(b.payment_status)
    : 'Paid';
  const method = String(b.payment_method || 'UPI').trim();
  const paidAmt =
    b.paid_amount !== undefined
      ? Number(b.paid_amount)
      : status === 'Paid'
        ? Number(existing.total_amount || 0)
        : Number(existing.paid_amount || 0);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE purchase_requests SET payment_status = ?, payment_method = ?, paid_amount = ?, updated_at = ? WHERE id = ?`
  ).run(status, method, paidAmt, now, req.params.id);

  if (status === 'Paid') {
    createNotification({
      targetRole: 'receiver',
      eventType: 'payment_received',
      title: `Payment Recorded (${method}): ${existing.id}`,
      message: `₹${paidAmt} marked Paid for ${existing.item_name}.`,
      requestId: String(existing.id),
    });
  }
  const updated = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  recordPayment({
    role: 'receiver',
    user: req.authUser,
    purchase_request_id: String(existing.id),
    supplier_name: String(existing.supplier_name || ''),
    amount: paidAmt > 0 ? paidAmt : Number(existing.total_amount || 0),
    payment_method: method,
    status: status === 'Paid' ? 'Completed' : status,
    idempotency_key: `REC-PAY-${existing.id}-${now}`,
    notes: 'Synced from Receiver order settlement',
  });
  emitRealtimeEvent('order_updated', { request: updated });
  res.json({ ok: true, request: updated });
});

app.post('/api/receiver-portal/agent/command', async (req, res) => {
  const { text, sessionId, confirmed } = (req.body || {}) as { text?: string; sessionId?: string; confirmed?: boolean };
  if (!text || !text.trim()) {
    res.status(400).json({ error: 'Command text is required.' });
    return;
  }
  try {
    const out = await runReceiverAgentTurn({
      text,
      sessionId: sessionId || `REC-${req.authUser?.id || 'DEMO'}`,
      user: req.authUser,
      confirmed,
    });
    res.json(out);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Receiver voice command failed.' });
  }
});

app.get('/api/receiver-portal/analytics', (req, res) => {
  const scope = getReceiverOrderScopeClause(req.authUser?.supplier_id || null);
  const orders = db
    .prepare(`SELECT * FROM purchase_requests ${scope.where}`)
    .all(...scope.params) as Array<Record<string, unknown>>;

  const productTotals = new Map<string, { item_name: string; brand: string; total_qty: number; total_revenue: number; orders: number }>();
  for (const o of orders) {
    if (o.status === 'Cancelled') continue;
    const key = `${o.brand}::${o.item_name}`;
    const cur = productTotals.get(key) || {
      item_name: String(o.item_name),
      brand: String(o.brand || ''),
      total_qty: 0,
      total_revenue: 0,
      orders: 0,
    };
    cur.total_qty += Number(o.quantity || 0);
    cur.total_revenue += Number(o.total_amount || 0);
    cur.orders += 1;
    productTotals.set(key, cur);
  }
  const mostOrdered = Array.from(productTotals.values()).sort((a, b) => b.total_qty - a.total_qty).slice(0, 6);
  const dispatchedOrMore = orders.filter((o) => ['Dispatched', 'Delivered', 'Received'].includes(String(o.status))).length;
  const completedCount = orders.filter((o) => ['Delivered', 'Received'].includes(String(o.status))).length;
  const totalRevenue = orders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((acc, o) => acc + Number(o.total_amount || 0), 0);

  const demandForecast = computeStockPredictions(10)
    .filter((p) => p.urgency === 'Critical' || p.urgency === 'Soon')
    .slice(0, 6)
    .map((p) => ({
      item_name: p.name,
      brand: p.brand,
      urgency: p.urgency,
      days_remaining: p.days_remaining,
      recommended_reorder_qty: p.recommended_reorder_qty,
      unit: p.unit,
    }));

  res.json({
    mostOrdered,
    totalRevenue: +totalRevenue.toFixed(2),
    totalOrders: orders.length,
    deliveryRatePct: dispatchedOrMore > 0 ? Math.round((completedCount / dispatchedOrMore) * 100) : 100,
    demandForecast,
  });
});

// 3. Overview Dashboard
app.get('/api/overview', (_req, res) => {
  const configured = Boolean(getGeminiApiKey());
  const invRows = db
    .prepare(
      `SELECT i.*, s.name as supplier_name FROM inventory i
       LEFT JOIN suppliers s ON i.supplier_id = s.id
       WHERE i.deleted_at IS NULL
       ORDER BY i.brand ASC, i.name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const enrichedInv: Array<Record<string, unknown>> = invRows.map((r) => ({
    ...r,
    status: computeStockStatus(Number(r.quantity), Number(r.min_stock)),
  }));

  const lowStockItems = enrichedInv.filter((r) => r.status !== 'Available');
  const pendingRequests = db
    .prepare(
      `SELECT * FROM purchase_requests WHERE status IN ('Draft', 'Awaiting Confirmation', 'Sent', 'Accepted', 'Dispatched', 'Delivered') ORDER BY created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;
  const completedOrders = db
    .prepare(`SELECT * FROM purchase_requests WHERE status IN ('Confirmed', 'Received') ORDER BY confirmed_at DESC, updated_at DESC`)
    .all() as Array<Record<string, unknown>>;
  const recentActivity = db.prepare('SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 8').all();

  const demoCount = enrichedInv.filter((r) => Number(r.is_demo) === 1).length;
  const liveCount = enrichedInv.filter((r) => Number(r.is_demo) === 0).length;
  const searchEnriched = searchProductsUnified({ limit: 250 }).items;
  const expiringCount = searchEnriched.filter((i) => i.expiring_soon || i.is_expired).length;
  const receiversCount = (db.prepare('SELECT COUNT(*) as c FROM receivers WHERE deleted_at IS NULL').get() as { c: number }).c;
  const goodsReceivedCount = (db.prepare('SELECT COUNT(*) as c FROM goods_received').get() as { c: number }).c;
  const activeExpiryAlerts = (() => {
    try {
      return syncCategoryExpiryNotifications();
    } catch {
      return [];
    }
  })();

  res.json({
    geminiConfigured: configured,
    assistantStatus: configured ? 'available' : 'temporarily_unavailable',
    mode: configured ? 'live' : 'demo',
    shopName: getSetting('shop_name'),
    summary: {
      totalInventoryItems: enrichedInv.length,
      lowStockCount: lowStockItems.length,
      pendingPurchaseRequests: pendingRequests.length,
      completedOrdersCount: completedOrders.length,
      demoInventoryCount: demoCount,
      liveInventoryCount: liveCount,
      expiringCount,
      alertingExpiryCount: activeExpiryAlerts.length,
      receiversCount,
      goodsReceivedCount,
    },
    lowStockItems: lowStockItems.slice(0, 8),
    expiringAlerts: activeExpiryAlerts.slice(0, 6),
    pendingRequests: pendingRequests.slice(0, 4),
    recentCompletedOrders: completedOrders.slice(0, 4),
    recentActivity,
  });
});

// 3B. Unified Global Product Search + Recent Searches
app.get('/api/search', (req, res) => {
  const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const brand = typeof req.query.brand === 'string' ? req.query.brand : 'all';
  const category = typeof req.query.category === 'string' ? req.query.category : 'all';
  const supplier = typeof req.query.supplier === 'string' ? req.query.supplier : 'all';
  const packSize = typeof req.query.packSize === 'string' ? req.query.packSize : 'all';
  const availabilityRaw = typeof req.query.availability === 'string' ? req.query.availability : 'all';
  const availability = (['all', 'low', 'out', 'available', 'expiring'].includes(availabilityRaw)
    ? availabilityRaw
    : 'all') as 'all' | 'low' | 'out' | 'available' | 'expiring';
  const barcode = typeof req.query.barcode === 'string' ? req.query.barcode.trim() : '';
  const limit = req.query.limit ? Number(req.query.limit) : 40;
  const offset = req.query.offset ? Number(req.query.offset) : 0;

  const result = searchProductsUnified({
    query,
    brand,
    category,
    supplier,
    packSize,
    availability,
    barcode: barcode || undefined,
    limit,
    offset,
  });

  if (query.length >= 2 && req.query.recordHistory === '1') {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO recent_searches (id, query, created_at) VALUES (?, ?, ?)
       ON CONFLICT(query) DO UPDATE SET created_at = excluded.created_at`
    ).run(`RS-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, query, now);
  }

  const recentSearches = db
    .prepare('SELECT query, created_at FROM recent_searches ORDER BY created_at DESC LIMIT 8')
    .all();

  res.json({ ...result, recentSearches });
});

app.get('/api/search/history', (_req, res) => {
  const recentSearches = db
    .prepare('SELECT query, created_at FROM recent_searches ORDER BY created_at DESC LIMIT 8')
    .all();
  res.json({ recentSearches });
});

app.delete('/api/search/history', (_req, res) => {
  db.prepare('DELETE FROM recent_searches').run();
  res.json({ cleared: true });
});

// 4. Inventory & Full Catalogue + Filters
app.get('/api/inventory', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
  const categoryFilter = typeof req.query.category === 'string' ? req.query.category : 'all';
  const brandFilter = typeof req.query.brand === 'string' ? req.query.brand : 'all';
  const supplierFilter = typeof req.query.supplier === 'string' ? req.query.supplier : 'all';
  const packFilter = typeof req.query.packSize === 'string' ? req.query.packSize : 'all';
  const barcodeFilter = typeof req.query.barcode === 'string' ? req.query.barcode.trim() : undefined;

  const unified = searchProductsUnified({
    query: search || undefined,
    barcode: barcodeFilter,
    category: categoryFilter,
    brand: brandFilter,
    supplier: supplierFilter,
    packSize: packFilter,
    availability:
      statusFilter === 'Low Stock' || statusFilter === 'low'
        ? 'low'
        : statusFilter === 'Out of Stock' || statusFilter === 'out'
          ? 'out'
          : statusFilter === 'Available'
            ? 'available'
            : statusFilter === 'Expiring' || statusFilter === 'expiring'
              ? 'expiring'
              : 'all',
    limit: 5000,
  });

  res.json({
    items: unified.items,
    categories: unified.facets.categories,
    brands: unified.facets.brands,
    suppliers: unified.facets.suppliers,
    packSizes: unified.facets.packSizes,
    totalCatalogCount: unified.total,
  });
});

app.post('/api/inventory', (req, res) => {
  const {
    name,
    brand = 'Generic',
    manufacturer = '',
    category = 'Grains & Staples',
    subcategory = '',
    variant = '',
    pack_size = '1 unit',
    local_names = '',
    description = '',
    quantity,
    unit = 'packets',
    min_stock,
    max_stock = 100,
    suggested_reorder_qty = 10,
    purchase_price = null,
    selling_price = null,
    mrp = null,
    barcode = null,
    image_url = '',
    batch_number = '',
    expiry_date = '',
    expiry_time = '18:00',
    supplier_id = null,
    is_food = true,
    fssai_licence = null,
    allow_duplicate = false,
  } = req.body as Record<string, unknown>;

  const itemName = String(name || '').trim();
  const itemBrand = String(brand || 'Generic').trim();
  const packClean = String(pack_size || '1 unit').trim();
  const barcodeClean = barcode ? String(barcode).trim() : null;
  const qty = Number(quantity);
  const minQty = Number(min_stock ?? 5);
  const purPrice = purchase_price !== null && purchase_price !== '' && purchase_price !== undefined ? Number(purchase_price) : null;
  const selPrice = selling_price !== null && selling_price !== '' && selling_price !== undefined ? Number(selling_price) : null;
  const mrpPrice = mrp !== null && mrp !== '' && mrp !== undefined ? Number(mrp) : null;

  if (
    !itemName ||
    Number.isNaN(qty) ||
    qty < 0 ||
    Number.isNaN(minQty) ||
    minQty < 0 ||
    (purPrice !== null && (Number.isNaN(purPrice) || purPrice < 0)) ||
    (selPrice !== null && (Number.isNaN(selPrice) || selPrice < 0)) ||
    (mrpPrice !== null && (Number.isNaN(mrpPrice) || mrpPrice < 0))
  ) {
    res.status(400).json({ error: 'Valid item name, non-negative quantity, minimum stock, and non-negative prices are required.' });
    return;
  }

  if (!allow_duplicate) {
    const dup = barcodeClean
      ? (db.prepare(`SELECT id, brand, name, pack_size, quantity, unit FROM inventory WHERE barcode = ? AND deleted_at IS NULL`).get(barcodeClean) as Record<string, unknown> | undefined)
      : (db
          .prepare(
            `SELECT id, brand, name, pack_size, quantity, unit FROM inventory WHERE LOWER(name) = LOWER(?) AND LOWER(brand) = LOWER(?) AND LOWER(pack_size) = LOWER(?) AND deleted_at IS NULL`
          )
          .get(itemName, itemBrand, packClean) as Record<string, unknown> | undefined);
    if (dup) {
      res.status(409).json({
        duplicate: true,
        existing: dup,
        error: `A matching product already exists (${dup.brand} ${dup.name} · ${dup.pack_size}, stock ${dup.quantity} ${dup.unit}). Confirm to add anyway or edit the existing product.`,
      });
      return;
    }
  }

  const id = `INV-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const sku = `VV-SKU-${Math.floor(1000 + Math.random() * 8999)}`;
  const now = new Date().toISOString();
  const isFoodInt = is_food === false || is_food === 0 ? 0 : 1;
  const fssaiClean = typeof fssai_licence === 'string' && fssai_licence.trim() ? fssai_licence.trim() : null;

  db.prepare(
    `INSERT INTO inventory (
      id, sku, barcode, name, brand, manufacturer, category, subcategory, variant, pack_size, unit,
      local_names, description, quantity, min_stock, max_stock, suggested_reorder_qty,
      purchase_price, selling_price, mrp, supplier_id, is_food, fssai_licence, fssai_status,
      batch_number, expiry_date, image_url, catalogue_source, verification_status, is_demo, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'owner_added', 'owner_entered', 0, ?)`
  ).run(
    id,
    sku,
    barcodeClean,
    itemName,
    itemBrand,
    String(manufacturer).trim(),
    String(category).trim(),
    String(subcategory).trim(),
    String(variant).trim(),
    packClean,
    String(unit).trim(),
    String(local_names).trim(),
    String(description).trim() || `${itemBrand} ${itemName} (${packClean})`,
    qty,
    minQty,
    Number(max_stock) > 0 ? Number(max_stock) : 100,
    Number(suggested_reorder_qty) > 0 ? Number(suggested_reorder_qty) : 10,
    purPrice,
    selPrice,
    mrpPrice,
    supplier_id ? String(supplier_id) : null,
    isFoodInt,
    fssaiClean,
    fssaiClean ? 'Owner Provided' : isFoodInt ? 'Unverified' : 'Not Applicable',
    String(batch_number || '').trim(),
    String(expiry_date || '').trim(),
    typeof image_url === 'string' ? image_url.slice(0, 400000) : '',
    now
  );

  if (String(expiry_date || '').trim()) {
    try {
      addProductBatch({
        inventory_id: id,
        batch_number: String(batch_number || '').trim() || `BAT-${id.slice(-4)}`,
        quantity: qty,
        expiry_date: String(expiry_date).trim(),
        expiry_time: String(expiry_time || '18:00').trim() || '18:00',
        purchase_price: purPrice ?? undefined,
      });
    } catch {
      // ignore optional batch sync failure
    }
  }

  if (supplier_id) {
    db.prepare(
      `INSERT OR IGNORE INTO supplier_catalog (id, supplier_id, inventory_id, brand, product_name, variant, pack_size, unit, moq, purchase_rate, in_stock, is_demo, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, 0, ?)`
    ).run(
      `SC-${supplier_id}-${id}`,
      String(supplier_id),
      id,
      itemBrand,
      itemName,
      String(variant).trim(),
      String(pack_size).trim(),
      String(unit).trim(),
      purchase_price !== null && purchase_price !== '' ? Number(purchase_price) : null,
      now
    );
  }

  logActivity({
    eventType: 'inventory_added',
    title: `Inventory Added: ${itemBrand} ${itemName}`,
    details: `Added ${qty} ${unit} (${pack_size}).`,
    itemName,
    isDemo: 0,
  });
  recordStockMovement({
    inventory_id: id,
    brand: itemBrand,
    item_name: itemName,
    previous_qty: 0,
    updated_qty: qty,
    action_type: 'opening',
    actor_role: req.authUser?.role || 'shopkeeper',
    actor_name: req.authUser?.display_name || 'Shopkeeper',
    related_id: id,
    notes: `Opening stock (${pack_size})`,
  });

  res.status(201).json({ item: db.prepare('SELECT * FROM inventory WHERE id = ?').get(id) });
});

app.get('/api/inventory/movements', (_req, res) => {
  res.json({ movements: listStockMovements(120) });
});

app.put('/api/inventory/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM inventory WHERE id = ? AND deleted_at IS NULL').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }

  const body = req.body as Record<string, unknown>;
  const name = body.name !== undefined ? String(body.name).trim() : String(existing.name);
  const brand = body.brand !== undefined ? String(body.brand).trim() : String(existing.brand);
  const variant = body.variant !== undefined ? String(body.variant).trim() : String(existing.variant || '');
  const packSize = body.pack_size !== undefined ? String(body.pack_size).trim() : String(existing.pack_size || '');
  const localNames = body.local_names !== undefined ? String(body.local_names).trim() : String(existing.local_names);
  const quantity = body.quantity !== undefined ? Number(body.quantity) : Number(existing.quantity);
  const minStock = body.min_stock !== undefined ? Number(body.min_stock) : Number(existing.min_stock);
  const maxStock = body.max_stock !== undefined ? Number(body.max_stock) : Number(existing.max_stock || 100);
  const unit = body.unit !== undefined ? String(body.unit).trim() : String(existing.unit);
  const supplierId = body.supplier_id !== undefined ? (body.supplier_id ? String(body.supplier_id) : null) : (existing.supplier_id as string | null);
  const batchNumber = body.batch_number !== undefined ? String(body.batch_number).trim() : String(existing.batch_number || '');
  const expiryDate = body.expiry_date !== undefined ? String(body.expiry_date).trim() : String(existing.expiry_date || '');
  const barcodeVal = body.barcode !== undefined ? (body.barcode ? String(body.barcode).trim() : null) : (existing.barcode as string | null);
  const purchasePrice =
    body.purchase_price !== undefined
      ? body.purchase_price !== null && body.purchase_price !== ''
        ? Number(body.purchase_price)
        : null
      : (existing.purchase_price as number | null);
  const sellingPrice =
    body.selling_price !== undefined
      ? body.selling_price !== null && body.selling_price !== ''
        ? Number(body.selling_price)
        : null
      : (existing.selling_price as number | null);
  const mrpPrice =
    body.mrp !== undefined
      ? body.mrp !== null && body.mrp !== ''
        ? Number(body.mrp)
        : null
      : (existing.mrp as number | null);
  const imageUrl = body.image_url !== undefined ? String(body.image_url || '').slice(0, 400000) : String(existing.image_url || '');

  if (
    !name ||
    Number.isNaN(quantity) ||
    quantity < 0 ||
    Number.isNaN(minStock) ||
    minStock < 0 ||
    (purchasePrice !== null && (Number.isNaN(purchasePrice) || purchasePrice < 0)) ||
    (sellingPrice !== null && (Number.isNaN(sellingPrice) || sellingPrice < 0)) ||
    (mrpPrice !== null && (Number.isNaN(mrpPrice) || mrpPrice < 0))
  ) {
    res.status(400).json({ error: 'Invalid stock quantity, minimum stock, or price value.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE inventory
     SET name = ?, brand = ?, variant = ?, pack_size = ?, local_names = ?, quantity = ?, min_stock = ?, max_stock = ?, unit = ?, supplier_id = ?, batch_number = ?, expiry_date = ?, barcode = ?, purchase_price = ?, selling_price = ?, mrp = ?, image_url = ?, updated_at = ?
     WHERE id = ?`
  ).run(name, brand, variant, packSize, localNames, quantity, minStock, maxStock, unit, supplierId, batchNumber, expiryDate, barcodeVal, purchasePrice, sellingPrice, mrpPrice, imageUrl, now, req.params.id);

  const status = computeStockStatus(quantity, minStock);
  logActivity({
    eventType: 'stock_updated',
    title: `Stock Updated: ${brand} ${name}`,
    details: `${name} (${packSize}) updated to ${quantity} ${unit} (${status}).`,
    itemName: name,
    isDemo: Number(existing.is_demo),
  });
  if (Number(existing.quantity) !== quantity) {
    recordStockMovement({
      inventory_id: String(existing.id),
      brand,
      item_name: name,
      previous_qty: Number(existing.quantity),
      updated_qty: quantity,
      action_type: 'manual_adjustment',
      actor_role: req.authUser?.role || 'shopkeeper',
      actor_name: req.authUser?.display_name || 'Shopkeeper',
      related_id: String(existing.id),
      notes: 'Manual inventory update',
    });
  }

  res.json({ item: db.prepare('SELECT * FROM inventory WHERE id = ?').get(req.params.id), status });
});

app.delete('/api/inventory/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM inventory WHERE id = ? AND deleted_at IS NULL').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE inventory SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, req.params.id);
  logActivity({
    eventType: 'stock_updated',
    title: `Inventory Removed: ${existing.brand} ${existing.name}`,
    details: `Removed ${existing.brand} ${existing.name} (${existing.pack_size}).`,
    itemName: String(existing.name),
    isDemo: Number(existing.is_demo),
  });
  res.json({ deleted: true });
});

// 5. Food Brands & FSSAI Information (No invented numbers; FoSCoS manual verification workflow)
app.get('/api/brands', (_req, res) => {
  const brands = db.prepare('SELECT * FROM brands ORDER BY is_food DESC, name ASC').all();
  res.json({ brands, officialPortal: 'https://foscos.fssai.gov.in/' });
});

app.put('/api/brands/:id/fssai', (req, res) => {
  const existing = db.prepare('SELECT * FROM brands WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Brand not found.' });
    return;
  }
  if (Number(existing.is_food) !== 1) {
    res.status(400).json({ error: 'FSSAI licence details apply only to packaged food brands.' });
    return;
  }
  const { fssai_licence, fssai_holder, fssai_status } = req.body as {
    fssai_licence?: string;
    fssai_holder?: string;
    fssai_status?: string;
  };
  const lic = (fssai_licence || '').trim();
  if (lic && !/^\d{14}$/.test(lic)) {
    res.status(400).json({ error: 'An FSSAI licence/registration number must be exactly 14 digits.' });
    return;
  }
  const now = new Date().toISOString();
  const nextStatus = lic ? fssai_status || 'Verified by Owner' : 'Unverified';
  db.prepare(
    `UPDATE brands SET fssai_licence = ?, fssai_holder = ?, fssai_status = ?, fssai_verified_at = ? WHERE id = ?`
  ).run(lic || null, (fssai_holder || '').trim() || String(existing.manufacturer), nextStatus, lic ? now : null, req.params.id);

  db.prepare(`UPDATE inventory SET fssai_licence = ?, fssai_status = ? WHERE LOWER(brand) = LOWER(?) AND is_food = 1`).run(
    lic || null,
    nextStatus,
    String(existing.name)
  );

  res.json({ brand: db.prepare('SELECT * FROM brands WHERE id = ?').get(req.params.id) });
});

app.post('/api/inventory/parse-voice', async (req, res) => {
  const { text } = req.body as { text?: string };
  if (!text?.trim()) {
    res.status(400).json({ error: 'Spoken product instruction is empty.' });
    return;
  }
  const draft = await parseProductFromVoice(text);
  res.json({ draft });
});

app.post('/api/inventory/analyze-image', async (req, res) => {
  const { imageBase64, mimeType } = req.body as { imageBase64?: string; mimeType?: string };
  if (!imageBase64?.trim()) {
    res.status(400).json({ error: 'No image data provided.' });
    return;
  }
  const result = await analyzeProductImage(imageBase64, mimeType || 'image/jpeg');
  res.json(result);
});

// 6. CSV / Spreadsheet Catalogue Import (Preview + Duplicate Detection + Transactional Commit)
app.post('/api/inventory/import/preview', (req, res) => {
  const { csvText, columnMap } = req.body as { csvText?: string; columnMap?: Record<string, string> };
  if (!csvText?.trim()) {
    res.status(400).json({ error: 'CSV content is empty.' });
    return;
  }
  res.json(previewCsvImport(csvText, columnMap));
});

app.post('/api/inventory/import/commit', (req, res) => {
  const { filename = 'catalogue.csv', rows } = req.body as { filename?: string; rows?: ParsedImportRow[] };
  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: 'No import rows provided.' });
    return;
  }
  const result = commitCsvImport(filename, rows);
  res.json(result);
});

// 7. Suppliers & Supplier-Specific Catalogues
app.get('/api/suppliers', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const all = db.prepare('SELECT * FROM suppliers WHERE deleted_at IS NULL ORDER BY name ASC').all() as Array<
    Record<string, unknown>
  >;
  const filtered = search
    ? all.filter((s) => `${s.name} ${s.location} ${s.phone} ${s.notes || ''}`.toLowerCase().includes(search))
    : all;

  const counts = db
    .prepare('SELECT supplier_id, COUNT(*) as product_count FROM supplier_catalog GROUP BY supplier_id')
    .all() as Array<{ supplier_id: string; product_count: number }>;
  const countMap = new Map(counts.map((c) => [c.supplier_id, c.product_count]));

  res.json({
    suppliers: filtered.map((s) => ({ ...s, catalogCount: countMap.get(String(s.id)) || 0 })),
  });
});

app.post('/api/suppliers', (req, res) => {
  const {
    name,
    contact_person = '',
    phone,
    email = '',
    channel = 'WhatsApp',
    location = '',
    delivery_info = '',
    notes = '',
    product_id = '',
    product_price = null,
    moq = 1,
    delivery_hours = 24,
  } = req.body as Record<string, unknown>;
  if (!String(name || '').trim() || !String(phone || '').trim()) {
    res.status(400).json({ error: 'Supplier name and phone are required.' });
    return;
  }
  const id = `SUP-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const now = new Date().toISOString();
  const cleanDeliv =
    String(delivery_info || '').trim() || (Number(delivery_hours) > 0 ? `Delivers within ${Number(delivery_hours)} hrs` : '');

  db.prepare(
    `INSERT INTO suppliers (id, name, contact_person, phone, email, channel, location, delivery_info, notes, is_demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    String(name).trim(),
    String(contact_person).trim(),
    String(phone).trim(),
    String(email).trim(),
    String(channel),
    String(location),
    cleanDeliv,
    String(notes),
    now
  );

  if (product_id && String(product_id).trim()) {
    const inv = db.prepare('SELECT * FROM inventory WHERE id = ? AND deleted_at IS NULL').get(String(product_id).trim()) as
      | Record<string, unknown>
      | undefined;
    if (inv) {
      const rateNum = product_price !== null && product_price !== '' && product_price !== undefined ? Number(product_price) : null;
      const moqNum = Math.max(1, Number(moq) || 1);
      const hrsNum = Math.max(1, Number(delivery_hours) || 24);
      db.prepare(
        `INSERT INTO supplier_catalog (id, supplier_id, inventory_id, brand, product_name, variant, pack_size, unit, moq, purchase_rate, lead_time_days, delivery_hours, in_stock, is_demo, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)`
      ).run(
        `SC-${id}-${inv.id}`,
        id,
        String(inv.id),
        String(inv.brand),
        String(inv.name),
        String(inv.variant || ''),
        String(inv.pack_size || ''),
        String(inv.unit || 'packets'),
        moqNum,
        rateNum,
        Math.max(1, Math.ceil(hrsNum / 24)),
        hrsNum,
        now
      );
    }
  }

  logActivity({
    eventType: 'supplier_added',
    title: `Supplier Added: ${String(name).trim()}`,
    details: `Contact: ${String(contact_person || name).trim()} (${String(phone).trim()}).`,
    isDemo: 0,
  });

  res.status(201).json({ supplier: db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id) });
});

app.put('/api/suppliers/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM suppliers WHERE id = ? AND deleted_at IS NULL').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Supplier not found.' });
    return;
  }
  const b = req.body as Record<string, unknown>;
  db.prepare(
    `UPDATE suppliers SET name = ?, phone = ?, email = ?, channel = ?, location = ?, delivery_info = ?, notes = ? WHERE id = ?`
  ).run(
    b.name !== undefined ? String(b.name).trim() : String(existing.name),
    b.phone !== undefined ? String(b.phone).trim() : String(existing.phone),
    b.email !== undefined ? String(b.email).trim() : String(existing.email || ''),
    b.channel !== undefined ? String(b.channel).trim() : String(existing.channel),
    b.location !== undefined ? String(b.location).trim() : String(existing.location),
    b.delivery_info !== undefined ? String(b.delivery_info).trim() : String(existing.delivery_info || ''),
    b.notes !== undefined ? String(b.notes).trim() : String(existing.notes || ''),
    req.params.id
  );
  res.json({ supplier: db.prepare('SELECT * FROM suppliers WHERE id = ?').get(req.params.id) });
});

app.delete('/api/suppliers/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM suppliers WHERE id = ? AND deleted_at IS NULL').get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Supplier not found.' });
    return;
  }
  db.prepare('UPDATE suppliers SET deleted_at = ? WHERE id = ?').run(new Date().toISOString(), req.params.id);
  res.json({ deleted: true });
});

app.get('/api/suppliers/:id/catalog', (req, res) => {
  const items = db
    .prepare(
      `SELECT sc.*, i.category, i.quantity as shop_stock, i.min_stock
       FROM supplier_catalog sc
       JOIN inventory i ON sc.inventory_id = i.id
       WHERE sc.supplier_id = ? AND i.deleted_at IS NULL
       ORDER BY sc.brand ASC, sc.product_name ASC`
    )
    .all(req.params.id);
  res.json({ items });
});

app.post('/api/suppliers/:id/catalog', (req, res) => {
  const { inventory_id, moq = 1, purchase_rate = null, in_stock = 1 } = req.body as {
    inventory_id?: string;
    moq?: number;
    purchase_rate?: number | null;
    in_stock?: number;
  };
  if (!inventory_id) {
    res.status(400).json({ error: 'inventory_id is required' });
    return;
  }
  const prod = db.prepare('SELECT * FROM inventory WHERE id = ? AND deleted_at IS NULL').get(inventory_id) as
    | Record<string, unknown>
    | undefined;
  if (!prod) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }
  const now = new Date().toISOString();
  const id = `SC-${req.params.id}-${inventory_id}`;
  db.prepare(
    `INSERT INTO supplier_catalog (id, supplier_id, inventory_id, brand, product_name, variant, pack_size, unit, moq, purchase_rate, in_stock, is_demo, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
     ON CONFLICT(id) DO UPDATE SET moq = excluded.moq, purchase_rate = excluded.purchase_rate, in_stock = excluded.in_stock, updated_at = excluded.updated_at`
  ).run(
    id,
    req.params.id,
    inventory_id,
    String(prod.brand),
    String(prod.name),
    String(prod.variant || ''),
    String(prod.pack_size || ''),
    String(prod.unit),
    Number(moq || 1),
    purchase_rate !== null ? Number(purchase_rate) : null,
    in_stock ? 1 : 0,
    now
  );
  res.status(201).json({ entry: db.prepare('SELECT * FROM supplier_catalog WHERE id = ?').get(id) });
});

// 8. Exact-Brand Purchase Requests
app.get('/api/purchases', (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  let rows: unknown[];
  if (status === 'pending') {
    rows = db
      .prepare(
        `SELECT * FROM purchase_requests WHERE status IN ('Draft', 'Awaiting Confirmation', 'Sent', 'Accepted', 'Dispatched', 'Delivered') ORDER BY created_at DESC`
      )
      .all();
  } else if (status === 'completed') {
    rows = db
      .prepare(`SELECT * FROM purchase_requests WHERE status IN ('Confirmed', 'Received') ORDER BY confirmed_at DESC, updated_at DESC`)
      .all();
  } else if (status !== 'all') {
    rows = db.prepare('SELECT * FROM purchase_requests WHERE status = ? ORDER BY created_at DESC').all(status);
  } else {
    rows = db.prepare('SELECT * FROM purchase_requests ORDER BY created_at DESC').all();
  }
  res.json({ requests: rows });
});

app.post('/api/purchases', (req, res) => {
  const { brand, item_name, variant, pack_size, quantity, unit, supplier, receiver_name, requested_delivery_date } = req.body as Record<string, unknown>;
  const result = executeTool(
    'create_purchase_draft',
    { brand, item_name, variant, pack_size, quantity, unit, supplier_name: supplier, receiver_name, requested_delivery_date },
    { sessionId: 'MANUAL-UI', isDemoMode: !getGeminiApiKey() }
  );
  if (!result.created) {
    res.status(400).json({
      error: String(result.unavailable_message || result.error || 'Could not draft purchase request.'),
      alternatives: result.alternatives || [],
    });
    return;
  }
  res.status(201).json(result);
});

app.put('/api/purchases/:id', (req, res) => {
  const { quantity, unit, supplier_name, receiver_name, requested_delivery_date } = req.body as {
    quantity?: number;
    unit?: string;
    supplier_name?: string;
    receiver_name?: string;
    requested_delivery_date?: string;
  };
  const result = executeTool(
    'update_purchase_draft',
    { request_id: req.params.id, quantity, unit, supplier_name, receiver_name, requested_delivery_date },
    { sessionId: 'MANUAL-UI', isDemoMode: !getGeminiApiKey() }
  );
  if (!result.updated) {
    res.status(400).json({ error: String(result.error || 'Could not update purchase request.') });
    return;
  }
  res.json(result);
});

app.post('/api/purchases/:id/confirm', (req, res) => {
  const { ownerConfirmed } = (req.body || {}) as { ownerConfirmed?: boolean };
  const result = executeTool(
    'confirm_purchase_order',
    { request_id: req.params.id, owner_confirmed: ownerConfirmed === true },
    { sessionId: 'MANUAL-UI', isDemoMode: !getGeminiApiKey(), autonomyConfirmed: ownerConfirmed === true }
  );
  if (!result.confirmed) {
    res.status(400).json({ error: String(result.error || result.message || 'Confirmation validation failed.') });
    return;
  }
  res.json(result);
});

app.post('/api/purchases/:id/cancel', (req, res) => {
  const result = executeTool(
    'cancel_purchase_draft',
    { request_id: req.params.id },
    { sessionId: 'MANUAL-UI', isDemoMode: !getGeminiApiKey() }
  );
  if (!result.cancelled) {
    res.status(400).json({ error: String(result.error || 'Cancellation failed') });
    return;
  }
  res.json(result);
});

app.post('/api/purchases/:id/mark-sent', (req, res) => {
  const existing = db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Purchase request not found.' });
    return;
  }
  if (existing.status !== 'Confirmed') {
    res.status(400).json({ error: 'Safety check: only Confirmed purchase requests can be dispatched.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE purchase_requests SET status = 'Sent', supplier_notification_status = 'simulated_sent', updated_at = ? WHERE id = ?`
  ).run(now, req.params.id);

  logActivity({
    eventType: 'supplier_notified',
    title: `Order Dispatched (Simulated): ${existing.id}`,
    details: `Marked ${existing.quantity} ${existing.unit} ${existing.brand} ${existing.item_name} as Sent to ${existing.supplier_name} (Demo simulated channel).`,
    itemName: String(existing.item_name),
    requestId: String(existing.id),
    isDemo: Number(existing.is_demo),
  });

  res.json({ sent: true, request: db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(req.params.id) });
});

// 8B. Receivers & Delivery Addresses CRUD + History
app.get('/api/receivers', (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const rows = db
    .prepare('SELECT * FROM receivers WHERE deleted_at IS NULL ORDER BY is_default DESC, created_at ASC')
    .all() as Array<Record<string, unknown>>;
  const filtered = search
    ? rows.filter((r) => `${r.receiver_name} ${r.shop_name} ${r.city} ${r.state} ${r.pin_code} ${r.phone} ${r.address_line}`.toLowerCase().includes(search))
    : rows;
  res.json({ receivers: filtered });
});

app.post('/api/receivers', (req, res) => {
  const b = (req.body || {}) as Record<string, unknown>;
  const receiverName = String(b.receiver_name || '').trim();
  const shopName = String(b.shop_name || '').trim();
  const addressLine = String(b.address_line || '').trim();
  const city = String(b.city || '').trim();

  if (!receiverName || !shopName || !addressLine || !city) {
    res.status(400).json({ error: 'Receiver name, shop name, address line, and city are required.' });
    return;
  }
  const phoneCheck = validateIndianPhone(String(b.phone || ''));
  if (!phoneCheck.valid) {
    res.status(400).json({ error: phoneCheck.error });
    return;
  }
  const pinCheck = validateIndianPinCode(String(b.pin_code || ''));
  if (!pinCheck.valid) {
    res.status(400).json({ error: pinCheck.error });
    return;
  }
  let altPhone = '';
  if (typeof b.alternate_phone === 'string' && b.alternate_phone.trim()) {
    const altCheck = validateIndianPhone(b.alternate_phone);
    if (!altCheck.valid) {
      res.status(400).json({ error: `Alternate phone: ${altCheck.error}` });
      return;
    }
    altPhone = altCheck.normalized;
  }

  const now = new Date().toISOString();
  const id = `REC-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const isDefault = b.is_default === true || b.is_default === 1 ? 1 : 0;

  if (isDefault === 1) {
    db.prepare('UPDATE receivers SET is_default = 0, updated_at = ? WHERE deleted_at IS NULL').run(now);
  }

  db.prepare(
    `INSERT INTO receivers (
      id, receiver_name, shop_name, phone, alternate_phone, email, address_line, landmark,
      city, district, state, pin_code, delivery_instructions, preferred_delivery_time,
      contact_preference, is_default, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(
    id,
    receiverName,
    shopName,
    phoneCheck.normalized,
    altPhone,
    String(b.email || '').trim(),
    addressLine,
    String(b.landmark || '').trim(),
    city,
    String(b.district || '').trim(),
    String(b.state || 'Telangana').trim(),
    pinCheck.normalized,
    String(b.delivery_instructions || '').trim(),
    String(b.preferred_delivery_time || '9:00 AM - 1:00 PM').trim(),
    String(b.contact_preference || 'Phone / WhatsApp').trim(),
    isDefault,
    now,
    now
  );

  logActivity({
    eventType: 'receiver_updated',
    title: `Receiver Saved: ${receiverName}`,
    details: `${shopName}, ${city} (${pinCheck.normalized}).`,
    isDemo: 0,
  });

  res.status(201).json({ receiver: db.prepare('SELECT * FROM receivers WHERE id = ?').get(id) });
});

app.put('/api/receivers/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM receivers WHERE id = ? AND deleted_at IS NULL').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Receiver not found.' });
    return;
  }
  const b = (req.body || {}) as Record<string, unknown>;
  const phoneCheck = validateIndianPhone(b.phone !== undefined ? String(b.phone) : String(existing.phone));
  if (!phoneCheck.valid) {
    res.status(400).json({ error: phoneCheck.error });
    return;
  }
  const pinCheck = validateIndianPinCode(b.pin_code !== undefined ? String(b.pin_code) : String(existing.pin_code));
  if (!pinCheck.valid) {
    res.status(400).json({ error: pinCheck.error });
    return;
  }

  let altPhone = String(existing.alternate_phone || '');
  if (b.alternate_phone !== undefined) {
    const rawAlt = String(b.alternate_phone).trim();
    if (!rawAlt) altPhone = '';
    else {
      const altCheck = validateIndianPhone(rawAlt);
      if (!altCheck.valid) {
        res.status(400).json({ error: `Alternate phone: ${altCheck.error}` });
        return;
      }
      altPhone = altCheck.normalized;
    }
  }

  const now = new Date().toISOString();
  const isDefault = b.is_default !== undefined ? (b.is_default ? 1 : 0) : Number(existing.is_default);
  if (isDefault === 1) {
    db.prepare('UPDATE receivers SET is_default = 0, updated_at = ? WHERE deleted_at IS NULL').run(now);
  }

  db.prepare(
    `UPDATE receivers
     SET receiver_name = ?, shop_name = ?, phone = ?, alternate_phone = ?, email = ?,
         address_line = ?, landmark = ?, city = ?, district = ?, state = ?, pin_code = ?,
         delivery_instructions = ?, preferred_delivery_time = ?, contact_preference = ?,
         is_default = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    b.receiver_name !== undefined ? String(b.receiver_name).trim() : String(existing.receiver_name),
    b.shop_name !== undefined ? String(b.shop_name).trim() : String(existing.shop_name),
    phoneCheck.normalized,
    altPhone,
    b.email !== undefined ? String(b.email).trim() : String(existing.email || ''),
    b.address_line !== undefined ? String(b.address_line).trim() : String(existing.address_line),
    b.landmark !== undefined ? String(b.landmark).trim() : String(existing.landmark || ''),
    b.city !== undefined ? String(b.city).trim() : String(existing.city),
    b.district !== undefined ? String(b.district).trim() : String(existing.district || ''),
    b.state !== undefined ? String(b.state).trim() : String(existing.state),
    pinCheck.normalized,
    b.delivery_instructions !== undefined ? String(b.delivery_instructions).trim() : String(existing.delivery_instructions || ''),
    b.preferred_delivery_time !== undefined ? String(b.preferred_delivery_time).trim() : String(existing.preferred_delivery_time || ''),
    b.contact_preference !== undefined ? String(b.contact_preference).trim() : String(existing.contact_preference || ''),
    isDefault,
    now,
    req.params.id
  );

  res.json({ receiver: db.prepare('SELECT * FROM receivers WHERE id = ?').get(req.params.id) });
});

app.post('/api/receivers/:id/default', (req, res) => {
  const existing = db.prepare('SELECT * FROM receivers WHERE id = ? AND deleted_at IS NULL').get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Receiver not found.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE receivers SET is_default = 0, updated_at = ? WHERE deleted_at IS NULL').run(now);
  db.prepare('UPDATE receivers SET is_default = 1, updated_at = ? WHERE id = ?').run(now, req.params.id);
  res.json({ receiver: db.prepare('SELECT * FROM receivers WHERE id = ?').get(req.params.id) });
});

app.delete('/api/receivers/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM receivers WHERE id = ? AND deleted_at IS NULL').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Receiver not found.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE receivers SET deleted_at = ?, is_default = 0, updated_at = ? WHERE id = ?').run(now, now, req.params.id);
  if (Number(existing.is_default) === 1) {
    const fallback = db.prepare('SELECT id FROM receivers WHERE deleted_at IS NULL ORDER BY created_at ASC LIMIT 1').get() as
      | { id: string }
      | undefined;
    if (fallback) db.prepare('UPDATE receivers SET is_default = 1, updated_at = ? WHERE id = ?').run(now, fallback.id);
  }
  res.json({ deleted: true });
});

app.get('/api/receivers/:id/history', (req, res) => {
  const orders = db
    .prepare('SELECT * FROM purchase_requests WHERE receiver_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(req.params.id);
  const receipts = db
    .prepare('SELECT * FROM goods_received WHERE receiver_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(req.params.id);
  res.json({ orders, receipts });
});

// 8C. Goods Received Management (GRN)
app.get('/api/goods-received', (_req, res) => {
  const records = db.prepare('SELECT * FROM goods_received ORDER BY created_at DESC LIMIT 60').all();
  const pendingPurchaseOrders = db
    .prepare(
      `SELECT * FROM purchase_requests
       WHERE status IN ('Confirmed', 'Sent', 'Accepted', 'Dispatched', 'Delivered', 'Partially Received')
       ORDER BY created_at DESC`
    )
    .all();
  res.json({ records, pendingPurchaseOrders });
});

app.post('/api/goods-received', (req, res) => {
  const b = (req.body || {}) as Record<string, unknown>;
  const result = executeTool(
    'record_goods_received',
    {
      purchase_request_id: b.purchase_request_id,
      brand: b.brand,
      item_name: b.item_name,
      variant: b.variant,
      pack_size: b.pack_size,
      received_qty: b.received_qty,
      damaged_qty: b.damaged_qty,
      missing_qty: b.missing_qty,
      delivery_otp: b.delivery_otp,
      invoice_ref: b.invoice_ref,
      delivery_notes: b.delivery_notes,
    },
    { sessionId: 'MANUAL-UI', isDemoMode: !getGeminiApiKey() }
  );
  if (!result.executed) {
    res.status(400).json({ error: String(result.error || 'Could not record goods received.'), otp_required: Boolean(result.otp_required) });
    return;
  }
  res.status(201).json(result);
});

// 8D. TIER 1 & TIER 2 SHOPKEEPER ENDPOINTS: Sales, Quick Sale Drafts/Confirm, Smart Reorder / Supplier Comparison, Analytics, Khata, Invoices, Weekly Summary, CSV
const recentSaleIdempotencyKeys = new Set<string>();

app.get('/api/sales', (_req, res) => {
  const sales = db.prepare('SELECT * FROM sales_log ORDER BY created_at DESC LIMIT 120').all() as Array<Record<string, unknown>>;
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const todayAgg = db
    .prepare(`SELECT COUNT(*) as tx, COALESCE(SUM(total_amount), 0) as rev, COALESCE(SUM(quantity), 0) as units FROM sales_log WHERE substr(created_at, 1, 10) = ?`)
    .get(today) as { tx: number; rev: number; units: number };
  const weekAgg = db
    .prepare(`SELECT COUNT(*) as tx, COALESCE(SUM(total_amount), 0) as rev FROM sales_log WHERE created_at >= ?`)
    .get(weekAgo) as { tx: number; rev: number };
  const productWise = db
    .prepare(
      `SELECT brand, item_name, unit, SUM(quantity) as total_qty, SUM(total_amount) as total_revenue, COUNT(*) as tx_count
       FROM sales_log
       GROUP BY inventory_id, LOWER(item_name)
       ORDER BY total_revenue DESC
       LIMIT 25`
    )
    .all();
  const pendingDrafts = (
    db.prepare(`SELECT * FROM sale_drafts WHERE status = 'Pending' ORDER BY created_at DESC LIMIT 5`).all() as Array<Record<string, unknown>>
  ).map((d) => ({
    ...d,
    items: (() => {
      try {
        return JSON.parse(String(d.items_json || '[]'));
      } catch {
        return [];
      }
    })(),
  }));

  res.json({
    sales,
    summary: {
      todayRevenue: +Number(todayAgg?.rev || 0).toFixed(2),
      todayTransactions: Number(todayAgg?.tx || 0),
      todayUnits: +Number(todayAgg?.units || 0).toFixed(2),
      weekRevenue: +Number(weekAgg?.rev || 0).toFixed(2),
      weekTransactions: Number(weekAgg?.tx || 0),
      productWise,
      pendingDrafts,
    },
  });
});

app.post('/api/sales/draft', (req, res) => {
  const { items, brand, item_name, quantity, unit, customer_name, override_stock } = (req.body || {}) as Record<string, unknown>;
  const result = executeTool(
    'prepare_sale',
    { items, brand, item_name, quantity, unit, customer_name, override_stock: Boolean(override_stock) },
    { sessionId: 'MANUAL-UI', isDemoMode: !getGeminiApiKey() }
  );
  if (!result.prepared) {
    res.status(400).json({
      error: String(result.error || 'Could not prepare Quick Sale.'),
      stock_exceeded: Boolean(result.stock_exceeded),
      insufficient_items: result.insufficient_items || [],
    });
    return;
  }
  res.status(201).json(result);
});

app.post('/api/sales/confirm', (req, res) => {
  const { sale_draft_id, override_stock } = (req.body || {}) as { sale_draft_id?: string; override_stock?: boolean };
  const result = executeTool(
    'confirm_sale',
    { sale_draft_id, owner_confirmed: true, override_stock: Boolean(override_stock) },
    { sessionId: 'MANUAL-UI', isDemoMode: !getGeminiApiKey() }
  );
  if (!result.executed) {
    res.status(400).json({
      error: String(result.error || 'Could not confirm sale.'),
      already_confirmed: Boolean(result.already_confirmed),
    });
    return;
  }
  res.json(result);
});

app.post('/api/sales/drafts/:id/cancel', (req, res) => {
  const existing = db.prepare('SELECT * FROM sale_drafts WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Sale draft not found.' });
    return;
  }
  db.prepare(`UPDATE sale_drafts SET status = 'Cancelled' WHERE id = ?`).run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/sales', (req, res) => {
  const { brand, item_name, variant, pack_size, quantity, unit, customer_name, override_stock, idempotency_key } = (req.body || {}) as Record<string, unknown>;
  if (typeof idempotency_key === 'string' && idempotency_key.trim()) {
    if (recentSaleIdempotencyKeys.has(idempotency_key)) {
      res.status(409).json({ error: 'Duplicate sale submission prevented.' });
      return;
    }
    recentSaleIdempotencyKeys.add(idempotency_key);
    if (recentSaleIdempotencyKeys.size > 200) {
      const first = recentSaleIdempotencyKeys.values().next().value;
      if (first) recentSaleIdempotencyKeys.delete(first);
    }
  }
  const result = executeTool(
    'record_sale',
    { brand, item_name, variant, pack_size, quantity, unit, customer_name, override_stock: Boolean(override_stock) },
    { sessionId: 'MANUAL-UI', isDemoMode: !getGeminiApiKey() }
  );
  if (!result.executed) {
    if (typeof idempotency_key === 'string' && idempotency_key.trim()) recentSaleIdempotencyKeys.delete(idempotency_key);
    res.status(400).json({
      error: String(result.error || 'Could not record sale.'),
      stock_exceeded: Boolean(result.stock_exceeded),
    });
    return;
  }
  res.status(201).json(result);
});

app.post('/api/sales/return', (req, res) => {
  const b = (req.body || {}) as {
    inventory_id?: string;
    quantity?: number;
    reason?: 'return' | 'damage' | 'expired';
    notes?: string;
    idempotency_key?: string;
  };
  const qty = Number(b.quantity || 0);
  if (!b.inventory_id || !Number.isFinite(qty) || qty <= 0) {
    res.status(400).json({ error: 'Valid product and positive quantity are required.' });
    return;
  }
  if (b.idempotency_key) {
    if (recentSaleIdempotencyKeys.has(b.idempotency_key)) {
      res.status(409).json({ error: 'Duplicate return/adjustment submission prevented.' });
      return;
    }
    recentSaleIdempotencyKeys.add(b.idempotency_key);
  }
  const item = db.prepare(`SELECT * FROM inventory WHERE id = ? AND deleted_at IS NULL`).get(b.inventory_id) as Record<string, unknown> | undefined;
  if (!item) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }
  const prevQty = Number(item.quantity || 0);
  const actionType = b.reason === 'damage' ? 'damage' : b.reason === 'expired' ? 'expired' : 'return';
  // Customer return restores sellable stock; damage/expired reduces sellable stock safely >= 0
  const nextQty = actionType === 'return' ? +(prevQty + qty).toFixed(2) : Math.max(0, +(prevQty - qty).toFixed(2));
  const now = new Date().toISOString();

  db.prepare(`UPDATE inventory SET quantity = ?, updated_at = ? WHERE id = ?`).run(nextQty, now, b.inventory_id);
  recordStockMovement({
    inventory_id: String(item.id),
    brand: String(item.brand || ''),
    item_name: String(item.name),
    previous_qty: prevQty,
    updated_qty: nextQty,
    action_type: actionType,
    actor_role: req.authUser?.role || 'shopkeeper',
    actor_name: req.authUser?.display_name || 'Shopkeeper',
    notes: String(b.notes || actionType),
  });
  logActivity({
    eventType: 'stock_updated',
    title: `${actionType === 'return' ? 'Customer Return' : actionType === 'damage' ? 'Damaged Stock' : 'Expired Stock'}: ${item.brand} ${item.name}`,
    details: `${qty} ${item.unit} adjusted (${prevQty} -> ${nextQty} ${item.unit}).`,
    itemName: String(item.name),
  });
  emitRealtimeEvent('inventory_updated', { inventory_id: item.id, quantity: nextQty });
  res.status(201).json({ ok: true, action_type: actionType, stock_before: prevQty, stock_after: nextQty });
});

app.get('/api/compare-suppliers/:inventoryId', (req, res) => {
  const item = db.prepare('SELECT * FROM inventory WHERE id = ? AND deleted_at IS NULL').get(req.params.inventoryId) as
    | Record<string, unknown>
    | undefined;
  if (!item) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  const result = executeTool(
    'compare_suppliers',
    { brand: item.brand, item_name: item.name },
    { sessionId: 'MANUAL-UI', isDemoMode: !getGeminiApiKey() }
  );
  res.json(result);
});

app.get('/api/analytics', (_req, res) => {
  const topSelling = db
    .prepare(
      `SELECT item_name, brand, unit, SUM(quantity) as total_qty, SUM(total_amount) as total_revenue
       FROM sales_log
       GROUP BY LOWER(item_name)
       ORDER BY total_qty DESC
       LIMIT 6`
    )
    .all() as Array<Record<string, unknown>>;

  const spendBySupplier = db
    .prepare(
      `SELECT supplier_name, COUNT(*) as order_count, COALESCE(SUM(total_amount), 0) as total_spend
       FROM purchase_requests
       WHERE status != 'Cancelled'
       GROUP BY supplier_name
       ORDER BY total_spend DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const invRows = db
    .prepare(`SELECT id, brand, name, quantity, min_stock, unit, expiry_date FROM inventory WHERE deleted_at IS NULL`)
    .all() as Array<Record<string, unknown>>;

  const stockOutRisk = invRows
    .filter((i) => Number(i.quantity) <= Number(i.min_stock) * 1.25)
    .sort((a, b) => Number(a.quantity) / Math.max(1, Number(a.min_stock)) - Number(b.quantity) / Math.max(1, Number(b.min_stock)))
    .slice(0, 8);

  const salesByDay: Array<{ day: string; revenue: number; qty: number }> = [];
  for (let d = 6; d >= 0; d--) {
    const dt = new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    const agg = db
      .prepare(`SELECT COALESCE(SUM(total_amount), 0) as rev, COALESCE(SUM(quantity), 0) as q FROM sales_log WHERE substr(created_at, 1, 10) = ?`)
      .get(dt) as { rev: number; q: number };
    salesByDay.push({ day: dt.slice(5), revenue: Number(agg.rev || 0), qty: Number(agg.q || 0) });
  }

  const ordersByWeek = db
    .prepare(`SELECT status, COUNT(*) as count FROM purchase_requests GROUP BY status`)
    .all() as Array<{ status: string; count: number }>;

  res.json({
    topSelling,
    spendBySupplier,
    stockOutRisk,
    salesByDay,
    ordersByWeek,
  });
});

app.get('/api/predictions', (req, res) => {
  const days = Math.max(1, Math.min(60, Number(req.query.days || 10)));
  const predictions = computeStockPredictions(days);
  const criticalCount = predictions.filter((p) => p.urgency === 'Critical').length;
  const soonCount = predictions.filter((p) => p.urgency === 'Soon').length;
  res.json({
    formula: 'Days of Stock Remaining = Current Stock / Average Daily Sales (last 30 days)',
    daysWindow: days,
    criticalCount,
    soonCount,
    atRiskCount: criticalCount + soonCount,
    predictions,
  });
});

app.get('/api/forecasting', (req, res) => {
  const period = Number(req.query.period || 7);
  res.json(computeDemandForecast(period));
});

app.post('/api/forecasting/prepare-reorder', (req, res) => {
  const { inventory_id, period_days = 7, supplier_name } = (req.body || {}) as {
    inventory_id?: string;
    period_days?: number;
    supplier_name?: string;
  };
  if (!inventory_id) {
    res.status(400).json({ error: 'inventory_id is required.' });
    return;
  }
  const forecast = computeDemandForecast(Number(period_days));
  const row = forecast.products.find((p) => p.inventory_id === inventory_id);
  if (!row) {
    res.status(404).json({ error: 'Product not found in forecast.' });
    return;
  }
  const qty = Math.max(1, row.suggested_reorder_qty || row.safety_stock || 10);
  const result = executeTool(
    'create_purchase_draft',
    {
      brand: row.brand,
      item_name: row.name,
      variant: row.variant,
      pack_size: row.pack_size,
      quantity: qty,
      unit: row.unit,
      supplier_name: supplier_name || (row.supplier_name !== 'Unassigned' ? row.supplier_name : undefined),
    },
    { sessionId: 'FORECAST-REORDER', isDemoMode: !getGeminiApiKey() }
  );
  if (!result.created) {
    res.status(400).json({ error: String(result.unavailable_message || result.error || 'Could not draft reorder.') });
    return;
  }
  res.status(201).json({ ...result, forecastRow: row });
});

app.get('/api/preferred-brands', (_req, res) => {
  res.json({ preferences: getPreferredBrands() });
});

app.post('/api/preferred-brands', (req, res) => {
  const { category_or_item, preferred_brand, inventory_id } = (req.body || {}) as {
    category_or_item?: string;
    preferred_brand?: string;
    inventory_id?: string;
  };
  if (!category_or_item?.trim() || !preferred_brand?.trim()) {
    res.status(400).json({ error: 'category_or_item and preferred_brand are required.' });
    return;
  }
  upsertPreferredBrand(category_or_item, preferred_brand, inventory_id || null);
  res.json({ ok: true, preferences: getPreferredBrands() });
});

app.get('/api/reorder-list', (_req, res) => {
  res.json({ items: getSmartReorderList() });
});

app.post('/api/reorder-list/confirm', (req, res) => {
  const { items } = (req.body || {}) as {
    items?: Array<{ inventory_id: string; quantity: number; supplier_name?: string }>;
  };
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'Select at least one reorder item.' });
    return;
  }
  const createdOrders: Array<Record<string, unknown>> = [];
  const skippedDuplicates: string[] = [];

  for (const row of items) {
    const inv = db
      .prepare(`SELECT i.*, s.name as supplier_name FROM inventory i LEFT JOIN suppliers s ON i.supplier_id = s.id WHERE i.id = ? AND i.deleted_at IS NULL`)
      .get(row.inventory_id) as Record<string, unknown> | undefined;
    if (!inv) continue;

    // Duplicate purchase order guard for same inventory item already awaiting confirmation/in transit
    const activePo = db
      .prepare(
        `SELECT id, status FROM purchase_requests WHERE inventory_id = ? AND status IN ('Draft', 'Awaiting Confirmation', 'Sent', 'Accepted', 'Dispatched') LIMIT 1`
      )
      .get(row.inventory_id) as { id: string; status: string } | undefined;
    if (activePo) {
      skippedDuplicates.push(`${inv.brand} ${inv.name} (${activePo.id} ${activePo.status})`);
      continue;
    }

    const resDraft = executeTool(
      'create_purchase_draft',
      {
        brand: String(inv.brand),
        item_name: String(inv.name),
        variant: String(inv.variant || ''),
        pack_size: String(inv.pack_size || ''),
        quantity: Math.max(1, Number(row.quantity) || 10),
        unit: String(inv.unit || 'packets'),
        supplier_name: row.supplier_name || (inv.supplier_name ? String(inv.supplier_name) : undefined),
      },
      { sessionId: 'AUTO-REORDER-LIST', isDemoMode: !getGeminiApiKey() }
    );
    if (resDraft.created && resDraft.request) {
      createdOrders.push(resDraft.request as Record<string, unknown>);
    }
  }
  res.status(201).json({ created: createdOrders.length, orders: createdOrders, skippedDuplicates });
});

app.get('/api/pricing-insights', (_req, res) => {
  res.json({ note: 'Estimated gross profit pre-discounts/tax. Suggested price is strictly capped <= printed MRP.', items: getPricingInsights() });
});

app.get('/api/recommendations/best-products', (_req, res) => {
  res.json(getBestProductsToStock());
});

app.get('/api/suppliers/discover', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const inventoryId = typeof req.query.inventoryId === 'string' ? req.query.inventoryId.trim() : '';

  const suppliers = db.prepare('SELECT * FROM suppliers WHERE deleted_at IS NULL ORDER BY name ASC').all() as Array<Record<string, unknown>>;
  const offers = db
    .prepare(
      `SELECT sc.*, s.name as supplier_name, s.phone as supplier_phone, s.location, s.delivery_info, s.channel, s.rating, s.rating_count, s.distance_km,
              i.category, i.quantity as shop_stock, i.min_stock, i.supplier_id as preferred_supplier_id
       FROM supplier_catalog sc
       JOIN suppliers s ON sc.supplier_id = s.id
       JOIN inventory i ON sc.inventory_id = i.id
       WHERE s.deleted_at IS NULL AND i.deleted_at IS NULL
       ORDER BY sc.purchase_rate ASC`
    )
    .all() as Array<Record<string, unknown>>;

  let filteredOffers = offers;
  if (inventoryId) {
    filteredOffers = filteredOffers.filter((o) => String(o.inventory_id) === inventoryId);
  } else if (q) {
    filteredOffers = filteredOffers.filter(
      (o) =>
        String(o.product_name).toLowerCase().includes(q) ||
        String(o.brand).toLowerCase().includes(q) ||
        String(o.supplier_name).toLowerCase().includes(q) ||
        String(o.category).toLowerCase().includes(q)
    );
  }

  res.json({
    suppliers,
    offers: filteredOffers.slice(0, 60),
  });
});

app.post('/api/inventory/:id/preferred-supplier', (req, res) => {
  const existing = db.prepare('SELECT * FROM inventory WHERE id = ? AND deleted_at IS NULL').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }
  const { supplier_id } = (req.body || {}) as { supplier_id?: string };
  const sup = supplier_id ? (db.prepare('SELECT * FROM suppliers WHERE id = ? AND deleted_at IS NULL').get(supplier_id) as Record<string, unknown> | undefined) : undefined;
  if (!sup) {
    res.status(400).json({ error: 'Valid supplier_id is required.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare('UPDATE inventory SET supplier_id = ?, updated_at = ? WHERE id = ?').run(String(sup.id), now, req.params.id);
  logActivity({
    eventType: 'supplier_linked',
    title: `Preferred Supplier Updated: ${existing.name}`,
    details: `Preferred supplier set to ${sup.name}.`,
    itemName: String(existing.name),
  });
  emitRealtimeEvent('inventory_updated', { id: req.params.id });
  res.json({ ok: true, supplier: sup });
});

app.get('/api/weekly-summary', (_req, res) => {
  res.json(executeTool('get_weekly_summary', {}, { sessionId: 'MANUAL-UI' }));
});

app.get('/api/khata', (_req, res) => {
  res.json(executeTool('record_khata', { action: 'list' }, { sessionId: 'MANUAL-UI' }));
});

app.post('/api/khata', (req, res) => {
  const { customer_name, amount, phone, note } = (req.body || {}) as Record<string, unknown>;
  const out = executeTool(
    'record_khata',
    { action: 'add', customer_name, amount, phone, note },
    { sessionId: 'MANUAL-UI', isDemoMode: !getGeminiApiKey() }
  );
  if (!out.executed) {
    res.status(400).json({ error: String(out.error || 'Could not add khata entry.') });
    return;
  }
  res.status(201).json(out);
});

app.post('/api/khata/:id/settle', (req, res) => {
  const row = db.prepare('SELECT * FROM khata_ledger WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Khata entry not found.' });
    return;
  }
  const now = new Date().toISOString();
  db.prepare(`UPDATE khata_ledger SET status = 'Settled', settled_at = ? WHERE id = ?`).run(now, req.params.id);
  emitRealtimeEvent('khata_updated', { id: req.params.id });
  res.json({ ok: true, entry: db.prepare('SELECT * FROM khata_ledger WHERE id = ?').get(req.params.id) });
});

app.get('/api/invoices', (_req, res) => {
  const rows = db.prepare('SELECT * FROM invoices ORDER BY created_at DESC LIMIT 30').all() as Array<Record<string, unknown>>;
  const invoices = rows.map((r) => ({
    ...r,
    items: JSON.parse(String(r.items_json || '[]')),
  }));
  res.json({ invoices });
});

app.post('/api/invoices', (req, res) => {
  const { customer_name, customer_phone, item_name, quantity } = (req.body || {}) as Record<string, unknown>;
  const out = executeTool(
    'generate_invoice',
    { customer_name, customer_phone, item_name, quantity },
    { sessionId: 'MANUAL-UI', isDemoMode: !getGeminiApiKey() }
  );
  if (!out.executed) {
    res.status(400).json({ error: 'Could not generate invoice.' });
    return;
  }
  res.status(201).json(out);
});

app.get('/api/export/csv/:type', (req, res) => {
  const type = req.params.type;
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  let headers: string[] = [];
  let rows: unknown[][] = [];

  if (type === 'inventory') {
    headers = ['ID', 'SKU', 'Brand', 'Name', 'Variant', 'PackSize', 'Category', 'Quantity', 'MinStock', 'Unit', 'PurchasePrice', 'SellingPrice', 'Batch', 'Expiry'];
    const data = db.prepare('SELECT * FROM inventory WHERE deleted_at IS NULL ORDER BY category, name').all() as Array<Record<string, unknown>>;
    rows = data.map((i) => [i.id, i.sku, i.brand, i.name, i.variant, i.pack_size, i.category, i.quantity, i.min_stock, i.unit, i.purchase_price, i.selling_price, i.batch_number, i.expiry_date]);
  } else if (type === 'orders') {
    headers = ['OrderID', 'Brand', 'Item', 'PackSize', 'Quantity', 'Unit', 'Supplier', 'Status', 'TotalAmount', 'DeliveryOTP', 'CreatedAt'];
    const data = db.prepare('SELECT * FROM purchase_requests ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
    rows = data.map((p) => [p.id, p.brand, p.item_name, p.pack_size, p.quantity, p.unit, p.supplier_name, p.status, p.total_amount, p.delivery_otp ? '****' : '', p.created_at]);
  } else if (type === 'activity') {
    headers = ['ID', 'Type', 'Title', 'Details', 'Item', 'OrderID', 'CreatedAt'];
    const data = db.prepare('SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 200').all() as Array<Record<string, unknown>>;
    rows = data.map((a) => [a.id, a.event_type, a.title, a.details, a.item_name, a.request_id, a.created_at]);
  } else {
    res.status(400).json({ error: 'Unsupported CSV export type.' });
    return;
  }

  const csv = [headers.join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="vyapaarvoice-${type}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(csv);
});

app.patch('/api/goods-received/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM goods_received WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Goods received record not found.' });
    return;
  }
  const b = (req.body || {}) as { invoice_ref?: string; delivery_notes?: string };
  db.prepare('UPDATE goods_received SET invoice_ref = ?, delivery_notes = ? WHERE id = ?').run(
    b.invoice_ref !== undefined ? b.invoice_ref.trim() : String(existing.invoice_ref || ''),
    b.delivery_notes !== undefined ? b.delivery_notes.trim() : String(existing.delivery_notes || ''),
    req.params.id
  );
  res.json({ record: db.prepare('SELECT * FROM goods_received WHERE id = ?').get(req.params.id) });
});

// 9. Activity Log & Action History + Undo
app.get('/api/activity', (req, res) => {
  const eventType = typeof req.query.eventType === 'string' ? req.query.eventType : 'all';
  const activities =
    eventType !== 'all'
      ? db.prepare('SELECT * FROM activity_log WHERE event_type = ? ORDER BY created_at DESC LIMIT 100').all(eventType)
      : db.prepare('SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 100').all();
  const actionHistory = db.prepare('SELECT * FROM action_history ORDER BY created_at DESC LIMIT 40').all();
  res.json({ activities, actionHistory });
});

app.post('/api/actions/undo', (req, res) => {
  const { actionId } = (req.body || {}) as { actionId?: string };
  const result = executeTool('undo_last_action', { action_id: actionId }, { sessionId: 'MANUAL-UI' });
  if (!result.undone) {
    res.status(400).json({ error: String(result.error || 'Could not undo action.') });
    return;
  }
  res.json(result);
});

// 10. Autonomous Agent Command Endpoint (Fast non-blocking text + tool response)
app.post('/api/agent/command', async (req, res) => {
  const { text, sessionId, confirmed } = req.body as {
    text?: string;
    sessionId?: string;
    confirmed?: boolean;
  };
  if (!text?.trim()) {
    res.status(400).json({ error: 'Instruction text is required.' });
    return;
  }
  try {
    const out = await runAutonomousAgentTurn({
      text: text.trim(),
      sessionId,
      confirmed: Boolean(confirmed),
    });
    res.json(out);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Agent command failed' });
  }
});

// 11. Real Gemini Voice Preview / Async Spoken TTS
app.post('/api/voice/preview', requireAuth, async (req, res) => {
  const { voiceName, text, languageCode } = (req.body || {}) as {
    voiceName?: string;
    text?: string;
    languageCode?: string;
  };
  const chosen = voiceName || getSetting('voice_name') || 'Aoede';
  try {
    const audio = await generateVoicePreviewAudio(chosen, text, languageCode);
    if (!audio) {
      res.status(503).json({
        available: false,
        message: 'Live voice preview is temporarily unavailable.',
      });
      return;
    }
    res.json({ available: true, ...audio });
  } catch (err) {
    res.status(502).json({
      available: false,
      message: err instanceof Error ? err.message : 'Voice preview failed',
    });
  }
});

// 12. External User Settings (Strictly NO API keys, NO models, NO developer internals!)
app.get('/api/settings', requireAuth, (_req, res) => {
  const configured = Boolean(getGeminiApiKey());
  const suppliers = db.prepare('SELECT * FROM suppliers WHERE deleted_at IS NULL ORDER BY id ASC').all();

  res.json({
    settings: buildSafeSettings(),
    suppliers,
    languages: INDIAN_LANGUAGES,
    voices: GEMINI_PREBUILT_VOICES,
    assistantService: {
      status: configured ? 'available' : 'temporarily_unavailable',
      label: configured ? 'Available' : 'Temporarily unavailable',
    },
  });
});

app.put('/api/settings', requireAuth, (req, res) => {
  const body = req.body as Record<string, unknown>;
  const allowedKeys = [
    'shop_name',
    'owner_name',
    'owner_phone',
    'shop_location',
    'business_category',
    'currency',
    'default_unit',
    'account_email',
    'default_language',
    'ui_language',
    'input_language',
    'spoken_language',
    'supported_languages',
    'auto_language_detect',
    'voice_name',
    'speaking_style',
    'speaking_speed',
    'voice_output_enabled',
    'auto_play_speech',
    'preferred_mic_id',
    'preferred_speaker_id',
    'onboarding_completed',
    'response_style',
    'greeting_preference',
    'autonomy_mode',
    'theme_mode',
    'accent_colour',
    'text_size',
    'density',
    'animations_enabled',
    'dashboard_layout',
    'save_conversation_history',
    'barge_in_enabled',
    'low_stock_alerts_enabled',
    'out_of_stock_alerts_enabled',
    'demand_forecast_alerts_enabled',
    'purchase_updates_enabled',
    'purchase_confirmations_enabled',
    'daily_summary_enabled',
    'default_min_stock_threshold',
    'supplier_preference_mode',
    'sales_allow_override',
  ];

  for (const key of allowedKeys) {
    if (body[key] !== undefined) {
      const val = typeof body[key] === 'object' ? JSON.stringify(body[key]) : String(body[key]);
      setSetting(key, val);
    }
  }
  if (body.spoken_language !== undefined && body.default_language === undefined) {
    setSetting('default_language', String(body.spoken_language));
  }
  if (body.ui_language !== undefined && body.input_language === undefined) {
    setSetting('input_language', String(body.ui_language));
  }
  const userLang = body.ui_language || body.default_language || body.spoken_language;
  if (typeof userLang === 'string' && req.authUser?.id) {
    db.prepare(`UPDATE users SET preferred_language = ? WHERE id = ?`).run(userLang, req.authUser.id);
  }

  res.json({
    ok: true,
    settings: buildSafeSettings(),
  });
});

// 13. Privacy & Data Management
app.get('/api/export', (_req, res) => {
  res.json({
    exportedAt: new Date().toISOString(),
    shopProfile: buildSafeSettings(),
    inventory: db.prepare('SELECT * FROM inventory WHERE deleted_at IS NULL').all(),
    brands: db.prepare('SELECT * FROM brands').all(),
    suppliers: db.prepare('SELECT * FROM suppliers WHERE deleted_at IS NULL').all(),
    receivers: db.prepare('SELECT * FROM receivers WHERE deleted_at IS NULL').all(),
    supplierCatalog: db.prepare('SELECT * FROM supplier_catalog').all(),
    purchaseRequests: db.prepare('SELECT * FROM purchase_requests').all(),
    goodsReceived: db.prepare('SELECT * FROM goods_received ORDER BY created_at DESC').all(),
    activityLog: db.prepare('SELECT * FROM activity_log ORDER BY created_at DESC').all(),
  });
});

app.post('/api/privacy/clear-data', (req, res) => {
  const { scope, confirmationPhrase } = (req.body || {}) as { scope?: string; confirmationPhrase?: string };
  if (scope === 'history') {
    db.prepare('DELETE FROM voice_transcripts').run();
    res.json({ cleared: 'history' });
    return;
  }
  if (scope === 'business_data') {
    if (confirmationPhrase !== 'DELETE MY DATA') {
      res.status(400).json({ error: 'Explicit confirmation phrase "DELETE MY DATA" is required.' });
      return;
    }
    db.prepare('DELETE FROM purchase_requests').run();
    db.prepare('DELETE FROM activity_log').run();
    db.prepare('DELETE FROM action_history').run();
    db.prepare('DELETE FROM voice_transcripts').run();
    res.json({ cleared: 'business_data' });
    return;
  }
  res.status(400).json({ error: 'Invalid privacy action scope.' });
});

// 14. ECOSYSTEM APIS: Branches, Onboarding, Contractors/Marketplace, Godowns & Transfers, Connections, Quotations, Batches/FEFO, Daily Summary, EOD
app.get('/api/branches', (_req, res) => {
  res.json({ branches: listBranches() });
});

app.post('/api/branches', (req, res) => {
  const b = (req.body || {}) as Record<string, string>;
  if (!b.branch_name?.trim()) {
    res.status(400).json({ error: 'Branch name is required.' });
    return;
  }
  const branch = createBranch({ ...b, branch_name: b.branch_name, user_id: req.authUser?.id });
  res.status(201).json({ branch });
});

app.get('/api/onboarding/progress', (req, res) => {
  const user = req.authUser!;
  const productCount = (db.prepare(`SELECT COUNT(*) as c FROM inventory WHERE deleted_at IS NULL AND catalogue_source = 'owner_added'`).get() as { c: number }).c;
  const totalInv = (db.prepare(`SELECT COUNT(*) as c FROM inventory WHERE deleted_at IS NULL`).get() as { c: number }).c;
  const connCount = (db.prepare(`SELECT COUNT(*) as c FROM supplier_connections`).get() as { c: number }).c;
  const supCount = (db.prepare(`SELECT COUNT(*) as c FROM suppliers WHERE deleted_at IS NULL`).get() as { c: number }).c;
  const row = db.prepare(`SELECT onboarding_step FROM users WHERE id = ?`).get(user.id) as { onboarding_step?: number } | undefined;
  res.json({
    step: Number(row?.onboarding_step || 1),
    shopProfileCompleted: Boolean(getSetting('shop_name')),
    ownerAddedProducts: productCount,
    totalInventoryItems: totalInv,
    suppliersAvailable: supCount,
    connectionsCount: connCount,
    completed: getSetting('onboarding_completed') === 'true',
  });
});

app.put('/api/onboarding/progress', (req, res) => {
  const b = (req.body || {}) as { step?: number; completed?: boolean };
  if (b.step !== undefined && req.authUser?.id) {
    db.prepare(`UPDATE users SET onboarding_step = ? WHERE id = ?`).run(Number(b.step), req.authUser.id);
  }
  if (b.completed !== undefined) {
    setSetting('onboarding_completed', b.completed ? 'true' : 'false');
  }
  res.json({ ok: true });
});

app.get('/api/marketplace/contractors', requireAuth, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const city = typeof req.query.city === 'string' ? req.query.city : undefined;
  const verifiedOnly = req.query.verified === 'true';
  res.json({ contractors: listContractorsDirectory({ q, city, verifiedOnly }) });
});

app.get('/api/marketplace/contractors/:id', requireAuth, (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const profile = getContractorFullProfile(id);
  if (!profile) {
    res.status(404).json({ error: 'Contractor / wholesaler profile not found.' });
    return;
  }
  res.json(profile);
});

app.get('/api/marketplace/products', requireAuth, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const city = typeof req.query.city === 'string' ? req.query.city : undefined;
  const pinCode = typeof req.query.pin_code === 'string' ? req.query.pin_code : undefined;
  res.json({ listings: searchMarketplaceProducts({ q, category, city, pinCode }) });
});

app.get('/api/godowns', requireAuth, (req, res) => {
  const supId = typeof req.query.supplier_id === 'string' ? req.query.supplier_id : req.authUser?.supplier_id || 'SUP-01';
  res.json(listLocationsForSupplier(supId));
});

app.post('/api/godowns', requireRole('supplier', 'receiver'), (req, res) => {
  const supId = req.authUser?.supplier_id || 'SUP-01';
  const b = (req.body || {}) as Record<string, unknown>;
  if (!b.location_name || !b.city) {
    res.status(400).json({ error: 'Location name and city are required.' });
    return;
  }
  const location = createWholesaleLocation({
    supplier_id: supId,
    location_name: String(b.location_name),
    location_type: String(b.location_type || 'Godown'),
    address_line: String(b.address_line || ''),
    city: String(b.city),
    district: String(b.district || ''),
    state: String(b.state || 'Telangana'),
    pin_code: String(b.pin_code || ''),
    contact_person: String(b.contact_person || req.authUser?.display_name || ''),
    phone: String(b.phone || req.authUser?.phone || ''),
    operating_hours: String(b.operating_hours || '7:00 AM - 8:00 PM'),
    delivery_coverage: String(b.delivery_coverage || ''),
    delivery_charge: Number(b.delivery_charge || 0),
    est_delivery_time: String(b.est_delivery_time || 'Same day'),
  });
  res.status(201).json({ location });
});

app.post('/api/godowns/transfer', requireRole('supplier', 'receiver'), (req, res) => {
  const supId = req.authUser?.supplier_id || 'SUP-01';
  const b = (req.body || {}) as {
    from_location_id?: string;
    to_location_id?: string;
    catalog_id?: string;
    quantity?: number;
    notes?: string;
  };
  if (!b.from_location_id || !b.to_location_id || !b.catalog_id || !b.quantity) {
    res.status(400).json({ error: 'Source godown, destination godown, product SKU, and quantity are required.' });
    return;
  }
  const result = transferGodownStock({
    supplier_id: supId,
    from_location_id: b.from_location_id,
    to_location_id: b.to_location_id,
    catalog_id: b.catalog_id,
    quantity: Number(b.quantity),
    notes: b.notes,
  });
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(201).json(result);
});

app.post('/api/godowns/catalog', requireRole('supplier', 'receiver'), (req, res) => {
  const supId = req.authUser?.supplier_id || 'SUP-01';
  const b = (req.body || {}) as Record<string, unknown>;
  if (!b.product_name || !b.purchase_rate) {
    res.status(400).json({ error: 'Product name and wholesale price are required.' });
    return;
  }
  const now = new Date().toISOString();
  const catId = `SC-${supId}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const invMatch = db
    .prepare(`SELECT id FROM inventory WHERE deleted_at IS NULL AND LOWER(name) LIKE LOWER(?) LIMIT 1`)
    .get(`%${String(b.product_name).trim()}%`) as { id: string } | undefined;
  const invId = invMatch?.id || 'INV-0006';
  const locId = String(b.location_id || '');
  const availQty = Number(b.available_stock || 100);
  db.prepare(`
    INSERT INTO supplier_catalog (
      id, supplier_id, inventory_id, brand, product_name, variant, pack_size, unit, moq,
      purchase_rate, mrp, available_stock, location_id, offer_text, barcode, sku, category, delivery_charge, in_stock, is_demo, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)
  `).run(
    catId,
    supId,
    invId,
    String(b.brand || 'Generic').trim(),
    String(b.product_name).trim(),
    String(b.variant || '').trim(),
    String(b.pack_size || '1 unit').trim(),
    String(b.unit || 'packets').trim(),
    Number(b.moq || 1),
    Number(b.purchase_rate),
    b.mrp !== undefined ? Number(b.mrp) : null,
    availQty,
    locId,
    String(b.offer_text || ''),
    String(b.barcode || ''),
    String(b.sku || ''),
    String(b.category || 'Grocery'),
    Number(b.delivery_charge || 0),
    now
  );
  if (locId) {
    db.prepare(`
      INSERT OR REPLACE INTO location_stock (id, location_id, supplier_id, catalog_id, available_qty, reserved_qty, updated_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `).run(`LS-${crypto.randomUUID().slice(0, 6)}`, locId, supId, catId, availQty, now);
  }
  res.status(201).json({ entry: db.prepare(`SELECT * FROM supplier_catalog WHERE id = ?`).get(catId) });
});

app.get('/api/connections', requireAuth, (req, res) => {
  const supId = req.authUser!.role === 'shopkeeper' ? undefined : req.authUser!.supplier_id || 'SUP-01';
  res.json({ connections: listConnections(supId) });
});

app.post('/api/connections', requireRole('shopkeeper'), (req, res) => {
  const b = (req.body || {}) as { supplier_id?: string; notes?: string; is_favourite?: boolean };
  if (!b.supplier_id) {
    res.status(400).json({ error: 'supplier_id is required.' });
    return;
  }
  const connection = createOrToggleConnection({
    shopkeeper_user_id: req.authUser?.id,
    shop_name: req.authUser?.org_name || getSetting('shop_name') || 'Sri Lakshmi Kirana',
    supplier_id: b.supplier_id,
    notes: b.notes,
    is_favourite: b.is_favourite,
  });
  res.status(201).json({ connection });
});

app.post('/api/connections/:id/respond', requireRole('supplier', 'receiver'), (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const st = (req.body as { status?: string })?.status === 'Rejected' ? 'Rejected' : 'Accepted';
  res.json({ connection: respondConnection(id, st) });
});

app.get('/api/quotations', requireAuth, (req, res) => {
  const supId = req.authUser!.role === 'shopkeeper' ? undefined : req.authUser!.supplier_id || 'SUP-01';
  res.json({ quotations: listQuotations(supId) });
});

app.post('/api/quotations', requireRole('shopkeeper'), (req, res) => {
  const b = (req.body || {}) as {
    supplier_id?: string;
    location_id?: string;
    items?: Array<{ brand?: string; item_name: string; quantity: number; unit: string }>;
    notes?: string;
  };
  if (!b.supplier_id || !Array.isArray(b.items) || b.items.length === 0) {
    res.status(400).json({ error: 'Supplier and at least one item are required.' });
    return;
  }
  const quotation = createQuotationRequest({
    shopkeeper_user_id: req.authUser?.id,
    shop_name: req.authUser?.org_name || getSetting('shop_name') || 'Sri Lakshmi Kirana',
    supplier_id: b.supplier_id,
    location_id: b.location_id,
    items: b.items,
    notes: b.notes,
  });
  res.status(201).json({ quotation });
});

app.post('/api/quotations/:id/respond', requireAuth, (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const b = (req.body || {}) as { status?: 'Quoted' | 'Rejected' | 'Accepted'; quoted_total?: number; supplier_reply?: string };
  res.json({ quotation: respondQuotation(id, { status: b.status || 'Quoted', quoted_total: b.quoted_total, supplier_reply: b.supplier_reply }) });
});

app.get('/api/batches', (req, res) => {
  const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
  try {
    syncCategoryExpiryNotifications();
  } catch {
    // ignore
  }
  res.json(listProductBatches(filter));
});

app.get('/api/expiry-rules', (_req, res) => {
  res.json({ rules: listExpiryRules() });
});

app.put('/api/expiry-rules', requireAuth, (req, res) => {
  const b = (req.body || {}) as { category_key?: string; alert_days_before?: number; label?: string };
  if (!b.category_key || !b.alert_days_before || Number(b.alert_days_before) < 1) {
    res.status(400).json({ error: 'category_key and alert_days_before (>=1) are required.' });
    return;
  }
  const rules = upsertExpiryRule(b.category_key, Number(b.alert_days_before), b.label);
  syncCategoryExpiryNotifications();
  res.json({ ok: true, rules });
});

app.post('/api/batches', (req, res) => {
  const b = (req.body || {}) as {
    inventory_id?: string;
    batch_number?: string;
    quantity?: number;
    expiry_date?: string;
    expiry_time?: string;
    purchase_date?: string;
    purchase_price?: number;
    supplier_name?: string;
  };
  if (!b.inventory_id || !b.batch_number || !b.quantity || !b.expiry_date) {
    res.status(400).json({ error: 'Product, batch number, quantity, and expiry date are required.' });
    return;
  }
  const batch = addProductBatch({
    inventory_id: b.inventory_id,
    batch_number: b.batch_number,
    quantity: Number(b.quantity),
    expiry_date: b.expiry_date,
    expiry_time: b.expiry_time,
    purchase_date: b.purchase_date,
    purchase_price: b.purchase_price !== undefined ? Number(b.purchase_price) : undefined,
    supplier_name: b.supplier_name,
  });
  res.status(201).json({ batch });
});

app.post('/api/batches/:id/action', (req, res) => {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const b = (req.body || {}) as { action?: 'clearance' | 'damaged' | 'expired'; notes?: string };
  if (!b.action || !['clearance', 'damaged', 'expired'].includes(b.action)) {
    res.status(400).json({ error: 'Invalid batch action.' });
    return;
  }
  const batch = updateBatchStatus(id, b.action, b.notes);
  if (!batch) {
    res.status(404).json({ error: 'Batch not found.' });
    return;
  }
  res.json({ ok: true, batch });
});

app.get('/api/reports/daily-summary', (_req, res) => {
  res.json({ summary: getDailyBusinessSummary() });
});

app.post('/api/sales/eod-reconcile', (req, res) => {
  const b = (req.body || {}) as {
    entries?: Array<{
      inventory_id: string;
      physical_qty: number;
      reason: 'missed_sale' | 'damage' | 'expiry' | 'personal_use' | 'supplier_discrepancy' | 'other';
      notes?: string;
    }>;
  };
  if (!Array.isArray(b.entries) || b.entries.length === 0) {
    res.status(400).json({ error: 'Provide at least one stock reconciliation entry.' });
    return;
  }
  const out = recordEodReconciliation({ entries: b.entries, actor_name: req.authUser?.display_name });
  res.status(201).json(out);
});

if (!isServerlessRuntime) {
  const DIST_DIR = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(DIST_DIR)) {
    app.use(express.static(DIST_DIR));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/ws')) return next();
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/live' });
  attachLiveVoiceWebSocket(wss);

  const PORT = Number(process.env.PORT || 3001);
  server.listen(PORT, () => {
    console.log(`VyapaarVoice AI backend listening on http://localhost:${PORT}`);
  });
}
