import { GoogleGenAI, Modality, ThinkingLevel, type Content } from '@google/genai';
import { INDIAN_LANGUAGES, resolveLanguageOption } from './catalog.js';
import { db, getGeminiApiKey, getSetting } from './db.js';
import { extractPackSizeFromText, matchProductDeterministically } from './productMatcher.js';
import { detectLanguageFromText, executeTool, vyapaarToolDeclarations } from './tools.js';

export interface SessionMemory {
  lastMentionedItem?: string;
  lastListedItems?: string[];
  activeRequestId?: string | null;
  history: Content[];
}

const sessionStore = new Map<string, SessionMemory>();

function getMemory(sessionId: string): SessionMemory {
  let mem = sessionStore.get(sessionId);
  if (!mem) {
    mem = { history: [] };
    sessionStore.set(sessionId, mem);
  }
  return mem;
}

const SAMPLE_BY_LANG: Record<string, string> = {
  'te-IN': 'నమస్కారం! నేను వ్యాపార్ వాయిస్ AI, మీ కిరాణా దుకాణం స్టాక్ మరియు ఆర్డర్‌లను సహాయం చేయడానికి సిద్ధంగా ఉన్నాను.',
  'hi-IN': 'नमस्कार! मैं व्यापारवॉयस AI हूँ, आपकी किराना दुकान के स्टॉक और ऑर्डर संभालने के लिए तैयार हूँ।',
  'ta-IN': 'வணக்கம்! நான் வியாபார் வாய்ஸ் AI, உங்கள் கடை சரக்கு மற்றும் ஆர்டர்களை நிர்வகிக்க தயாராக இருக்கிறேன்.',
  'kn': 'ನಮಸ್ಕಾರ! ನಾನು ವ್ಯಾಪಾರ್ ವಾಯ್ಸ್ AI, ನಿಮ್ಮ ಅಂಗಡಿಯ ಸ್ಟಾಕ್ ಮತ್ತು ಆರ್ಡರ್‌ಗಳನ್ನು ನಿರ್ವಹಿಸಲು ಸಿದ್ಧವಾಗಿದ್ದೇನೆ.',
  'ml': 'നമസ്കാരം! ഞാൻ വ്യാപാർ വോയ്‌സ് AI ആണ്, നിങ്ങളുടെ കടയിലെ സ്റ്റോക്കും ഓർഡറുകളും കൈകാര്യം ചെയ്യാൻ തയ്യാറാണ്.',
};

export async function generateVoicePreviewAudio(
  voiceName: string,
  sampleText?: string,
  languageCode?: string
): Promise<{ audioBase64: string; mimeType: string; voiceName: string; languageCode: string } | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const lang = languageCode || getSetting('spoken_language') || getSetting('default_language') || 'te-IN';
  const langMeta = resolveLanguageOption(lang);
  const langLabel = langMeta ? `${langMeta.name} (${langMeta.code})` : lang;
  const ai = new GoogleGenAI({ apiKey });
  const text =
    sampleText ||
    SAMPLE_BY_LANG[lang] ||
    `Namaskaram! I am VyapaarVoice AI speaking in the ${voiceName} voice. Ready to manage your shop inventory and orders.`;

  const liveModel = getSetting('live_model') || 'gemini-2.5-flash-native-audio-preview-12-2025';

  // Primary path: single-turn Gemini Live native audio (opens in ~350ms, supports prebuiltVoiceConfig & Indian languages)
  try {
    const pcmChunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      let sess: Awaited<ReturnType<typeof ai.live.connect>> | null = null;
      const done = (err?: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          sess?.close();
        } catch {
          // ignore
        }
        if (err) reject(err);
        else resolve();
      };
      const timer = setTimeout(() => {
        if (pcmChunks.length > 0) done();
        else done(new Error('Voice preview timed out'));
      }, 12000);

      ai.live
        .connect({
          model: liveModel,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            systemInstruction: {
              parts: [
                {
                  text: `Read the user's message aloud naturally and clearly in ${langLabel}. Speak only the provided message without extra commentary.`,
                },
              ],
            },
          },
          callbacks: {
            onmessage: (msg) => {
              const parts = msg.serverContent?.modelTurn?.parts || [];
              for (const part of parts) {
                if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/pcm')) {
                  pcmChunks.push(Buffer.from(part.inlineData.data, 'base64'));
                }
              }
              if (msg.serverContent?.turnComplete) {
                done();
              }
            },
            onerror: (err) => done(err instanceof Error ? err : new Error('Live preview error')),
          },
        })
        .then((session) => {
          sess = session;
          if (settled) {
            try {
              session.close();
            } catch {
              // ignore
            }
            return;
          }
          session.sendClientContent({
            turns: [{ role: 'user', parts: [{ text }] }],
            turnComplete: true,
          });
        })
        .catch(done);
    });

    if (pcmChunks.length > 0) {
      return {
        audioBase64: Buffer.concat(pcmChunks).toString('base64'),
        mimeType: 'audio/L16;codec=pcm;rate=24000',
        voiceName,
        languageCode: lang,
      };
    }
  } catch {
    // Fall through to TTS fallback
  }

  // Fallback path with bounded 6s timeout
  try {
    const res = await ai.models.generateContent({
      model: 'gemini-2.5-flash-preview-tts',
      contents: text,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
        abortSignal: AbortSignal.timeout(6000),
      },
    });
    const parts = res.candidates?.[0]?.content?.parts || [];
    const audioPart = parts.find((p) => Boolean(p.inlineData?.data));
    if (audioPart?.inlineData?.data) {
      return {
        audioBase64: audioPart.inlineData.data,
        mimeType: audioPart.inlineData.mimeType || 'audio/L16;codec=pcm;rate=24000',
        voiceName,
        languageCode: lang,
      };
    }
  } catch {
    // bounded timeout
  }
  return null;
}

export interface AgentTurnOutput {
  mode: 'live' | 'demo';
  speechMode: 'native_live' | 'reasoning_tts_fallback' | 'demo';
  sessionId: string;
  detectedLanguage: string;
  reply: string;
  toolTrace: Array<{ tool: string; args: Record<string, unknown>; result: Record<string, unknown> }>;
  activeRequest: Record<string, unknown> | null;
  pendingSaleDraft: Record<string, unknown> | null;
  preferencesUpdated: Record<string, unknown> | null;
  inventoryChanged: boolean;
  suppliersChanged: boolean;
  receiversChanged: boolean;
  goodsReceivedChanged: boolean;
  voiceSwitchedTo: string | null;
  latencyMetrics: {
    totalMs: number;
    toolExecMs: number;
    dbExecMs: number;
  };
}

export async function runAutonomousAgentTurn(params: {
  text: string;
  sessionId?: string;
  confirmed?: boolean;
}): Promise<AgentTurnOutput> {
  const t0 = Date.now();
  const text = params.text.trim();
  const sessionId = params.sessionId || 'VV-MAIN';
  const mem = getMemory(sessionId);
  const detectedLang = detectLanguageFromText(text);
  const now = new Date().toISOString();

  if (getSetting('save_conversation_history') !== 'false') {
    db.prepare(
      `INSERT INTO voice_transcripts (session_id, role, text, language, mode, created_at) VALUES (?, 'owner', ?, ?, ?, ?)`
    ).run(sessionId, text, detectedLang, getGeminiApiKey() ? 'live' : 'demo', now);
  }

  let latestReq: Record<string, unknown> | null =
    (mem.activeRequestId
      ? (db.prepare('SELECT * FROM purchase_requests WHERE id = ?').get(mem.activeRequestId) as
          | Record<string, unknown>
          | undefined)
      : undefined) ||
    (db
      .prepare(
        `SELECT * FROM purchase_requests WHERE status IN ('Draft', 'Awaiting Confirmation') ORDER BY created_at DESC LIMIT 1`
      )
      .get() as Record<string, unknown> | undefined) ||
    null;

  let latestSaleDraft: Record<string, unknown> | null = (() => {
    const row = db
      .prepare(`SELECT * FROM sale_drafts WHERE status = 'Pending' ORDER BY created_at DESC LIMIT 1`)
      .get() as Record<string, unknown> | undefined;
    if (!row) return null;
    try {
      return { ...row, items: JSON.parse(String(row.items_json || '[]')) };
    } catch {
      return row;
    }
  })();

  let preferencesUpdated: Record<string, unknown> | null = null;
  let inventoryChanged = false;
  let suppliersChanged = false;
  let receiversChanged = false;
  let goodsReceivedChanged = false;
  let voiceSwitchedTo: string | null = null;
  let toolExecMs = 0;
  let dbExecMs = 0;
  const toolTrace: Array<{ tool: string; args: Record<string, unknown>; result: Record<string, unknown> }> = [];

  const apiKey = getGeminiApiKey();
  const preferredSpoken = getSetting('spoken_language') || getSetting('default_language') || 'te-IN';
  const targetLangCode =
    getSetting('auto_language_detect') === 'false'
      ? preferredSpoken
      : detectedLang;
  const langMeta = resolveLanguageOption(targetLangCode) || INDIAN_LANGUAGES[0];

  if (!apiKey) {
    const tTool0 = Date.now();
    const demoReply = runLocalContextFallback(
      text,
      mem,
      {
        sessionId,
        instruction: text,
        isDemoMode: true,
        autonomyConfirmed: params.confirmed,
        onPurchaseUpdated: (r) => {
          latestReq = r;
          mem.activeRequestId = String(r.id);
        },
        onSaleDraftUpdated: (sd) => {
          latestSaleDraft = sd;
        },
        onInventoryUpdated: () => {
          inventoryChanged = true;
        },
        onSuppliersUpdated: () => {
          suppliersChanged = true;
        },
        onReceiversUpdated: () => {
          receiversChanged = true;
        },
        onGoodsReceivedUpdated: () => {
          goodsReceivedChanged = true;
        },
        onPreferencesUpdated: (p) => {
          preferencesUpdated = p;
        },
        onVoiceSwitch: (v) => {
          voiceSwitchedTo = v;
        },
      },
      toolTrace
    );
    toolExecMs = Date.now() - tTool0;
    dbExecMs = toolTrace.reduce((acc, t) => acc + Number(t.result._dbExecMs || 0), 0);

    if (getSetting('save_conversation_history') !== 'false') {
      db.prepare(
        `INSERT INTO voice_transcripts (session_id, role, text, language, mode, created_at) VALUES (?, 'ai', ?, ?, 'demo', ?)`
      ).run(sessionId, demoReply, targetLangCode, new Date().toISOString());
    }

    return {
      mode: 'demo',
      speechMode: 'demo',
      sessionId,
      detectedLanguage: targetLangCode,
      reply: demoReply,
      toolTrace,
      activeRequest: latestReq,
      pendingSaleDraft: latestSaleDraft,
      preferencesUpdated,
      inventoryChanged,
      suppliersChanged,
      receiversChanged,
      goodsReceivedChanged,
      voiceSwitchedTo,
      latencyMetrics: {
        totalMs: Date.now() - t0,
        toolExecMs,
        dbExecMs,
      },
    };
  }

  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_REASONING_MODEL || getSetting('reasoning_model') || 'gemini-3.5-flash-lite';
  const autonomyMode = getSetting('autonomy_mode') || 'trusted';
  const responseStyle = getSetting('response_style') || 'Short';

  const systemInstruction = `You are VyapaarVoice AI, a fast autonomous business manager for Indian kirana shops.
Mode: ${autonomyMode}. Style: ${responseStyle}. Reply Language: ${langMeta.name} (${langMeta.code}).
Rules:
0. LANGUAGE: Always respond in the exact language of the owner's latest message (${langMeta.name}). When the user writes or speaks English, reply strictly in English (never switch to Telugu unless the user wrote/spoke Telugu).
Context: lastItem=${mem.lastMentionedItem || 'none'}, lastList=[${(mem.lastListedItems || []).slice(0, 5).join(', ')}], pendingOrder=${latestReq?.id || 'none'}, pendingSale=${latestSaleDraft?.id || 'none'}.
1. Call the single most appropriate tool immediately; when checking low stock and ordering in one prompt ("stock entha undi? low unte 20 kg order cheyyi"), call search_catalogue then immediately call create_purchase_draft if low.
2. If pendingOrder != none and the owner replies affirmatively ("Avunu", "Avunu confirm", "Yes", "Confirm", "Ok"), ALWAYS call confirm_purchase_order(request_id="${latestReq?.id || ''}", owner_confirmed=true) immediately! If pendingSale != none and the owner replies affirmatively, call confirm_sale(sale_draft_id="${latestSaleDraft?.id || ''}", owner_confirmed=true).
3. For voice Quick Sales ("5 Parle-G packets and 2 kg sugar sold"), call prepare_sale FIRST (never deduct stock before confirmation!) and ask a brief confirmation.
4. For "Today sales entha?" or sales summaries, call get_sales_summary.
5. For exact brand/variant/pack size orders, pass brand, item_name, variant, and pack_size accurately to create_purchase_draft. NEVER substitute another brand or pack size.
6. Never invent stock/prices/FSSAI licences. Never confirm purchases or delete records without explicit confirmation.`;

  const turnContents: Content[] = [...mem.history.slice(-10), { role: 'user', parts: [{ text }] }];
  let reply = '';

  try {
    let response = await ai.models.generateContent({
      model,
      contents: turnContents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        tools: [{ functionDeclarations: vyapaarToolDeclarations }],
      },
    });

    for (let step = 0; step < 3; step++) {
      const calls = response.functionCalls;
      if (!calls || calls.length === 0) break;

      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) turnContents.push(modelContent);

      const tTool0 = Date.now();
      const responseParts = calls.map((fc) => {
        const fcName = fc.name || '';
        const fcArgs = (fc.args as Record<string, unknown>) || {};
        const result = executeTool(fcName, fcArgs, {
          sessionId,
          instruction: text,
          isDemoMode: false,
          autonomyConfirmed: params.confirmed,
          onPurchaseUpdated: (r) => {
            latestReq = r;
            mem.activeRequestId = String(r.id);
          },
          onSaleDraftUpdated: (sd) => {
            latestSaleDraft = sd;
          },
          onInventoryUpdated: () => {
            inventoryChanged = true;
          },
          onSuppliersUpdated: () => {
            suppliersChanged = true;
          },
          onReceiversUpdated: () => {
            receiversChanged = true;
          },
          onGoodsReceivedUpdated: () => {
            goodsReceivedChanged = true;
          },
          onPreferencesUpdated: (p) => {
            preferencesUpdated = p;
          },
          onVoiceSwitch: (v) => {
            voiceSwitchedTo = v;
          },
        });

        dbExecMs += Number(result._dbExecMs || 0);
        if (typeof result.item_name === 'string') mem.lastMentionedItem = result.item_name;
        if (Array.isArray(result.items)) {
          mem.lastListedItems = (result.items as Array<Record<string, unknown>>).map((i) => String(i.name));
        }

        toolTrace.push({ tool: fcName, args: fcArgs, result });
        return {
          functionResponse: {
            name: fcName,
            response: { output: result },
          },
        };
      });
      toolExecMs += Date.now() - tTool0;

      // Fast deterministic single-round response for English CRUD/Draft/UI/Undo operations (avoids redundant 2nd LLM round trip)
      if (step === 0 && targetLangCode === 'en-IN') {
        const directSummary = formatFastToolReply(toolTrace);
        if (directSummary) {
          reply = directSummary;
          break;
        }
      }

      turnContents.push({ role: 'user', parts: responseParts });

      response = await ai.models.generateContent({
        model,
        contents: turnContents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          tools: [{ functionDeclarations: vyapaarToolDeclarations }],
        },
      });
    }

    if (!reply) {
      reply = (response.text || '').trim() || 'Done.';
    }
    const toolNote =
      toolTrace.length > 0 ? `[Tools: ${toolTrace.map((t) => t.tool).join(', ')}] ` : '';
    mem.history.push({ role: 'user', parts: [{ text }] });
    mem.history.push({ role: 'model', parts: [{ text: `${toolNote}${reply}` }] });
    if (mem.history.length > 12) mem.history = mem.history.slice(-12);
  } catch (err) {
    // Seamless Demo Fallback if API quota exhausted, rate-limited, or temporarily unreachable
    const tFallback = Date.now();
    const fallbackReply = runLocalContextFallback(
      text,
      mem,
      {
        sessionId,
        instruction: text,
        isDemoMode: true,
        autonomyConfirmed: params.confirmed,
        onPurchaseUpdated: (r) => {
          latestReq = r;
          mem.activeRequestId = String(r.id);
        },
        onSaleDraftUpdated: (sd) => {
          latestSaleDraft = sd;
        },
        onInventoryUpdated: () => {
          inventoryChanged = true;
        },
        onSuppliersUpdated: () => {
          suppliersChanged = true;
        },
        onReceiversUpdated: () => {
          receiversChanged = true;
        },
        onGoodsReceivedUpdated: () => {
          goodsReceivedChanged = true;
        },
        onPreferencesUpdated: (p) => {
          preferencesUpdated = p;
        },
        onVoiceSwitch: (v) => {
          voiceSwitchedTo = v;
        },
      },
      toolTrace
    );
    toolExecMs += Date.now() - tFallback;
    dbExecMs = toolTrace.reduce((acc, t) => acc + Number(t.result._dbExecMs || 0), 0);
    reply =
      toolTrace.length > 0
        ? `${fallbackReply} [Demo fallback active]`
        : `${fallbackReply} (Live API fallback: ${err instanceof Error ? err.message : 'unavailable'})`;
  }

  if (getSetting('save_conversation_history') !== 'false') {
    db.prepare(
      `INSERT INTO voice_transcripts (session_id, role, text, language, mode, created_at) VALUES (?, 'ai', ?, ?, 'live', ?)`
    ).run(sessionId, reply, targetLangCode, new Date().toISOString());
  }

  return {
    mode: 'live',
    speechMode: langMeta.speechMode,
    sessionId,
    detectedLanguage: targetLangCode,
    reply,
    toolTrace,
    activeRequest: latestReq,
    pendingSaleDraft: latestSaleDraft,
    preferencesUpdated,
    inventoryChanged,
    suppliersChanged,
    receiversChanged,
    goodsReceivedChanged,
    voiceSwitchedTo,
    latencyMetrics: {
      totalMs: Date.now() - t0,
      toolExecMs,
      dbExecMs,
    },
  };
}

function formatFastToolReply(
  trace: AgentTurnOutput['toolTrace']
): string | null {
  if (trace.length !== 1) return null;
  const { tool, result } = trace[0];

  if (result.requires_confirmation && result.message) {
    return String(result.message);
  }
  if (result.exact_match_failed && result.unavailable_message) {
    const alts = Array.isArray(result.alternatives) && result.alternatives.length > 0
      ? ` Available alternatives: ${(result.alternatives as Array<Record<string, unknown>>).map((a) => `${a.brand} ${a.name} (${a.pack_size})`).join(', ')}. Would you like one of these instead?`
      : '';
    return `${result.unavailable_message}${alts}`;
  }
  if (tool === 'create_purchase_draft' && result.created && result.request) {
    const r = result.request as Record<string, unknown>;
    return `Drafted ${r.id}: ${r.quantity} ${r.unit} of ${r.brand} ${r.item_name} (${r.pack_size || ''}${r.total_measure ? `, total ${r.total_measure}` : ''}) from ${r.supplier_name}${r.total_amount ? ` for ₹${r.total_amount}` : ''}. Confirm order?`;
  }
  if (tool === 'update_purchase_draft' && result.updated && result.request) {
    const r = result.request as Record<string, unknown>;
    return `Updated ${r.id}: ${r.quantity} ${r.unit} of ${r.brand} ${r.item_name} (${r.supplier_name}). Confirm order?`;
  }
  if (tool === 'confirm_purchase_order' && result.confirmed && result.request) {
    const r = result.request as Record<string, unknown>;
    return `Confirmed & Sent ${r.id} for ${r.quantity} ${r.unit} of ${r.brand} ${r.item_name} to ${r.supplier_name}. WhatsApp/SMS sent (simulated) & live in Receiver Portal.`;
  }
  if (tool === 'prepare_sale') {
    return result.prepared
      ? String(result.message)
      : String(result.error || 'Could not prepare Quick Sale.');
  }
  if (tool === 'confirm_sale') {
    return result.executed ? String(result.summary) : String(result.error || 'Could not confirm sale.');
  }
  if (tool === 'get_sales_summary') {
    return `Today's sales: ₹${result.today_revenue} across ${result.today_transactions} transactions (${result.today_units} units). This week: ₹${result.week_revenue}.`;
  }
  if (tool === 'record_sale' && result.executed) {
    return `Sale recorded: ${result.sold_qty} ${result.unit} of ${result.brand || ''} ${result.item_name} (₹${result.total_amount}). Remaining stock: ${result.stock_after} ${result.unit}.`.replace(/\s+/g, ' ');
  }
  if ((tool === 'compare_suppliers' || tool === 'find_suppliers') && result.found) {
    const cheap = result.cheapest as Record<string, unknown> | null;
    const fast = result.fastest as Record<string, unknown> | null;
    const smart = result.smart_reorder as Record<string, unknown> | undefined;
    return `${cheap ? `Cheapest: ${cheap.supplier_name} (₹${cheap.purchase_rate}). ` : ''}${fast ? `Fastest: ${fast.supplier_name} (${fast.delivery_hours}h). ` : ''}${smart?.explanation || ''}`.trim();
  }
  if (tool === 'record_khata' && result.executed && result.entry) {
    const e = result.entry as Record<string, unknown>;
    return e.status === 'Settled'
      ? `Settled khata due for ${e.customer_name} (₹${e.amount}).`
      : `Added ₹${e.amount} udhar for ${e.customer_name}.`;
  }
  if (tool === 'generate_invoice' && result.executed && result.invoice) {
    const inv = result.invoice as Record<string, unknown>;
    return `Generated GST invoice ${inv.invoice_no} for ${inv.customer_name} — Total ₹${inv.grand_total} (incl. GST ₹${inv.gst_total}).`;
  }
  if (tool === 'get_weekly_summary' && result.summary_text) {
    return String(result.summary_text);
  }
  if (tool === 'get_demand_forecast') {
    const prods = (result.products as Array<Record<string, unknown>>) || [];
    if (prods.length === 0) {
      return `Insufficient sales history recorded yet for a ${result.period_days}-day forecast. Record more sales via Quick Sale to build demand trends.`;
    }
    const lines = prods.slice(0, 4).map((p) =>
      p.confidence === 'Insufficient Data'
        ? `${p.brand} ${p.name} (Insufficient Data — current stock ${p.current_stock} ${p.unit})`
        : `${p.brand} ${p.name}: est. ${p.predicted_demand} ${p.unit} demand in ${result.period_days}d, stock ${p.current_stock} ${p.unit}, reorder ${p.suggested_reorder_qty} ${p.unit}`
    );
    return `${result.period_days}-Day Demand Forecast: ${lines.join(' · ')}.`;
  }
  if (tool === 'predict_stock') {
    const list = (result.at_risk_items as Array<Record<string, unknown>>) || [];
    if (list.length === 0) {
      return `Next ${result.days_window || 10} days: all tracked items with sales history look healthy.`;
    }
    const summary = list
      .slice(0, 4)
      .map((i) =>
        i.days_remaining !== null
          ? `${i.brand} ${i.name} (${i.days_remaining} days left, stock ${i.current_stock} ${i.unit})`
          : `${i.brand} ${i.name} (stock ${i.current_stock} ${i.unit}, below min ${i.min_stock})`
      )
      .join(', ');
    return `${list.length} item${list.length === 1 ? '' : 's'} at stock-out risk: ${summary}.`;
  }
  if (tool === 'get_order_status') {
    if (result.order) {
      const o = result.order as Record<string, unknown>;
      return `Order ${o.id} (${o.brand} ${o.item_name}, ${o.quantity} ${o.unit} from ${o.supplier_name}) is currently "${o.status}".`;
    }
    const list = (result.orders as Array<Record<string, unknown>>) || [];
    if (list.length === 0) return 'No purchase orders found.';
    return `Latest orders: ${list.slice(0, 3).map((o) => `${o.id} (${o.item_name}: ${o.status})`).join(', ')}.`;
  }
  if ((tool === 'add_inventory_item' || tool === 'adjust_stock') && result.executed) {
    return `Done! ${result.brand || ''} ${result.item_name} (${result.pack_size || ''}) stock is now ${result.quantity} ${result.unit}.`.replace(/\s+/g, ' ');
  }
  if (tool === 'customize_ui_or_settings' && result.executed && result.changed) {
    const c = result.changed as Record<string, unknown>;
    if (c.theme_mode) return `Switched dashboard theme to ${c.theme_mode} mode.`;
    if (c.accent_colour) return `Updated accent colour to ${c.accent_colour}.`;
    if (c.voice_name) return `Switched AI voice to ${c.voice_name}.`;
    return `Updated preferences (${Object.keys(c).join(', ')}).`;
  }
  if (tool === 'record_goods_received' && result.executed && result.grn) {
    const g = result.grn as Record<string, unknown>;
    return `Recorded ${g.id} (${g.status}): accepted ${result.accepted_qty} ${g.unit} of ${g.brand} ${g.item_name}. Stock updated from ${result.stock_before} to ${result.stock_after}.`;
  }
  if (tool === 'manage_receiver' && result.executed) {
    if (result.default_receiver) {
      const r = result.default_receiver as Record<string, unknown>;
      return `Default receiver set to ${r.receiver_name} (${r.shop_name}, ${r.city}).`;
    }
    if (result.receiver && result.request) {
      const rec = result.receiver as Record<string, unknown>;
      const req = result.request as Record<string, unknown>;
      return `Delivery receiver for ${req.id} set to ${rec.receiver_name} (${rec.city}).`;
    }
  }
  if (tool === 'undo_last_action') {
    return result.undone ? `Undid action: ${result.reversed}` : String(result.error || 'Nothing to undo.');
  }
  return null;
}

function runLocalContextFallback(
  text: string,
  mem: SessionMemory,
  ctx: Parameters<typeof executeTool>[2],
  trace: AgentTurnOutput['toolTrace']
): string {
  const lower = text.toLowerCase();
  const call = (tool: string, args: Record<string, unknown>) => {
    const result = executeTool(tool, args, ctx);
    trace.push({ tool, args, result });
    return result;
  };

  if (/\b(undo|reverse|restore)\b/i.test(lower)) {
    const res = call('undo_last_action', {});
    return res.undone ? `Undid action: ${res.reversed}` : String(res.error || 'Nothing to undo.');
  }
  if (/\bdark\b/i.test(lower)) {
    call('customize_ui_or_settings', { theme_mode: 'dark' });
    return 'Dashboard switched to dark Liquid Glass mode.';
  }
  if (/\bsystem\b/i.test(lower) && /\b(mode|theme)\b/i.test(lower)) {
    call('customize_ui_or_settings', { theme_mode: 'system' });
    return 'Dashboard theme set to System Default.';
  }
  if (/\blight\b/i.test(lower) && /\b(mode|theme|dashboard)\b/i.test(lower)) {
    call('customize_ui_or_settings', { theme_mode: 'light' });
    return 'Dashboard switched to light Liquid Glass mode.';
  }
  if (/\blavender\b/i.test(lower)) {
    call('customize_ui_or_settings', { accent_colour: 'lavender' });
    return 'Website accent theme updated to lavender.';
  }
  if (/\b(demand|festival|ekkuva|pettu|7 days ki|rice order cheyyali)\b/i.test(lower)) {
    const period = lower.includes('30') ? 30 : lower.includes('14') ? 14 : 7;
    const itemHint = lower.includes('rice') || lower.includes('biyyam') ? 'Sona Masoori Rice' : undefined;
    const focus = lower.includes('festival') ? 'replenish' : lower.includes('ekkuva') ? 'increasing' : 'all';
    const res = call('get_demand_forecast', { period_days: period, item_name: itemHint, focus });
    const prods = (res.products as Array<Record<string, unknown>>) || [];
    if (prods.length === 0) {
      return 'Historical sales history inka takkuva ga undi. Quick Sale lo konni sales record cheste accurate forecast vastundi.';
    }
    if (itemHint && prods[0]) {
      const p = prods[0];
      return `${p.brand} ${p.name}: Next ${period} days predicted demand ${p.predicted_demand} ${p.unit} (avg ${p.estimated_daily_demand}/day). Current stock ${p.current_stock} ${p.unit}, confirmed incoming ${p.confirmed_incoming_stock} ${p.unit}, safety ${p.safety_stock} ${p.unit} -> Suggested reorder: ${p.suggested_reorder_qty} ${p.unit} (${p.confidence} confidence).`;
    }
    return `Next ${period} days top demand items: ${prods
      .slice(0, 4)
      .map((p) => `${p.name} (need ${p.predicted_demand} ${p.unit}, reorder ${p.suggested_reorder_qty} ${p.unit})`)
      .join(', ')}.`;
  }
  if (/\b(next week|ayipoye|run out|predict|forecast|shortage chance)\b/i.test(lower)) {
    const res = call('predict_stock', { days: 10 });
    const list = (res.at_risk_items as Array<Record<string, unknown>>) || [];
    if (list.length === 0) {
      return 'Next 10 days lo stock-out risk unna items levu — anni healthy ga unnayi.';
    }
    const itemsStr = list
      .slice(0, 4)
      .map((i) =>
        i.days_remaining !== null
          ? `${i.brand} ${i.name} (~${i.days_remaining} days, ${i.current_stock} ${i.unit})`
          : `${i.brand} ${i.name} (${i.current_stock} ${i.unit}, low)`
      )
      .join(', ');
    return `Next week stock-out chance unna ${list.length} items: ${itemsStr}. Reorder suggestions Smart Stock Prediction tab lo ready unnayi.`;
  }
  if (/\b(order status|track order|my orders)\b/i.test(lower)) {
    const idM = text.match(/\bPR-\d+\b/i);
    const res = call('get_order_status', idM ? { order_id: idM[0] } : {});
    if (res.order) {
      const o = res.order as Record<string, unknown>;
      return `Order ${o.id} (${o.item_name}, ${o.supplier_name}) status: ${o.status}.`;
    }
    const orders = (res.orders as Array<Record<string, unknown>>) || [];
    return orders.length
      ? `Recent orders: ${orders.slice(0, 3).map((o) => `${o.id} ${o.item_name} (${o.status})`).join(', ')}.`
      : 'No purchase orders found yet.';
  }
  if (/\b(weekly summary|summary of week|this week)\b/i.test(lower)) {
    const res = call('get_weekly_summary', {});
    return String(res.summary_text || 'Weekly summary ready.');
  }
  if (/\b(bill|invoice|gst)\b/i.test(lower)) {
    const res = call('generate_invoice', { customer_name: 'Walk-in Customer' });
    if (res.executed && res.invoice) {
      const inv = res.invoice as Record<string, unknown>;
      return `Invoice ${inv.invoice_no} ready for ${inv.customer_name} — Grand Total ₹${inv.grand_total}.`;
    }
  }
  if (/\b(udhar|khata|credit)\b/i.test(lower)) {
    const amtM = text.match(/(\d+(?:\.\d+)?)/);
    const nameM = text.match(/^([A-Za-z]+)\s+ki/i) || text.match(/for\s+([A-Za-z]+)/i);
    if (/\b(list|show|dues|pending)\b/i.test(lower)) {
      const res = call('record_khata', { action: 'list' });
      return `Pending khata dues: ₹${res.pending_total} across ${res.count} entries.`;
    }
    const res = call('record_khata', {
      action: /\b(paid|settled|clear)\b/i.test(lower) ? 'settle' : 'add',
      customer_name: nameM ? nameM[1] : 'Ramesh',
      amount: amtM ? Number(amtM[1]) : 200,
    });
    if (res.executed && res.entry) {
      const e = res.entry as Record<string, unknown>;
      return `Khata updated: ${e.customer_name} ₹${e.amount} (${e.status}).`;
    }
    return String(res.error || 'Could not update khata.');
  }
  if (/\b(daily|today)\b.*\b(summary|report)\b|ఈరోజు వ్యాపార సారాంశం|వ్యాపార సారాంశం/i.test(lower)) {
    const sum = call('get_daily_summary', {});
    return `Daily Summary (${sum.date}): Sales ₹${sum.totalSales} (${sum.billCount} bills) · Cash ₹${sum.cashCollections} · UPI ₹${sum.upiCollections} · Pending ₹${sum.pendingPayments} · Low stock: ${sum.lowStockCount} · Expiring soon: ${sum.expiringSoonCount}.`;
  }
  if (/\b(today|daily|weekly)\b/i.test(lower) && /\b(sale|sales)\b/i.test(lower)) {
    const res = call('get_sales_summary', {});
    return `Today's sales: ₹${res.today_revenue} (${res.today_transactions} bills, ${res.today_units} units). This week: ₹${res.week_revenue}.`;
  }

  // Smart Billing & Batch Multi-Customer Voice Entry (English, Telugu, Tanglish + Price-based matching)
  const WORD_NUMS: Record<string, number> = {
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    okati: 1, rendu: 2, mudu: 3, moodu: 3, nalugu: 4, aidu: 5, aaru: 6, edu: 7, enimidi: 8, tommidi: 9, padi: 10,
    ఒక: 1, ఒకటి: 1, ఒక్క: 1, రెండు: 2, మూడు: 3, నాలుగు: 4, ఐదు: 5, పది: 10,
  };
  const TELUGU_ITEM_SYNONYMS: Array<[RegExp, string]> = [
    [/సబ్బులు|సబ్బు|sabbu|soap/gi, 'soap'],
    [/షాంపూలు|షాంపూ|shampoo|sachet/gi, 'shampoo'],
    [/బిస్కెట్లు|బిస్కెట్|biscuit/gi, 'biscuit'],
    [/పాలు|milk/gi, 'milk'],
    [/చక్కెర|పపంచదార|panchadara|sugar/gi, 'sugar'],
    [/బియ్యం|biyyam|rice/gi, 'rice'],
  ];
  const parseSaleSegment = (rawSeg: string): Array<Record<string, unknown>> => {
    const out: Array<Record<string, unknown>> = [];
    const clauses = rawSeg.split(/\s+and\s+|,\s*|మరియు/i).map((c) => c.trim()).filter(Boolean);
    for (const clause of clauses) {
      let norm = clause;
      for (const [rx, eng] of TELUGU_ITEM_SYNONYMS) norm = norm.replace(rx, ` ${eng} `);
      for (const [word, n] of Object.entries(WORD_NUMS)) {
        norm = norm.replace(new RegExp(`(^|\\s)${word}(\\s|$)`, 'gi'), `$1${n}$2`);
      }
      const priceM = norm.match(/(?:₹\s*(\d+)|(\d+)\s*(?:rupees|rupee|rs|రూపాయల|రూపాయి))/i);
      const unitPriceHint = priceM ? Number(priceM[1] || priceM[2]) : undefined;
      const withoutPrice = priceM ? norm.replace(priceM[0], ' ') : norm;
      const qtyM = withoutPrice.match(/(\d+(?:\.\d+)?)\s*(kg|packets|packs|l|pcs|pieces)?/i);
      const qty = qtyM ? Number(qtyM[1]) : 1;
      const unitHint = qtyM?.[2] ? qtyM[2] : undefined;
      let prodText = withoutPrice
        .replace(/(\d+(?:\.\d+)?)\s*(kg|packets|packs|l|pcs|pieces)?/i, ' ')
        .replace(/\b(calculate|the|bill|total|sold|sale|bought|add|ammanu|ichanu|cheyyi|cheyyandi|అమ్మకానికి|చేర్చు|చేర్చండి|first|second|customer|packet|sachets)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!prodText) prodText = withoutPrice;

      if (unitPriceHint) {
        out.push({ item_name: prodText, quantity: qty, unit: unitHint, unit_price_hint: unitPriceHint });
        continue;
      }
      const m = matchProductDeterministically({ itemName: prodText });
      if (m.matched && m.product) {
        out.push({
          brand: String(m.product.brand),
          item_name: String(m.product.name),
          quantity: qty,
          unit: unitHint || String(m.product.unit),
        });
      }
    }
    return out;
  };

  if (/\bfirst customer\b.*\bsecond customer\b/i.test(lower)) {
    const firstMatch = text.match(/first customer\s*(?:bought|took|:)?\s*([^.]+)/i);
    const secondMatch = text.match(/second customer\s*(?:bought|took|:)?\s*([^.]+)/i);
    const drafts: string[] = [];
    if (firstMatch) {
      const items1 = parseSaleSegment(firstMatch[1]);
      if (items1.length > 0) {
        const d1 = call('prepare_sale', { items: items1, customer_name: 'Customer 1' });
        if (d1.prepared) drafts.push(`Customer 1 (${d1.sale_draft_id}): ₹${(d1.draft as Record<string, unknown>).total_amount}`);
      }
    }
    if (secondMatch) {
      const items2 = parseSaleSegment(secondMatch[1]);
      if (items2.length > 0) {
        const d2 = call('prepare_sale', { items: items2, customer_name: 'Customer 2' });
        if (d2.prepared) drafts.push(`Customer 2 (${d2.sale_draft_id}): ₹${(d2.draft as Record<string, unknown>).total_amount}`);
      }
    }
    if (drafts.length > 0) {
      return `Created ${drafts.length} separate customer bill drafts: ${drafts.join(' | ')}. Review and confirm each bill separately.`;
    }
  }

  if (/\b(sold|sale|ichanu|ammanu|calculate.*bill|rupees|rupee|soaps|shampoos)\b|అమ్మకానికి|చేర్చు|సబ్బులు|షాంపూలు/i.test(text)) {
    const custM = text.match(/^([A-Za-z]+)\s+ki\b/i);
    const parsedItems = parseSaleSegment(text);
    if (parsedItems.length > 0) {
      const res = call('prepare_sale', {
        items: parsedItems,
        customer_name: custM ? custM[1] : 'Walk-in Customer',
      });
      return res.prepared ? String(res.message) : String(res.error || 'Could not prepare sale.');
    }
  }
  if (/\b(cheaper|fastest|compare)\b/i.test(lower)) {
    const pref = lower.includes('fast') ? 'fastest' : 'cheapest';
    const itemHint = mem.lastMentionedItem || 'Sona Masoori Rice';
    const comp = call('compare_suppliers', { item_name: itemHint, preference: pref });
    if (comp.found && comp.recommended) {
      const rec = comp.recommended as Record<string, unknown>;
      call('update_purchase_draft', { supplier_name: String(rec.supplier_name) });
      return `Switched to ${pref} supplier: ${rec.supplier_name} (₹${rec.purchase_rate}, ${rec.delivery_hours}h delivery). Confirm order?`;
    }
  }
  if (/\b(cancel)\b/i.test(lower)) {
    const res = call('cancel_purchase_draft', {});
    return res.cancelled ? `Cancelled draft ${(res.request as Record<string, unknown>).id}.` : String(res.error || 'No pending draft.');
  }
  if (/\b(change|cheyyi|marchu)\b/i.test(lower) && /\d+/.test(lower) && !/\b(order|rice|stock)\b/i.test(lower)) {
    const qM = text.match(/(\d+(?:\.\d+)?)/);
    if (qM) {
      const res = call('update_purchase_draft', { quantity: Number(qM[1]) });
      if (res.updated && res.request) {
        const r = res.request as Record<string, unknown>;
        return `Updated ${r.id} to ${r.quantity} ${r.unit} ${r.item_name}. Confirm order?`;
      }
    }
  }
  if (/\b(entha|stock|check)\b/i.test(lower) && /\b(rice|biyyam)\b/i.test(lower)) {
    const invRes = call('search_catalogue', { query: 'Sona Masoori Rice' });
    const rice = (invRes.items as Array<Record<string, unknown>>)?.[0];
    if (rice) {
      mem.lastMentionedItem = String(rice.name);
      if (/\b(order|cheyyi|unte)\b/i.test(lower)) {
        const qtyM = text.match(/(\d+(?:\.\d+)?)\s*kg/i);
        const orderQty = qtyM ? Number(qtyM[1]) : 20;
        if (Number(rice.quantity) < Number(rice.min_stock)) {
          const draftRes = call('create_purchase_draft', {
            brand: String(rice.brand),
            item_name: String(rice.name),
            variant: String(rice.variant || ''),
            pack_size: String(rice.pack_size || '1 kg'),
            quantity: orderQty,
            unit: String(rice.unit || 'kg'),
          });
          if (draftRes.created && draftRes.request) {
            const r = draftRes.request as Record<string, unknown>;
            return `${rice.quantity} ${rice.unit} left, minimum ${rice.min_stock}. ${r.supplier_name} ki ${r.quantity} ${r.unit} rice request (${r.id}) ready. Confirm cheyyana?`;
          }
        }
      }
      return `${rice.name} stock is ${rice.quantity} ${rice.unit} (minimum ${rice.min_stock} ${rice.unit}).`;
    }
  }
  if (/\b(low[- ]?stock|running low|thakkuva|shortage)\b/i.test(lower)) {
    const res = call('search_catalogue', { query: 'low' });
    const items = (res.items as Array<Record<string, unknown>>) || [];
    mem.lastListedItems = items.map((i) => String(i.name));
    if (items.length === 0) return 'No items are currently low on stock.';
    return `Low-stock items (${res.total_matches}): ${items.slice(0, 5).map((i) => `${i.brand} ${i.name} (${i.quantity} ${i.unit})`).join(', ')}.`;
  }
  if (/\b(avunu|yes|confirm)\b/i.test(lower) && !/\b(change|no|entha)\b/i.test(lower)) {
    const pendingSale = db
      .prepare(`SELECT id FROM sale_drafts WHERE status = 'Pending' ORDER BY created_at DESC LIMIT 1`)
      .get() as { id: string } | undefined;
    const pendingPo = db
      .prepare(`SELECT id FROM purchase_requests WHERE status IN ('Draft', 'Awaiting Confirmation') ORDER BY created_at DESC LIMIT 1`)
      .get() as { id: string } | undefined;
    if (pendingSale && (!pendingPo || mem.lastMentionedItem === undefined)) {
      const sRes = call('confirm_sale', { sale_draft_id: pendingSale.id, owner_confirmed: true });
      return sRes.executed ? String(sRes.summary) : String(sRes.error || 'Could not confirm sale.');
    }
    if (pendingPo) {
      const res = call('confirm_purchase_order', { owner_confirmed: true });
      return res.confirmed
        ? `Confirmed purchase order ${(res.request as Record<string, unknown>).id}.`
        : String(res.error || 'No pending order to confirm.');
    }
    if (pendingSale) {
      const sRes = call('confirm_sale', { sale_draft_id: pendingSale.id, owner_confirmed: true });
      return sRes.executed ? String(sRes.summary) : String(sRes.error || 'Could not confirm sale.');
    }
    return 'Nothing pending to confirm right now.';
  }
  if (/\b(order|purchase|draft)\b/i.test(lower)) {
    const qtyMatch = text.match(/(\d+(?:\.\d+)?)\s*(packets|packs|kg|l|cans|bottles|jars|boxes)?/i);
    const packSize = extractPackSizeFromText(text);
    const qty = qtyMatch ? Number(qtyMatch[1]) : 5;
    const m = matchProductDeterministically({ itemName: text, packSize });
    if (m.matched && m.product) {
      const res = call('create_purchase_draft', {
        brand: String(m.product.brand),
        item_name: String(m.product.name),
        variant: String(m.product.variant),
        pack_size: String(m.product.pack_size),
        quantity: qty,
        unit: String(m.product.unit),
      });
      if (res.created) {
        const r = res.request as Record<string, unknown>;
        return `Drafted ${r.id}: ${r.quantity} ${r.unit} of ${r.brand} ${r.item_name} (${r.pack_size}) from ${r.supplier_name}. Confirm?`;
      }
      return String(res.unavailable_message || res.error || 'Could not draft.');
    }
    return String(m.unavailableMessage || 'Please specify the exact brand and product name.');
  }

  return 'VyapaarVoice AI Demo Mode is ready. Try ordering an exact brand like "Order 5 packets of Aashirvaad Select Atta, 5 kg each".';
}

export interface ParsedProductDraft {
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
}

function deterministicParseVoiceProduct(text: string): ParsedProductDraft {
  const cleaned = text.trim();
  const qtyUnitMatch = cleaned.match(
    /(\d+(?:\.\d+)?)\s*(pieces|pcs|packets|packs|kg|grams|gm|g|litres|liters|ltr|l|bottles|boxes|jars)?/i
  );
  const quantity = qtyUnitMatch ? Number(qtyUnitMatch[1]) : 10;
  let unit = qtyUnitMatch?.[2]?.toLowerCase() || 'packets';
  if (unit === 'packs') unit = 'packets';
  if (unit === 'pcs') unit = 'pieces';
  if (unit === 'liters' || unit === 'ltr' || unit === 'l') unit = 'litres';
  if (unit === 'gm' || unit === 'g') unit = 'grams';

  const purchaseMatch = cleaned.match(/(?:purchase|buy|cost|rate|కొనుగోలు)\s*(?:price|rate)?\s*(?:is|at|of|:)?\s*(?:₹|rs\.?|rupees?)?\s*(\d+(?:\.\d+)?)/i);
  const sellingMatch = cleaned.match(/(?:selling|sale|mrp|అమ్మకం)\s*(?:price|rate)?\s*(?:is|at|of|:)?\s*(?:₹|rs\.?|rupees?)?\s*(\d+(?:\.\d+)?)/i);
  const purchase_price = purchaseMatch ? Number(purchaseMatch[1]) : null;
  const selling_price = sellingMatch ? Number(sellingMatch[1]) : null;

  let nameGuess = cleaned
    .replace(/(?:add|create|new|product|item|purchase\s*price[^,]*|selling\s*price[^,]*|rupees?|rs\.?|₹)/gi, ' ')
    .replace(/(\d+(?:\.\d+)?)\s*(?:pieces|pcs|packets|packs|kg|grams|gm|g|litres|liters|ltr|l|bottles|boxes|jars)?\s*(?:of)?/i, ' ')
    .replace(/\b(?:of|at|each|per|price|and|,)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!nameGuess) nameGuess = 'Kirana Item';

  const matched = matchProductDeterministically({ itemName: nameGuess });
  const brand = matched.matched && matched.product ? String(matched.product.brand) : nameGuess.split(' ')[0] || 'Generic';
  const category = matched.matched && matched.product ? String(matched.product.category) : 'Grains & Staples';
  const pack_size = extractPackSizeFromText(cleaned) || (matched.matched && matched.product ? String(matched.product.pack_size) : '1 unit');

  return {
    name: matched.matched && matched.product ? String(matched.product.name) : nameGuess,
    brand,
    category,
    pack_size,
    quantity: Number.isFinite(quantity) && quantity >= 0 ? quantity : 10,
    unit,
    purchase_price,
    selling_price,
    min_stock: 5,
    source: 'fallback',
  };
}

export async function parseProductFromVoice(text: string): Promise<ParsedProductDraft> {
  const apiKey = getGeminiApiKey();
  const fallback = deterministicParseVoiceProduct(text);
  if (!apiKey) return fallback;

  const model = getSetting('reasoning_model') || 'gemini-2.5-flash';
  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Extract kirana product fields from this spoken input (English, Telugu, or Tanglish). Return ONLY raw JSON with keys: name (string), brand (string), category (string), pack_size (string), quantity (number), unit (one of pieces, packets, kg, grams, litres, bottles, boxes, jars), purchase_price (number or null if not stated), selling_price (number or null if not stated), min_stock (number, default 5). Never invent prices or quantities that weren't spoken.\nInput: "${text}"`,
            },
          ],
        },
      ],
      config: { responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
    });
    const parsed = JSON.parse(response.text || '{}') as Partial<ParsedProductDraft>;
    if (parsed.name && String(parsed.name).trim()) {
      return {
        name: String(parsed.name).trim(),
        brand: String(parsed.brand || fallback.brand).trim(),
        category: String(parsed.category || fallback.category).trim(),
        pack_size: String(parsed.pack_size || fallback.pack_size).trim(),
        quantity: typeof parsed.quantity === 'number' && parsed.quantity >= 0 ? parsed.quantity : fallback.quantity,
        unit: String(parsed.unit || fallback.unit).trim(),
        purchase_price: typeof parsed.purchase_price === 'number' ? parsed.purchase_price : fallback.purchase_price,
        selling_price: typeof parsed.selling_price === 'number' ? parsed.selling_price : fallback.selling_price,
        min_stock: typeof parsed.min_stock === 'number' && parsed.min_stock >= 0 ? parsed.min_stock : 5,
        source: 'gemini',
      };
    }
  } catch {
    // fallback deterministically
  }
  return fallback;
}

export async function analyzeProductImage(
  imageBase64: string,
  mimeType = 'image/jpeg'
): Promise<{
  available: boolean;
  suggestion: { barcode?: string; name: string; brand: string; category: string; pack_size: string; unit: string } | null;
  message: string;
}> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return {
      available: false,
      suggestion: null,
      message: 'Photo attached. AI image identification unavailable in Demo mode — enter barcode/product details manually.',
    };
  }
  const cleanB64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
  const model = getSetting('reasoning_model') || 'gemini-2.5-flash';
  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { data: cleanB64, mimeType } },
            {
              text: 'Inspect this camera frame of a retail kirana/grocery item or barcode. Return ONLY raw JSON with keys: barcode (exact digits printed under any visible barcode, or empty string if none), name, brand, category, pack_size, unit (one of pieces, packets, kg, grams, litres, bottles, boxes). NEVER guess or invent stock quantity, selling price, or barcode digits not clearly visible.',
            },
          ],
        },
      ],
      config: { responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
    });
    const parsed = JSON.parse(response.text || '{}') as Record<string, string>;
    const barcodeStr = String(parsed.barcode || '').replace(/[^\dA-Za-z-]/g, '').trim();
    if (!parsed.name && !barcodeStr) {
      return {
        available: true,
        suggestion: null,
        message: 'Camera frame captured, but no clear barcode digits or product label were detected. Hold closer or type barcode manually.',
      };
    }
    return {
      available: true,
      suggestion: {
        ...(barcodeStr ? { barcode: barcodeStr } : {}),
        name: String(parsed.name || '').trim(),
        brand: String(parsed.brand || 'Generic').trim(),
        category: String(parsed.category || 'Grains & Staples').trim(),
        pack_size: String(parsed.pack_size || '1 unit').trim(),
        unit: String(parsed.unit || 'packets').trim(),
      },
      message: barcodeStr
        ? `Detected barcode ${barcodeStr}${parsed.name ? ` (${parsed.brand || ''} ${parsed.name})` : ''}.`
        : 'Identified product label from camera. Verify details before saving.',
    };
  } catch {
    return {
      available: false,
      suggestion: null,
      message: 'Camera frame captured. Could not analyze image automatically — enter product/barcode details below.',
    };
  }
}
