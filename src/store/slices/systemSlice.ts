import { StateCreator } from 'zustand';
import { SystemSlice, AppState } from './types';
import { getLogs } from '../../services/api';
import { fetchWithRetry } from '../../utils/fetchWithRetry';
import { DEFAULT_GEMINI_IMAGE_MODEL } from '../../constants/geminiModels';

const INITIAL_SSE_RECONNECT_DELAY_MS = 1000;
const MAX_SSE_RECONNECT_DELAY_MS = 30000;

export const createSystemSlice: StateCreator<
  AppState,
  [['zustand/persist', unknown]],
  [],
  SystemSlice
> = (set, get) => ({
  logs: [],
  setLogs: (logs) => set({ logs }),

  networkStatus: typeof navigator !== 'undefined' && navigator.onLine ? 'online' : 'offline',
  setNetworkStatus: (status) => set({ networkStatus: status }),
  
  logLevel: 'all',
  setLogLevel: (level) => set({ logLevel: level }),
  
  logsAutoRefresh: true,
  setLogsAutoRefresh: (refresh) => set({ logsAutoRefresh: refresh }),
  
  showResetConfirm: false,
  setShowResetConfirm: (show) => set({ showResetConfirm: show }),
  
  resetting: false,
  setResetting: (resetting) => set({ resetting: resetting }),
  
  restoring: false,
  setRestoring: (restoring) => set({ restoring: restoring }),
  
  backupStatus: 'idle',
  setBackupStatus: (status) => set({ backupStatus: status }),
  
  showHelpModal: false,
  setShowHelpModal: (show) => set({ showHelpModal: show }),
  
  showSidebarHelp: false,
  setShowSidebarHelp: (show) => set({ showSidebarHelp: show }),
  
  systemHealth: null,
  setSystemHealth: (health) => set({ systemHealth: health }),
  
  fetchLogs: async (level) => {
    try {
      const data = await getLogs(level);
      set({ logs: data });
    } catch (e) {
      console.error('Failed to fetch logs', e);
    }
  },
  
  clearLogs: async () => {
    try {
      const res = await fetchWithRetry('/api/logs', { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to clear logs');
      set({ logs: [] });
    } catch (e) {
      console.error('Failed to clear logs', e);
    }
  },
  
  handleSystemReset: async () => {
    const {
      setResetting,
      addToast,
      fetchStats,
      setTrends,
      setKeywords,
      setDesigns,
      setPublishedDesigns,
      setPrintifyJobs,
      fetchApiKeys,
      fetchPrintifyData,
      setSpeedMode,
      setPromptMode,
      setImageModel,
      setShowResetConfirm,
      resetInspire,
      resetThemeToDefault,
      setActiveTab,
      setProductType,
      setSearchTopic,
      setSelectedNiches,
      setLatestTrendTopics,
      setExpandedTrend,
      setLogs,
      setLogLevel,
      setLogsAutoRefresh,
      setNetworkStatus,
      setSystemHealth,
    } = get();
    setResetting(true);
    try {
      const res = await fetchWithRetry('/api/system/reset', { method: 'POST' });
      if (!res.ok) throw new Error('Reset failed');
      addToast('Power Refresh complete. Printify shop, templates, and keys are preserved.', 'success');

      // Clear ALL local browser storage so the UI truly starts fresh. Zustand
      // will repopulate Printify config from the server on the fetches below,
      // so we do NOT manually null Printify fields here — that would briefly
      // flash an empty Printify panel even though the server still has them.
      try {
        localStorage.clear();
        sessionStorage.clear();
      } catch {
        // Some browsers throw on .clear() in private mode; swallow silently.
      }

      // Reset transient in-memory state. NOTE: we intentionally do NOT touch
      // printifyApiKey / printifyShopId here — they belong to the server-side
      // settings table which the user explicitly wants preserved, and the
      // fetchPrintifyData() call below will repopulate them.
      setTrends([]);
      setKeywords([]);
      setDesigns([]);
      setPublishedDesigns([]);
      setPrintifyJobs([]);
      setLogs([]);
      resetThemeToDefault();
      setActiveTab('dashboard');
      setProductType('t-shirt');
      setSearchTopic('');
      setSelectedNiches([]);
      setLatestTrendTopics([]);
      setExpandedTrend(null);
      setLogLevel('all');
      setLogsAutoRefresh(true);
      setNetworkStatus(typeof navigator !== 'undefined' && navigator.onLine ? 'online' : 'offline');
      setSystemHealth(null);
      resetInspire();
      setShowResetConfirm(false);
      await fetchApiKeys();
      await fetchPrintifyData();
      await fetchStats();
      try {
        const modeResponse = await fetchWithRetry('/api/settings/mode');
        if (!modeResponse.ok) {
          throw new Error(`Failed to reload speed mode (${modeResponse.status})`);
        }
        const modeData = await modeResponse.json();
        if (modeData?.mode === 'free' || modeData?.mode === 'batch' || modeData?.mode === 'paid') {
          setSpeedMode(modeData.mode);
        }
        setPromptMode('full');
        setImageModel(DEFAULT_GEMINI_IMAGE_MODEL);
      } catch (error) {
        console.error('Failed to sync speed mode after reset', error);
      }
    } catch (e: any) {
      addToast('Reset failed: ' + e.message, 'error');
    } finally {
      setResetting(false);
    }
  },

  setupSSE: () => {
    let eventSource: EventSource | null = null;
    let reconnectDelay = INITIAL_SSE_RECONNECT_DELAY_MS;
    let reconnectTimer: any = null;
    const scheduledRefreshes = new Map<string, any>();
    const progressByJobStatus: Record<string, number> = {
      processing: 15,
      generating_seo: 35,
      uploading_image: 60,
      creating_products: 85,
      complete: 100,
      error: 100,
    };
    const labelByJobStatus: Record<string, string> = {
      processing: 'Preparing draft...',
      generating_seo: 'Generating SEO details...',
      uploading_image: 'Uploading artwork to Printify...',
      creating_products: 'Creating product drafts...',
      complete: 'Printify draft completed.',
      error: 'Printify draft failed.',
    };

    const scheduleRefresh = (key: string, action: () => Promise<void> | void, delay = 500) => {
      if (scheduledRefreshes.has(key)) return;
      const timer = setTimeout(async () => {
        scheduledRefreshes.delete(key);
        try {
          await action();
        } catch (error) {
          console.error(`[SSE:${key}] refresh failed`, error);
        }
      }, delay);
      scheduledRefreshes.set(key, timer);
    };

    const connect = () => {
      if (eventSource) eventSource.close();
      
      eventSource = new EventSource('/api/events');
      
      eventSource.onopen = () => {
        reconnectDelay = INITIAL_SSE_RECONNECT_DELAY_MS;
        console.log('[SSE] Connected');
      };

      eventSource.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          const { type, data } = payload;
          
          if (type === 'job_update') {
            const {
              printifyJobs,
              setPrintifyJobs,
              addToast,
              fetchPrintifyJobs,
              addBackgroundTask,
              updateBackgroundTask
            } = get();
            const existingJob = printifyJobs.find((job) => job.id === data.id);
            const taskId = `printify-job-${data.id}`;
            const taskName = `Printify Draft: ${data.idea || existingJob?.idea || `Job #${data.id}`}`;

            if (existingJob) {
              setPrintifyJobs(printifyJobs.map((job) => (
                job.id === data.id ? { ...job, ...data, error_message: data.error ?? job.error_message } : job
              )));
            } else {
              void fetchPrintifyJobs();
            }

            if (data.status === 'complete') {
              addBackgroundTask({
                id: taskId,
                name: taskName,
                progress: 100,
                status: 'complete',
                message: labelByJobStatus.complete,
              });
            } else if (data.status === 'error') {
              addBackgroundTask({
                id: taskId,
                name: taskName,
                progress: 100,
                status: 'error',
                message: data.error || data.error_message || labelByJobStatus.error,
              });
            } else {
              addBackgroundTask({
                id: taskId,
                name: taskName,
                progress: progressByJobStatus[data.status] || 20,
                status: 'active',
                message: labelByJobStatus[data.status] || 'Working on Printify draft...',
              });
              updateBackgroundTask(taskId, {
                progress: progressByJobStatus[data.status] || 20,
                message: labelByJobStatus[data.status] || 'Working on Printify draft...',
              });
            }

            if (data.status === 'complete' && existingJob?.status !== 'complete') {
              addToast(`Job #${data.id} complete`, 'success');
              void fetchPrintifyJobs();
            }

            if (data.status === 'error' && existingJob?.status !== 'error') {
              addToast(`Job #${data.id} failed`, 'error');
              void fetchPrintifyJobs();
            }
          } else if (type === 'data_update') {
            const {
              fetchApiKeys,
              fetchStats,
              fetchTrends,
              fetchKeywords,
              fetchDesigns,
              fetchPublishedDesigns,
              fetchPrintifyData,
              activeTab,
            } = get();

            if (data?.apiKeys) scheduleRefresh('api-keys', () => fetchApiKeys(), 400);
            if (data?.stats) scheduleRefresh('stats', () => fetchStats(), 450);
            if (data?.trends) scheduleRefresh('trends', () => fetchTrends(), 500);
            if (data?.keywords) scheduleRefresh('keywords', () => fetchKeywords(), 500);
            if (data?.designs) scheduleRefresh('designs', () => fetchDesigns(), 550);
            if (data?.printify) scheduleRefresh('printify', () => fetchPrintifyData(), 650);
            if (data?.publishedDesigns && activeTab === 'gallery') {
              scheduleRefresh('published-designs', () => fetchPublishedDesigns(true), 700);
            }
          }
        } catch (e) {
          // heartbeat
        }
      };

      eventSource.onerror = () => {
        console.warn(`[SSE] Disconnected. Reconnecting in ${reconnectDelay}ms...`);
        eventSource?.close();
        eventSource = null;
        
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
          reconnectDelay = Math.min(reconnectDelay * 2, MAX_SSE_RECONNECT_DELAY_MS);
          connect();
        }, reconnectDelay);
      };
    };

    connect();

    return () => {
      clearTimeout(reconnectTimer);
      scheduledRefreshes.forEach((timer) => clearTimeout(timer));
      scheduledRefreshes.clear();
      if (eventSource) eventSource.close();
    };
  }
});
