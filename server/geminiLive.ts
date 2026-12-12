import { EndSensitivity, GoogleGenAI, Modality, type LiveServerMessage, type Session } from '@google/genai';
import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { WebSocket, WebSocketServer } from 'ws';
import { verifySessionToken, type AuthUser } from './auth.js';
import { resolveLanguageOption } from './catalog.js';
import { db, getGeminiApiKey, getSetting } from './db.js';
import { executeReceiverTool, receiverToolDeclarations } from './receiverAgent.js';
import { detectLanguageFromText, executeTool, vyapaarToolDeclarations } from './tools.js';

interface ClientControlMessage {
  type: 'start' | 'audio' | 'audio_end' | 'end' | 'text_turn' | 'switch_voice' | 'switch_language';
  sessionId?: string;
  token?: string;
  data?: string;
  text?: string;
  voiceName?: string;
  languageCode?: string;
}

export function attachLiveVoiceWebSocket(wss: WebSocketServer): void {
  wss.on('connection', (ws: WebSocket, req?: IncomingMessage) => {
    let wsAuthUser: AuthUser | null = null;
    try {
      const rawUrl = req?.url || '';
      const qIdx = rawUrl.indexOf('?');
      if (qIdx >= 0) {
        const token = new URLSearchParams(rawUrl.slice(qIdx + 1)).get('token');
        if (token) wsAuthUser = verifySessionToken(token);
      }
    } catch {
      wsAuthUser = null;
    }
    let liveSession: Session | null = null;
    let activeSessionId: string | null = null;
    let lastUserSpeechMs: number | null = null;
    let recordedFirstAudio = false;
    let lastToolExecMs = 0;
    let lastDbExecMs = 0;
    let inputBuffer = '';
    let outputBuffer = '';
    let isClosing = false;
    let reconnecting = false;
    let currentState = 'idle';
    let sessionGeneration = 0;
    let processingTimer: ReturnType<typeof setTimeout> | null = null;
    const recentTurns: Array<{ role: string; text: string }> = [];

    const safeSend = (payload: Record<string, unknown>) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    };

    const clearProcessingWatchdog = () => {
      if (processingTimer) {
        clearTimeout(processingTimer);
        processingTimer = null;
      }
    };

    const emitState = (nextState: string, watchdogMs?: number) => {
      if (nextState !== 'processing') {
        clearProcessingWatchdog();
      } else if (watchdogMs && watchdogMs > 0) {
        clearProcessingWatchdog();
        processingTimer = setTimeout(() => {
          processingTimer = null;
          if (!isClosing && !reconnecting && liveSession && currentState === 'processing') {
            lastUserSpeechMs = null;
            recordedFirstAudio = false;
            currentState = 'listening';
            safeSend({ type: 'state', state: 'listening' });
          }
        }, watchdogMs);
      }

      if (currentState !== nextState) {
        currentState = nextState;
        safeSend({ type: 'state', state: nextState });
      }
    };

    const flushTranscript = (role: 'owner' | 'ai', text: string, latencyMs: number | null = null) => {
      const cleaned = text.trim();
      if (!cleaned || !activeSessionId) return;
      const detectedLang = detectLanguageFromText(cleaned);
      const now = new Date().toISOString();

      recentTurns.push({ role, text: cleaned });
      if (recentTurns.length > 8) recentTurns.shift();

      if (getSetting('save_conversation_history') !== 'false') {
        db.prepare(
          `INSERT INTO voice_transcripts (session_id, role, text, language, mode, created_at)
           VALUES (?, ?, ?, ?, 'live', ?)`
        ).run(activeSessionId, role, cleaned, detectedLang, now);
      }

      if (role === 'owner' && getSetting('auto_language_detect') !== 'false') {
        safeSend({ type: 'language_detected', language: detectedLang });
      }

      safeSend({
        type: 'transcript',
        message: {
          role,
          text: cleaned,
          language: detectedLang,
          latency_ms: latencyMs,
          created_at: now,
        },
      });
    };

    const closeGeminiLive = async (resetBuffers = true) => {
      clearProcessingWatchdog();
      if (resetBuffers) {
        if (inputBuffer.trim()) {
          flushTranscript('owner', inputBuffer);
          inputBuffer = '';
        }
        if (outputBuffer.trim()) {
          flushTranscript('ai', outputBuffer);
          outputBuffer = '';
        }
      }
      if (liveSession) {
        const closingSession = liveSession;
        liveSession = null;
        try {
          closingSession.close();
        } catch {
          // ignore
        }
      }
    };

    const connectLiveSession = async (
      opts?: { overrideVoice?: string; overrideLanguage?: string; isReconnect?: boolean }
    ) => {
      const apiKey = getGeminiApiKey();
      if (!apiKey) {
        safeSend({
          type: 'error',
          code: 'GEMINI_KEY_MISSING',
          message: 'AI Voice Assistant is in Demo Mode because backend credentials are not configured.',
        });
        emitState('error');
        return;
      }

      const myGen = ++sessionGeneration;
      const isReconnect = Boolean(opts?.isReconnect);
      const connectStartMs = Date.now();
      const liveModel = getSetting('live_model') || 'gemini-2.5-flash-native-audio-preview-12-2025';
      const voiceName = opts?.overrideVoice || getSetting('voice_name') || 'Aoede';
      const shopName = getSetting('shop_name') || 'Sri Lakshmi Kirana';
      const defaultLangCode =
        opts?.overrideLanguage ||
        getSetting('spoken_language') ||
        getSetting('ui_language') ||
        getSetting('default_language') ||
        'en-IN';
      const langMeta = resolveLanguageOption(defaultLangCode);
      const langLabel = langMeta ? `${langMeta.name} (${langMeta.nativeName}, ${langMeta.code})` : defaultLangCode;
      const autoDetect = getSetting('auto_language_detect') !== 'false';
      const autonomyMode = getSetting('autonomy_mode') || 'trusted';
      const responseStyle = getSetting('response_style') || 'Short';
      const speakingStyle = getSetting('speaking_style') || 'Natural & Friendly';
      const speakingSpeed = getSetting('speaking_speed') || 'Normal';

      const contextResumeNote =
        isReconnect && recentTurns.length > 0
          ? `\nResumed context:\n${recentTurns.slice(-4).map((t) => `${t.role}: ${t.text}`).join('\n')}`
          : '';

      const langDirective = !autoDetect
        ? `STRICT SPOKEN LANGUAGE: Always transcribe and reply ONLY in ${langLabel}. Never switch languages or transliterate English into Kannada script.`
        : defaultLangCode === 'en-IN'
          ? `CRITICAL SCRIPT & LANGUAGE RULE:
- Active language is English (en-IN). Transcribe English speech ONLY in standard English alphabet (A-Z, e.g. "I like to order onions") — NEVER transliterate English words into Kannada, Telugu, Hindi, or any Indic script.
- Reply strictly in clear, concise spoken English unless the owner clearly speaks a full sentence in Telugu.`
          : `CRITICAL SCRIPT & LANGUAGE RULE:
- Configured language is ${langLabel}. Transcribe speech in English Latin alphabet (A-Z) whenever the owner speaks English, or in ${langMeta?.name || defaultLangCode} native script when speaking ${langMeta?.name || defaultLangCode}.
- NEVER output Kannada or unrelated Indic script for English speech!
- Always reply in the EXACT SAME language the owner just spoke in that turn.`;

      const isReceiverRole = wsAuthUser?.role === 'receiver' || wsAuthUser?.role === 'supplier';
      const systemPrompt = isReceiverRole
        ? `You are VyapaarVoice Receiver AI, fast voice operations manager for wholesale godown/mill "${wsAuthUser?.org_name || 'Sri Traders'}".
${langDirective}
Tone & pace: ${speakingStyle}, speed ${speakingSpeed}. Response style: ${responseStyle} (keep spoken replies crisp and under 2 sentences).
Use Receiver tools ONLY: get_incoming_orders, get_dispatch_queue, update_order_status, get_receiver_inventory, get_shop_balances, get_payment_history, record_payment_received, get_delivery_status.
STRICT ROLE & SAFETY RULES:
- Ask explicit confirmation before accepting/dispatching orders (update_order_status) or recording payments (record_payment_received).
- Never access or invent shopkeeper-only retail sales/khata data.${contextResumeNote}`
        : `You are VyapaarVoice AI, fast voice business manager for ${shopName}.
${langDirective}
Tone & pace: ${speakingStyle}, speed ${speakingSpeed}. Response style: ${responseStyle} (keep spoken replies crisp and under 2 sentences unless asked for detail).
Autonomy: ${autonomyMode}. Understand Telugu, English, and Tanglish (biyyam=rice, pappu=dal, nune=oil, panchadara=sugar).
Execute tools directly for search/check_inventory, sales (record_sale), supplier comparison (compare_suppliers), payments (get_payment_status, record_payment), khata udhar (record_khata), GST bills (generate_invoice), weekly summary (get_weekly_summary), receivers, GRN (record_goods_received with delivery_otp), and UI theme/settings.
CRITICAL BRAND, LIFECYCLE & SAFETY RULES:
- For create_purchase_draft, ALWAYS pass exact brand, item_name, variant, and pack_size requested. NEVER silently substitute another brand/variant/size.
- Read back every purchase draft and ask for clear confirmation ("Confirm cheyyana?" / "Confirm order?") BEFORE calling confirm_purchase_order.
- Never execute Receiver-only actions (Accept/Dispatch/Deliver).
- Use compare_suppliers when the owner asks for "cheaper one" or "fastest one".
- Use record_goods_received when stock arrives (accepted qty only increments stock; verify delivery_otp when order has OTP).${contextResumeNote}`;

      let connectTimeout: ReturnType<typeof setTimeout> | null = null;

      try {
        emitState('connecting');
        const ai = new GoogleGenAI({ apiKey });

        const connectPromise = ai.live.connect({
          model: liveModel,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            realtimeInputConfig: {
              automaticActivityDetection: {
                endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
                silenceDurationMs: 350,
                prefixPaddingMs: 100,
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: {
              parts: [{ text: systemPrompt }],
            },
            tools: [{ functionDeclarations: isReceiverRole ? receiverToolDeclarations : vyapaarToolDeclarations }],
          },
          callbacks: {
            onopen: () => {
              if (myGen !== sessionGeneration || isClosing || ws.readyState !== ws.OPEN) return;
              reconnecting = false;
              const connectMs = Date.now() - connectStartMs;
              safeSend({
                type: isReconnect ? 'voice_reconnected' : 'connected',
                sessionId: activeSessionId,
                voice: voiceName,
                language: defaultLangCode,
                connectMs,
              });
              emitState('listening');
            },
            onmessage: async (serverMsg: LiveServerMessage) => {
              if (myGen !== sessionGeneration || isClosing || ws.readyState !== ws.OPEN) return;
              const sc = serverMsg.serverContent;

              if (sc?.interrupted) {
                clearProcessingWatchdog();
                if (outputBuffer.trim()) {
                  flushTranscript('ai', `${outputBuffer.trim()} [interrupted]`);
                  outputBuffer = '';
                }
                safeSend({ type: 'interrupted' });
                emitState('interrupted');
                setTimeout(() => {
                  if (myGen === sessionGeneration && !isClosing && !reconnecting && ws.readyState === ws.OPEN) {
                    emitState('listening');
                  }
                }, 280);
                return;
              }

              if (sc?.inputTranscription?.text) {
                inputBuffer += sc.inputTranscription.text;
                safeSend({
                  type: 'transcript_partial',
                  role: 'owner',
                  text: inputBuffer,
                  language: detectLanguageFromText(inputBuffer),
                });
              }

              if (sc?.outputTranscription?.text) {
                clearProcessingWatchdog();
                outputBuffer += sc.outputTranscription.text;
                safeSend({
                  type: 'transcript_partial',
                  role: 'ai',
                  text: outputBuffer,
                  language: detectLanguageFromText(outputBuffer),
                });
              }

              if (sc?.modelTurn?.parts) {
                clearProcessingWatchdog();
                if (inputBuffer.trim()) {
                  flushTranscript('owner', inputBuffer);
                  inputBuffer = '';
                }

                for (const part of sc.modelTurn.parts) {
                  if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/pcm')) {
                    if (!recordedFirstAudio && lastUserSpeechMs) {
                      const firstAudioMs = Math.max(30, Date.now() - lastUserSpeechMs);
                      recordedFirstAudio = true;
                      safeSend({
                        type: 'latency',
                        latencyMs: firstAudioMs,
                        metrics: {
                          firstAudioMs,
                          toolExecMs: lastToolExecMs,
                          dbExecMs: lastDbExecMs,
                        },
                      });
                    }
                    emitState('speaking');
                    safeSend({
                      type: 'audio',
                      mimeType: part.inlineData.mimeType,
                      data: part.inlineData.data,
                    });
                  }
                }
              }

              if (sc?.turnComplete) {
                clearProcessingWatchdog();
                if (inputBuffer.trim()) {
                  flushTranscript('owner', inputBuffer);
                  inputBuffer = '';
                }
                if (outputBuffer.trim()) {
                  const totalTurnMs = lastUserSpeechMs ? Math.max(30, Date.now() - lastUserSpeechMs) : null;
                  flushTranscript('ai', outputBuffer, totalTurnMs);
                  if (totalTurnMs) {
                    safeSend({
                      type: 'latency',
                      latencyMs: totalTurnMs,
                      metrics: { totalTurnMs, toolExecMs: lastToolExecMs, dbExecMs: lastDbExecMs },
                    });
                  }
                  outputBuffer = '';
                }
                lastUserSpeechMs = null;
                recordedFirstAudio = false;
                lastToolExecMs = 0;
                lastDbExecMs = 0;
                safeSend({ type: 'turn_complete' });
                emitState('listening');
              }

              if (serverMsg.toolCall?.functionCalls && liveSession && activeSessionId) {
                emitState('processing', 12000);
                const tTool0 = Date.now();
                let requestedVoiceSwitch: string | null = null;
                let requestedLangSwitch: string | null = null;
                let dbTotal = 0;
                const traceBatch: Array<{ tool: string; args?: Record<string, unknown>; result: Record<string, unknown> }> = [];

                const functionResponses = serverMsg.toolCall.functionCalls.map((fc) => {
                  const fcArgs = (fc.args as Record<string, unknown>) || {};
                  const result = isReceiverRole
                    ? executeReceiverTool(fc.name || '', fcArgs, wsAuthUser || undefined)
                    : executeTool(fc.name || '', fcArgs, {
                        sessionId: activeSessionId!,
                        instruction: recentTurns[recentTurns.length - 1]?.text || fc.name || '',
                        isDemoMode: false,
                        onPurchaseUpdated: (request) => safeSend({ type: 'purchase_updated', request }),
                        onInventoryUpdated: () => safeSend({ type: 'inventory_updated' }),
                        onSuppliersUpdated: () => safeSend({ type: 'suppliers_updated' }),
                        onReceiversUpdated: () => safeSend({ type: 'receivers_updated' }),
                        onGoodsReceivedUpdated: () => safeSend({ type: 'goods_received_updated' }),
                        onPreferencesUpdated: (settings) => safeSend({ type: 'preferences_updated', settings }),
                        onVoiceSwitch: (nextVoice) => {
                          requestedVoiceSwitch = nextVoice;
                        },
                        onLanguageSwitch: (nextLang) => {
                          requestedLangSwitch = nextLang;
                        },
                        onActivityLogged: () => safeSend({ type: 'activity_logged' }),
                      });
                  dbTotal += Number(result._dbExecMs || 0);
                  traceBatch.push({ tool: fc.name || '', args: fcArgs, result });
                  return {
                    id: fc.id,
                    name: fc.name,
                    response: { output: result },
                  };
                });

                lastToolExecMs = Date.now() - tTool0;
                lastDbExecMs = dbTotal;
                safeSend({ type: 'tool_trace', trace: traceBatch });

                try {
                  liveSession.sendToolResponse({ functionResponses });
                } catch (err) {
                  console.error('Failed to send tool response:', err);
                  emitState('listening');
                }

                if (requestedVoiceSwitch || requestedLangSwitch) {
                  const nextV = requestedVoiceSwitch || undefined;
                  const nextL = requestedLangSwitch || undefined;
                  setTimeout(() => {
                    if (myGen === sessionGeneration && !isClosing && ws.readyState === ws.OPEN) {
                      reconnecting = true;
                      void closeGeminiLive(false).then(() =>
                        connectLiveSession({ overrideVoice: nextV, overrideLanguage: nextL, isReconnect: true })
                      );
                    }
                  }, 1200);
                }
              }
            },
            onerror: (err: unknown) => {
              if (myGen !== sessionGeneration) return;
              clearProcessingWatchdog();
              const message = err instanceof Error ? err.message : 'Gemini Live socket error';
              safeSend({ type: 'error', code: 'GEMINI_LIVE_ERROR', message });
              emitState('error');
            },
            onclose: (ev: { reason?: string }) => {
              if (myGen !== sessionGeneration) return;
              clearProcessingWatchdog();
              liveSession = null;
              if (!isClosing && !reconnecting) {
                safeSend({
                  type: 'disconnected',
                  reason: ev?.reason || 'Gemini Live connection closed',
                });
                currentState = 'idle';
              }
            },
          },
        });

        const timeoutPromise = new Promise<never>((_, reject) => {
          connectTimeout = setTimeout(() => {
            reject(new Error('Gemini Live connection timed out. Please try again.'));
          }, 12000);
        });

        const session = await Promise.race([connectPromise, timeoutPromise]);
        if (connectTimeout) {
          clearTimeout(connectTimeout);
          connectTimeout = null;
        }

        if (myGen !== sessionGeneration || isClosing || ws.readyState !== ws.OPEN) {
          try {
            session.close();
          } catch {
            // ignore
          }
          return;
        }

        liveSession = session;
      } catch (err) {
        if (connectTimeout) {
          clearTimeout(connectTimeout);
          connectTimeout = null;
        }
        if (myGen !== sessionGeneration) return;
        const message = err instanceof Error ? err.message : 'Unable to connect to Gemini Live API.';
        safeSend({ type: 'error', code: 'GEMINI_CONNECT_FAILED', message });
        emitState('error');
      }
    };

    ws.on('message', async (raw) => {
      let msg: ClientControlMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientControlMessage;
      } catch {
        safeSend({ type: 'error', code: 'INVALID_JSON', message: 'Invalid WebSocket payload.' });
        return;
      }

      if (msg.type === 'start') {
        if (msg.token) {
          const verified = verifySessionToken(msg.token);
          if (verified) wsAuthUser = verified;
        }
        isClosing = false;
        activeSessionId = msg.sessionId || `VV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
        await closeGeminiLive(false);
        await connectLiveSession(msg.languageCode ? { overrideLanguage: msg.languageCode } : undefined);
        return;
      }

      if (msg.type === 'switch_voice' && msg.voiceName) {
        if (liveSession || reconnecting) {
          reconnecting = true;
          await closeGeminiLive(false);
          await connectLiveSession({ overrideVoice: msg.voiceName, isReconnect: true });
        }
        return;
      }

      if (msg.type === 'switch_language' && msg.languageCode) {
        if (liveSession || reconnecting) {
          reconnecting = true;
          await closeGeminiLive(false);
          await connectLiveSession({ overrideLanguage: msg.languageCode, isReconnect: true });
        }
        return;
      }

      if (msg.type === 'audio' && msg.data && liveSession) {
        if (!lastUserSpeechMs) {
          lastUserSpeechMs = Date.now();
          recordedFirstAudio = false;
        }
        try {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } catch (err) {
          console.error('sendRealtimeInput audio error:', err);
        }
        return;
      }

      if (msg.type === 'audio_end' && liveSession) {
        try {
          liveSession.sendRealtimeInput({ audioStreamEnd: true });
          // Recover automatically if Gemini VAD treats audio prior to mute/end as silence
          emitState('processing', 5000);
        } catch {
          emitState('listening');
        }
        return;
      }

      if (msg.type === 'text_turn' && msg.text && liveSession) {
        lastUserSpeechMs = Date.now();
        recordedFirstAudio = false;
        flushTranscript('owner', msg.text);
        emitState('processing', 14000);
        try {
          liveSession.sendRealtimeInput({ text: msg.text });
        } catch (err) {
          clearProcessingWatchdog();
          emitState('listening');
          safeSend({
            type: 'error',
            code: 'TEXT_TURN_FAILED',
            message: err instanceof Error ? err.message : 'Failed to send text turn',
          });
        }
        return;
      }

      if (msg.type === 'end') {
        isClosing = true;
        sessionGeneration++;
        await closeGeminiLive(true);
        currentState = 'idle';
        safeSend({ type: 'ended', sessionId: activeSessionId });
      }
    });

    ws.on('close', () => {
      isClosing = true;
      sessionGeneration++;
      void closeGeminiLive(true);
    });
  });
}
