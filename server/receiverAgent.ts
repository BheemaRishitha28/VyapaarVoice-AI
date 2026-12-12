import { GoogleGenAI, ThinkingLevel, Type, type Content, type FunctionDeclaration } from '@google/genai';
import type { AuthUser } from './auth.js';
import { resolveLanguageOption } from './catalog.js';
import { createNotification, db, emitRealtimeEvent, getGeminiApiKey, getSetting, logActivity } from './db.js';
import { getFinancialReport, listPayments, recordPayment } from './payments.js';
import { detectLanguageFromText } from './tools.js';

export const receiverToolDeclarations: FunctionDeclaration[] = [
  {
    name: 'get_incoming_orders',
    description: 'List incoming orders from shopkeepers waiting for acceptance.',
    parameters: {
      type: Type.OBJECT,
      properties: { status: { type: Type.STRING, description: 'Sent, Confirmed, Accepted, Dispatched, Delivered, or all' } },
    },
  },
  {
    name: 'get_dispatch_queue',
    description: 'List accepted orders ready for dispatch and active deliveries.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'update_order_status',
    description: 'Accept, dispatch, or mark an order delivered. Requires confirmed=true.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: { type: Type.STRING },
        next_status: { type: Type.STRING, description: 'Accepted, Dispatched, or Delivered' },
        expected_delivery_time: { type: Type.STRING },
        confirmed: { type: Type.BOOLEAN },
      },
      required: ['order_id', 'next_status', 'confirmed'],
    },
  },
  {
    name: 'get_receiver_inventory',
    description: 'Check godown/supplier catalogue stock and products needing restocking.',
    parameters: {
      type: Type.OBJECT,
      properties: { query: { type: Type.STRING } },
    },
  },
  {
    name: 'get_shop_balances',
    description: 'Show shopkeepers with pending payments and today collections/revenue.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_payment_history',
    description: 'Show incoming payment transactions and status.',
    parameters: {
      type: Type.OBJECT,
      properties: { status: { type: Type.STRING, description: 'all, Completed, Pending, Failed' } },
    },
  },
  {
    name: 'record_payment_received',
    description: 'Record a payment received from a shopkeeper. Requires confirmed=true.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        order_id: { type: Type.STRING },
        amount: { type: Type.NUMBER },
        payment_method: { type: Type.STRING, description: 'Cash, UPI, or Bank Transfer' },
        reference_number: { type: Type.STRING },
        confirmed: { type: Type.BOOLEAN },
      },
      required: ['amount', 'confirmed'],
    },
  },
  {
    name: 'get_delivery_status',
    description: 'Check delivery status for an order ID or today deliveries.',
    parameters: {
      type: Type.OBJECT,
      properties: { order_id: { type: Type.STRING } },
    },
  },
];

function getScope(supplierId?: string | null) {
  if (supplierId) {
    return {
      where: `(supplier_id = ? OR LOWER(supplier_name) = (SELECT LOWER(name) FROM suppliers WHERE id = ?))`,
      params: [supplierId, supplierId],
    };
  }
  return { where: '1=1', params: [] as string[] };
}

export function executeReceiverTool(
  name: string,
  args: Record<string, unknown>,
  user?: AuthUser
): Record<string, unknown> {
  const supId = user?.supplier_id || 'SUP-01';
  const scope = getScope(supId);

  if (name === 'get_incoming_orders') {
    const reqStatus = String(args.status || '').trim();
    const rows = db
      .prepare(`SELECT id, brand, item_name, quantity, unit, status, total_amount, created_at FROM purchase_requests WHERE ${scope.where} ORDER BY created_at DESC LIMIT 30`)
      .all(...scope.params) as Array<Record<string, unknown>>;
    const filtered = !reqStatus || reqStatus === 'all'
      ? rows.filter((r) => r.status === 'Sent' || r.status === 'Confirmed')
      : rows.filter((r) => String(r.status).toLowerCase() === reqStatus.toLowerCase());
    return { count: filtered.length, orders: filtered.slice(0, 10) };
  }

  if (name === 'get_dispatch_queue') {
    const rows = db
      .prepare(`SELECT id, brand, item_name, quantity, unit, status, expected_delivery_time, delivery_otp FROM purchase_requests WHERE ${scope.where} AND status IN ('Accepted', 'Dispatched') ORDER BY updated_at DESC LIMIT 20`)
      .all(...scope.params) as Array<Record<string, unknown>>;
    return {
      readyForDispatch: rows.filter((r) => r.status === 'Accepted').length,
      outForDelivery: rows.filter((r) => r.status === 'Dispatched').length,
      orders: rows.slice(0, 10),
    };
  }

  if (name === 'update_order_status') {
    const orderId = String(args.order_id || '').trim().toUpperCase();
    const nextStatus = String(args.next_status || '').trim();
    if (!orderId || !['Accepted', 'Dispatched', 'Delivered'].includes(nextStatus)) {
      return { executed: false, error: 'Valid order_id and next_status (Accepted, Dispatched, Delivered) are required.' };
    }
    const existing = db.prepare(`SELECT * FROM purchase_requests WHERE id = ?`).get(orderId) as Record<string, unknown> | undefined;
    if (!existing) return { executed: false, error: `Order ${orderId} not found.` };
    if (args.confirmed !== true) {
      return {
        executed: false,
        requires_confirmation: true,
        pending_action: { order_id: orderId, next_status: nextStatus },
        message: `Confirm updating order ${orderId} (${existing.brand} ${existing.item_name} ${existing.quantity} ${existing.unit}) to ${nextStatus}?`,
      };
    }

    const now = new Date().toISOString();
    const eta = String(args.expected_delivery_time || existing.expected_delivery_time || 'Within 4 hours').trim();
    const otp = String(existing.delivery_otp || Math.floor(1000 + Math.random() * 9000));
    if (nextStatus === 'Accepted') {
      db.prepare(`UPDATE purchase_requests SET status = 'Accepted', accepted_at = ?, expected_delivery_time = ?, updated_at = ? WHERE id = ?`).run(now, eta, now, orderId);
    } else if (nextStatus === 'Dispatched') {
      db.prepare(`UPDATE purchase_requests SET status = 'Dispatched', delivery_otp = ?, dispatched_at = ?, expected_delivery_time = ?, updated_at = ? WHERE id = ?`).run(otp, now, eta, now, orderId);
    } else {
      db.prepare(`UPDATE purchase_requests SET status = 'Delivered', delivery_otp = ?, delivered_at = ?, updated_at = ? WHERE id = ?`).run(otp, now, now, orderId);
    }
    const updated = db.prepare(`SELECT * FROM purchase_requests WHERE id = ?`).get(orderId) as Record<string, unknown>;
    logActivity({
      eventType: `order_${nextStatus.toLowerCase()}`,
      title: `Order ${nextStatus}: ${orderId}`,
      details: `${existing.supplier_name} marked ${orderId} as ${nextStatus}`,
      requestId: orderId,
    });
    createNotification({
      targetRole: 'shopkeeper',
      eventType: `order_${nextStatus.toLowerCase()}`,
      title: `Order ${nextStatus}: ${orderId}`,
      message: `${existing.supplier_name} updated ${existing.item_name} to ${nextStatus}.`,
      requestId: orderId,
    });
    emitRealtimeEvent('order_updated', { request: updated });
    return { executed: true, order_id: orderId, status: nextStatus, otp: nextStatus === 'Dispatched' ? otp : undefined };
  }

  if (name === 'get_receiver_inventory') {
    const q = String(args.query || '').trim().toLowerCase();
    const rows = db
      .prepare(`SELECT sc.id, sc.brand, sc.product_name, sc.pack_size, sc.unit, sc.purchase_rate, sc.moq, i.quantity as shop_qty, i.min_stock FROM supplier_catalog sc LEFT JOIN inventory i ON sc.inventory_id = i.id WHERE sc.supplier_id = ? LIMIT 40`)
      .all(supId) as Array<Record<string, unknown>>;
    const matched = q ? rows.filter((r) => `${r.brand} ${r.product_name}`.toLowerCase().includes(q)) : rows;
    return { count: matched.length, items: matched.slice(0, 10) };
  }

  if (name === 'get_shop_balances') {
    const fin = getFinancialReport('receiver', supId);
    const pendingOrders = fin.orderBalances.filter((o) => o.payment_status !== 'Paid');
    return {
      totalCollections: fin.totalCollections,
      pendingReceivables: fin.pendingPaymentsTotal,
      pendingOrders: pendingOrders.slice(0, 8),
    };
  }

  if (name === 'get_payment_history') {
    const status = String(args.status || 'all');
    const list = listPayments({ role: 'receiver', supplierId: supId, status });
    return { count: list.length, payments: list.slice(0, 10) };
  }

  if (name === 'record_payment_received') {
    const amt = Number(args.amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) {
      return { executed: false, error: 'Provide a valid positive payment amount.' };
    }
    if (args.confirmed !== true) {
      return {
        executed: false,
        requires_confirmation: true,
        pending_action: { amount: amt, order_id: args.order_id, payment_method: args.payment_method || 'Cash' },
        message: `Confirm recording received payment of ₹${amt} via ${args.payment_method || 'Cash'}${args.order_id ? ` for ${args.order_id}` : ''}?`,
      };
    }
    const res = recordPayment({
      role: 'receiver',
      user,
      purchase_request_id: args.order_id ? String(args.order_id) : undefined,
      amount: amt,
      payment_method: args.payment_method ? String(args.payment_method) : 'Cash',
      status: 'Completed',
      reference_number: args.reference_number ? String(args.reference_number) : '',
      notes: 'Recorded via Receiver Voice Assistant',
    });
    return { executed: res.ok, payment: res.payment, error: res.error };
  }

  if (name === 'get_delivery_status') {
    const oid = String(args.order_id || '').trim().toUpperCase();
    if (oid) {
      const row = db.prepare(`SELECT id, item_name, quantity, unit, status, expected_delivery_time FROM purchase_requests WHERE id = ?`).get(oid);
      return row ? { order: row } : { error: `Order ${oid} not found.` };
    }
    const rows = db
      .prepare(`SELECT id, item_name, quantity, unit, status, expected_delivery_time FROM purchase_requests WHERE ${scope.where} AND status IN ('Dispatched', 'Delivered') ORDER BY updated_at DESC LIMIT 8`)
      .all(...scope.params);
    return { deliveries: rows };
  }

  return { error: `Tool "${name}" is not available in Receiver portal.` };
}

const receiverMem = new Map<string, Content[]>();

export async function runReceiverAgentTurn(params: {
  text: string;
  sessionId: string;
  user?: AuthUser;
  confirmed?: boolean;
}) {
  const t0 = Date.now();
  const cleanText = params.text.trim();
  const apiKey = getGeminiApiKey();
  const detectedLang = detectLanguageFromText(cleanText);
  const langCode = getSetting('auto_language_detect') === 'false'
    ? (getSetting('spoken_language') || getSetting('ui_language') || 'en-IN')
    : detectedLang;
  const langMeta = resolveLanguageOption(langCode);
  const trace: Array<{ tool: string; args: Record<string, unknown>; result: Record<string, unknown> }> = [];
  let reply = '';
  let mode: 'live' | 'demo' = apiKey ? 'live' : 'demo';

  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const model = getSetting('reasoning_model') || 'gemini-2.5-flash';
      const hist = receiverMem.get(params.sessionId) || [];
      const turnContents: Content[] = [...hist.slice(-6), { role: 'user', parts: [{ text: cleanText }] }];
      const sysInst = `You are VyapaarVoice Supplier AI Assistant for wholesale godown/mill "${params.user?.org_name || 'Sri Traders'}".
Always reply concisely in ${langMeta?.name || 'English'} (${langMeta?.code || langCode}) matching the user's message language. Never transliterate English into Kannada/Telugu script.
Use your tools strictly for Supplier/Receiver data (incoming orders, dispatch queue, stock, shop balances, payments). Never invent figures.
Ask explicit confirmation (confirmed=false first) before accepting/dispatching orders or recording payments unless the user explicitly confirmed.`;

      let resp = await ai.models.generateContent({
        model,
        contents: turnContents,
        config: { systemInstruction: sysInst, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }, tools: [{ functionDeclarations: receiverToolDeclarations }] },
      });

      for (let i = 0; i < 3; i++) {
        const calls = resp.functionCalls;
        if (!calls || calls.length === 0) {
          reply = (resp.text || '').trim();
          break;
        }
        const parts = calls.map((fc) => {
          const toolArgs = { ...(fc.args || {}) } as Record<string, unknown>;
          if (params.confirmed && (fc.name === 'update_order_status' || fc.name === 'record_payment_received')) {
            toolArgs.confirmed = true;
          }
          const result = executeReceiverTool(fc.name!, toolArgs, params.user);
          trace.push({ tool: fc.name!, args: toolArgs, result });
          return { functionResponse: { name: fc.name!, response: result } };
        });
        const candidateContent = resp.candidates?.[0]?.content;
        if (candidateContent) turnContents.push(candidateContent);
        turnContents.push({ role: 'user', parts });
        resp = await ai.models.generateContent({
          model,
          contents: turnContents,
          config: { systemInstruction: sysInst, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL }, tools: [{ functionDeclarations: receiverToolDeclarations }] },
        });
      }
      if (!reply) reply = (resp.text || '').trim() || 'Done.';
      receiverMem.set(params.sessionId, [...turnContents.slice(-6), { role: 'model', parts: [{ text: reply }] }]);
    } catch {
      mode = 'demo';
    }
  }

  if (!reply) {
    // Deterministic Receiver Fallback using real SQLite Receiver data
    const lower = cleanText.toLowerCase();
    const prMatch = cleanText.match(/PR-\d+/i);
    if (lower.includes('accept') && prMatch) {
      const r = executeReceiverTool('update_order_status', { order_id: prMatch[0].toUpperCase(), next_status: 'Accepted', confirmed: Boolean(params.confirmed) }, params.user);
      trace.push({ tool: 'update_order_status', args: { order_id: prMatch[0].toUpperCase(), next_status: 'Accepted' }, result: r });
      reply = r.executed ? `Order ${prMatch[0].toUpperCase()} accepted.` : String(r.message || r.error);
    } else if (lower.includes('dispatch') || lower.includes('ready for dispatch')) {
      const r = executeReceiverTool('get_dispatch_queue', {}, params.user);
      trace.push({ tool: 'get_dispatch_queue', args: {}, result: r });
      reply = `${r.readyForDispatch} orders ready for dispatch, ${r.outForDelivery} out for delivery.`;
    } else if (lower.includes('record') && lower.includes('payment')) {
      const amtMatch = cleanText.match(/(\d+(?:\.\d+)?)/);
      const r = executeReceiverTool('record_payment_received', { amount: amtMatch ? Number(amtMatch[1]) : 0, confirmed: Boolean(params.confirmed) }, params.user);
      trace.push({ tool: 'record_payment_received', args: { amount: amtMatch ? Number(amtMatch[1]) : 0 }, result: r });
      reply = r.executed ? `Recorded payment ₹${amtMatch?.[1]} (${(r.payment as Record<string, unknown>)?.id}).` : String(r.message || r.error);
    } else if (lower.includes('pending') && lower.includes('payment') || lower.includes('revenue') || lower.includes('balance') || lower.includes('collection')) {
      const r = executeReceiverTool('get_shop_balances', {}, params.user);
      trace.push({ tool: 'get_shop_balances', args: {}, result: r });
      reply = `Total collections: ₹${r.totalCollections}. Pending receivables: ₹${r.pendingReceivables}.`;
    } else if (lower.includes('stock') || lower.includes('restock') || lower.includes('rice')) {
      const r = executeReceiverTool('get_receiver_inventory', { query: lower.includes('rice') ? 'rice' : '' }, params.user);
      trace.push({ tool: 'get_receiver_inventory', args: {}, result: r });
      const items = (r.items as Array<Record<string, unknown>>) || [];
      reply = items.length > 0 ? items.slice(0, 4).map((i) => `${i.brand} ${i.product_name}: ${i.shop_qty ?? 0} ${i.unit}`).join('; ') : 'No matching catalogue items.';
    } else if (lower.includes('deliver')) {
      const r = executeReceiverTool('get_delivery_status', { order_id: prMatch?.[0] }, params.user);
      trace.push({ tool: 'get_delivery_status', args: {}, result: r });
      const d = (r.deliveries as Array<Record<string, unknown>>) || [];
      reply = d.length > 0 ? `Deliveries: ${d.slice(0, 4).map((x) => `${x.id} (${x.status})`).join(', ')}` : 'No active deliveries today.';
    } else {
      const r = executeReceiverTool('get_incoming_orders', { status: 'Sent' }, params.user);
      trace.push({ tool: 'get_incoming_orders', args: { status: 'Sent' }, result: r });
      const list = (r.orders as Array<Record<string, unknown>>) || [];
      reply = list.length > 0
        ? `Incoming orders (${list.length}): ${list.slice(0, 4).map((o) => `${o.id} ${o.item_name} (${o.quantity} ${o.unit})`).join('; ')}`
        : 'No incoming orders waiting for acceptance right now.';
    }
  }

  return {
    mode,
    role: 'receiver',
    sessionId: params.sessionId,
    detectedLanguage: langCode,
    reply,
    toolTrace: trace,
    latencyMetrics: { totalMs: Date.now() - t0, toolExecMs: 0, dbExecMs: 0 },
  };
}
