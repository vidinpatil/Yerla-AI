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

  return (
    <motion.div
      key="dashboard"
      layout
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
      <DashboardApiUsageCard activeUsableKey={activeUsableKey} stats={stats} />
      <DashboardHighlightsSection topTrends={topTrends} recentDesigns={recentDesigns} />
      <DashboardPrintifySection
        printifyConfig={printifyConfig}
        printifyJobs={printifyJobs}
        printifyJobSummary={printifyJobSummary}
        recentPrintifyJobs={recentPrintifyJobs}
        onOpenPrintify={openPrintifyTab}
      />
    </motion.div>
  );
}
