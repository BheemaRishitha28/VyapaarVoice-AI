import React from 'react';
import type { VoiceState } from '../types';

interface VoiceOrbProps {
  state: VoiceState;
  audioLevel?: number; // 0 to 1 real-time RMS
  size?: 'md' | 'lg';
  label?: string;
  onClick?: () => void;
}

const STATE_LABELS: Record<VoiceState, string> = {
  idle: 'Ready',
  connecting: 'Connecting',
  listening: 'Listening',
  processing: 'Processing',
  speaking: 'Speaking',
  interrupted: 'Interrupted',
  awaiting_confirm: 'Confirm Order',
  confirmed: 'Confirmed',
  error: 'Demo / Standby',
};

export const VoiceOrb: React.FC<VoiceOrbProps> = ({
  state,
  audioLevel = 0,
  size = 'lg',
  label,
  onClick,
}) => {
  const coreDim = size === 'lg' ? 184 : 118;
  const stageDim = size === 'lg' ? 300 : 186;
  const clamped = Math.max(0, Math.min(1, audioLevel));
  const active = state === 'listening' || state === 'speaking' || state === 'processing';

  const ring1Scale = 1 + clamped * 0.16 + (active ? 0.04 : 0);
  const ring2Scale = 1 + clamped * 0.28 + (active ? 0.08 : 0);
  const ring3Scale = 1 + clamped * 0.4 + (active ? 0.12 : 0);

  const ringColor =
    state === 'speaking'
      ? 'rgba(13, 148, 136, 0.36)'
      : state === 'listening'
        ? 'rgba(21, 128, 61, 0.34)'
        : state === 'interrupted' || state === 'awaiting_confirm'
          ? 'rgba(245, 158, 11, 0.42)'
          : state === 'confirmed'
            ? 'rgba(16, 185, 129, 0.38)'
            : 'rgba(15, 118, 110, 0.22)';

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); } : undefined}
      className="voice-orb-stage"
      style={{ width: stageDim, height: stageDim, cursor: onClick ? 'pointer' : undefined }}
      aria-label={`VyapaarVoice AI Orb: ${label || STATE_LABELS[state]}`}
    >
      <div
        className="voice-wave-ring"
        style={{
          width: coreDim + 34,
          height: coreDim + 34,
          borderColor: ringColor,
          transform: `scale(${ring1Scale})`,
          opacity: active ? 0.92 : 0.45,
        }}
      />
      <div
        className="voice-wave-ring"
        style={{
          width: coreDim + 68,
          height: coreDim + 68,
          borderColor: ringColor,
          transform: `scale(${ring2Scale})`,
          opacity: active ? 0.68 : 0.28,
        }}
      />
      <div
        className="voice-wave-ring"
        style={{
          width: coreDim + 104,
          height: coreDim + 104,
          borderColor: ringColor,
          transform: `scale(${ring3Scale})`,
          opacity: active ? 0.42 : 0.14,
        }}
      />

      <div
        className={`voice-orb-core state-${state}`}
        style={{
          width: coreDim,
          height: coreDim,
          transform: `scale(${1 + clamped * 0.08})`,
        }}
      >
        <div
          style={{
            width: '54%',
            height: '24%',
            position: 'absolute',
            top: '12%',
            left: '16%',
            borderRadius: '9999px',
            background: 'linear-gradient(180deg, rgba(255,255,255,0.78), rgba(255,255,255,0))',
            filter: 'blur(2px)',
            pointerEvents: 'none',
          }}
        />
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: size === 'lg' ? 14 : 11.5,
            fontWeight: 700,
            letterSpacing: '0.03em',
            color: '#0f172a',
            textShadow: '0 1px 10px rgba(255,255,255,0.85)',
          }}
        >
          {label || STATE_LABELS[state]}
        </span>
        {size === 'lg' && (
          <span
            style={{
              marginTop: 4,
              fontSize: 11,
              fontWeight: 600,
              color: 'rgba(15, 23, 42, 0.65)',
            }}
          >
            VyapaarVoice AI
          </span>
        )}
      </div>
    </div>
  );
};
