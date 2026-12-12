import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Building2,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  Mic,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Send,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Store,
  TrendingUp,
  Truck,
  User,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type { HealthStatus, NavTab, UserRole } from '../types';
import { GlassButton, GlassPanel, StatusDot } from './GlassUI';

interface SidebarProps {
  userRole: UserRole;
  userName: string;
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  health: HealthStatus | null;
  liveActive: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const SHOPKEEPER_ITEMS: Array<{ id: NavTab; icon: React.ComponentType<{ size?: number }> }> = [
  { id: 'overview', icon: LayoutDashboard },
  { id: 'inventory', icon: Package },
  { id: 'sales', icon: ShoppingBag },
  { id: 'purchases', icon: ShoppingCart },
  { id: 'payments', icon: CreditCard },
  { id: 'suppliers', icon: Truck },
  { id: 'forecasting', icon: TrendingUp },
  { id: 'reports', icon: BarChart3 },
  { id: 'settings', icon: Settings },
];

const RECEIVER_ITEMS: Array<{ id: NavTab; icon: React.ComponentType<{ size?: number }> }> = [
  { id: 'rec_overview', icon: LayoutDashboard },
  { id: 'rec_voice', icon: Mic },
  { id: 'rec_incoming', icon: Send },
  { id: 'rec_dispatch', icon: Truck },
  { id: 'rec_godowns', icon: Building2 },
  { id: 'rec_catalogue', icon: Package },
  { id: 'rec_customers', icon: Store },
  { id: 'rec_payments', icon: CreditCard },
  { id: 'rec_analytics', icon: BarChart3 },
  { id: 'rec_history', icon: ClipboardList },
  { id: 'settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  userRole,
  userName,
  activeTab,
  onSelect,
  health,
  liveActive,
  mobileOpen = false,
  onCloseMobile,
}) => {
  const { t } = useLanguage();
  const [tabletCollapsed, setTabletCollapsed] = useState(true);
  const navItems = userRole === 'receiver' || userRole === 'supplier' ? RECEIVER_ITEMS : SHOPKEEPER_ITEMS;

  const navLabel = (id: NavTab) => (id === 'rec_godowns' ? t('godowns') : t(id));

  const renderNavItems = (closeAfterClick = false) => (
    <nav className="lg-nav-list" aria-label="Left Sidebar Navigation">
      {navItems.map((item) => {
        const Icon = item.icon;
        const isActive = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            title={navLabel(item.id)}
            className={`lg-nav-item ${isActive ? 'active' : ''}`}
            onClick={() => {
              onSelect(item.id);
              if (closeAfterClick) onCloseMobile?.();
            }}
          >
            <Icon size={17} />
            <span className={closeAfterClick ? undefined : 'lg-sidebar-label'}>{navLabel(item.id)}</span>
            {item.id === 'voice' && liveActive && (
              <span className={closeAfterClick ? undefined : 'lg-sidebar-label'} style={{ marginLeft: 'auto' }}>
                <StatusDot color="#10b981" pulse />
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  const renderProfileFoot = (closeAfterClick = false) => (
    <button
      type="button"
      onClick={() => {
        onSelect('settings');
        if (closeAfterClick) onCloseMobile?.();
      }}
      className="lg-subpanel"
      style={{
        padding: '10px 12px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
        cursor: 'pointer',
        textAlign: 'left',
        width: '100%',
      }}
      title={t('settings')}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <User size={15} color="var(--primary-blue)" />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {userName}
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
            <StatusDot
              color={health?.assistantStatus === 'available' ? '#10b981' : '#f59e0b'}
              pulse={health?.assistantStatus === 'available'}
            />
            {health?.assistantStatus === 'available' ? 'Live AI' : 'Demo Mode'}
          </div>
        </div>
      </div>
      <Settings size={14} color="var(--text-muted)" />
    </button>
  );

  return (
    <>
      {/* Desktop / Tablet Fixed Left Sidebar */}
      <GlassPanel
        className={`lg-sidebar ${tabletCollapsed ? 'lg-sidebar-tablet-collapsed' : 'lg-sidebar-tablet-expanded'}`}
        role="navigation"
        aria-label="Primary Navigation"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div className="lg-brand" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <div className="lg-brand-orb" aria-hidden="true">
                <Activity size={17} />
              </div>
              <div className="lg-sidebar-label">
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 15, color: 'var(--text-navy)', lineHeight: 1.15 }}>
                  VyapaarVoice AI
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                  {userRole === 'supplier' ? t('contractor') : userRole === 'receiver' ? t('receiver') : t('shopkeeper')}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="lg-tablet-collapse-btn"
              aria-label={tabletCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setTabletCollapsed((v) => !v)}
              style={{
                border: '1px solid var(--glass-border)',
                background: 'var(--glass-bg-subtle)',
                borderRadius: 10,
                padding: 6,
                cursor: 'pointer',
                color: 'var(--text-navy)',
              }}
            >
              {tabletCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>
          </div>

          {renderNavItems(false)}
        </div>

        <div className="lg-sidebar-footer">{renderProfileFoot(false)}</div>
      </GlassPanel>

      {/* Mobile Collapsible Left-Side Navigation Drawer (NO Bottom Nav!) */}
      {mobileOpen && (
        <div className="lg-mobile-drawer-backdrop" onClick={onCloseMobile}>
          <GlassPanel
            className="lg-mobile-drawer-panel"
            role="dialog"
            aria-label="Mobile Navigation Drawer"
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div className="lg-brand-orb" style={{ width: 32, height: 32 }} aria-hidden="true">
                    <Activity size={16} />
                  </div>
                  <strong style={{ fontSize: 15 }}>VyapaarVoice AI</strong>
                </div>
                <GlassButton type="button" size="sm" variant="glass" aria-label={t('close')} onClick={onCloseMobile}>
                  <X size={16} />
                </GlassButton>
              </div>

              {renderNavItems(true)}
            </div>

            <div style={{ paddingTop: 12 }}>{renderProfileFoot(true)}</div>
          </GlassPanel>
        </div>
      )}
    </>
  );
};
