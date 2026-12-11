import React from 'react';
import { ChevronRight } from 'lucide-react';

interface GlassPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  prism?: boolean;
  subtle?: boolean;
}

export const GlassPanel: React.FC<GlassPanelProps> = ({
  prism = false,
  subtle = false,
  className = '',
  children,
  ...rest
}) => {
  const base = subtle ? 'lg-subpanel' : `lg-panel ${prism ? 'lg-panel-prism' : ''}`;
  return (
    <div className={`${base} ${className}`.trim()} {...rest}>
      {children}
    </div>
  );
};

interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'glass' | 'danger';
  size?: 'md' | 'sm' | 'icon';
}

export const GlassButton: React.FC<GlassButtonProps> = ({
  variant = 'glass',
  size = 'md',
  className = '',
  children,
  ...rest
}) => {
  const sizeClass = size === 'sm' ? 'lg-btn-sm' : size === 'icon' ? 'lg-btn-icon' : '';
  return (
    <button className={`lg-btn lg-btn-${variant} ${sizeClass} ${className}`.trim()} {...rest}>
      {children}
    </button>
  );
};

interface GlassBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: 'neutral' | 'blue' | 'violet' | 'cyan' | 'emerald' | 'amber' | 'rose';
}

export const GlassBadge: React.FC<GlassBadgeProps> = ({
  tone = 'neutral',
  className = '',
  children,
  ...rest
}) => {
  const toneClass = tone === 'neutral' ? '' : `lg-badge-${tone}`;
  return (
    <span className={`lg-badge ${toneClass} ${className}`.trim()} {...rest}>
      {children}
    </span>
  );
};

export const StatusDot: React.FC<{ color: string; pulse?: boolean }> = ({ color, pulse = false }) => (
  <span className={`status-dot ${pulse ? 'pulse' : ''}`} style={{ backgroundColor: color }} />
);

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (val: T) => void;
}) {
  return (
    <div className="lg-segmented" role="tablist">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={value === opt.value}
          className={`lg-segmented-btn ${value === opt.value ? 'active' : ''}`}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`lg-switch ${checked ? 'on' : ''}`}
  >
    <span className="lg-switch-thumb" />
  </button>
);

export const SettingRow: React.FC<{
  icon: React.ComponentType<{ size?: number }>;
  iconColor?: string;
  label: string;
  subtitle?: string;
  rightText?: string;
  active?: boolean;
  danger?: boolean;
  onClick?: () => void;
  rightElement?: React.ReactNode;
}> = ({
  icon: Icon,
  iconColor = 'var(--primary-blue)',
  label,
  subtitle,
  rightText,
  active = false,
  danger = false,
  onClick,
  rightElement,
}) => {
  const content = (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
        <div
          className="lg-setting-icon-wrap"
          style={{
            color: danger ? 'var(--danger-rose)' : iconColor,
            background: danger ? 'rgba(220,38,38,0.1)' : 'rgba(21,128,61,0.1)',
          }}
        >
          <Icon size={17} />
        </div>
        <div style={{ minWidth: 0, textAlign: 'left' }}>
          <div style={{ fontWeight: 600, fontSize: 14, color: danger ? 'var(--danger-rose)' : 'var(--text-navy)' }}>
            {label}
          </div>
          {subtitle && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {subtitle}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        {rightText && <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 500 }}>{rightText}</span>}
        {rightElement !== undefined ? rightElement : onClick ? <ChevronRight size={16} color="var(--text-muted)" /> : null}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`lg-setting-row ${active ? 'active' : ''}`}>
        {content}
      </button>
    );
  }
  return <div className={`lg-setting-row ${active ? 'active' : ''}`}>{content}</div>;
};

export const SkeletonBlock: React.FC<{ width?: number | string; height?: number | string; radius?: number }> = ({
  width = '100%',
  height = 20,
  radius = 10,
}) => (
  <div
    className="lg-skeleton"
    style={{ width, height, borderRadius: radius }}
    aria-hidden="true"
  />
);

export const ErrorStateCard: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <GlassPanel style={{ padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
    <GlassBadge tone="rose">{message}</GlassBadge>
    {onRetry && (
      <GlassButton size="sm" variant="glass" onClick={onRetry}>
        Retry
      </GlassButton>
    )}
  </GlassPanel>
);

export const EmptyStateCard: React.FC<{ message: string }> = ({ message }) => (
  <GlassPanel style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13.5 }}>
    {message}
  </GlassPanel>
);

export const ModalDialog: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ open, title, onClose, children }) => {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        background: 'rgba(15, 23, 42, 0.48)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <GlassPanel
        onClick={(e) => e.stopPropagation()}
        style={{ width: 'min(520px, 100%)', maxHeight: '88vh', overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ fontSize: 16.5, fontWeight: 700 }}>{title}</h3>
          <GlassButton type="button" size="sm" variant="glass" onClick={onClose}>×</GlassButton>
        </div>
        {children}
      </GlassPanel>
    </div>
  );
};
