import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  Bell,
  Download,
  Home,
  LogOut,
  MapPin,
  Moon,
  Sparkles,
  Sun,
  Users,
  Utensils,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { AiMomAssistant } from './components/AiMomAssistant';
import { CommunityView } from './components/CommunityView';
import { FinanceView } from './components/FinanceView';
import { HouseholdModal } from './components/HouseholdModal';
import { HouseholdView } from './components/HouseholdView';
import { RecipesView } from './components/RecipesView';
import { SafeMapView } from './components/SafeMapView';
import { SignInScreen } from './components/SignInScreen';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { auth, authFetch, logOut } from './lib/firebase';
import {
  cacheApiResponse,
  flushOfflineMutations,
  getCachedApiResponse,
  getPendingMutationCount,
  queueOfflineMutation,
} from './lib/offlineQueue';
import type {
  AppUser,
  AppView,
  Household,
  HouseholdMember,
  NotificationItem,
} from './types/app';

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'household', label: 'Home', icon: Home },
  { id: 'recipes', label: 'Recipes', icon: Utensils },
  { id: 'finance', label: 'Budget', icon: Wallet },
  { id: 'community', label: 'Moms', icon: Users },
  { id: 'safemap', label: 'Safe Map', icon: MapPin },
];

export default function App() {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [activeView, setActiveView] = useState<AppView>('household');
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [household, setHousehold] = useState<Household | null>(null);
  const [members, setMembers] = useState<HouseholdMember[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showHouseholdModal, setShowHouseholdModal] = useState(false);

  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [isDark, setIsDark] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('esm_theme') === 'dark';
  });

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem('esm_theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFbUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Offline-resilient authenticated API helper
  const apiCall = useCallback(
    async (url: string, init: RequestInit = {}): Promise<Response> => {
      const method = (init.method || 'GET').toUpperCase();

      if (method === 'GET') {
        try {
          const res = await authFetch(url, init);
          if (res.ok) {
            const clone = res.clone();
            clone
              .json()
              .then((data) => cacheApiResponse(url, data))
              .catch(() => undefined);
          }
          return res;
        } catch (err) {
          const cached = await getCachedApiResponse<unknown>(url);
          if (cached !== null) {
            return new Response(JSON.stringify(cached), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          throw err;
        }
      }

      // Mutations: try live, or queue in IndexedDB if offline
      try {
        return await authFetch(url, init);
      } catch (err) {
        if (!navigator.onLine && (method === 'POST' || method === 'PATCH' || method === 'DELETE')) {
          let parsedBody: unknown = undefined;
          if (typeof init.body === 'string') {
            try {
              parsedBody = JSON.parse(init.body);
            } catch {
              parsedBody = init.body;
            }
          }
          await queueOfflineMutation({
            url,
            method: method as 'POST' | 'PATCH' | 'DELETE',
            body: parsedBody,
          });
          setPendingSyncCount(await getPendingMutationCount());
          return new Response(JSON.stringify({ queuedOffline: true }), {
            status: 202,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        throw err;
      }
    },
    [],
  );

  const loadSessionMe = useCallback(async () => {
    if (!fbUser) return;
    try {
      const res = await apiCall('/api/me');
      if (res.ok) {
        const data = await res.json();
        setAppUser(data.user);
        setHousehold(data.household);
        setMembers(data.members ?? []);
        setUnreadCount(data.unreadNotificationsCount ?? 0);
      }
    } catch (err) {
      console.error('Failed to load session:', err);
    }
  }, [fbUser, apiCall]);

  useEffect(() => {
    if (fbUser) {
      loadSessionMe();
    } else {
      setAppUser(null);
      setHousehold(null);
      setMembers([]);
    }
  }, [fbUser, loadSessionMe]);

  // Flush offline mutation queue when returning online
  useEffect(() => {
    if (!isOnline || !fbUser) return;
    flushOfflineMutations(authFetch)
      .then(async (synced) => {
        setPendingSyncCount(await getPendingMutationCount());
        if (synced > 0) {
          await loadSessionMe();
          setRefreshKey((k) => k + 1);
        }
      })
      .catch(console.error);
  }, [isOnline, fbUser, loadSessionMe]);

  const handleToggleNotifications = async () => {
    const next = !showNotifications;
    setShowNotifications(next);
    if (next) {
      const res = await apiCall('/api/notifications');
      const data = await res.json();
      if (Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
      }
      if (unreadCount > 0) {
        await apiCall('/api/notifications/read-all', { method: 'PATCH' });
        setUnreadCount(0);
      }
    }
  };

  const handleOpenAiWithPrompt = (prompt: string) => {
    setAiPrompt(prompt);
    setAiOpen(true);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
          Loading Eain Shin Ma...
        </div>
      </div>
    );
  }

  if (!fbUser) {
    return <SignInScreen />;
  }

  const activeTitle =
    NAV_ITEMS.find((n) => n.id === activeView)?.label || 'Eain Shin Ma';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 justify-between">
        <div className="space-y-6">
          <div>
            <p className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              Eain Shin Ma
            </p>
            <p className="text-xs text-teal-700 dark:text-teal-400 font-medium">
              အိမ်ရှင်မ · Family Companion
            </p>
          </div>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveView(item.id)}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <button
            onClick={() => setAiOpen(true)}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Ask အိမ်ရှင်မ AI
          </button>
        </div>

        <div className="space-y-3 pt-4 border-t border-slate-100 dark:border-slate-800">
          {household && (
            <button
              onClick={() => setShowHouseholdModal(true)}
              className="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {household.name}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Code {household.inviteCode} · {members.length} members
              </p>
            </button>
          )}
          <button
            onClick={() => logOut()}
            className="w-full min-h-[40px] px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar (3 zones, compact 56px on mobile) */}
        <header className="sticky top-0 z-30 h-14 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden text-base font-bold text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              Eain Shin Ma
            </span>
            <span className="hidden lg:inline text-sm font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
              {activeTitle}
            </span>
            {!isOnline && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
                <WifiOff className="w-3.5 h-3.5" />
                Offline{pendingSyncCount > 0 ? ` (${pendingSyncCount} queued)` : ''}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isInstalled && isInstallable && (
              <button
                onClick={install}
                className="min-h-[38px] px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Install App</span>
              </button>
            )}
            {!isInstalled && !isInstallable && isIOS && (
              <button
                onClick={() => setShowIosGuide(true)}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
              >
                Install
              </button>
            )}

            {household && (
              <button
                onClick={() => setShowHouseholdModal(true)}
                className="lg:hidden min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap cursor-pointer"
              >
                {household.inviteCode}
              </button>
            )}

            <div className="relative">
              <button
                onClick={handleToggleNotifications}
                aria-label="Notifications"
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 relative cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-amber-600" />
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-2 w-72 sm:w-80 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl p-4 z-40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      Household Notifications
                    </p>
                    <button
                      onClick={() => setShowNotifications(false)}
                      className="text-xs text-slate-500 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">All caught up.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
                      {notifications.map((n) => (
                        <div key={n.id} className="py-2">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white">
                            {n.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {n.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              onClick={() => setIsDark((d) => !d)}
              aria-label="Toggle theme"
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {!appUser || !household ? (
            <div className="space-y-4 py-6">
              <div className="h-44 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
            </div>
          ) : (
            <div key={refreshKey}>
              {activeView === 'household' && (
                <HouseholdView
                  household={household}
                  members={members}
                  onApiCall={apiCall}
                  onNavigate={setActiveView}
                  onOpenAiWithPrompt={handleOpenAiWithPrompt}
                />
              )}
              {activeView === 'recipes' && (
                <RecipesView
                  onApiCall={apiCall}
                  onNavigate={setActiveView}
                  onOpenAiWithPrompt={handleOpenAiWithPrompt}
                />
              )}
              {activeView === 'finance' && <FinanceView onApiCall={apiCall} />}
              {activeView === 'community' && <CommunityView onApiCall={apiCall} />}
              {activeView === 'safemap' && (
                <SafeMapView onApiCall={apiCall} onTripUpdated={loadSessionMe} />
              )}
            </div>
          )}
        </main>
      </div>

      {/* Mobile Floating Quick-Ask AI Button in Thumb Zone */}
      <button
        onClick={() => setAiOpen(true)}
        aria-label="Open Eain Shin Ma AI Mom Assistant"
        className="lg:hidden fixed right-4 bottom-20 z-40 min-h-[48px] px-4 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white shadow-lg flex items-center gap-2 text-xs font-semibold cursor-pointer"
      >
        <Sparkles className="w-4 h-4" />
        Ask AI
      </button>

      {/* Mobile Fixed Bottom Thumb Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 h-16 pb-safe">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveView(item.id)}
              className={`flex flex-col items-center justify-center min-h-[44px] cursor-pointer ${
                active
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-semibold mt-1 whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Household Management Modal */}
      {appUser && household && (
        <HouseholdModal
          isOpen={showHouseholdModal}
          onClose={() => setShowHouseholdModal(false)}
          user={appUser}
          household={household}
          members={members}
          onApiCall={apiCall}
          onRefresh={async () => {
            await loadSessionMe();
            setRefreshKey((k) => k + 1);
          }}
        />
      )}

      {/* Gemini AI Mom Assistant Drawer */}
      <AiMomAssistant
        isOpen={aiOpen}
        initialPrompt={aiPrompt}
        onClearInitialPrompt={() => setAiPrompt(null)}
        onClose={() => setAiOpen(false)}
        onApiCall={apiCall}
        onActionApplied={async () => {
          await loadSessionMe();
          setRefreshKey((k) => k + 1);
        }}
      />

      {/* iOS Safari Install Guide */}
      {showIosGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Install Eain Shin Ma on iPhone / iPad
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              1. Tap the <strong>Share</strong> button in Safari.
              <br />
              2. Scroll down and tap <strong>Add to Home Screen</strong>.
            </p>
            <button
              onClick={() => setShowIosGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-teal-700 text-white text-sm font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
