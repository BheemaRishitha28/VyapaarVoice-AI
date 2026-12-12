import crypto from 'node:crypto';
import type { AuthUser, UserRole } from './auth.js';
import { createNotification, db, emitRealtimeEvent, getSetting, logActivity } from './db.js';

export type PaymentMethod = 'Cash' | 'UPI' | 'Bank Transfer' | 'Razorpay' | 'Other';
export type PaymentStatus = 'Pending' | 'Partially Paid' | 'Completed' | 'Failed' | 'Refunded';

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
  status: PaymentStatus;
  reference_number: string;
  gateway_provider: string;
  gateway_order_id: string;
  gateway_payment_id: string;
  verified_by_server: number;
  verified_by_role: string;
  idempotency_key: string | null;
  notes: string;
  receipt_number: string;
  created_by_role: string;
  created_at: string;
  updated_at: string;
}

export function getPaymentGatewayConfig(): {
  razorpayConfigured: boolean;
  webhookSecretConfigured: boolean;
  storeUpiId: string;
  receiverUpiId: string;
  upiMode: string;
} {
  return {
    razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()),
    webhookSecretConfigured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim()),
    storeUpiId: getSetting('store_upi_id') || 'srilakshmikirana@upi',
    receiverUpiId: getSetting('receiver_upi_id') || 'sritraders@upi',
    upiMode: 'server_verified_upi_link',
  };
}

function syncOrderPaymentState(purchaseRequestId: string): void {
  const order = db.prepare(`SELECT * FROM purchase_requests WHERE id = ?`).get(purchaseRequestId) as Record<string, unknown> | undefined;
  if (!order) return;

  const completedRows = db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) as total_paid,
              MAX(payment_method) as last_method
       FROM payments
       WHERE purchase_request_id = ? AND status IN ('Completed', 'Partially Paid') AND verified_by_server = 1`
    )
    .get(purchaseRequestId) as { total_paid: number; last_method: string | null };

  const totalPaid = +Number(completedRows?.total_paid || 0).toFixed(2);
  const orderTotal = Number(order.total_amount || 0);
  let nextStatus: 'Pending' | 'Partially Paid' | 'Paid' = 'Pending';
  if (totalPaid > 0 && (orderTotal <= 0 || totalPaid >= orderTotal)) {
    nextStatus = 'Paid';
  } else if (totalPaid > 0) {
    nextStatus = 'Partially Paid';
  }

  db.prepare(
    `UPDATE purchase_requests SET payment_status = ?, paid_amount = ?, payment_method = COALESCE(NULLIF(?, ''), payment_method), updated_at = ? WHERE id = ?`
  ).run(nextStatus, totalPaid, completedRows?.last_method || '', new Date().toISOString(), purchaseRequestId);

  const updated = db.prepare(`SELECT * FROM purchase_requests WHERE id = ?`).get(purchaseRequestId) as Record<string, unknown>;
  emitRealtimeEvent('order_updated', { request: updated });
}

export function listPayments(params: {
  role: UserRole;
  supplierId?: string | null;
  status?: string;
  method?: string;
  supplier?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
}) {
  let rows = db.prepare(`SELECT * FROM payments ORDER BY created_at DESC LIMIT 200`).all() as unknown as PaymentRecord[];

  if ((params.role === 'receiver' || params.role === 'supplier') && params.supplierId) {
    const sup = db.prepare(`SELECT name FROM suppliers WHERE id = ?`).get(params.supplierId) as { name: string } | undefined;
    const supNameLower = (sup?.name || '').toLowerCase();
    rows = rows.filter(
      (r) =>
        r.supplier_id === params.supplierId ||
        (supNameLower && r.supplier_name.toLowerCase() === supNameLower)
    );
  }

  if (params.status && params.status !== 'all') {
    rows = rows.filter((r) => r.status.toLowerCase() === params.status!.toLowerCase());
  }
  if (params.method && params.method !== 'all') {
    rows = rows.filter((r) => r.payment_method.toLowerCase() === params.method!.toLowerCase());
  }
  if (params.supplier && params.supplier !== 'all') {
    const qSup = params.supplier.toLowerCase();
    rows = rows.filter((r) => r.supplier_name.toLowerCase().includes(qSup) || r.shop_name.toLowerCase().includes(qSup));
  }
  if (params.dateFrom) {
    rows = rows.filter((r) => r.created_at.slice(0, 10) >= params.dateFrom!);
  }
  if (params.dateTo) {
    rows = rows.filter((r) => r.created_at.slice(0, 10) <= params.dateTo!);
  }
  if (params.search?.trim()) {
    const q = params.search.trim().toLowerCase();
    rows = rows.filter((r) =>
      `${r.id} ${r.purchase_request_id || ''} ${r.supplier_name} ${r.shop_name} ${r.reference_number} ${r.receipt_number}`
        .toLowerCase()
        .includes(q)
    );
  }

  return rows;
}

export function recordPayment(input: {
  role: UserRole;
  user?: AuthUser;
  purchase_request_id?: string | null;
  supplier_name?: string;
  shop_name?: string;
  direction?: string;
  amount: number;
  payment_method?: string;
  status?: string;
  reference_number?: string;
  idempotency_key?: string;
  notes?: string;
}): { ok: boolean; duplicate?: boolean; payment?: PaymentRecord; error?: string } {
  const amt = Number(input.amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    return { ok: false, error: 'Payment amount must be greater than zero.' };
  }

  const idemKey = input.idempotency_key?.trim() || null;
  if (idemKey) {
    const existing = db.prepare(`SELECT * FROM payments WHERE idempotency_key = ?`).get(idemKey) as unknown as PaymentRecord | undefined;
    if (existing) {
      return { ok: true, duplicate: true, payment: existing };
    }
  }

  const allowedMethods = ['Cash', 'UPI', 'Bank Transfer', 'Razorpay', 'Other'];
  const method = allowedMethods.includes(String(input.payment_method || '')) ? String(input.payment_method) : 'UPI';

  let order: Record<string, unknown> | undefined;
  let prId: string | null = input.purchase_request_id ? String(input.purchase_request_id).trim() : null;
  if (prId) {
    order = db.prepare(`SELECT * FROM purchase_requests WHERE id = ?`).get(prId) as Record<string, unknown> | undefined;
    if (!order) {
      return { ok: false, error: `Related order ${prId} not found.` };
    }
    if ((input.role === 'receiver' || input.role === 'supplier') && input.user?.supplier_id) {
      const sup = db.prepare(`SELECT name FROM suppliers WHERE id = ?`).get(input.user.supplier_id) as { name: string } | undefined;
      if (order.supplier_id !== input.user.supplier_id && order.supplier_name !== sup?.name) {
        return { ok: false, error: 'You cannot record payments for another supplier.' };
      }
    }
  }

  const requestedStatus = String(input.status || '').trim();
  const isCashAtCounter = method === 'Cash';
  const refNum = String(input.reference_number || '').trim();

  // Security & honesty: UPI / Bank Transfer initiated by Shopkeeper stays Pending until Receiver/gateway verification unless Cash or verified by Receiver with ref
  let finalStatus: PaymentStatus = 'Pending';
  let verifiedByServer = 0;
  let verifiedByRole = '';

  if (requestedStatus === 'Failed') {
    finalStatus = 'Failed';
  } else if (isCashAtCounter || ((input.role === 'receiver' || input.role === 'supplier') && (requestedStatus === 'Completed' || requestedStatus === 'Partially Paid' || !requestedStatus))) {
    verifiedByServer = 1;
    verifiedByRole = input.role;
    if (order && Number(order.total_amount || 0) > 0) {
      const prevPaid = Number(order.paid_amount || 0);
      finalStatus = prevPaid + amt >= Number(order.total_amount) ? 'Completed' : 'Partially Paid';
    } else {
      finalStatus = requestedStatus === 'Partially Paid' ? 'Partially Paid' : 'Completed';
    }
  } else if (requestedStatus === 'Partially Paid' || requestedStatus === 'Pending') {
    finalStatus = 'Pending';
  }

  // Determine supplier & shop cleanly
  let supId = order?.supplier_id ? String(order.supplier_id) : input.user?.supplier_id || null;
  let supName = String(order?.supplier_name || input.supplier_name || '').trim();
  if (!supName && supId) {
    const s = db.prepare(`SELECT name FROM suppliers WHERE id = ?`).get(supId) as { name: string } | undefined;
    if (s) supName = s.name;
  }
  if (!supName) supName = 'Sri Traders';
  if (!supId) {
    const s = db.prepare(`SELECT id FROM suppliers WHERE LOWER(name) = LOWER(?) LIMIT 1`).get(supName) as { id: string } | undefined;
    if (s) supId = s.id;
  }

  const shopName = String(input.shop_name || getSetting('shop_name') || 'Sri Lakshmi Kirana').trim();
  const now = new Date().toISOString();
  const id = `TXN-${Math.floor(1000 + Math.random() * 9000)}`;
  const receiptNo = `RCPT-${Date.now().toString().slice(-6)}`;

  db.prepare(
    `INSERT INTO payments (
      id, purchase_request_id, shop_id, shop_name, supplier_id, supplier_name, direction,
      amount, payment_method, status, reference_number, gateway_provider, verified_by_server,
      verified_by_role, idempotency_key, notes, receipt_number, created_by_role, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    prId,
    'USER-SHOP-01',
    shopName,
    supId,
    supName,
    input.direction || 'shopkeeper_to_supplier',
    +amt.toFixed(2),
    method,
    finalStatus,
    refNum,
    verifiedByServer,
    verifiedByRole,
    idemKey,
    String(input.notes || '').trim(),
    receiptNo,
    input.role,
    now,
    now
  );

  if (prId) {
    syncOrderPaymentState(prId);
  }

  logActivity({
    eventType: finalStatus === 'Failed' ? 'payment_failed' : 'payment_recorded',
    title: `Payment ${finalStatus}: ₹${amt.toFixed(0)} (${method})`,
    details: `${id} · ${supName}${prId ? ` · Order ${prId}` : ''}${refNum ? ` · Ref: ${refNum}` : ''}`,
    requestId: prId || undefined,
  });

  createNotification({
    targetRole: input.role === 'shopkeeper' ? 'receiver' : 'shopkeeper',
    eventType: finalStatus === 'Completed' ? 'payment_received' : 'payment_pending',
    title: `${finalStatus} Payment: ₹${amt.toFixed(0)}`,
    message: `${shopName} ↔ ${supName} (${method}${refNum ? ` · Ref ${refNum}` : ''})`,
    requestId: prId || undefined,
  });

  const saved = db.prepare(`SELECT * FROM payments WHERE id = ?`).get(id) as unknown as PaymentRecord;
  emitRealtimeEvent('payment_updated', { payment: saved });
  return { ok: true, payment: saved };
}

export function verifyPaymentStatus(input: {
  paymentId: string;
  verifierRole: UserRole;
  targetStatus: 'Completed' | 'Partially Paid' | 'Failed';
  reference_number?: string;
  serverVerifiedSource?: boolean;
}): { ok: boolean; payment?: PaymentRecord; error?: string } {
  const existing = db.prepare(`SELECT * FROM payments WHERE id = ?`).get(input.paymentId) as unknown as PaymentRecord | undefined;
  if (!existing) {
    return { ok: false, error: 'Transaction not found.' };
  }
  // Security guardrail: never change a Failed transaction to Completed without server gateway confirmation
  if (existing.status === 'Failed' && input.targetStatus !== 'Failed' && !input.serverVerifiedSource) {
    return {
      ok: false,
      error: 'A Failed transaction cannot be marked Completed without verified server/gateway confirmation. Create a new payment attempt instead.',
    };
  }
  if (input.verifierRole !== 'receiver' && input.verifierRole !== 'supplier' && !input.serverVerifiedSource) {
    return {
      ok: false,
      error: 'Only the receiving supplier/godown or verified payment gateway can confirm non-cash settlement.',
    };
  }

  const now = new Date().toISOString();
  const ref = input.reference_number?.trim() || existing.reference_number;
  const verifiedFlag = input.targetStatus === 'Failed' ? 0 : 1;

  db.prepare(
    `UPDATE payments SET status = ?, reference_number = ?, verified_by_server = ?, verified_by_role = ?, updated_at = ? WHERE id = ?`
  ).run(input.targetStatus, ref, verifiedFlag, input.serverVerifiedSource ? 'gateway' : input.verifierRole, now, input.paymentId);

  if (existing.purchase_request_id) {
    syncOrderPaymentState(existing.purchase_request_id);
  }

  const updated = db.prepare(`SELECT * FROM payments WHERE id = ?`).get(input.paymentId) as unknown as PaymentRecord;
  emitRealtimeEvent('payment_updated', { payment: updated });
  return { ok: true, payment: updated };
}

export function createUpiLinkOrOrder(input: {
  role: UserRole;
  user?: AuthUser;
  purchase_request_id?: string;
  supplier_name?: string;
  amount: number;
  method: 'UPI' | 'Razorpay';
}) {
  const amt = Number(input.amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    return { ok: false, error: 'Amount must be greater than 0.' };
  }

  const cfg = getPaymentGatewayConfig();
  const payeeVpa = input.role === 'receiver' ? cfg.receiverUpiId : cfg.receiverUpiId;
  const payeeName = encodeURIComponent(input.supplier_name || 'Sri Traders');
  const note = encodeURIComponent(`VyapaarVoice ${input.purchase_request_id || 'Order'}`);
  const txnRef = `VV${Date.now().toString().slice(-8)}`;
  const upiUri = `upi://pay?pa=${encodeURIComponent(payeeVpa)}&pn=${payeeName}&am=${amt.toFixed(2)}&cu=INR&tr=${txnRef}&tn=${note}`;

  if (input.method === 'Razorpay' && !cfg.razorpayConfigured) {
    return {
      ok: true,
      gatewayConfigured: false,
      requiresCredentials: true,
      message: 'Razorpay API keys (RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET) are not configured on the backend. Use verified UPI reference / offline recording instead.',
      upiUri,
      txnRef,
    };
  }

  // Record a Pending payment intent — NEVER marked Completed until server/receiver verifies!
  const created = recordPayment({
    role: input.role,
    user: input.user,
    purchase_request_id: input.purchase_request_id,
    supplier_name: input.supplier_name,
    amount: amt,
    payment_method: input.method,
    status: 'Pending',
    reference_number: txnRef,
    idempotency_key: `INTENT-${txnRef}`,
    notes: 'UPI link initiated — awaiting verification',
  });

  return {
    ok: true,
    gatewayConfigured: input.method === 'UPI' ? true : cfg.razorpayConfigured,
    requiresVerification: true,
    upiUri,
    payeeVpa,
    txnRef,
    payment: created.payment,
    message: 'Payment link generated in Pending state. It will only be marked Completed after Receiver or server gateway verification.',
  };
}

export function processPaymentWebhook(input: {
  provider: string;
  rawBody: string;
  signatureHeader?: string;
  payload: Record<string, unknown>;
}): { status: number; body: Record<string, unknown> } {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (secret) {
    if (!input.signatureHeader) {
      return { status: 401, body: { error: 'Missing webhook signature.' } };
    }
    const expected = crypto.createHmac('sha256', secret).update(input.rawBody).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(input.signatureHeader);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { status: 401, body: { error: 'Invalid webhook signature.' } };
    }
  }

  const webhookId = String(input.payload.id || input.payload.event_id || '').trim();
  const eventType = String(input.payload.event || '').trim();
  if (!webhookId || !eventType) {
    return { status: 400, body: { error: 'Missing webhook id or event type.' } };
  }

  const dup = db.prepare(`SELECT webhook_id FROM payment_webhooks_log WHERE webhook_id = ?`).get(webhookId);
  if (dup) {
    return { status: 200, body: { ok: true, duplicate: true, message: 'Webhook already processed idempotently.' } };
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO payment_webhooks_log (webhook_id, provider, event_type, payload_json, verified, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(webhookId, input.provider, eventType, input.rawBody, secret ? 1 : 0, now);

  const paymentId = String(input.payload.payment_id || input.payload.reference_number || '').trim();
  if (paymentId) {
    const existing = db
      .prepare(`SELECT * FROM payments WHERE id = ? OR reference_number = ? LIMIT 1`)
      .get(paymentId, paymentId) as unknown as PaymentRecord | undefined;
    if (existing) {
      if (eventType === 'payment.captured') {
        if (!secret) {
          return { status: 200, body: { ok: true, ignored: true, message: 'Gateway webhook secret not configured — settlement requires manual verification.' } };
        }
        verifyPaymentStatus({
          paymentId: existing.id,
          verifierRole: 'receiver',
          targetStatus: 'Completed',
          reference_number: String(input.payload.gateway_payment_id || existing.reference_number),
          serverVerifiedSource: true,
        });
      } else if (eventType === 'payment.failed') {
        db.prepare(`UPDATE payments SET status = 'Failed', verified_by_server = 0, updated_at = ? WHERE id = ?`).run(now, existing.id);
        emitRealtimeEvent('payment_updated', { payment: { ...existing, status: 'Failed' } });
      }
    }
  }

  return { status: 200, body: { ok: true, processed: webhookId } };
}

export function getFinancialReport(role: UserRole, supplierId?: string | null) {
  const allPayments = listPayments({ role, supplierId });
  const completedPayments = allPayments.filter((p) => p.status === 'Completed' || p.status === 'Partially Paid');
  const pendingPayments = allPayments.filter((p) => p.status === 'Pending');
  const failedPayments = allPayments.filter((p) => p.status === 'Failed');

  // Sales Revenue & True Gross Profit from actual sales_log vs SKU purchase_price (never treating collections as profit)
  const salesRows = db
    .prepare(
      `SELECT sl.*, i.purchase_price as sku_cost
       FROM sales_log sl
       LEFT JOIN inventory i ON sl.inventory_id = i.id`
    )
    .all() as Array<Record<string, unknown>>;

  let totalSalesRevenue = 0;
  let estimatedCostOfGoodsSold = 0;
  let salesWithKnownCost = 0;
  for (const s of salesRows) {
    const rev = Number(s.total_amount || 0);
    totalSalesRevenue += rev;
    if (s.sku_cost !== null && s.sku_cost !== undefined) {
      estimatedCostOfGoodsSold += Number(s.sku_cost) * Number(s.quantity || 0);
      salesWithKnownCost++;
    }
  }

  const totalSupplierPayments = completedPayments
    .filter((p) => p.direction === 'shopkeeper_to_supplier')
    .reduce((acc, p) => acc + Number(p.amount || 0), 0);

  const isSellerRole = role === 'receiver' || role === 'supplier';
  const totalCollections = completedPayments
    .filter((p) => p.direction === 'customer_to_shopkeeper')
    .reduce((acc, p) => acc + Number(p.amount || 0), 0) + (isSellerRole ? totalSupplierPayments : 0);

  const ordersScope = isSellerRole && supplierId
    ? `WHERE status != 'Cancelled' AND (supplier_id = '${supplierId.replace(/'/g, '')}')`
    : `WHERE status != 'Cancelled'`;
  const orderBalances = db
    .prepare(`SELECT id, item_name, brand, supplier_name, total_amount, paid_amount, payment_status, payment_method, created_at FROM purchase_requests ${ordersScope} ORDER BY created_at DESC LIMIT 40`)
    .all() as Array<Record<string, unknown>>;

  const outstandingOrderBalance = orderBalances.reduce(
    (acc, o) => acc + Math.max(0, Number(o.total_amount || 0) - Number(o.paid_amount || 0)),
    0
  );

  const methodBreakdown: Record<string, number> = {};
  for (const p of completedPayments) {
    methodBreakdown[p.payment_method] = +(Number(methodBreakdown[p.payment_method] || 0) + Number(p.amount || 0)).toFixed(2);
  }

  const pendingAmountTotal = pendingPayments.reduce((acc, p) => acc + Number(p.amount || 0), 0);

  return {
    role,
    totalSalesRevenue: +totalSalesRevenue.toFixed(2),
    totalCollections: +totalCollections.toFixed(2),
    totalSupplierPayments: +totalSupplierPayments.toFixed(2),
    pendingPaymentsTotal: +Math.max(pendingAmountTotal, outstandingOrderBalance).toFixed(2),
    outstandingBalance: +outstandingOrderBalance.toFixed(2),
    failedCount: failedPayments.length,
    estimatedGrossProfit: salesWithKnownCost > 0 ? +(totalSalesRevenue - estimatedCostOfGoodsSold).toFixed(2) : null,
    profitNote:
      salesWithKnownCost > 0
        ? 'Gross profit calculated from actual sales revenue minus recorded SKU purchase cost (not from collected payments).'
        : 'Insufficient SKU purchase cost or sales records to compute gross profit.',
    methodBreakdown,
    orderBalances,
  };
}

export function getPaymentReceipt(paymentId: string): { payment: PaymentRecord; html: string } | null {
  const p = db.prepare(`SELECT * FROM payments WHERE id = ?`).get(paymentId) as unknown as PaymentRecord | undefined;
  if (!p) return null;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Receipt ${p.receipt_number || p.id}</title>
  <style>body{font-family:Inter,Arial,sans-serif;padding:24px;color:#111827;max-width:520px;margin:auto}h2{margin:0 0 8px}table{width:100%;border-collapse:collapse;margin-top:14px}td{padding:8px 4px;border-bottom:1px solid #e5e7eb;font-size:14px}.amt{font-size:20px;font-weight:700;color:#15803d}</style>
  </head><body><h2>VyapaarVoice AI — Payment Receipt</h2><div>Receipt: <strong>${p.receipt_number || p.id}</strong> · Txn: <strong>${p.id}</strong></div>
  <table>
    <tr><td>Status</td><td><strong>${p.status}</strong></td></tr>
    <tr><td>Shopkeeper</td><td>${p.shop_name}</td></tr>
    <tr><td>Supplier / Receiver</td><td>${p.supplier_name}</td></tr>
    <tr><td>Related Order</td><td>${p.purchase_request_id || 'Direct Payment'}</td></tr>
    <tr><td>Method</td><td>${p.payment_method}</td></tr>
    <tr><td>Reference No.</td><td>${p.reference_number || '—'}</td></tr>
    <tr><td>Date</td><td>${new Date(p.created_at).toLocaleString()}</td></tr>
    <tr><td>Amount</td><td class="amt">₹${Number(p.amount).toFixed(2)}</td></tr>
  </table></body></html>`;
  return { payment: p, html };
}
