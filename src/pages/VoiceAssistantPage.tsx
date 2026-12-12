import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Globe,
  Mic,
  PhoneOff,
  RotateCcw,
  Send,
  ShieldAlert,
  Volume2,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel, StatusDot } from '../components/GlassUI';
import { VoiceOrb } from '../components/VoiceOrb';
import { useLanguage } from '../context/LanguageContext';
import type {
  AppPreferences,
  GeminiVoiceOption,
  HealthStatus,
  LatencyMetrics,
  NavTab,
  PurchaseRequest,
  SupportedLanguage,
  TranscriptMessage,
  VoiceState,
} from '../types';

interface VoiceAssistantPageProps {
  health: HealthStatus | null;
  preferences: AppPreferences | null;
  voiceState: VoiceState;
  connected: boolean;
  micMuted: boolean;
  speakerMuted: boolean;
  audioLevel: number;
  latencyMs: number | null;
  latencyMetrics: LatencyMetrics | null;
  detectedLanguage: string;
  activeVoice: string;
  error: string | null;
  transcript: TranscriptMessage[];
  partialTurn: { role: 'owner' | 'ai'; text: string } | null;
  activeRequest: PurchaseRequest | null;
  toolTrace: Array<{ tool: string; args?: Record<string, unknown>; result: Record<string, unknown> }>;
  commandLoading: boolean;
  pendingApprovalPrompt: string | null;
  onStartLive: () => Promise<void>;
  onEndLive: () => Promise<void>;
  onToggleMic: () => void;
  onToggleSpeaker: () => void;
  onSwitchVoice: (voiceName: string) => Promise<void>;
  onSwitchLanguage: (languageCode: string) => Promise<void>;
  onPreviewVoice: (voiceName: string) => Promise<unknown>;
  onSendLiveText: (text: string) => void;
  onSendAgentCommand: (text: string, opts?: { speakReply?: boolean; confirmed?: boolean }) => Promise<void>;
  onConfirmRequest: () => Promise<void>;
  onEditRequestQty: (qty: number) => Promise<void>;
  onCancelRequest: () => Promise<void>;
  onUndoLast: () => Promise<unknown>;
  onNavigate: (tab: NavTab) => void;
}

export const VoiceAssistantPage: React.FC<VoiceAssistantPageProps> = ({
  health,
  preferences,
  voiceState,
  connected,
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
  onStartLive,
  onEndLive,
  onSwitchVoice,
  onSwitchLanguage,
  onPreviewVoice,
  onSendLiveText,
  onSendAgentCommand,
  onConfirmRequest,
  onEditRequestQty,
  onCancelRequest,
  onUndoLast,
  onNavigate,
}) => {
  const { t } = useLanguage();
  const [textInput, setTextInput] = useState('');
  const [speakReplies, setSpeakReplies] = useState(true);
  const [languages, setLanguages] = useState<SupportedLanguage[]>([]);
  const [voices, setVoices] = useState<GeminiVoiceOption[]>([]);
  const [editingQty, setEditingQty] = useState(false);
  const [qtyDraft, setQtyDraft] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);
  const [speechListening, setSpeechListening] = useState(false);
  const [undoToastVisible, setUndoToastVisible] = useState(false);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const triggerUndoToast = () => {
    setUndoToastVisible(true);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => setUndoToastVisible(false), 30000);
  };

  useEffect(() => {
    if (activeRequest?.status === 'Sent' || activeRequest?.status === 'Confirmed') {
      triggerUndoToast();
    }
  }, [activeRequest?.status, activeRequest?.id]);

  const handleBrowserSpeechFallback = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      setSpeechNotice('Browser microphone speech recognition unavailable — type below.');
      return;
    }
    const rec = new SR();
    rec.lang = currentLangCode || 'en-IN';
    rec.interimResults = false;
    setSpeechListening(true);
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript || '';
      if (spoken.trim()) {
        void onSendAgentCommand(spoken.trim(), { speakReply: speakReplies });
      }
    };
    rec.onerror = () => setSpeechListening(false);
    rec.onend = () => setSpeechListening(false);
    rec.start();
  };

  const handleMainMicAction = () => {
    if (isLiveRunning) {
      void onEndLive();
      return;
    }
    if (health?.assistantStatus === 'available' && health?.liveWebsocketSupported !== false) {
      void onStartLive();
    } else {
      handleBrowserSpeechFallback();
    }
  };

  useEffect(() => {
    api
      .catalog()
      .then((res) => {
        setLanguages(res.languages);
        setVoices(res.voices);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript, partialTurn]);

  useEffect(() => {
    if (activeRequest) {
      setQtyDraft(String(activeRequest.quantity));
      setEditingQty(false);
    }
  }, [activeRequest?.id, activeRequest?.quantity]);

  const currentLangCode = preferences?.ui_language || preferences?.default_language || detectedLanguage || 'en-IN';
  const currentLangObj = languages.find((l) => l.code === currentLangCode);
  const detectedLangObj = languages.find((l) => l.code === detectedLanguage);
  const isLiveRunning = connected || voiceState === 'connecting';
  const isWaveActive =
    voiceState === 'listening' || voiceState === 'speaking' || voiceState === 'processing';

  const stateTone =
    voiceState === 'speaking'
      ? 'cyan'
      : voiceState === 'listening'
        ? 'blue'
        : voiceState === 'processing'
          ? 'violet'
          : voiceState === 'confirmed'
            ? 'emerald'
            : voiceState === 'awaiting_confirm' || voiceState === 'interrupted'
              ? 'amber'
              : voiceState === 'error'
                ? 'rose'
                : 'neutral';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    if (connected && currentLangObj?.speechMode !== 'reasoning_tts_fallback') {
      onSendLiveText(textInput);
    } else {
      void onSendAgentCommand(textInput, { speakReply: speakReplies });
    }
    setTextInput('');
  };

  return (
    <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Top Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <h1 className="lg-page-title">Voice Assistant</h1>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <GlassBadge tone={connected ? 'emerald' : health?.assistantStatus === 'available' ? 'blue' : 'amber'}>
            <StatusDot
              color={connected ? '#10b981' : health?.assistantStatus === 'available' ? '#3b6cff' : '#f59e0b'}
              pulse={connected}
            />
            {connected
              ? 'Live Voice Connected'
              : health?.assistantStatus === 'available'
                ? 'AI Voice Available'
                : 'Demo Mode'}
          </GlassBadge>

          <GlassBadge tone={stateTone}>Status: {voiceState.replace('_', ' ')}</GlassBadge>

          <GlassBadge tone="violet">
            <Globe size={13} />
            {detectedLangObj ? `${detectedLangObj.name} (${detectedLangObj.code})` : detectedLanguage}
          </GlassBadge>

          <GlassBadge tone="cyan">Voice: {preferences?.voice_name || activeVoice}</GlassBadge>

          {(latencyMs || latencyMetrics) && (
            <GlassBadge tone="cyan" className="mono" title="Measured response latency">
              {latencyMetrics?.firstAudioMs
                ? `Audio ${latencyMetrics.firstAudioMs}ms`
                : `${latencyMs || latencyMetrics?.totalMs}ms`}
              {latencyMetrics?.dbExecMs !== undefined ? ` · DB ${latencyMetrics.dbExecMs}ms` : ''}
            </GlassBadge>
          )}
        </div>
      </div>

      {currentLangObj?.speechMode === 'reasoning_tts_fallback' && (
        <GlassPanel style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 13 }}>
            <strong>{currentLangObj.name} ({currentLangObj.nativeName}):</strong> Uses the verified <strong>Reasoning + TTS Fallback Pipeline</strong>.
          </div>
          <GlassBadge tone="amber">Fallback Pipeline</GlassBadge>
        </GlassPanel>
      )}

      {health?.assistantStatus !== 'available' && (
        <GlassPanel
          style={{
            padding: '10px 14px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            background: 'var(--surface-warning)',
            color: 'var(--text-warning)',
          }}
        >
          <span style={{ fontSize: 13 }}>{t('ready')} — Demo fallback active</span>
          <GlassButton size="sm" variant="glass" onClick={() => onNavigate('settings')}>
            {t('settings')}
          </GlassButton>
        </GlassPanel>
      )}

      {error && (
        <GlassPanel
          style={{
            padding: '12px 16px',
            background: 'var(--surface-danger)',
            color: 'var(--text-danger)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            fontSize: 13.5,
          }}
        >
          <ShieldAlert size={16} />
          <span>{error}</span>
        </GlassPanel>
      )}

      {/* Main Two-Column Voice Stage */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 16, alignItems: 'stretch' }}>
        <GlassPanel
          prism
          style={{
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-between',
            minHeight: 540,
            gap: 16,
          }}
        >
          <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <select
              aria-label="Assistant language"
              className="lg-select"
              style={{ width: 'auto', minWidth: 165, padding: '6px 12px', fontSize: 12.5, borderRadius: 9999 }}
              value={currentLangCode}
              onChange={(e) => void onSwitchLanguage(e.target.value)}
            >
              {languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name} ({l.nativeName}) {l.speechMode === 'reasoning_tts_fallback' ? '• Fallback' : ''}
                </option>
              ))}
            </select>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <select
                aria-label="Assistant voice"
                className="lg-select"
                style={{ width: 'auto', minWidth: 145, padding: '6px 12px', fontSize: 12.5, borderRadius: 9999 }}
                value={preferences?.voice_name || activeVoice}
                onChange={(e) => void onSwitchVoice(e.target.value)}
              >
                {voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.tone})
                  </option>
                ))}
              </select>

              <GlassButton
                size="sm"
                variant="glass"
                disabled={previewing || health?.assistantStatus !== 'available'}
                onClick={async () => {
                  setPreviewing(true);
                  try {
                    await onPreviewVoice(preferences?.voice_name || activeVoice);
                  } finally {
                    setPreviewing(false);
                  }
                }}
              >
                <Volume2 size={14} />
                {previewing ? '...' : 'Preview'}
              </GlassButton>
            </div>
          </div>

          <VoiceOrb state={voiceState} audioLevel={audioLevel} size="lg" />

          <div aria-label="Audio waveform" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, height: 34 }}>
            {Array.from({ length: 16 }).map((_, i) => {
              const dist = Math.abs(i - 7.5) / 7.5;
              const baseH = 6;
              const dyn = isWaveActive ? baseH + Math.max(4, audioLevel * 28) * (1 - dist * 0.55) : baseH;
              return (
                <span
                  key={i}
                  style={{
                    width: 4,
                    height: Math.round(dyn),
                    borderRadius: 9999,
                    background:
                      voiceState === 'speaking'
                        ? 'linear-gradient(180deg, var(--accent-cyan), var(--primary-blue))'
                        : 'linear-gradient(180deg, var(--primary-blue), var(--secondary-violet))',
                    opacity: isWaveActive ? 0.92 : 0.3,
                    transition: 'height 110ms ease-out, opacity 200ms ease',
                  }}
                />
              );
            })}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
              {!(isLiveRunning || speechListening) ? (
                <GlassButton variant="primary" onClick={handleMainMicAction}>
                  <Mic size={16} /> {t('startVoice')}
                </GlassButton>
              ) : (
                <GlassButton variant="danger" onClick={() => void onEndLive()}>
                  <PhoneOff size={16} /> {t('stopVoice')}
                </GlassButton>
              )}
              {(voiceState === 'listening' || speechListening) && (
                <GlassBadge tone="blue">{t('listening')}</GlassBadge>
              )}
              {voiceState === 'processing' && <GlassBadge tone="violet">{t('thinking')}</GlassBadge>}
            </div>

            {speechNotice && (
              <div className="lg-subpanel" style={{ width: '100%', padding: '10px 14px', fontSize: 12.5, background: 'var(--surface-info)' }}>
                {speechNotice}
              </div>
            )}
          </div>
        </GlassPanel>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minHeight: 540 }}>
          {/* Exact Brand Purchase & Action Review Card */}
          <GlassPanel style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: 15, fontWeight: 700 }}>Exact Brand Order Review</h3>
              {activeRequest ? (
                <GlassBadge
                  tone={
                    activeRequest.status === 'Confirmed'
                      ? 'emerald'
                      : activeRequest.status === 'Cancelled'
                        ? 'rose'
                        : 'amber'
                  }
                >
                  {activeRequest.status}
                </GlassBadge>
              ) : (
                <GlassBadge>Ready</GlassBadge>
              )}
            </div>

            {pendingApprovalPrompt && (
              <div
                className="lg-subpanel"
                style={{
                  padding: '10px 14px',
                  background: 'var(--surface-warning)',
                  color: 'var(--text-warning)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <span style={{ fontSize: 12.5 }}>
                  <strong>Confirmation Safeguard:</strong> Approve "{pendingApprovalPrompt}"?
                </span>
                <GlassButton
                  size="sm"
                  variant="primary"
                  onClick={() => void onSendAgentCommand(pendingApprovalPrompt, { confirmed: true, speakReply: speakReplies && !connected })}
                >
                  Approve & Execute
                </GlassButton>
              </div>
            )}

            {activeRequest ? (
              <div className="lg-subpanel" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, fontSize: 13 }}>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Brand & Product</div>
                    <div style={{ fontWeight: 700 }}>
                      {activeRequest.brand} {activeRequest.item_name}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Variant & Pack Size</div>
                    <div style={{ fontWeight: 600 }}>
                      {[activeRequest.variant, activeRequest.pack_size].filter(Boolean).join(' · ') || 'Standard'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Quantity</div>
                    <div style={{ fontWeight: 700 }}>
                      {activeRequest.quantity} {activeRequest.unit}
                      {activeRequest.total_measure && activeRequest.total_measure !== `${activeRequest.quantity} ${activeRequest.unit}`
                        ? ` (${activeRequest.total_measure})`
                        : ''}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Supplier & Estimate</div>
                    <div style={{ fontWeight: 600 }}>
                      {activeRequest.supplier_name}
                      {activeRequest.total_amount ? ` · ₹${activeRequest.total_amount}` : ''}
                    </div>
                  </div>
                </div>

                {activeRequest.supplier_notification_status === 'simulated_sent' && (
                  <GlassBadge tone="cyan" style={{ width: 'fit-content' }}>
                    Supplier Notification: Simulated (Demo Mode)
                  </GlassBadge>
                )}

                {['Draft', 'Awaiting Confirmation'].includes(activeRequest.status) && (
                  editingQty ? (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input
                        type="number"
                        min={1}
                        className="lg-input lg-input-pill"
                        style={{ width: 110, padding: '6px 12px' }}
                        value={qtyDraft}
                        onChange={(e) => setQtyDraft(e.target.value)}
                      />
                      <GlassButton
                        size="sm"
                        variant="primary"
                        disabled={busyAction}
                        onClick={async () => {
                          const val = Number(qtyDraft);
                          if (val > 0) {
                            setBusyAction(true);
                            await onEditRequestQty(val);
                            setBusyAction(false);
                            setEditingQty(false);
                          }
                        }}
                      >
                        Save Qty
                      </GlassButton>
                      <GlassButton size="sm" variant="glass" onClick={() => setEditingQty(false)}>Cancel</GlassButton>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <GlassButton
                        size="sm"
                        variant="primary"
                        disabled={busyAction}
                        onClick={async () => {
                          setBusyAction(true);
                          await onConfirmRequest();
                          setBusyAction(false);
                        }}
                      >
                        <CheckCircle2 size={14} /> Confirm Order
                      </GlassButton>
                      <GlassButton size="sm" variant="glass" onClick={() => setEditingQty(true)}>
                        <Edit3 size={14} /> Edit Qty
                      </GlassButton>
                      <GlassButton
                        size="sm"
                        variant="danger"
                        disabled={busyAction}
                        onClick={async () => {
                          setBusyAction(true);
                          await onCancelRequest();
                          setBusyAction(false);
                        }}
                      >
                        <XCircle size={14} /> Cancel
                      </GlassButton>
                    </div>
                  )
                )}
              </div>
            ) : (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Order any exact brand & pack size (e.g. “Order 5 packets of Aashirvaad Select Atta, 5 kg each”) and review the verified supplier match here before confirming.
              </div>
            )}

            {toolTrace.length > 0 && (
              <div className="lg-subpanel" style={{ padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Agent Activity Timeline ({toolTrace.length} steps)
                </div>
                {toolTrace.map((t, i) => (
                  <div key={`${t.tool}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <GlassBadge tone="blue" style={{ fontSize: 11, padding: '2px 8px' }}>
                        {i + 1}. {t.tool}()
                      </GlassBadge>
                      <span style={{ color: 'var(--text-slate)' }}>
                        {t.result.requires_confirmation
                          ? 'Awaiting confirmation'
                          : t.result.error
                            ? String(t.result.error)
                            : t.result.confirmed
                              ? 'Confirmed & Sent to Receiver'
                              : t.result.created
                                ? 'Draft ready'
                                : 'Executed'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {undoToastVisible && (
              <div
                className="lg-subpanel"
                style={{
                  padding: '10px 14px',
                  background: 'var(--surface-warning)',
                  color: 'var(--text-warning)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  fontSize: 12.5,
                }}
              >
                <span>Order confirmed & sent to Receiver! Need to reverse?</span>
                <GlassButton
                  size="sm"
                  variant="glass"
                  onClick={async () => {
                    await onUndoLast();
                    setUndoToastVisible(false);
                  }}
                >
                  <RotateCcw size={13} /> Undo (30s)
                </GlassButton>
              </div>
            )}
          </GlassPanel>

          {/* Transcript & Fast Command Input */}
          <GlassPanel style={{ padding: '18px 20px', flex: 1, display: 'flex', flexDirection: 'column', gap: 12, minHeight: 280 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: 15, fontWeight: 700 }}>Conversation Transcript</h3>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)', cursor: 'pointer' }}>
                <input type="checkbox" checked={speakReplies} onChange={(e) => setSpeakReplies(e.target.checked)} />
                Spoken TTS audio (async)
              </label>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', maxHeight: 270, display: 'flex', flexDirection: 'column', gap: 10, paddingRight: 4 }}>
              {transcript.length === 0 && !partialTurn && (
                <div style={{ fontSize: 13, color: 'var(--text-muted)', margin: 'auto 0', textAlign: 'center', padding: 18 }}>
                  Start Live Voice or send a command. VyapaarVoice AI matches exact Indian brands, pack sizes, and suppliers in real time.
                </div>
              )}

              {transcript.map((item, idx) => {
                const isOwner = item.role === 'owner';
                const isSystem = item.role === 'system';
                return (
                  <div
                    key={item.id || idx}
                    style={{
                      alignSelf: isSystem ? 'center' : isOwner ? 'flex-start' : 'flex-end',
                      maxWidth: isSystem ? '95%' : '85%',
                      padding: isSystem ? '6px 14px' : '10px 14px',
                      borderRadius: isSystem ? 9999 : isOwner ? '18px 18px 18px 4px' : '18px 18px 4px 18px',
                      background: isSystem
                        ? 'var(--surface-warning)'
                        : isOwner
                          ? 'var(--surface-bubble-owner)'
                          : 'linear-gradient(135deg, rgba(59,108,255,0.92), rgba(124,92,255,0.92))',
                      color: isSystem ? 'var(--text-warning)' : isOwner ? 'var(--text-navy)' : '#fff',
                      border: isOwner ? '1px solid var(--glass-border)' : 'none',
                      fontSize: isSystem ? 12 : 13.5,
                      lineHeight: 1.45,
                      boxShadow: '0 6px 16px -8px rgba(15, 23, 42, 0.14)',
                    }}
                  >
                    {!isSystem && (
                      <div style={{ fontSize: 10.5, opacity: 0.72, marginBottom: 3, fontWeight: 600 }}>
                        {isOwner ? 'Shop Owner' : 'VyapaarVoice AI'}
                        {item.language ? ` · ${item.language}` : ''}
                        {item.latency_ms ? ` · ${item.latency_ms}ms` : ''}
                      </div>
                    )}
                    <div>{item.text}</div>
                  </div>
                );
              })}

              {partialTurn && (
                <div
                  style={{
                    alignSelf: partialTurn.role === 'owner' ? 'flex-start' : 'flex-end',
                    maxWidth: '85%',
                    padding: '9px 14px',
                    borderRadius: 16,
                    background: 'var(--surface-row)',
                    border: '1px dashed var(--primary-blue)',
                    fontSize: 13,
                  }}
                >
                  <span style={{ fontSize: 10.5, fontWeight: 600, display: 'block', marginBottom: 2 }}>
                    {partialTurn.role === 'owner' ? 'Owner (speaking...)' : 'VyapaarVoice AI (speaking...)'}
                  </span>
                  {partialTurn.text}
                </div>
              )}
              <div ref={transcriptEndRef} />
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              <input
                type="text"
                className="lg-input lg-input-pill"
                placeholder="Order an exact brand, search catalogue, or customize theme..."
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
              />
              <GlassButton type="submit" variant="primary" size="icon" disabled={commandLoading || !textInput.trim()} aria-label="Send command">
                <Send size={15} />
              </GlassButton>
            </form>
          </GlassPanel>
        </div>
      </div>
    </div>
  );
};
