import React from "react";
import { useStore } from "../../store/useStore";
import {
  findActiveUsableKey,
  getBatchPendingJobs,
  getPrintifyJobSummary,
  getRecentDesigns,
  getTopTrends,
} from "./dashboardPresentation";

export function useDashboardPageController() {
  const {
    systemHealth,
    networkStatus,
    trends,
    designs,
    apiKeys,
    stats,
    printifyJobs,
    printifyConfig,
    speedMode,
    setShowResetConfirm,
    setActiveTab,
    SPRING_CONFIG,
  } = useStore();

  // Note: data refresh on tab switch is handled centrally in App.tsx via
  // refreshActiveTabData(activeTab). SSE keeps everything in sync after that.
  // We intentionally do NOT fire another batch of fetches here — doing so
  // doubled every dashboard navigation's network cost.

  const safeApiKeys = React.useMemo(() => (Array.isArray(apiKeys) ? apiKeys : []), [apiKeys]);
  const now = new Date();
  const batchPendingJobs = React.useMemo(
    () => getBatchPendingJobs(stats, systemHealth),
    [stats, systemHealth],
  );
  const activeUsableKey = React.useMemo(
    () => findActiveUsableKey(safeApiKeys, now),
    [now, safeApiKeys],
  );
  const topTrends = React.useMemo(() => getTopTrends(trends), [trends]);
  const recentDesigns = React.useMemo(() => getRecentDesigns(designs), [designs]);
  const printifyJobSummary = React.useMemo(
    () => getPrintifyJobSummary(printifyJobs, printifyConfig?.templates?.length || 0),
    [printifyConfig?.templates?.length, printifyJobs],
  );
  const recentPrintifyJobs = React.useMemo(() => printifyJobs.slice(0, 4), [printifyJobs]);

  const openResetConfirm = React.useCallback(() => {
    setShowResetConfirm(true);
  }, [setShowResetConfirm]);

  const openPrintifyTab = React.useCallback(() => {
    setActiveTab("printify");
  }, [setActiveTab]);

  return {
    SPRING_CONFIG,
    activeUsableKey,
    batchPendingJobs,
    designs,
    networkStatus,
    openPrintifyTab,
    openResetConfirm,
    printifyConfig,
    printifyJobSummary,
    printifyJobs,
    recentDesigns,
    recentPrintifyJobs,
    speedMode,
    stats,
    systemHealth,
    topTrends,
    trends,
  };
}

export type DashboardPageController = ReturnType<typeof useDashboardPageController>;
