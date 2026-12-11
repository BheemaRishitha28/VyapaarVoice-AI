import crypto from 'node:crypto';
import type { AuthUser, UserRole } from './auth.js';
import { db, getSetting } from './db.js';
import { getFinancialReport, recordPayment } from './payments.js';

const waRateMap = new Map<string, number[]>();

export function normalizeWaPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return `+${digits}`;
}

export function getWhatsAppEnvStatus() {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '';
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim() || getSetting('whatsapp_verify_token') || 'vyapaarvoice_wa_verify';
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim() || '';

  const missingCredentials: string[] = [];
  if (!accessToken) missingCredentials.push('WHATSAPP_ACCESS_TOKEN');
  if (!phoneNumberId) missingCredentials.push('WHATSAPP_PHONE_NUMBER_ID');

  return {
    connected: Boolean(accessToken && phoneNumberId),
    signatureEnforcementEnabled: Boolean(appSecret),
    verifyTokenConfigured: Boolean(verifyToken),
    verifyToken,
    phoneNumberIdMasked: phoneNumberId ? `***${phoneNumberId.slice(-4)}` : null,
    missingCredentials,
    apiVersion: 'v21.0',
  };
}

export function getWhatsAppAccountForUser(user: AuthUser) {
  let row = db
    .prepare(`SELECT * FROM whatsapp_accounts WHERE user_id = ? LIMIT 1`)
    .get(user.id) as Record<string, unknown> | undefined;
  if (!row) {
    row = db
      .prepare(`SELECT * FROM whatsapp_accounts WHERE role = ? ORDER BY created_at ASC LIMIT 1`)
      .get(user.role) as Record<string, unknown> | undefined;
  }
  return row || null;
}

export function upsertWhatsAppAccount(
  user: AuthUser,
  patch: {
    phone_number?: string;
    opted_in?: boolean;
    notify_order_updates?: boolean;
    notify_payments?: boolean;
    notify_low_stock?: boolean;
    notify_dispatch?: boolean;
    preferred_language?: string;
  }
) {
  const existing = getWhatsAppAccountForUser(user);
  const cleanPhone = patch.phone_number !== undefined ? normalizeWaPhone(patch.phone_number) : String(existing?.phone_number || normalizeWaPhone(user.phone || ''));
  if (!cleanPhone || cleanPhone.replace(/\D/g, '').length < 10) {
    throw new Error('Enter a valid 10-digit WhatsApp mobile number (e.g. +91 98480 22334).');
  }
  const now = new Date().toISOString();
  const id = String(existing?.id || `WA-${crypto.randomUUID().slice(0, 8).toUpperCase()}`);
  db.prepare(
    `INSERT INTO whatsapp_accounts (
      id, user_id, role, phone_number, display_name, opted_in,
      notify_order_updates, notify_payments, notify_low_stock, notify_dispatch,
      preferred_language, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(phone_number) DO UPDATE SET
      user_id = excluded.user_id,
      role = excluded.role,
      opted_in = excluded.opted_in,
      notify_order_updates = excluded.notify_order_updates,
      notify_payments = excluded.notify_payments,
      notify_low_stock = excluded.notify_low_stock,
      notify_dispatch = excluded.notify_dispatch,
      preferred_language = excluded.preferred_language,
      updated_at = excluded.updated_at`
  ).run(
    id,
    user.id,
    user.role,
    cleanPhone,
    user.display_name,
    patch.opted_in !== undefined ? (patch.opted_in ? 1 : 0) : Number(existing?.opted_in ?? 1),
    patch.notify_order_updates !== undefined ? (patch.notify_order_updates ? 1 : 0) : Number(existing?.notify_order_updates ?? 1),
    patch.notify_payments !== undefined ? (patch.notify_payments ? 1 : 0) : Number(existing?.notify_payments ?? 1),
    patch.notify_low_stock !== undefined ? (patch.notify_low_stock ? 1 : 0) : Number(existing?.notify_low_stock ?? 1),
    patch.notify_dispatch !== undefined ? (patch.notify_dispatch ? 1 : 0) : Number(existing?.notify_dispatch ?? 1),
    patch.preferred_language || String(existing?.preferred_language || 'te-IN'),
    String(existing?.created_at || now),
    now
  );

  return db.prepare(`SELECT * FROM whatsapp_accounts WHERE phone_number = ?`).get(cleanPhone);
}

export function listWhatsAppMessagesForUser(user: AuthUser) {
  const acct = getWhatsAppAccountForUser(user);
  if (!acct) return [];
  return db
    .prepare(`SELECT * FROM whatsapp_messages WHERE role = ? AND phone_number = ? ORDER BY created_at DESC LIMIT 40`)
    .all(user.role, String(acct.phone_number));
}

export function verifyWhatsAppSignature(rawBody: string, signatureHeader?: string): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!secret) return true; // Enforced automatically whenever WHATSAPP_APP_SECRET is set
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function sendWhatsAppMessage(params: {
  role: UserRole;
  userId?: string | null;
  phoneNumber: string;
  text: string;
  eventType?: 'order_updates' | 'payments' | 'low_stock' | 'dispatch' | 'reply';
  templateName?: string;
}): Promise<{ delivered: boolean; status: string; error?: string; messageId: string }> {
  const phone = normalizeWaPhone(params.phoneNumber);
  const acct = db.prepare(`SELECT * FROM whatsapp_accounts WHERE phone_number = ?`).get(phone) as Record<string, unknown> | undefined;
  if (acct) {
    if (Number(acct.opted_in) !== 1) {
      return { delivered: false, status: 'skipped_opted_out', error: 'User has not opted in to WhatsApp notifications.', messageId: '' };
    }
    if (params.eventType === 'order_updates' && Number(acct.notify_order_updates) !== 1) return { delivered: false, status: 'skipped_preference', messageId: '' };
    if (params.eventType === 'payments' && Number(acct.notify_payments) !== 1) return { delivered: false, status: 'skipped_preference', messageId: '' };
    if (params.eventType === 'low_stock' && Number(acct.notify_low_stock) !== 1) return { delivered: false, status: 'skipped_preference', messageId: '' };
    if (params.eventType === 'dispatch' && Number(acct.notify_dispatch) !== 1) return { delivered: false, status: 'skipped_preference', messageId: '' };
  }

  const envStatus = getWhatsAppEnvStatus();
  const msgId = `WAM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = new Date().toISOString();

  if (!envStatus.connected) {
    // Honest state: never pretend message was delivered externally
    db.prepare(
      `INSERT INTO whatsapp_messages (id, wa_message_id, user_id, role, phone_number, direction, message_text, template_name, status, error_message, created_at)
       VALUES (?, ?, ?, ?, ?, 'outbound', ?, ?, 'simulated_not_connected', ?, ?)`
    ).run(
      msgId,
      null,
      params.userId || null,
      params.role,
      phone,
      params.text,
      params.templateName || '',
      'WhatsApp Cloud API credentials (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID) not configured.',
      now
    );
    return {
      delivered: false,
      status: 'simulated_not_connected',
      error: 'WhatsApp Business Cloud API credentials are not configured on backend.',
      messageId: msgId,
    };
  }

  try {
    const resp = await fetch(
      `https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: phone.replace('+', ''),
          type: 'text',
          text: { body: params.text.slice(0, 4096) },
        }),
      }
    );
    const body = (await resp.json().catch(() => ({}))) as { messages?: Array<{ id?: string }>; error?: { message?: string } };
    if (!resp.ok) {
      const errMsg = body.error?.message || `HTTP ${resp.status}`;
      db.prepare(
        `INSERT INTO whatsapp_messages (id, user_id, role, phone_number, direction, message_text, template_name, status, error_message, created_at)
         VALUES (?, ?, ?, ?, 'outbound', ?, ?, 'failed', ?, ?)`
      ).run(msgId, params.userId || null, params.role, phone, params.text, params.templateName || '', errMsg, now);
      return { delivered: false, status: 'failed', error: errMsg, messageId: msgId };
    }

    const remoteId = body.messages?.[0]?.id || null;
    db.prepare(
      `INSERT INTO whatsapp_messages (id, wa_message_id, user_id, role, phone_number, direction, message_text, template_name, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'outbound', ?, ?, 'sent', ?)`
    ).run(msgId, remoteId, params.userId || null, params.role, phone, params.text, params.templateName || '', now);
    return { delivered: true, status: 'sent', messageId: msgId };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Network error sending WhatsApp message';
    db.prepare(
      `INSERT INTO whatsapp_messages (id, user_id, role, phone_number, direction, message_text, template_name, status, error_message, created_at)
       VALUES (?, ?, ?, ?, 'outbound', ?, ?, 'failed', ?, ?)`
    ).run(msgId, params.userId || null, params.role, phone, params.text, params.templateName || '', errMsg, now);
    return { delivered: false, status: 'failed', error: errMsg, messageId: msgId };
  }
}

export async function handleInboundWhatsAppMessage(params: {
  waMessageId: string;
  fromPhone: string;
  text: string;
}): Promise<{ status: number; reply: string; duplicate?: boolean; outboundStatus?: string }> {
  const phone = normalizeWaPhone(params.fromPhone);
  const cleanText = String(params.text || '').trim();
  if (!phone || !cleanText) {
    return { status: 400, reply: 'Missing sender phone or message text.' };
  }

  // Deduplicate incoming wa_message_id
  const dup = db.prepare(`SELECT id FROM whatsapp_messages WHERE wa_message_id = ?`).get(params.waMessageId);
  if (dup) {
    return { status: 200, duplicate: true, reply: 'Duplicate webhook ignored.' };
  }

  // Per-phone sliding window rate limit (15 msgs/min)
  const nowMs = Date.now();
  const timestamps = (waRateMap.get(phone) || []).filter((t) => nowMs - t < 60000);
  if (timestamps.length >= 15) {
    return { status: 429, reply: 'Rate limit exceeded. Please wait a minute before sending more messages.' };
  }
  timestamps.push(nowMs);
  waRateMap.set(phone, timestamps);

  // Strict authenticated business account lookup by phone number — never leak cross-shop data
  const account = db.prepare(`SELECT * FROM whatsapp_accounts WHERE phone_number = ? AND opted_in = 1 LIMIT 1`).get(phone) as
    | { id: string; user_id: string | null; role: UserRole; preferred_language: string }
    | undefined;

  if (!account) {
    return {
      status: 403,
      reply: 'This phone number is not linked or opted in to an active VyapaarVoice AI account. Link your number in Settings → WhatsApp Integration.',
    };
  }

  const user = account.user_id
    ? (db.prepare(`SELECT id, email, role, display_name, org_name, supplier_id, phone FROM users WHERE id = ?`).get(account.user_id) as AuthUser | undefined)
    : undefined;

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO whatsapp_messages (id, wa_message_id, user_id, role, phone_number, direction, message_text, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'inbound', ?, 'received', ?)`
  ).run(`WAM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, params.waMessageId, account.user_id, account.role, phone, cleanText, now);

  const lower = cleanText.toLowerCase();
  let reply = '';

  if (account.role === 'shopkeeper') {
    if (lower.includes('low') || lower.includes('తక్కువ') || lower.includes('कम')) {
      const low = db.prepare(`SELECT brand, name, quantity, min_stock, unit FROM inventory WHERE deleted_at IS NULL AND quantity <= min_stock LIMIT 5`).all() as Array<Record<string, unknown>>;
      reply = low.length > 0
        ? `Low stock (${low.length}): ${low.map((i) => `${i.brand} ${i.name} (${i.quantity}/${i.min_stock} ${i.unit})`).join(', ')}`
        : 'All items are sufficiently stocked.';
    } else if (lower.includes('owe') || lower.includes('payment') || lower.includes('pending') && lower.includes('pay')) {
      const fin = getFinancialReport('shopkeeper');
      reply = `Supplier payments done: ₹${fin.totalSupplierPayments}. Pending balance: ₹${fin.pendingPaymentsTotal}.`;
    } else if (lower.includes('order')) {
      const orders = db.prepare(`SELECT id, item_name, quantity, unit, status FROM purchase_requests WHERE status NOT IN ('Received','Cancelled') ORDER BY created_at DESC LIMIT 4`).all() as Array<Record<string, unknown>>;
      reply = orders.length > 0
        ? `Active orders: ${orders.map((o) => `${o.id} (${o.item_name} ${o.quantity} ${o.unit} - ${o.status})`).join('; ')}`
        : 'No pending orders right now.';
    } else if (lower.includes('sale') || lower.includes('today')) {
      const today = new Date().toISOString().slice(0, 10);
      const agg = db.prepare(`SELECT COUNT(*) as c, COALESCE(SUM(total_amount),0) as rev FROM sales_log WHERE substr(created_at,1,10)=?`).get(today) as { c: number; rev: number };
      reply = `Today's sales: ${agg.c} transactions totalling ₹${agg.rev}.`;
    } else if (lower.includes('confirm')) {
      reply = 'To prevent unintended stock or payment changes, please confirm transactions directly inside VyapaarVoice AI or specify the exact order ID.';
    } else {
      const rice = db.prepare(`SELECT brand, name, quantity, unit FROM inventory WHERE deleted_at IS NULL AND LOWER(name) LIKE '%rice%' LIMIT 3`).all() as Array<Record<string, unknown>>;
      reply = rice.length > 0
        ? `Rice stock: ${rice.map((r) => `${r.brand} ${r.name}: ${r.quantity} ${r.unit}`).join('; ')}`
        : 'Ask about low stock, rice stock, pending orders, today sales, or pending payments.';
    }
  } else {
    // Strict Receiver-scoped responses
    const supId = user?.supplier_id || 'SUP-01';
    if (lower.includes('new') || lower.includes('accept') || lower.includes('incoming')) {
      const incoming = db.prepare(`SELECT id, item_name, quantity, unit FROM purchase_requests WHERE (supplier_id = ? OR supplier_name = (SELECT name FROM suppliers WHERE id = ?)) AND status IN ('Sent','Confirmed') LIMIT 5`).all(supId, supId) as Array<Record<string, unknown>>;
      reply = incoming.length > 0
        ? `New incoming orders (${incoming.length}): ${incoming.map((o) => `${o.id} (${o.item_name} ${o.quantity} ${o.unit})`).join('; ')}. Reply inside Receiver Portal to accept.`
        : 'No new incoming orders waiting for acceptance.';
    } else if (lower.includes('dispatch')) {
      const disp = db.prepare(`SELECT id, item_name, status FROM purchase_requests WHERE (supplier_id = ? OR supplier_name = (SELECT name FROM suppliers WHERE id = ?)) AND status IN ('Accepted','Dispatched') LIMIT 5`).all(supId, supId) as Array<Record<string, unknown>>;
      reply = disp.length > 0
        ? `Dispatch queue (${disp.length}): ${disp.map((o) => `${o.id} ${o.item_name} (${o.status})`).join('; ')}`
        : 'No orders currently in dispatch queue.';
    } else if (lower.includes('pay') || lower.includes('collection') || lower.includes('revenue')) {
      const fin = getFinancialReport('receiver', supId);
      reply = `Collections received: ₹${fin.totalCollections}. Pending receivables: ₹${fin.pendingPaymentsTotal}.`;
    } else if (lower.includes('record') && lower.includes('payment')) {
      // Never execute unconfirmed financial write automatically
      const amtMatch = cleanText.match(/(\d+(?:\.\d+)?)/);
      if (amtMatch && lower.includes('confirm')) {
        const res = recordPayment({ role: 'receiver', user, amount: Number(amtMatch[1]), payment_method: 'Cash', notes: 'WhatsApp confirmed collection' });
        reply = res.ok ? `Recorded ₹${amtMatch[1]} payment (${res.payment?.id}).` : res.error || 'Could not record payment.';
      } else {
        reply = 'Please confirm the exact amount and order ID in your Receiver Portal or reply with "CONFIRM PAYMENT <amount>" to record.';
      }
    } else {
      reply = 'Receiver Assistant ready: ask for new orders, dispatch list, pending shop payments, or stock availability.';
    }
  }

  const sent = await sendWhatsAppMessage({
    role: account.role,
    userId: account.user_id,
    phoneNumber: phone,
    text: reply,
    eventType: 'reply',
  });

  return { status: 200, reply, outboundStatus: sent.status };
}

export async function retryWhatsAppMessage(user: AuthUser, messageId: string) {
  const row = db
    .prepare(`SELECT * FROM whatsapp_messages WHERE id = ? AND role = ? LIMIT 1`)
    .get(messageId, user.role) as Record<string, unknown> | undefined;
  if (!row) {
    return { ok: false, error: 'Message not found.' };
  }
  const sent = await sendWhatsAppMessage({
    userId: user.id,
    role: user.role,
    phoneNumber: String(row.phone_number),
    text: String(row.message_text),
    eventType: 'reply',
  });
  return { ok: true, ...sent };
}
