import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Menu, Settings, Store, User, WifiOff } from 'lucide-react';
import { api, apiUrl, flushOfflineQueue, getAuthToken, setAuthToken } from './api/client';
import { FirstOpenLanguageScreen } from './components/FirstOpenLanguageScreen';
import { GlassBadge, GlassButton, GlassPanel } from './components/GlassUI';
import { GlobalSearchBar } from './components/GlobalSearchBar';
import { LanguageOnboardingModal } from './components/LanguageOnboardingModal';
import { NotificationsBell } from './components/NotificationsBell';
import { OnboardingWizardModal } from './components/OnboardingWizardModal';
import { Sidebar } from './components/Sidebar';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { useLiveVoice } from './hooks/useLiveVoice';
import { ActivityLogPage } from './pages/ActivityLogPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { FindSuppliersPage } from './pages/FindSuppliersPage';
import { ForecastingPage } from './pages/ForecastingPage';
import { GodownsManagerPage } from './pages/GodownsManagerPage';
import { GoodsReceivedPage } from './pages/GoodsReceivedPage';
import { InventoryPage } from './pages/InventoryPage';
import { KhataInvoicesPage } from './pages/KhataInvoicesPage';
import { LoginPage } from './pages/LoginPage';
import { MarketplacePage } from './pages/MarketplacePage';
import { OverviewPage } from './pages/OverviewPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { PredictionsPage } from './pages/PredictionsPage';
import { PublicHomePage } from './pages/PublicHomePage';
import { PurchaseOrdersPage } from './pages/PurchaseOrdersPage';
import { ReceiverPortalPage } from './pages/ReceiverPortalPage';
import { ReceiversPage } from './pages/ReceiversPage';
import { RegisterPage } from './pages/RegisterPage';
import { ReportsPage } from './pages/ReportsPage';
import { SalesPage } from './pages/SalesPage';
import { SettingsPage } from './pages/SettingsPage';
import { SuppliersPage } from './pages/SuppliersPage';
import { VoiceAssistantPage } from './pages/VoiceAssistantPage';
import type { AuthUser, NavTab, SaleDraft, SupportedLanguage, UserRole } from './types';

const SHOPKEEPER_TABS = new Set<NavTab>([
  'overview',
  'voice',
  'inventory',
  'sales',
  'predictions',
  'find_suppliers',
  'suppliers',
  'forecasting',
  'marketplace',
  'purchases',
  'payments',
  'receivers',
  'receiving',
  'reports',
  'analytics',
  'khata',
  'activity',
  'settings',
]);
const RECEIVER_TABS = new Set<NavTab>([
  'rec_overview',
  'rec_voice',
  'rec_incoming',
  'rec_dispatch',
  'rec_godowns',
  'rec_catalogue',
  'rec_customers',
  'rec_payments',
  'rec_analytics',
  'rec_history',
  'settings',
]);

type RouteView = 'home' | 'login' | 'register' | 'dashboard';

function parseRoutePath(): RouteView {
  if (typeof window === 'undefined') return 'home';
  const p = window.location.pathname;
  if (p.startsWith('/register')) return 'register';
  if (p.startsWith('/login')) return 'login';
  if (p.startsWith('/dashboard') || p.startsWith('/app') || new URLSearchParams(window.location.search).has('tab')) {
    return 'dashboard';
  }
  return 'home';
}

function readRouteFromUrl(role?: UserRole): { tab: NavTab | null; statusFilter?: string } {
  if (typeof window === 'undefined') return { tab: null };
  const params = new URLSearchParams(window.location.search);
  const tabRaw = params.get('tab') as NavTab | null;
  const statusRaw = params.get('status') || undefined;
  if (!tabRaw) return { tab: null };
  if (role === 'receiver' && RECEIVER_TABS.has(tabRaw)) return { tab: tabRaw, statusFilter: statusRaw };
  if (role === 'shopkeeper' && SHOPKEEPER_TABS.has(tabRaw)) return { tab: tabRaw, statusFilter: statusRaw };
  return { tab: tabRaw, statusFilter: statusRaw };
}

const AppShell: React.FC = () => {
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [routeView, setRouteView] = useState<RouteView>(() => parseRoutePath());

  const initialUrlRoute = readRouteFromUrl();
  const [activeTab, setActiveTab] = useState<NavTab>(initialUrlRoute.tab || 'overview');
  const [inventoryPreFilter, setInventoryPreFilter] = useState<string | undefined>(
    initialUrlRoute.tab === 'inventory' ? initialUrlRoute.statusFilter : undefined
  );
  const [purchasePreFilter, setPurchasePreFilter] = useState<string | undefined>(
    initialUrlRoute.tab === 'purchases' ? initialUrlRoute.statusFilter : undefined
  );

  const [refreshTick, setRefreshTick] = useState(0);
  const [languages, setLanguages] = useState<SupportedLanguage[]>([]);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showShopWizard, setShowShopWizard] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [overviewSaleDraft, setOverviewSaleDraft] = useState<SaleDraft | null>(null);
  const [overviewLastReply, setOverviewLastReply] = useState<string | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  const { health, preferences, refreshPreferences } = useTheme();
  const { hasSelectedLanguage, t, setLanguage } = useLanguage();

  const triggerRefresh = useCallback(() => {
    setRefreshTick((n) => n + 1);
  }, []);

  const handlePrefsUpdated = useCallback(() => {
    void refreshPreferences();
  }, [refreshPreferences]);

  const navigatePublic = useCallback((target: 'home' | 'login' | 'register') => {
    setRouteView(target);
    if (typeof window !== 'undefined') {
      const targetUrl = target === 'home' ? '/' : `/${target}`;
      if (window.location.pathname !== targetUrl) {
        window.history.pushState({ publicRoute: target }, '', targetUrl);
      }
    }
  }, []);

  // Restore session on mount & protect /dashboard against unauthenticated access
  useEffect(() => {
    const token = getAuthToken();
    const initialPath = parseRoutePath();
    if (!token) {
      if (initialPath === 'dashboard' && typeof window !== 'undefined') {
        window.history.replaceState({ publicRoute: 'login' }, '', '/login');
        setRouteView('login');
      }
      setAuthChecked(true);
      return;
    }
    api.auth
      .me()
      .then((res) => {
        setAuthUser(res.user);
        setRouteView('dashboard');
        const urlState = readRouteFromUrl(res.user.role);
        const allowed = res.user.role === 'receiver' || res.user.role === 'supplier' ? RECEIVER_TABS : SHOPKEEPER_TABS;
        const nextTab = urlState.tab && allowed.has(urlState.tab)
          ? urlState.tab
          : res.user.role === 'receiver' || res.user.role === 'supplier'
            ? 'rec_overview'
            : 'overview';
        setActiveTab(nextTab);
        if (nextTab === 'inventory') setInventoryPreFilter(urlState.statusFilter || 'all');
        if (nextTab === 'purchases') setPurchasePreFilter(urlState.statusFilter || 'all');
        if (typeof window !== 'undefined') {
          const qs = new URLSearchParams();
          qs.set('tab', nextTab);
          if (urlState.statusFilter && urlState.statusFilter !== 'all') qs.set('status', urlState.statusFilter);
          window.history.replaceState({ tab: nextTab }, '', `/dashboard?${qs.toString()}`);
        }
      })
      .catch(() => {
        setAuthToken(null);
        if (initialPath === 'dashboard' && typeof window !== 'undefined') {
          window.history.replaceState({ publicRoute: 'login' }, '', '/login');
          setRouteView('login');
        }
      })
      .finally(() => setAuthChecked(true));
  }, []);

  // Support Browser Back / Forward buttons cleanly across both public routes & dashboard tabs
  useEffect(() => {
    const onPopState = () => {
      const nextRoute = parseRoutePath();
      if (!authUser) {
        if (nextRoute === 'dashboard') {
          window.history.replaceState({ publicRoute: 'login' }, '', '/login');
          setRouteView('login');
        } else {
          setRouteView(nextRoute);
        }
        return;
      }
      const urlState = readRouteFromUrl(authUser.role);
      const allowed = authUser.role === 'receiver' || authUser.role === 'supplier' ? RECEIVER_TABS : SHOPKEEPER_TABS;
      if (urlState.tab && allowed.has(urlState.tab)) {
        setActiveTab(urlState.tab);
        setInventoryPreFilter(urlState.tab === 'inventory' ? urlState.statusFilter || 'all' : undefined);
        setPurchasePreFilter(urlState.tab === 'purchases' ? urlState.statusFilter || 'all' : undefined);
      } else {
        setActiveTab(authUser.role === 'receiver' || authUser.role === 'supplier' ? 'rec_overview' : 'overview');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [authUser]);

  // Close profile menu on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  useEffect(() => {
    api
      .catalog()
      .then((res) => setLanguages(res.languages))
      .catch(() => undefined);
  }, []);

  // Online / Offline PWA Queue Sync
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void flushOfflineQueue().then((count) => {
        if (count > 0) {
          setSyncBanner(`Back online — synced ${count} queued offline action${count === 1 ? '' : 's'}.`);
          triggerRefresh();
        }
      });
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [triggerRefresh]);

  // Real-Time SSE subscription when server supports streaming (+ 5s safety poll)
  useEffect(() => {
    if (!authUser) return;
    const token = getAuthToken();
    if (!token) return;
    let es: EventSource | null = null;
    if (health?.liveWebsocketSupported !== false) {
      es = new EventSource(apiUrl(`/api/events?token=${encodeURIComponent(token)}`));
      es.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data) as { type?: string };
          if (msg.type && msg.type !== 'connected') {
            triggerRefresh();
          }
        } catch {
          // ignore ping
        }
      };
    }
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') triggerRefresh();
    }, 5000);
    return () => {
      es?.close();
      window.clearInterval(poll);
    };
  }, [authUser, health?.liveWebsocketSupported, triggerRefresh]);

  useEffect(() => {
    if (
      authUser?.role === 'shopkeeper' &&
      localStorage.getItem('vv_just_signed_up') === '1'
    ) {
      localStorage.removeItem('vv_just_signed_up');
      setShowShopWizard(true);
    }
  }, [authUser?.role]);

  const liveVoice = useLiveVoice(triggerRefresh, handlePrefsUpdated, {
    preferredMicId: preferences?.preferred_mic_id || undefined,
    preferredSpeakerId: preferences?.preferred_speaker_id || undefined,
    voiceOutputEnabled: preferences?.voice_output_enabled !== 'false',
    autoPlaySpeech: preferences?.auto_play_speech !== 'false',
    spokenLanguage: preferences?.ui_language || preferences?.spoken_language || preferences?.default_language || 'en-IN',
    role: authUser?.role,
  });

  // Strict per-account voice session isolation: never carry Shopkeeper voice history/drafts into Supplier (or vice versa)
  const resetVoiceRef = useRef(liveVoice.resetVoiceState);
  resetVoiceRef.current = liveVoice.resetVoiceState;
  useEffect(() => {
    resetVoiceRef.current();
    setOverviewSaleDraft(null);
    setOverviewLastReply(null);
  }, [authUser?.id, authUser?.role]);

  const handleNavigate = useCallback(
    (tab: NavTab, opts?: { inventoryFilter?: string; purchaseFilter?: string }) => {
      if (!authUser) return;
      const allowedSet = authUser.role === 'receiver' || authUser.role === 'supplier' ? RECEIVER_TABS : SHOPKEEPER_TABS;
      if (!allowedSet.has(tab)) return;

      let filterVal: string | undefined;
      if (tab === 'inventory') {
        filterVal = opts?.inventoryFilter !== undefined ? opts.inventoryFilter : 'all';
        setInventoryPreFilter(filterVal);
      } else if (tab === 'purchases') {
        filterVal = opts?.purchaseFilter !== undefined ? opts.purchaseFilter : 'all';
        setPurchasePreFilter(filterVal);
      }

      setActiveTab(tab);

      if (typeof window !== 'undefined') {
        const qs = new URLSearchParams();
        qs.set('tab', tab);
        if (filterVal && filterVal !== 'all') qs.set('status', filterVal);
        const targetUrl = `/dashboard?${qs.toString()}`;
        if (`${window.location.pathname}${window.location.search}` !== targetUrl) {
          window.history.pushState({ tab, status: filterVal }, '', targetUrl);
        }
      }
    },
    [authUser]
  );

  const handleLogout = useCallback(async () => {
    liveVoice.resetVoiceState();
    setOverviewSaleDraft(null);
    setOverviewLastReply(null);
    await api.auth.logout().catch(() => undefined);
    setAuthToken(null);
    setAuthUser(null);
    setProfileOpen(false);
    setRouteView('login');
    setActiveTab('overview');
    if (typeof window !== 'undefined') {
      window.history.replaceState({ publicRoute: 'login' }, '', '/login');
    }
  }, [liveVoice]);

  const handleOverviewVoiceCommand = useCallback(
    async (text: string) => {
      const res = await api.agentCommand({ text, sessionId: 'OVERVIEW-QUICK' });
      setOverviewLastReply(res.reply);
      if (res.pendingSaleDraft && res.pendingSaleDraft.status === 'Pending') {
        setOverviewSaleDraft(res.pendingSaleDraft);
      } else {
        setOverviewSaleDraft(null);
      }
      if (res.preferencesUpdated) void refreshPreferences();
      triggerRefresh();
    },
    [refreshPreferences, triggerRefresh]
  );

  const enterAuthenticatedDashboard = useCallback(
    (user: AuthUser) => {
      liveVoice.resetVoiceState();
      setOverviewSaleDraft(null);
      setOverviewLastReply(null);
      setAuthUser(user);
      setRouteView('dashboard');
      const defaultTab = user.role === 'receiver' || user.role === 'supplier' ? 'rec_overview' : 'overview';
      setActiveTab(defaultTab);
      if (user.preferred_language && !localStorage.getItem('vv_ui_lang')) {
        void setLanguage(user.preferred_language as Parameters<typeof setLanguage>[0]);
      }
      if (typeof window !== 'undefined') {
        window.history.replaceState({ tab: defaultTab }, '', `/dashboard?tab=${defaultTab}`);
      }
      void refreshPreferences();
    },
    [refreshPreferences, setLanguage]
  );

  if (!authChecked) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <GlassPanel style={{ padding: 28 }}>{t('loading')}</GlassPanel>
      </div>
    );
  }

  if (!hasSelectedLanguage) {
    return <FirstOpenLanguageScreen />;
  }

  if (!authUser) {
    if (routeView === 'register') {
      return (
        <RegisterPage
          onNavigateHome={() => navigatePublic('home')}
          onNavigateLogin={() => navigatePublic('login')}
          onCompleteOnboarding={enterAuthenticatedDashboard}
        />
      );
    }
    if (routeView === 'login' || routeView === 'dashboard') {
      return (
        <LoginPage
          onNavigateHome={() => navigatePublic('home')}
          onNavigateRegister={() => navigatePublic('register')}
          onLoginSuccess={enterAuthenticatedDashboard}
        />
      );
    }
    return (
      <PublicHomePage
        onNavigateLogin={() => navigatePublic('login')}
        onNavigateRegister={() => navigatePublic('register')}
      />
    );
  }

  return (
    <div className="app-shell">
      <Sidebar
        userRole={authUser.role}
        userName={authUser.display_name}
        activeTab={activeTab}
        onSelect={(t) => handleNavigate(t)}
        health={health}
        liveActive={liveVoice.connected || liveVoice.voiceState === 'awaiting_confirm'}
        mobileOpen={mobileDrawerOpen}
        onCloseMobile={() => setMobileDrawerOpen(false)}
      />

      <main className="app-main" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Clean Top Utility Header (Mobile Left Drawer Trigger + Search/Title + Notifications + Profile) */}
        <div className="no-print lg-mobile-compact-header" style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', flexWrap: 'wrap' }}>
          <button
            type="button"
            aria-label="Open navigation menu"
            className="lg-mobile-drawer-toggle lg-btn lg-btn-glass lg-btn-sm"
            onClick={() => setMobileDrawerOpen(true)}
          >
            <Menu size={18} />
          </button>
          {authUser.role === 'shopkeeper' ? (
            <div style={{ flex: '1 1 200px', minWidth: 0 }}>
              <GlobalSearchBar onNavigate={(t) => handleNavigate(t)} onDataChanged={triggerRefresh} />
            </div>
          ) : (
            <GlassPanel style={{ flex: 1, padding: '10px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderRadius: 22 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>
                {authUser.org_name}
              </span>
              <GlassBadge tone="cyan">{authUser.role === 'supplier' ? t('contractor') : t('receiver')}</GlassBadge>
            </GlassPanel>
          )}

          {!isOnline && (
            <GlassBadge tone="amber">
              <WifiOff size={13} /> Offline (Queued)
            </GlassBadge>
          )}
          <NotificationsBell refreshTick={refreshTick} userRole={authUser.role} onNavigate={(t) => handleNavigate(t)} />

          {/* Profile Menu (Header) */}
          <div ref={profileRef} style={{ position: 'relative' }}>
            <GlassButton
              type="button"
              size="sm"
              variant="glass"
              aria-label="Profile menu"
              onClick={() => setProfileOpen((v) => !v)}
            >
              <User size={15} />
              <span className="pub-nav-links">{authUser.display_name}</span>
            </GlassButton>

            {profileOpen && (
              <GlassPanel
                prism
                style={{
                  position: 'absolute',
                  right: 0,
                  top: 'calc(100% + 8px)',
                  width: 240,
                  padding: 14,
                  zIndex: 60,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Store size={15} color="var(--primary-blue)" />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{authUser.display_name}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {authUser.org_name}
                    </div>
                  </div>
                </div>
                <GlassBadge tone="violet" style={{ width: 'fit-content', textTransform: 'capitalize' }}>
                  {t(authUser.role === 'supplier' ? 'contractor' : authUser.role)}
                </GlassBadge>
                {authUser.role === 'shopkeeper' && (
                  <GlassButton
                    size="sm"
                    variant="glass"
                    onClick={() => {
                      setShowShopWizard(true);
                      setProfileOpen(false);
                    }}
                  >
                    <Store size={14} /> {t('onboardingTitle')}
                  </GlassButton>
                )}
                <GlassButton
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    handleNavigate('settings');
                    setProfileOpen(false);
                  }}
                >
                  <Settings size={14} /> {t('settings')}
                </GlassButton>
              </GlassPanel>
            )}
          </div>
        </div>

        {syncBanner && (
          <GlassBadge tone="emerald" style={{ width: 'fit-content' }}>{syncBanner}</GlassBadge>
        )}

        {/* SHOPKEEPER PORTAL ROUTES */}
        {authUser.role === 'shopkeeper' && activeTab === 'overview' && (
          <OverviewPage
            authUser={authUser}
            voiceState={liveVoice.voiceState}
            audioLevel={liveVoice.audioLevel}
            preferences={preferences}
            onNavigate={handleNavigate}
            onSendVoiceCommand={handleOverviewVoiceCommand}
            onStartVoice={() => handleNavigate('voice')}
            pendingSaleDraft={overviewSaleDraft}
            lastAiReply={overviewLastReply}
            onConfirmSaleDraft={async (draftId) => {
              const res = await api.confirmSale({ sale_draft_id: draftId });
              setOverviewLastReply(res.summary);
              setOverviewSaleDraft(null);
              triggerRefresh();
            }}
            onCancelSaleDraft={async (draftId) => {
              await api.cancelSaleDraft(draftId);
              setOverviewSaleDraft(null);
              setOverviewLastReply('Quick Sale cancelled. Stock unchanged.');
            }}
            refreshTick={refreshTick}
          />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'voice' && (
          <VoiceAssistantPage
            health={health}
            preferences={preferences}
            voiceState={liveVoice.voiceState}
            connected={liveVoice.connected}
            micMuted={liveVoice.micMuted}
            speakerMuted={liveVoice.speakerMuted}
            audioLevel={liveVoice.audioLevel}
            latencyMs={liveVoice.latencyMs}
            latencyMetrics={liveVoice.latencyMetrics}
            detectedLanguage={liveVoice.detectedLanguage}
            activeVoice={liveVoice.activeVoice}
            error={liveVoice.error}
            transcript={liveVoice.transcript}
            partialTurn={liveVoice.partialTurn}
            activeRequest={liveVoice.activeRequest}
            toolTrace={liveVoice.toolTrace}
            commandLoading={liveVoice.commandLoading}
            pendingApprovalPrompt={liveVoice.pendingApprovalPrompt}
            onStartLive={liveVoice.startLiveSession}
            onEndLive={liveVoice.endSession}
            onToggleMic={liveVoice.toggleMicMute}
            onToggleSpeaker={liveVoice.toggleSpeakerMute}
            onSwitchVoice={liveVoice.switchLiveVoice}
            onSwitchLanguage={liveVoice.switchLiveLanguage}
            onPreviewVoice={liveVoice.previewVoice}
            onSendLiveText={liveVoice.sendLiveTextTurn}
            onSendAgentCommand={liveVoice.sendAgentCommand}
            onConfirmRequest={liveVoice.confirmActiveRequest}
            onEditRequestQty={liveVoice.editActiveRequestQty}
            onCancelRequest={liveVoice.cancelActiveRequest}
            onUndoLast={liveVoice.undoLastAction}
            onNavigate={(t) => handleNavigate(t)}
          />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'inventory' && (
          <InventoryPage
            refreshTick={refreshTick}
            initialStatusFilter={inventoryPreFilter}
            onDataChanged={triggerRefresh}
            onNavigate={(t) => handleNavigate(t)}
          />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'sales' && (
          <SalesPage
            refreshTick={refreshTick}
            onDataChanged={triggerRefresh}
            spokenLanguage={preferences?.ui_language || preferences?.spoken_language || preferences?.default_language || 'en-IN'}
          />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'purchases' && (
          <PurchaseOrdersPage
            refreshTick={refreshTick}
            initialStatusFilter={purchasePreFilter}
            onDataChanged={triggerRefresh}
            onNavigate={(t) => handleNavigate(t)}
          />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'payments' && (
          <PaymentsPage
            role="shopkeeper"
            refreshTick={refreshTick}
            onDataChanged={triggerRefresh}
          />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'suppliers' && (
          <SuppliersPage
            refreshTick={refreshTick}
            onDataChanged={triggerRefresh}
            onNavigate={(t) => handleNavigate(t)}
          />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'forecasting' && (
          <ForecastingPage
            refreshTick={refreshTick}
            onDataChanged={triggerRefresh}
            onNavigate={(t) => handleNavigate(t)}
            onAskAiForecast={(q) => {
              handleNavigate('voice');
              void liveVoice.sendAgentCommand(q);
            }}
          />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'reports' && (
          <ReportsPage
            refreshTick={refreshTick}
            onDataChanged={triggerRefresh}
            onNavigate={(t) => handleNavigate(t)}
            onAskAiPrediction={() => {
              handleNavigate('voice');
              void liveVoice.sendAgentCommand('Next week lo ye items ayipoye chance undi?');
            }}
          />
        )}

        {/* Backward-compatible deep tab routes */}
        {authUser.role === 'shopkeeper' && activeTab === 'predictions' && (
          <PredictionsPage
            refreshTick={refreshTick}
            onDataChanged={triggerRefresh}
            onNavigate={(t) => handleNavigate(t)}
            onAskAiPrediction={() => {
              handleNavigate('voice');
              void liveVoice.sendAgentCommand('Next week lo ye items ayipoye chance undi?');
            }}
          />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'marketplace' && (
          <MarketplacePage refreshTick={refreshTick} onDataChanged={triggerRefresh} onNavigate={(t) => handleNavigate(t)} />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'find_suppliers' && (
          <FindSuppliersPage refreshTick={refreshTick} onDataChanged={triggerRefresh} onNavigate={(t) => handleNavigate(t)} />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'receivers' && (
          <ReceiversPage refreshTick={refreshTick} onDataChanged={triggerRefresh} />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'receiving' && (
          <GoodsReceivedPage refreshTick={refreshTick} onDataChanged={triggerRefresh} />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'analytics' && (
          <AnalyticsPage refreshTick={refreshTick} onDataChanged={triggerRefresh} onNavigate={(t) => handleNavigate(t)} />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'khata' && (
          <KhataInvoicesPage refreshTick={refreshTick} onDataChanged={triggerRefresh} />
        )}

        {authUser.role === 'shopkeeper' && activeTab === 'activity' && (
          <ActivityLogPage
            refreshTick={refreshTick}
            onDataChanged={() => {
              triggerRefresh();
              void refreshPreferences();
            }}
          />
        )}

        {/* RECEIVER & CONTRACTOR/SUPPLIER PORTAL ROUTES */}
        {(authUser.role === 'receiver' || authUser.role === 'supplier') && activeTab === 'rec_voice' && (
          <VoiceAssistantPage
            health={health}
            preferences={preferences}
            voiceState={liveVoice.voiceState}
            connected={liveVoice.connected}
            micMuted={liveVoice.micMuted}
            speakerMuted={liveVoice.speakerMuted}
            audioLevel={liveVoice.audioLevel}
            latencyMs={liveVoice.latencyMs}
            latencyMetrics={liveVoice.latencyMetrics}
            detectedLanguage={liveVoice.detectedLanguage}
            activeVoice={liveVoice.activeVoice}
            error={liveVoice.error}
            transcript={liveVoice.transcript}
            partialTurn={liveVoice.partialTurn}
            activeRequest={liveVoice.activeRequest}
            toolTrace={liveVoice.toolTrace}
            commandLoading={liveVoice.commandLoading}
            pendingApprovalPrompt={liveVoice.pendingApprovalPrompt}
            onStartLive={liveVoice.startLiveSession}
            onEndLive={liveVoice.endSession}
            onToggleMic={liveVoice.toggleMicMute}
            onToggleSpeaker={liveVoice.toggleSpeakerMute}
            onSwitchVoice={liveVoice.switchLiveVoice}
            onSwitchLanguage={liveVoice.switchLiveLanguage}
            onPreviewVoice={liveVoice.previewVoice}
            onSendLiveText={liveVoice.sendLiveTextTurn}
            onSendAgentCommand={liveVoice.sendAgentCommand}
            onConfirmRequest={liveVoice.confirmActiveRequest}
            onEditRequestQty={liveVoice.editActiveRequestQty}
            onCancelRequest={liveVoice.cancelActiveRequest}
            onUndoLast={liveVoice.undoLastAction}
            onNavigate={(t) => handleNavigate(t)}
          />
        )}

        {(authUser.role === 'receiver' || authUser.role === 'supplier') && activeTab === 'rec_godowns' && (
          <GodownsManagerPage refreshTick={refreshTick} onDataChanged={triggerRefresh} />
        )}

        {(authUser.role === 'receiver' || authUser.role === 'supplier') && activeTab === 'rec_payments' && (
          <PaymentsPage
            role={authUser.role}
            refreshTick={refreshTick}
            onDataChanged={triggerRefresh}
          />
        )}

        {(authUser.role === 'receiver' || authUser.role === 'supplier') && !['settings', 'rec_voice', 'rec_payments', 'rec_godowns'].includes(activeTab) && (
          <ReceiverPortalPage
            activeTab={activeTab}
            uiLang={preferences?.ui_language || 'en-IN'}
            refreshTick={refreshTick}
            onDataChanged={triggerRefresh}
            onNavigate={(t) => handleNavigate(t)}
          />
        )}

        {/* SHARED SAFE SETTINGS (Includes Sign Out at bottom) */}
        {activeTab === 'settings' && (
          <SettingsPage
            authEmail={authUser.email}
            authRole={authUser.role}
            ownerDisplayName={authUser.display_name}
            onLogout={() => void handleLogout()}
            onSettingsUpdated={() => {
              void refreshPreferences();
              triggerRefresh();
            }}
            onReopenLanguageOnboarding={authUser.role === 'shopkeeper' ? () => setShowOnboarding(true) : undefined}
          />
        )}
      </main>

      {showOnboarding && authUser.role === 'shopkeeper' && languages.length > 0 && (
        <LanguageOnboardingModal
          languages={languages}
          currentLanguage={preferences?.spoken_language || preferences?.default_language || 'te-IN'}
          onComplete={(chosenLang) => {
            setShowOnboarding(false);
            void refreshPreferences();
            void liveVoice.switchLiveLanguage(chosenLang).catch(() => undefined);
          }}
        />
      )}

      {showShopWizard && authUser.role === 'shopkeeper' && (
        <OnboardingWizardModal
          onClose={() => setShowShopWizard(false)}
          onDataChanged={triggerRefresh}
          onNavigate={(t) => handleNavigate(t)}
        />
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <ThemeProvider>
    <LanguageProvider>
      <AppShell />
    </LanguageProvider>
  </ThemeProvider>
);

export default App;
