import type { ApiKey, Design, PrintifyJob, Stats, SystemHealth, Trend } from "../../types";

export const speedModeMeta = {
  free: {
    className: "bg-emerald-500/10 border-emerald-500/20 text-emerald-400",
    dot: "bg-emerald-400",
    label: "Free Mode",
  },
  batch: {
    className: "bg-sky-500/10 border-sky-500/20 text-sky-400",
    dot: "bg-sky-400 animate-pulse",
    label: "Batch Mode",
  },
  paid: {
    className: "bg-yellow-500/10 border-yellow-500/20 text-yellow-400",
    dot: "bg-yellow-400 animate-pulse",
    label: "Paid Mode",
  },
} as const;

export function getBatchPendingJobs(stats: Stats, systemHealth: SystemHealth | null) {
  return stats.pendingBatchJobs ?? systemHealth?.pendingBatchJobs ?? 0;
}

export function getRecentStatusClass(status: Design["status"]) {
  if (status === "approved") return "bg-emerald-500/10 text-emerald-400";
  if (status === "batch_queued") return "bg-sky-500/10 text-sky-300";
  if (status === "rejected") return "bg-red-500/10 text-red-400";
  return "bg-orange-500/10 text-orange-400";
}

export function findActiveUsableKey(apiKeys: ApiKey[], now: Date) {
  return apiKeys.find(
    (key) =>
      key.status === "active" &&
      key.is_verified === 1 &&
      (!key.rate_limited_until || new Date(key.rate_limited_until) < now),
  );
}

export function getTopTrends(trends: Trend[]) {
  return [...trends].sort((a, b) => b.opportunity_score - a.opportunity_score).slice(0, 5);
}

export function getRecentDesigns(designs: Design[]) {
  return designs.slice(0, 5);
}

export function getPrintifyJobSummary(printifyJobs: PrintifyJob[], templateCount: number) {
  const total = printifyJobs.length;
  const completed = printifyJobs.filter((job) => job.status === "complete").length;
  const failed = printifyJobs.filter((job) => job.status === "error").length;
  const pending = printifyJobs.filter((job) => !["complete", "error"].includes(job.status)).length;

  return {
    total,
    completed,
    failed,
    pending,
    templates: templateCount,
  };
}
