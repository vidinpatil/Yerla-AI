import { Trash2 } from "lucide-react";
import { motion } from "motion/react";
import type { SystemHealth } from "../../types";
import { speedModeMeta } from "./dashboardPresentation";

type DashboardHeaderProps = {
  networkStatus: "online" | "offline";
  speedMode: "free" | "batch" | "paid";
  systemHealth: SystemHealth | null;
  onPowerRefresh: () => void;
};

export function DashboardHeader({
  networkStatus,
  speedMode,
  systemHealth,
  onPowerRefresh,
}: DashboardHeaderProps) {
  return (
    <header className="flex items-center justify-between">
      <div>
        <h2 className="text-3xl font-display font-bold">Welcome back, Designer</h2>
        <p className="text-zinc-400 mt-1">Here&apos;s what&apos;s happening with your POD system.</p>
      </div>
      <div className="flex items-center gap-3">
        <div className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border ${speedModeMeta[speedMode].className}`}>
          <div className={`w-2 h-2 rounded-full ${speedModeMeta[speedMode].dot}`} />
          {speedModeMeta[speedMode].label}
        </div>
        <div
          className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border ${
            networkStatus === "online"
              ? "bg-sky-500/10 border-sky-500/20 text-sky-400"
              : "bg-zinc-800 border-zinc-700 text-zinc-400"
          }`}
        >
          <div className={`w-2 h-2 rounded-full ${networkStatus === "online" ? "bg-sky-400 animate-pulse" : "bg-zinc-500"}`} />
          {networkStatus === "online" ? "Online" : "Offline"}
        </div>
        {systemHealth && (
          <div
            className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold border ${
              systemHealth.status === "ok"
                ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                : "bg-red-500/10 border-red-500/20 text-red-400"
            }`}
          >
            <div className={`w-2 h-2 rounded-full ${systemHealth.status === "ok" ? "bg-emerald-400 animate-pulse" : "bg-red-400"}`} />
            {systemHealth.status === "ok" ? "System OK" : "System Error"}
            {(systemHealth.activeApiKeys || 0) > 0 && (
              <span className="text-zinc-500 font-normal">
                {" "}
                - {systemHealth.activeApiKeys} key{systemHealth.activeApiKeys !== 1 ? "s" : ""}
              </span>
            )}
            {(systemHealth.failedPrintifyJobs || 0) > 0 && (
              <span className="text-red-400"> - {systemHealth.failedPrintifyJobs} publish failed</span>
            )}
            {(systemHealth.pendingBatchJobs || 0) > 0 && (
              <span className="text-sky-300"> - {systemHealth.pendingBatchJobs} batch pending</span>
            )}
          </div>
        )}
        <motion.button
          whileTap={{ scale: 0.96 }}
          whileHover={{ scale: 1.02 }}
          onClick={(event) => {
            event.stopPropagation();
            onPowerRefresh();
          }}
          className="flex items-center gap-2 px-4 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl transition-all border border-red-500/20 text-sm font-bold uppercase tracking-wider"
        >
          <Trash2 size={18} />
          Power Refresh System
        </motion.button>
      </div>
    </header>
  );
}
