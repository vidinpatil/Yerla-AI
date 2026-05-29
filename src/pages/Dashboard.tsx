import { motion } from "motion/react";
import { DashboardApiUsageCard } from "../features/dashboard/DashboardApiUsageCard";
import { DashboardHeader } from "../features/dashboard/DashboardHeader";
import { DashboardHighlightsSection } from "../features/dashboard/DashboardHighlightsSection";
import { DashboardPrintifySection } from "../features/dashboard/DashboardPrintifySection";
import { DashboardStatsGrid } from "../features/dashboard/DashboardStatsGrid";
import { useDashboardPageController } from "../features/dashboard/useDashboardPageController";

export default function Dashboard() {
  const {
    SPRING_CONFIG,
    activeUsableKey,
    batchPendingJobs,
    networkStatus,
    openPrintifyTab,
    openResetConfirm,
    printifyConfig,
    printifyJobs,
    printifyJobSummary,
    recentDesigns,
    recentPrintifyJobs,
    speedMode,
    stats,
    systemHealth,
    topTrends,
  } = useDashboardPageController();

  // `layout` was removed from this wrapper. It used to animate every internal
  // layout change on the page — including ones triggered by harmless SSE
  // refreshes (stats ticking, job counts updating), which produced a subtle
  // pixel-shift "blink" across all cards. The page entrance/exit animations
  // below (initial/animate/exit) stay. Per-list reordering animations (e.g.
  // API keys in SettingsApiSection) keep their own `layout` prop where it's
  // actually useful — that one only fires on real list changes.
  return (
    <motion.div
      key="dashboard"
      initial={{ opacity: 0, scale: 0.98, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98, y: -20 }}
      transition={SPRING_CONFIG}
      className="space-y-8"
    >
      <DashboardHeader
        networkStatus={networkStatus}
        speedMode={speedMode}
        systemHealth={systemHealth}
        onPowerRefresh={openResetConfirm}
      />
      <DashboardStatsGrid stats={stats} batchPendingJobs={batchPendingJobs} />
      <DashboardPrintifySection
        printifyConfig={printifyConfig}
        printifyJobs={printifyJobs}
        printifyJobSummary={printifyJobSummary}
        recentPrintifyJobs={recentPrintifyJobs}
        onOpenPrintify={openPrintifyTab}
      />
      <DashboardApiUsageCard activeUsableKey={activeUsableKey} stats={stats} />
      <DashboardHighlightsSection topTrends={topTrends} recentDesigns={recentDesigns} />
    </motion.div>
  );
}
