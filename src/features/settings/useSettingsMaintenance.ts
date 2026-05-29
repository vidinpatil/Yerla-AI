import React from "react";
import { fetchWithRetry } from "../../utils/fetchWithRetry";
import { safeJsonParse } from "../../utils/safeJsonParse";
import { CacheAction, CacheDialogState, FullResetDialogState } from "./types";

type AddToast = (message: string, tone: "success" | "error" | "info") => void;

const BACKUP_STATUS_RESET_DELAY_MS = 3000;

export function useSettingsMaintenance({
  addToast,
  setBackupStatus,
  setRestoring,
  fetchApiKeys,
  fetchPrintifyData,
  fetchStats,
  fetchLogs,
  loadAiAccess,
  syncServerSpeedMode,
  printifyConfig,
  setPrintifyConfig,
  addBackgroundTask,
  updateBackgroundTask,
  incrementActiveModals,
  decrementActiveModals,
  resetThemeToDefault,
  setTrends,
  setKeywords,
  setDesigns,
  setPublishedDesigns,
  setPrintifyJobs,
  setLogs,
  resetInspire,
  setActiveTab,
  setProductType,
  setSearchTopic,
  setSelectedNiches,
  setLatestTrendTopics,
  setExpandedTrend,
  setPrintifyApiKey,
  setPrintifyShopId,
  setLogLevel,
  setLogsAutoRefresh,
  setSystemHealth,
  setGeminiDiagnostics,
  setPrintifyDiagnostics,
}: {
  addToast: AddToast;
  setBackupStatus: (status: "idle" | "success" | "error") => void;
  setRestoring: (value: boolean) => void;
  fetchApiKeys: () => Promise<void>;
  fetchPrintifyData: () => Promise<void>;
  fetchStats: () => Promise<void>;
  fetchLogs: () => Promise<void>;
  loadAiAccess: () => Promise<void>;
  syncServerSpeedMode: () => Promise<void>;
  printifyConfig: any;
  setPrintifyConfig: React.Dispatch<React.SetStateAction<any>>;
  addBackgroundTask: (task: any) => void;
  updateBackgroundTask: (id: string, update: any) => void;
  incrementActiveModals: () => void;
  decrementActiveModals: () => void;
  resetThemeToDefault: () => void;
  setTrends: (value: any[]) => void;
  setKeywords: (value: any[]) => void;
  setDesigns: (value: any[]) => void;
  setPublishedDesigns: (value: any[]) => void;
  setPrintifyJobs: (value: any[]) => void;
  setLogs: (value: any[]) => void;
  resetInspire: () => void;
  setActiveTab: (value: string) => void;
  setProductType: (value: string) => void;
  setSearchTopic: (value: string) => void;
  setSelectedNiches: (value: any[]) => void;
  setLatestTrendTopics: (value: any[]) => void;
  setExpandedTrend: (value: any) => void;
  setPrintifyApiKey: (value: string) => void;
  setPrintifyShopId: (value: string) => void;
  setLogLevel: (value: string) => void;
  setLogsAutoRefresh: (value: boolean) => void;
  setSystemHealth: (value: any) => void;
  setGeminiDiagnostics: (value: any) => void;
  setPrintifyDiagnostics: (value: any) => void;
}) {
  const [cacheDialog, setCacheDialog] = React.useState<CacheDialogState | null>(null);
  const [fullResetDialog, setFullResetDialog] = React.useState<FullResetDialogState | null>(null);

  React.useEffect(() => {
    if (cacheDialog) {
      incrementActiveModals();
      return () => decrementActiveModals();
    }
  }, [Boolean(cacheDialog), decrementActiveModals, incrementActiveModals]);

  React.useEffect(() => {
    if (fullResetDialog) {
      incrementActiveModals();
      return () => decrementActiveModals();
    }
  }, [Boolean(fullResetDialog), decrementActiveModals, incrementActiveModals]);

  const handleBackup = async () => {
    try {
      const res = await fetchWithRetry("/api/backup");
      if (!res.ok) {
        addToast("Backup failed", "error");
        return false;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `yerla-ai-backup-${new Date().toISOString().split("T")[0]}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      setBackupStatus("success");
      setTimeout(() => setBackupStatus("idle"), BACKUP_STATUS_RESET_DELAY_MS);
      return true;
    } catch (e: any) {
      addToast("Backup failed: " + e.message, "error");
      setBackupStatus("error");
      setTimeout(() => setBackupStatus("idle"), BACKUP_STATUS_RESET_DELAY_MS);
      return false;
    }
  };

  const handleRestore = async (file: File) => {
    if (!file) return;
    setRestoring(true);
    try {
      const text = await file.text();
      const backup = safeJsonParse(text);
      const acceptedBackupApps = new Set(["YERLA AI", "NANA POD APP"]);
      if (!acceptedBackupApps.has(String(backup?.app || ""))) {
        addToast("Invalid backup file. Please use a config backup created by YERLA AI or the legacy NANA POD APP.", "error");
        return;
      }
      if (backup.app === "NANA POD APP") {
        addToast("Legacy NANA POD APP backup detected. Restoring it with YERLA AI compatibility.", "success");
      }
      const res = await fetchWithRetry("/api/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(backup),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast("Restore failed: " + data.error, "error");
        return;
      }
      await fetchApiKeys();
      await fetchPrintifyData();
      await fetchStats();
      await loadAiAccess();
      await syncServerSpeedMode();
      const storesPart = typeof data.printify_stores_restored === "number"
        ? `, Stores: ${data.printify_stores_restored}`
        : "";
      addToast(
        `Restore complete! Keys: ${data.keys_restored}${storesPart}, Templates: ${data.templates_restored}, Settings: ${data.settings_restored}`,
        "success",
      );
    } catch (e: any) {
      addToast("Restore failed: " + e.message, "error");
    } finally {
      setRestoring(false);
    }
  };

  const toggleSafeMode = async () => {
    const nextEnabled = !(printifyConfig?.safeMode ?? true);
    try {
      const response = await fetchWithRetry("/api/printify/safe-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data?.error || "Failed to update safe publish mode");
      }
      setPrintifyConfig((prev) => (prev ? { ...prev, safeMode: nextEnabled } : prev));
      await fetchPrintifyData();
      addToast(`Safe publish mode ${nextEnabled ? "enabled" : "disabled"}`, "success");
    } catch (e: any) {
      addToast("Failed to update safe publish mode: " + e.message, "error");
    }
  };

  const handleClearUiCache = async () => {
    setCacheDialog({
      type: "ui",
      phase: "running",
      message: "Clearing remembered app preferences and preparing a clean reload...",
      detail: "Removing local tabs, theme choices, and session-like UI memory only.",
    });
    addBackgroundTask({
      id: "cache-ui",
      name: "Clear UI Cache",
      progress: 20,
      status: "active",
      message: "Clearing remembered app preferences...",
    });
    try {
      localStorage.removeItem("app-storage");
      updateBackgroundTask("cache-ui", {
        progress: 100,
        status: "complete",
        message: "UI cache cleared. Ready to reload.",
      });
      setCacheDialog({
        type: "ui",
        phase: "success",
        message: "UI cache cleared successfully. Reload the app to start with fresh local preferences.",
        detail: "No database records, keys, templates, or approved designs were touched.",
      });
      addToast("UI cache cleared. Reload when you are ready.", "success");
    } catch (e: any) {
      updateBackgroundTask("cache-ui", {
        progress: 100,
        status: "error",
        message: e.message,
      });
      setCacheDialog({
        type: "ui",
        phase: "error",
        message: "Failed to clear UI cache: " + e.message,
      });
      addToast("Failed to clear UI cache: " + e.message, "error");
    }
  };

  const handleClearMediaCache = async () => {
    const stepTimer = window.setTimeout(() => {
      setCacheDialog((prev) =>
        prev && prev.type === "media" && prev.phase === "running"
          ? {
              ...prev,
              message: "Scanning thumbnail cache safely...",
              detail: "Checking only preview thumbnails so important artwork stays safe.",
            }
          : prev,
      );
      updateBackgroundTask("cache-media", {
        progress: 40,
        message: "Scanning thumbnail preview cache...",
      });
    }, 120);

    const clearTimer = window.setTimeout(() => {
      setCacheDialog((prev) =>
        prev && prev.type === "media" && prev.phase === "running"
          ? {
              ...prev,
              message: "Removing cached thumbnail previews...",
              detail: "Approved designs, generated artwork, templates, and settings are being left untouched.",
            }
          : prev,
      );
      updateBackgroundTask("cache-media", {
        progress: 75,
        message: "Removing cached thumbnail previews...",
      });
    }, 500);

    setCacheDialog({
      type: "media",
      phase: "running",
      message: "Preparing thumbnail cache cleanup...",
      detail: "Only safe preview-cache files will be touched.",
    });
    addBackgroundTask({
      id: "cache-media",
      name: "Clear Media Cache",
      progress: 15,
      status: "active",
      message: "Preparing thumbnail cache cleanup...",
    });

    try {
      const res = await fetchWithRetry("/api/cache/media/clear", { method: "POST" });
      const data = await res.json();
      window.clearTimeout(stepTimer);
      window.clearTimeout(clearTimer);

      if (!res.ok) {
        const errorMessage = data.error || "Unknown error";
        updateBackgroundTask("cache-media", {
          progress: 100,
          status: "error",
          message: errorMessage,
        });
        setCacheDialog({
          type: "media",
          phase: "error",
          message: "Failed to clear media cache: " + errorMessage,
          detail: "Nothing important was removed.",
        });
        addToast("Failed to clear media cache: " + errorMessage, "error");
        return;
      }

      updateBackgroundTask("cache-media", {
        progress: 100,
        status: "complete",
        message: data.message || "Thumbnail cache cleared.",
      });
      setCacheDialog({
        type: "media",
        phase: "success",
        message: data.message || "Thumbnail cache cleared.",
        detail:
          typeof data.durationMs === "number"
            ? `Finished in ${Math.max(0.1, data.durationMs / 1000).toFixed(data.durationMs >= 1000 ? 1 : 2)}s.`
            : "Finished successfully.",
        filesRemoved: data.filesRemoved,
        directoriesRemoved: data.directoriesRemoved,
        durationMs: data.durationMs,
      });
      addToast(data.message || `Thumbnail cache cleared (${data.filesRemoved ?? 0} files).`, "success");
    } catch (e: any) {
      window.clearTimeout(stepTimer);
      window.clearTimeout(clearTimer);
      updateBackgroundTask("cache-media", {
        progress: 100,
        status: "error",
        message: e.message,
      });
      setCacheDialog({
        type: "media",
        phase: "error",
        message: "Failed to clear media cache: " + e.message,
        detail: "Nothing important was removed.",
      });
      addToast("Failed to clear media cache: " + e.message, "error");
    }
  };

  const openCacheDialog = (type: CacheAction) => {
    setCacheDialog({ type, phase: "confirm" });
  };

  const closeCacheDialog = () => {
    if (cacheDialog?.phase === "running") return;
    setCacheDialog(null);
  };

  const runCacheAction = async () => {
    if (!cacheDialog) return;
    if (cacheDialog.type === "ui") {
      await handleClearUiCache();
      return;
    }
    await handleClearMediaCache();
  };

  const handleReloadAfterUiClear = () => {
    window.location.reload();
  };

  const applyFreshClientState = async () => {
    // Full Reset wipes ALL persistent client state. Unlike Power Refresh, this
    // also nulls Printify config because the backend has truly deleted the
    // settings rows + templates, so we want the UI to reflect that.
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {
      // Some browsers throw .clear() in private mode; swallow silently.
    }
    setTrends([]);
    setKeywords([]);
    setDesigns([]);
    setPublishedDesigns([]);
    setPrintifyJobs([]);
    setLogs([]);
    resetThemeToDefault();
    setActiveTab("dashboard");
    setProductType("t-shirt");
    setSearchTopic("");
    setSelectedNiches([]);
    setLatestTrendTopics([]);
    setExpandedTrend(null);
    setPrintifyApiKey("");
    setPrintifyShopId("");
    setLogLevel("all");
    setLogsAutoRefresh(true);
    setSystemHealth(null);
    setGeminiDiagnostics(null);
    setPrintifyDiagnostics(null);
    resetInspire();

    await fetchApiKeys();
    await fetchPrintifyData();
    await fetchStats();
    await fetchLogs();
    await loadAiAccess();
  };

  const openFullResetDialog = async () => {
    setFullResetDialog({
      step: 1,
      phase: "loading",
      preview: null,
      confirmationInput: "",
      backupHandled: false,
      message: "Inspecting what the full reset will erase...",
      detail: "Only runtime data inside the app data folders will be touched.",
    });

    try {
      const res = await fetchWithRetry("/api/system/full-reset/preview");
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to inspect full reset scope.");
      }

      setFullResetDialog({
        step: 1,
        phase: "confirm",
        preview: data,
        confirmationInput: "",
        backupHandled: false,
      });
    } catch (e: any) {
      setFullResetDialog({
        step: 1,
        phase: "error",
        preview: null,
        confirmationInput: "",
        backupHandled: false,
        message: "Failed to inspect full reset scope.",
        detail: e.message,
      });
      addToast("Failed to inspect full reset scope: " + e.message, "error");
    }
  };

  const closeFullResetDialog = () => {
    if (fullResetDialog?.phase === "running") return;
    setFullResetDialog(null);
  };

  const goToFullResetStep = (step: 1 | 2 | 3) => {
    setFullResetDialog((prev) => (prev ? { ...prev, step, phase: "confirm" } : prev));
  };

  const markFullResetBackupHandled = async () => {
    const backupDownloaded = await handleBackup();
    if (backupDownloaded) {
      setFullResetDialog((prev) => (prev ? { ...prev, backupHandled: true } : prev));
    }
  };

  const skipFullResetBackup = () => {
    setFullResetDialog((prev) => (prev ? { ...prev, backupHandled: true } : prev));
  };

  const handleReloadAfterFullReset = () => {
    window.location.reload();
  };

  const runFullReset = async () => {
    if (!fullResetDialog) return;
    const confirmationText = String(fullResetDialog.preview?.confirmationText || "FULL RESET");
    if (fullResetDialog.confirmationInput.trim() !== confirmationText) {
      addToast(`Type ${confirmationText} to continue.`, "error");
      return;
    }

    setFullResetDialog((prev) =>
      prev
        ? {
            ...prev,
            phase: "running",
            message: "Performing full reset safely...",
            detail: "Clearing runtime data, shrinking the database file, and rebuilding a clean baseline.",
          }
        : prev,
    );

    addBackgroundTask({
      id: "full-system-reset",
      name: "Full System Reset",
      progress: 20,
      status: "active",
      message: "Clearing runtime data safely...",
    });

    try {
      const res = await fetchWithRetry("/api/system/full-reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: confirmationText }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Full reset failed.");
      }

      updateBackgroundTask("full-system-reset", {
        progress: 75,
        message: "Rebuilding the fresh app baseline...",
      });
      await applyFreshClientState();
      updateBackgroundTask("full-system-reset", {
        progress: 100,
        status: "complete",
        message: "Full reset complete. App state is fresh again.",
      });

      setFullResetDialog((prev) =>
        prev
          ? {
              ...prev,
              phase: "success",
              result: data,
              message: data.message || "Full reset complete.",
              detail:
                typeof data.durationMs === "number"
                  ? `Finished in ${Math.max(0.1, data.durationMs / 1000).toFixed(data.durationMs >= 1000 ? 1 : 2)}s.`
                  : "Finished successfully.",
            }
          : prev,
      );
      addToast("Full system reset complete.", "success");
    } catch (e: any) {
      updateBackgroundTask("full-system-reset", {
        progress: 100,
        status: "error",
        message: e.message,
      });
      setFullResetDialog((prev) =>
        prev
          ? {
              ...prev,
              phase: "error",
              message: "Full reset failed.",
              detail: e.message,
            }
          : prev,
      );
      addToast("Full reset failed: " + e.message, "error");
    }
  };

  return {
    cacheDialog,
    fullResetDialog,
    setFullResetDialog,
    handleBackup,
    handleRestore,
    toggleSafeMode,
    openCacheDialog,
    closeCacheDialog,
    runCacheAction,
    handleReloadAfterUiClear,
    openFullResetDialog,
    closeFullResetDialog,
    goToFullResetStep,
    markFullResetBackupHandled,
    skipFullResetBackup,
    handleReloadAfterFullReset,
    runFullReset,
  };
}
