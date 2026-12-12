import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getAuthToken } from '../api/client';
import { isMicrophoneSupported, LiveAudioEngine } from '../audio/liveAudio';
import type { LatencyMetrics, PurchaseRequest, TranscriptMessage, UserRole, VoiceState } from '../types';

function formatMicError(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name: unknown }).name);
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Microphone permission denied. Please allow microphone access in your browser and click Start Live Voice again.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No microphone device found. Connect a microphone or use the text command bar below.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Microphone is currently in use by another application. Close other audio apps and try again.';
    }
  }
  return err instanceof Error ? `Microphone error: ${err.message}` : 'Microphone permission denied or unavailable.';
}

export interface VoiceSessionOptions {
  preferredMicId?: string;
  preferredSpeakerId?: string;
  voiceOutputEnabled?: boolean;
  autoPlaySpeech?: boolean;
  spokenLanguage?: string;
  role?: UserRole;
}

export function useLiveVoice(
  onDataChanged?: () => void,
  onPreferencesChanged?: () => void,
  options?: VoiceSessionOptions
) {
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [connected, setConnected] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [latencyMetrics, setLatencyMetrics] = useState<LatencyMetrics | null>(null);
  const [detectedLanguage, setDetectedLanguage] = useState<string>(options?.spokenLanguage || 'en-IN');
  const [activeVoice, setActiveVoice] = useState<string>('Aoede');
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptMessage[]>([]);
  const [partialTurn, setPartialTurn] = useState<{ role: 'owner' | 'ai'; text: string } | null>(null);
  const [activeRequest, setActiveRequest] = useState<PurchaseRequest | null>(null);
  const [toolTrace, setToolTrace] = useState<
    Array<{ tool: string; args?: Record<string, unknown>; result: Record<string, unknown> }>
  >([]);
  const [commandLoading, setCommandLoading] = useState(false);
  const [pendingApprovalPrompt, setPendingApprovalPrompt] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const audioRef = useRef<LiveAudioEngine | null>(null);
  const previewEngineRef = useRef<LiveAudioEngine | null>(null);
  const sessionIdRef = useRef<string>(`VV-${Date.now().toString(36).toUpperCase()}`);
  const socketGenRef = useRef<number>(0);
  const connectTimeoutRef = useRef<number | null>(null);

  const clearConnectTimeout = useCallback(() => {
    if (connectTimeoutRef.current !== null) {
      window.clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }
  }, []);

  const cleanupMedia = useCallback(async () => {
    if (audioRef.current) {
      const eng = audioRef.current;
      audioRef.current = null;
      await eng.stop();
    }
    setAudioLevel(0);
  }, []);

  const startLiveSession = useCallback(async () => {
    // Prevent double-start only if a session is actively connected or mid-connect
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    if (!isMicrophoneSupported()) {
      setError('Microphone capture requires HTTPS or localhost in a supported browser. You can still type commands below.');
      setVoiceState('error');
      return;
    }

    const myGen = ++socketGenRef.current;
    clearConnectTimeout();
    await cleanupMedia();

    setError(null);
    setConnected(false);
    setMicMuted(false);
    setSpeakerMuted(false);
    setVoiceState('connecting');
    setPartialTurn(null);

    // Pre-warm AudioContext synchronously inside user click gesture
    const audio = new LiveAudioEngine();
    audio.warmUp();
    audioRef.current = audio;

    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};
    const token = getAuthToken();
    const explicitWs = env.VITE_WS_URL?.trim().replace(/\/$/, '');
    const apiOrigin = env.VITE_API_URL?.trim().replace(/\/$/, '');
    const wsBase = explicitWs
      ? explicitWs
      : apiOrigin
        ? apiOrigin.replace(/^http/i, 'ws')
        : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
    const wsUrl = `${wsBase}/ws/live${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    connectTimeoutRef.current = window.setTimeout(() => {
      if (socketGenRef.current !== myGen) return;
      connectTimeoutRef.current = null;
      setError('Connection to AI Voice Assistant timed out. Check network and click Start Live Voice to retry.');
      setConnected(false);
      setVoiceState('error');
      wsRef.current = null;
      try {
        ws.close();
      } catch {
        // ignore
      }
      void cleanupMedia();
    }, 12000);

    ws.onopen = async () => {
      if (socketGenRef.current !== myGen || wsRef.current !== ws) {
        ws.close();
        return;
      }
      try {
        await audio.startCapture(
          (base64Pcm16k) => {
            if (socketGenRef.current === myGen && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'audio', data: base64Pcm16k }));
            }
          },
          (micLvl) => setAudioLevel((prev) => Math.max(micLvl, prev * 0.65)),
          (spkLvl) => setAudioLevel(spkLvl),
          options?.preferredMicId || undefined,
          options?.preferredSpeakerId || undefined
        );
        if (options?.voiceOutputEnabled === false) {
          audio.setSpeakerMuted(true);
          setSpeakerMuted(true);
        }

        if (socketGenRef.current !== myGen || ws.readyState !== WebSocket.OPEN) return;
        ws.send(
          JSON.stringify({
            type: 'start',
            sessionId: sessionIdRef.current,
            token: getAuthToken(),
            languageCode: options?.spokenLanguage || 'en-IN',
          })
        );
      } catch (micErr) {
        clearConnectTimeout();
        if (socketGenRef.current !== myGen) return;
        setError(formatMicError(micErr));
        setConnected(false);
        setVoiceState('error');
        wsRef.current = null;
        try {
          ws.close();
        } catch {
          // ignore
        }
        await cleanupMedia();
      }
    };

    ws.onmessage = (event) => {
      if (socketGenRef.current !== myGen) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'connected' || msg.type === 'voice_reconnected') {
        clearConnectTimeout();
        setConnected(true);
        setError(null);
        setMicMuted(false);
        setSpeakerMuted(false);
        if (typeof msg.voice === 'string') setActiveVoice(msg.voice);
        if (typeof msg.language === 'string') setDetectedLanguage(msg.language);
        if (typeof msg.connectMs === 'number') {
          setLatencyMetrics((prev) => ({ ...prev, connectMs: msg.connectMs as number }));
        }
        if (msg.type === 'voice_reconnected') {
          setTranscript((prev) => [
            ...prev,
            {
              role: 'system',
              text: `Session updated cleanly (voice: ${String(msg.voice)}, language: ${String(msg.language || detectedLanguage)}).`,
              created_at: new Date().toISOString(),
            },
          ]);
        }
        return;
      }

      if (msg.type === 'state') {
        setVoiceState(msg.state as VoiceState);
        return;
      }

      if (msg.type === 'audio' && typeof msg.data === 'string') {
        if (options?.voiceOutputEnabled !== false && options?.autoPlaySpeech !== false) {
          audioRef.current?.playPcm24k(msg.data);
        }
        return;
      }

      if (msg.type === 'interrupted') {
        audioRef.current?.clearPlayback();
        setPartialTurn(null);
        return;
      }

      if (msg.type === 'language_detected' && typeof msg.language === 'string') {
        setDetectedLanguage(msg.language);
        return;
      }

      if (msg.type === 'transcript_partial') {
        setPartialTurn({
          role: msg.role === 'owner' ? 'owner' : 'ai',
          text: String(msg.text || ''),
        });
        if (typeof msg.language === 'string') {
          setDetectedLanguage(msg.language);
        }
        return;
      }

      if (msg.type === 'transcript') {
        const item = msg.message as TranscriptMessage;
        setPartialTurn(null);
        setTranscript((prev) => [...prev, item]);
        return;
      }

      if (msg.type === 'tool_trace' && Array.isArray(msg.trace)) {
        setToolTrace(
          msg.trace as Array<{ tool: string; args?: Record<string, unknown>; result: Record<string, unknown> }>
        );
        return;
      }

      if (msg.type === 'latency') {
        if (typeof msg.latencyMs === 'number') setLatencyMs(msg.latencyMs);
        if (msg.metrics && typeof msg.metrics === 'object') {
          setLatencyMetrics((prev) => ({ ...prev, ...(msg.metrics as LatencyMetrics) }));
        }
        return;
      }

      if (msg.type === 'purchase_updated' && msg.request) {
        const req = msg.request as PurchaseRequest;
        setActiveRequest(req);
        if (req.status === 'Awaiting Confirmation') setVoiceState('awaiting_confirm');
        if (req.status === 'Confirmed') setVoiceState('confirmed');
        onDataChanged?.();
        return;
      }

      if (msg.type === 'preferences_updated') {
        onPreferencesChanged?.();
        onDataChanged?.();
        return;
      }

      if (
        msg.type === 'inventory_updated' ||
        msg.type === 'suppliers_updated' ||
        msg.type === 'receivers_updated' ||
        msg.type === 'goods_received_updated' ||
        msg.type === 'activity_logged'
      ) {
        onDataChanged?.();
        return;
      }

      if (msg.type === 'error') {
        clearConnectTimeout();
        setError(String(msg.message || 'Voice session error'));
        setConnected(false);
        setVoiceState('error');
        wsRef.current = null;
        try {
          ws.close();
        } catch {
          // ignore
        }
        void cleanupMedia();
        return;
      }

      if (msg.type === 'disconnected' || msg.type === 'ended') {
        clearConnectTimeout();
        setConnected(false);
        setPartialTurn(null);
        setVoiceState((prev) => (prev === 'error' ? 'error' : 'idle'));
        wsRef.current = null;
        try {
          ws.close();
        } catch {
          // ignore
        }
        void cleanupMedia();
        onDataChanged?.();
      }
    };

    ws.onerror = () => {
      if (socketGenRef.current !== myGen) return;
      clearConnectTimeout();
      setError('Unable to reach live voice server. Ensure backend is running and click Start Live Voice again.');
      setConnected(false);
      setVoiceState('error');
      wsRef.current = null;
      void cleanupMedia();
    };

    ws.onclose = () => {
      if (socketGenRef.current !== myGen) return;
      clearConnectTimeout();
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      setConnected(false);
      setPartialTurn(null);
      setVoiceState((prev) =>
        prev === 'error' || prev === 'awaiting_confirm' || prev === 'confirmed' ? prev : 'idle'
      );
      void cleanupMedia();
    };
  }, [cleanupMedia, clearConnectTimeout, detectedLanguage, onDataChanged, onPreferencesChanged, options?.autoPlaySpeech, options?.preferredMicId, options?.preferredSpeakerId, options?.spokenLanguage, options?.voiceOutputEnabled]);

  const endSession = useCallback(async () => {
    socketGenRef.current++;
    clearConnectTimeout();
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'end' }));
        } catch {
          // ignore
        }
      }
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    setConnected(false);
    setMicMuted(false);
    setSpeakerMuted(false);
    setVoiceState('idle');
    setPartialTurn(null);
    await cleanupMedia();
    onDataChanged?.();
  }, [cleanupMedia, clearConnectTimeout, onDataChanged]);

  const toggleMicMute = useCallback(() => {
    setMicMuted((prev) => {
      const next = !prev;
      audioRef.current?.setMicMuted(next);
      if (next && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'audio_end' }));
      }
      return next;
    });
  }, []);

  const toggleSpeakerMute = useCallback(() => {
    setSpeakerMuted((prev) => {
      const next = !prev;
      audioRef.current?.setSpeakerMuted(next);
      previewEngineRef.current?.setSpeakerMuted(next);
      return next;
    });
  }, []);

  const switchLiveVoice = useCallback(
    async (voiceName: string) => {
      setActiveVoice(voiceName);
      await api.updateSettings({ voice_name: voiceName });
      onPreferencesChanged?.();
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'switch_voice', voiceName }));
      }
    },
    [onPreferencesChanged]
  );

  const switchLiveLanguage = useCallback(
    async (languageCode: string) => {
      setDetectedLanguage(languageCode);
      await api.updateSettings({
        default_language: languageCode,
        spoken_language: languageCode,
        input_language: languageCode,
      });
      onPreferencesChanged?.();
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'switch_language', languageCode }));
      }
    },
    [onPreferencesChanged]
  );

  const previewVoice = useCallback(async (voiceName: string, text?: string, languageCode?: string) => {
    if (!previewEngineRef.current) {
      previewEngineRef.current = new LiveAudioEngine();
    }
    if (options?.preferredSpeakerId) {
      void previewEngineRef.current.setSinkId(options.preferredSpeakerId);
    }
    previewEngineRef.current.warmUp();
    const res = await api.previewVoice(voiceName, text, languageCode || options?.spokenLanguage);
    if (res.audioBase64 && options?.voiceOutputEnabled !== false) {
      previewEngineRef.current.clearPlayback();
      previewEngineRef.current.playPcm24k(res.audioBase64);
    }
    return res;
  }, [options?.preferredSpeakerId, options?.spokenLanguage, options?.voiceOutputEnabled]);

  const sendLiveTextTurn = useCallback((text: string) => {
    if (!text.trim()) return;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      setError(null);
      wsRef.current.send(JSON.stringify({ type: 'text_turn', text: text.trim() }));
    }
  }, []);

  const sendAgentCommand = useCallback(
    async (text: string, opts?: { speakReply?: boolean; confirmed?: boolean }) => {
      const cleaned = text.trim();
      if (!cleaned || commandLoading) return;
      setCommandLoading(true);
      setError(null);
      setPendingApprovalPrompt(null);
      setVoiceState('processing');

      if (opts?.speakReply && !speakerMuted) {
        if (!previewEngineRef.current) {
          previewEngineRef.current = new LiveAudioEngine();
        }
        previewEngineRef.current.warmUp();
      }

      setTranscript((prev) => [
        ...prev,
        { role: 'owner', text: cleaned, created_at: new Date().toISOString() },
      ]);

      try {
        const res =
          options?.role === 'receiver' || options?.role === 'supplier'
            ? await api.receiverAgentCommand({
                text: cleaned,
                sessionId: sessionIdRef.current,
                confirmed: opts?.confirmed,
              })
            : await api.agentCommand({
                text: cleaned,
                sessionId: sessionIdRef.current,
                confirmed: opts?.confirmed,
              });
        setDetectedLanguage(res.detectedLanguage);
        setToolTrace(res.toolTrace);
        if (res.activeRequest) setActiveRequest(res.activeRequest);
        if (res.voiceSwitchedTo) setActiveVoice(res.voiceSwitchedTo);
        if (res.latencyMetrics) {
          setLatencyMs(res.latencyMetrics.totalMs ?? null);
          setLatencyMetrics(res.latencyMetrics);
        }

        const needsConfirm = res.toolTrace.some((t) => t.result.requires_confirmation === true);
        if (needsConfirm) {
          setPendingApprovalPrompt(cleaned);
        }

        setTranscript((prev) => [
          ...prev,
          {
            role: 'ai',
            text: res.reply,
            language: res.detectedLanguage,
            latency_ms: res.latencyMetrics?.totalMs ?? null,
            created_at: new Date().toISOString(),
          },
        ]);

        if (res.preferencesUpdated) onPreferencesChanged?.();
        onDataChanged?.();

        if (res.activeRequest?.status === 'Awaiting Confirmation') {
          setVoiceState('awaiting_confirm');
        } else if (res.activeRequest?.status === 'Confirmed') {
          setVoiceState('confirmed');
        } else {
          setVoiceState('idle');
        }

        if (opts?.speakReply && !speakerMuted && options?.voiceOutputEnabled !== false && res.mode === 'live' && res.reply) {
          void previewVoice(res.voiceSwitchedTo || activeVoice, res.reply, res.detectedLanguage).catch(() => undefined);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Agent command failed');
        setVoiceState('error');
      } finally {
        setCommandLoading(false);
      }
    },
    [activeVoice, commandLoading, onDataChanged, onPreferencesChanged, options?.role, options?.voiceOutputEnabled, previewVoice, speakerMuted]
  );

  const confirmActiveRequest = useCallback(async () => {
    if (!activeRequest) return;
    const res = await api.confirmPurchase(activeRequest.id);
    setActiveRequest(res.request);
    setVoiceState('confirmed');
    setTranscript((prev) => [
      ...prev,
      {
        role: 'system',
        text: `Owner confirmed ${res.request.id} (${res.request.quantity} ${res.request.unit} ${res.request.brand || ''} ${res.request.item_name} → ${res.request.supplier_name}). Supplier notification: simulated.`,
        created_at: new Date().toISOString(),
      },
    ]);
    onDataChanged?.();
  }, [activeRequest, onDataChanged]);

  const editActiveRequestQty = useCallback(
    async (quantity: number) => {
      if (!activeRequest || quantity <= 0) return;
      const res = await api.editPurchase(activeRequest.id, { quantity });
      setActiveRequest(res.request);
      setVoiceState('awaiting_confirm');
      setTranscript((prev) => [
        ...prev,
        {
          role: 'system',
          text: `Updated ${res.request.id} quantity to ${res.request.quantity} ${res.request.unit}. Awaiting confirmation.`,
          created_at: new Date().toISOString(),
        },
      ]);
      onDataChanged?.();
    },
    [activeRequest, onDataChanged]
  );

  const cancelActiveRequest = useCallback(async () => {
    if (!activeRequest) return;
    const res = await api.cancelPurchase(activeRequest.id);
    setActiveRequest(res.request);
    setVoiceState('idle');
    setTranscript((prev) => [
      ...prev,
      {
        role: 'system',
        text: `Cancelled ${res.request.id}.`,
        created_at: new Date().toISOString(),
      },
    ]);
    onDataChanged?.();
  }, [activeRequest, onDataChanged]);

  const undoLastAction = useCallback(async () => {
    const res = await api.undoAction();
    setTranscript((prev) => [
      ...prev,
      {
        role: 'system',
        text: `Undid action (${res.action_id}): ${res.reversed}`,
        created_at: new Date().toISOString(),
      },
    ]);
    onDataChanged?.();
    onPreferencesChanged?.();
    return res;
  }, [onDataChanged, onPreferencesChanged]);

  useEffect(() => {
    return () => {
      socketGenRef.current++;
      clearConnectTimeout();
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.close();
      }
      void cleanupMedia();
      if (previewEngineRef.current) {
        void previewEngineRef.current.stop();
      }
    };
  }, [cleanupMedia, clearConnectTimeout]);

  useEffect(() => {
    if (!connected && options?.spokenLanguage) {
      setDetectedLanguage(options.spokenLanguage);
    }
  }, [connected, options?.spokenLanguage]);

  const resetVoiceState = useCallback(() => {
    socketGenRef.current++;
    clearConnectTimeout();
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
    void cleanupMedia();
    setConnected(false);
    setVoiceState('idle');
    setError(null);
    setTranscript([]);
    setPartialTurn(null);
    setActiveRequest(null);
    setToolTrace([]);
    setPendingApprovalPrompt(null);
    sessionIdRef.current = `VV-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  }, [cleanupMedia, clearConnectTimeout]);

  return {
    voiceState,
    connected,
    micMuted,
    speakerMuted,
    audioLevel,
    latencyMs,
    latencyMetrics,
    detectedLanguage,
    activeVoice,
    error,
    transcript,
    partialTurn,
    activeRequest,
    toolTrace,
    commandLoading,
    pendingApprovalPrompt,
    startLiveSession,
    endSession,
    toggleMicMute,
    toggleSpeakerMute,
    switchLiveVoice,
    switchLiveLanguage,
    previewVoice,
    sendLiveTextTurn,
    sendAgentCommand,
    confirmActiveRequest,
    editActiveRequestQty,
    cancelActiveRequest,
    undoLastAction,
    resetVoiceState,
  };
}
