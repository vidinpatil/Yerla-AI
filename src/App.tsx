import React, { Suspense, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Maximize2, Minimize2, Minus, MonitorDown, MonitorUp, X } from 'lucide-react';
import { useStore } from './store/useStore';
import { getDesktopBridge, type DesktopShellState } from './desktop/bridge';
import { fetchWithRetry } from './utils/fetchWithRetry';

const DashboardPage = React.lazy(() => import('./pages/Dashboard'));
const TrendsPage = React.lazy(() => import('./pages/Trends'));
const KeywordsPage = React.lazy(() => import('./pages/Keywords'));
const GenerationPage = React.lazy(() => import('./pages/Generation'));
const UploadsPage = React.lazy(() => import('./pages/Uploads'));
const GalleryPage = React.lazy(() => import('./pages/Gallery'));
const PrintifyPage = React.lazy(() => import('./pages/Printify'));
const AutomationPage = React.lazy(() => import('./pages/Automation'));
const SettingsPage = React.lazy(() => import('./pages/Settings'));
const InspirePage = React.lazy(() => import('./pages/Inspire'));

// Components
import { ModalContainer } from './components/ModalContainer';
import { useRubberBand } from './hooks/useRubberBand';
import { Sidebar } from './components/Sidebar';

const SYSTEM_HEALTH_POLL_INTERVAL_MS = 30000;
const FOREGROUND_SYNC_THROTTLE_MS = 15000;

function PageLoadingFallback() {
  return (
    <div className="flex min-h-[320px] items-center justify-center">
      <div className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium uppercase tracking-[0.16em] text-zinc-400">
        Loading view
      </div>
    </div>
  );
}

export default function App() {
  const mainScrollRef = React.useRef<HTMLElement>(null);
  const sidebarRef = React.useRef<HTMLElement>(null);
  useRubberBand(mainScrollRef);
  useRubberBand(sidebarRef);
  const desktopBridge = React.useMemo(() => getDesktopBridge(), []);
  const isDesktopApp = Boolean(desktopBridge?.isDesktopApp);
  const isTauriDesktop = desktopBridge?.runtime === 'tauri';
  const [desktopShellState, setDesktopShellState] = React.useState<DesktopShellState>({
    isFullscreen: false,
    isMaximized: false,
  });
  const bootstrappedRef = React.useRef(false);
  const lastForegroundSyncAtRef = React.useRef(0);

  const {
    activeTab,
    apiKeys, fetchApiKeys,
    fetchStats,
    fetchTrends,
    fetchKeywords,
    fetchDesigns,
    fetchPublishedDesigns,
    fetchPrintifyData,
    fetchLogs,
    setSystemHealth,
    setNetworkStatus,
    setSpeedMode,
    setPromptMode,
    logsAutoRefresh,
    themeConfig,
    activeModals
  } = useStore();
  const safeApiKeys = Array.isArray(apiKeys) ? apiKeys : [];

  const refreshActiveTabData = React.useCallback(async (tab: typeof activeTab) => {
    if (tab === 'dashboard') {
      await Promise.allSettled([
        fetchApiKeys(),
        fetchStats(),
        fetchTrends(),
        fetchKeywords(),
        fetchDesigns(),
        fetchPrintifyData(),
      ]);
      return;
    }
    if (tab === 'trends') {
      await Promise.allSettled([fetchStats(), fetchTrends()]);
      return;
    }
    if (tab === 'keywords') {
      await Promise.allSettled([fetchStats(), fetchKeywords()]);
      return;
    }
    if (tab === 'generation') {
      await Promise.allSettled([fetchStats(), fetchDesigns()]);
      return;
    }
    if (tab === 'uploads') {
      await Promise.allSettled([fetchStats(), fetchDesigns()]);
      return;
    }
    if (tab === 'gallery') {
      await Promise.allSettled([fetchStats(), fetchDesigns(), fetchPublishedDesigns(true), fetchPrintifyData()]);
      return;
    }
    if (tab === 'printify') {
      await fetchPrintifyData();
      return;
    }
    if (tab === 'settings') {
      await Promise.allSettled([fetchApiKeys(), fetchLogs()]);
    }
  }, [
    activeTab,
    fetchApiKeys,
    fetchDesigns,
    fetchKeywords,
    fetchLogs,
    fetchPrintifyData,
    fetchPublishedDesigns,
    fetchStats,
    fetchTrends,
  ]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', themeConfig.mode);
    document.documentElement.style.setProperty('--primary', themeConfig.primaryColor);
  }, [themeConfig]);

  useEffect(() => {
    if (activeModals > 0) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [activeModals]);
  
  useEffect(() => {
    if (isDesktopApp && desktopBridge?.setTitlebarColor) {
      desktopBridge.setTitlebarColor(themeConfig.mode === 'dark' ? '#0b0b0d' : '#ffffff');
    }
  }, [desktopBridge, isDesktopApp, themeConfig.mode]);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const syncHealth = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setNetworkStatus('offline');
        return;
      }

      fetchWithRetry('/api/health', { signal: controller.signal })
        .then(async (r) => {
          if (!r.ok) {
            let message = `Health check failed (${r.status})`;
            try {
              const data = await r.json();
              message = data?.error || message;
            } catch {
              // Keep fallback message when the response is not JSON.
            }
            throw new Error(message);
          }
          return r.json();
        })
        .then((d) => {
          setSystemHealth(d);
          setNetworkStatus('online');
        })
        .catch((e) => {
          if (e.name !== 'AbortError') {
            if (typeof navigator !== 'undefined' && !navigator.onLine) {
              setNetworkStatus('offline');
            }
            console.error('[HealthCheck]', e);
          }
        });
    };

    const runBootstrap = async () => {
      try {
        await fetchStats();
        if (cancelled) return;

        await fetchApiKeys();
        if (cancelled) return;

        await fetchWithRetry('/api/settings/mode', { signal: controller.signal })
          .then(async (r) => {
            if (!r.ok) {
              throw new Error(`Failed to load speed mode (${r.status})`);
            }
            return r.json();
          })
          .then((d) => {
            if (d?.mode === 'free' || d?.mode === 'batch' || d?.mode === 'paid') setSpeedMode(d.mode);
          });
        if (cancelled) return;

        await fetchWithRetry('/api/settings/prompt-mode', { signal: controller.signal })
          .then(async (r) => {
            if (!r.ok) {
              throw new Error(`Failed to load prompt mode (${r.status})`);
            }
            return r.json();
          })
          .then((d) => {
            if (d?.mode === 'full' || d?.mode === 'compact') setPromptMode(d.mode);
          });
        if (cancelled) return;

        syncHealth();
        if (cancelled) return;

        await fetchTrends();
        if (cancelled) return;

        await fetchKeywords();
        if (cancelled) return;

        await fetchDesigns();
        if (cancelled) return;

        await fetchPrintifyData();
        bootstrappedRef.current = true;
      } catch (e: any) {
        if (e?.name !== 'AbortError') {
          console.error('[Bootstrap]', e);
        }
      }
    };

    runBootstrap();

    const handleOnline = () => {
      setNetworkStatus('online');
      syncHealth();
    };
    const handleOffline = () => {
      setNetworkStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const healthInterval = window.setInterval(syncHealth, SYSTEM_HEALTH_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      controller.abort();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(healthInterval);
    };
  }, [fetchApiKeys, fetchDesigns, fetchKeywords, fetchPrintifyData, fetchStats, fetchTrends, setNetworkStatus, setPromptMode, setSpeedMode, setSystemHealth]);

  useEffect(() => {
    const { setupSSE } = useStore.getState();
    const cleanup = setupSSE();
    return () => cleanup();
  }, []);

  useEffect(() => {
    if (!bootstrappedRef.current && activeTab === 'dashboard') {
      return;
    }

    void refreshActiveTabData(activeTab);
  }, [
    activeTab,
    refreshActiveTabData,
  ]);

  useEffect(() => {
    const syncForegroundState = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (!bootstrappedRef.current || now - lastForegroundSyncAtRef.current < FOREGROUND_SYNC_THROTTLE_MS) return;
      lastForegroundSyncAtRef.current = now;
      void refreshActiveTabData(activeTab);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncForegroundState();
      }
    };

    window.addEventListener('focus', syncForegroundState);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('focus', syncForegroundState);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [activeTab, refreshActiveTabData]);

  useEffect(() => {
    const interval = setInterval(() => {
      const hasRateLimited = safeApiKeys.some(
        (key) => key.rate_limited_until && new Date(key.rate_limited_until) > new Date()
      );

      if (hasRateLimited || activeTab === 'settings') {
        fetchApiKeys();
        if (activeTab === 'settings' && logsAutoRefresh) fetchLogs();
      }
    }, 5000);

    return () => {
      clearInterval(interval);
    };
  }, [activeTab, safeApiKeys, fetchApiKeys, fetchLogs, logsAutoRefresh]);

  useEffect(() => {
    const interval = setInterval(() => {
      const { modeTimers, setModeTimers } = useStore.getState();
      if (Object.keys(modeTimers).length === 0) return;

      setModeTimers((prev) => {
        const next: Record<string, number> = {};
        for (const [key, value] of Object.entries(prev)) {
          const remaining = Math.max(0, Math.ceil(Number(value) || 0) - 1);
          if (remaining > 0) next[key] = remaining;
        }
        return next;
      });
    }, 1000);

    return () => {
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!isDesktopApp || !desktopBridge) return;

    let cancelled = false;
    desktopBridge.getShellState()
      .then((state) => {
        if (!cancelled) setDesktopShellState(state);
      })
      .catch(() => {
        if (!cancelled) setDesktopShellState({ isFullscreen: false, isMaximized: false });
      });

    const unsubscribe = desktopBridge.onShellStateChange((state) => {
      setDesktopShellState(state);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [desktopBridge, isDesktopApp]);

  const toggleTaskbarVisibility = async () => {
    try {
      const nextState = await desktopBridge?.toggleTaskbarVisibility();
      if (nextState) setDesktopShellState(nextState);
    } catch (error) {
      console.error('[DesktopShell]', error);
    }
  };

  const minimizeWindow = async () => {
    try {
      await desktopBridge?.minimizeWindow();
    } catch (error) {
      console.error('[DesktopShell]', error);
    }
  };

  const toggleMaximizeWindow = async () => {
    try {
      await desktopBridge?.toggleMaximizeWindow();
    } catch (error) {
      console.error('[DesktopShell]', error);
    }
  };

  const closeWindow = async () => {
    try {
      await desktopBridge?.closeWindow();
    } catch (error) {
      console.error('[DesktopShell]', error);
    }
  };

  const activePage = (() => {
    if (activeTab === 'dashboard') return <DashboardPage />;
    if (activeTab === 'trends') return <TrendsPage />;
    if (activeTab === 'keywords') return <KeywordsPage />;
    if (activeTab === 'generation') return <GenerationPage />;
    if (activeTab === 'uploads') return <UploadsPage />;
    if (activeTab === 'gallery') return <GalleryPage />;
    if (activeTab === 'printify') return <PrintifyPage />;
    if (activeTab === 'automation') return <AutomationPage />;
    if (activeTab === 'inspire') return <InspirePage />;
    return <SettingsPage />;
  })();

  return (
    <>
    <div className="flex h-screen flex-col overflow-hidden bg-zinc-950">
      {isDesktopApp && (
        <header className="desktop-titlebar border-b border-white/6 bg-zinc-950/95 text-zinc-100">
          <div
            className="desktop-drag-region flex h-full items-center justify-between gap-4 px-4"
            data-tauri-drag-region={isTauriDesktop ? '' : undefined}
          >
            <div className="flex min-w-0 items-center gap-3">
              <div className="h-2.5 w-2.5 rounded-full bg-emerald-400/85 shadow-[0_0_12px_rgba(52,211,153,0.45)]" />
              <span className="truncate text-sm font-semibold uppercase tracking-[0.16em] text-zinc-200">
                Yerla AI
              </span>
            </div>

            <div className={`desktop-no-drag flex items-center gap-2 ${isTauriDesktop ? '' : 'mr-[150px]'}`}>
              <button
                type="button"
                onClick={toggleTaskbarVisibility}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-white/20 hover:bg-white/10"
                title={desktopShellState.isFullscreen ? 'Show Windows taskbar' : 'Hide Windows taskbar'}
              >
                {desktopShellState.isFullscreen ? (
                  <MonitorDown className="h-3.5 w-3.5" />
                ) : (
                  <MonitorUp className="h-3.5 w-3.5" />
                )}
                <span>{desktopShellState.isFullscreen ? 'Show Taskbar' : 'Hide Taskbar'}</span>
              </button>

              {isTauriDesktop && (
                <div className="ml-2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={minimizeWindow}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-200 transition hover:border-white/20 hover:bg-white/10"
                    title="Minimize"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleMaximizeWindow}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-200 transition hover:border-white/20 hover:bg-white/10"
                    title={desktopShellState.isMaximized ? 'Restore Window' : 'Maximize Window'}
                  >
                    {desktopShellState.isMaximized ? (
                      <Minimize2 className="h-3.5 w-3.5" />
                    ) : (
                      <Maximize2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={closeWindow}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/20 bg-red-500/10 text-red-300 transition hover:bg-red-500/20"
                    title="Close"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      <div className="flex min-h-0 flex-1">
          <Sidebar sidebarRef={sidebarRef} />

          {/* Main Content */}
          <main ref={mainScrollRef} className="flex-1 elastic-scroll">
            <div className="rubber-band-content p-8">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 8, scale: 0.995 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.998 }}
                transition={{ 
                  type: 'spring', 
                  stiffness: 520, 
                  damping: 34, 
                  mass: 0.65,
                  opacity: { duration: 0.16 }
                }}
              >
                <Suspense fallback={<PageLoadingFallback />}>
                  {activePage}
                </Suspense>
              </motion.div>
            </AnimatePresence>
            </div>
          </main>
      </div>
    </div>

    <ModalContainer />
    </>
  );
}
