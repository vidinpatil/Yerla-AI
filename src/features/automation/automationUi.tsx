import React from "react";
import { CheckCircle2, Square } from "lucide-react";
import type { AutomationSettings, AutomationStatusResponse } from "../../types";

export const EMPTY_STATUS: AutomationStatusResponse = {
  settings: {
    productType: "t-shirt",
    seedTopic: "",
    trendSourceMode: "fresh",
    imageMode: "auto",
    selectedTrendTopics: [],
    completionMode: "attempt_target",
    maxImages: 3,
    targetReadyImages: undefined,
    maxAttempts: undefined,
    maxTrendsToExplore: 2,
    maxKeywordsPerTrend: 1,
    designsPerKeyword: 5,
    imageAspectRatio: "auto",
    autoPublishOnApproval: false,
    selectedTemplateIds: [],
    cooldownSeconds: 2,
    dailyImageCap: 8,
    skipRecentTopics: true,
    stopOnThinKeywordBatch: false,
  },
  run: {
    status: "idle",
    completionMode: "attempt_target",
    completionReason: null,
    runId: null,
    isActive: false,
    stopRequested: false,
    pauseRequested: false,
    startedAt: null,
    updatedAt: null,
    productType: "t-shirt",
    seedTopic: "",
    trendSourceMode: "fresh",
    stage: "idle",
    stageMessage: null,
    scannedTrends: 0,
    exploredKeywords: 0,
    savedIdeas: 0,
    attemptedImages: 0,
    generatedImages: 0,
    readyImages: 0,
    weakReviewImages: 0,
    brokenImages: 0,
    queuedBatchImages: 0,
    pendingBatchJobs: 0,
    approvedDesigns: 0,
    queuedPublishes: 0,
    duplicateSkips: 0,
    nextTrendIndex: 0,
    selectedTrendTopics: [],
    trendPlan: [],
    latestTrendTopic: null,
    latestKeywordPhrase: null,
    latestIdeaText: null,
    generatedDesignIds: [],
    manualUploadQueue: [],
    queuedDesignIds: [],
    publishedDesignIds: [],
    recentLogs: [],
    lastError: null,
  },
  templates: [],
  history: [],
  approvalQueue: [],
  manualUploadQueue: [],
  dailySummary: {
    runsToday: 0,
    imagesToday: 0,
    approvalsToday: 0,
    queuedPublishesToday: 0,
    failuresToday: 0,
  },
  recentTopics: [],
  productProfile: {
    label: "T-Shirts",
    searchExample: "retro gaming",
    copyGuidance: "Prefer natural wearable phrasing over literal SEO gift wording.",
  },
};

export type Notice = {
  tone: "info" | "success";
  message: string;
};

export type UpdateAutomationDraft = (updater: (previous: AutomationSettings) => AutomationSettings) => void;

export type AutomationToastTone = Notice["tone"] | "error";

export type RunActionName =
  | "pause"
  | "resume"
  | "retry-step"
  | "retry-run"
  | "close-run";

export type AutomationMutationResponse = AutomationStatusResponse & {
  error?: string;
  settings?: AutomationSettings;
};

type TrendPlanItem = AutomationStatusResponse["run"]["trendPlan"][number];

export const SOURCE_MODE_LABELS: Record<AutomationSettings["trendSourceMode"], string> = {
  fresh: "Fresh Scan Only",
  selected: "Use Selected Trends",
  hybrid: "Hybrid Fill",
};

export const COMPLETION_MODE_LABELS: Record<AutomationSettings["completionMode"], string> = {
  attempt_target: "Attempt Target",
  quality_target: "Quality Target",
};

export const ORIGIN_LABELS: Record<TrendPlanItem["origin"], string> = {
  selected_from_trends: "Selected",
  fresh_live_scan: "Fresh Live",
  partial_live_recovery: "Recovered Live",
  unknown: "Unknown",
};

export const STATUS_LABELS: Record<TrendPlanItem["status"], string> = {
  queued: "Queued",
  in_progress: "Running",
  batch_queued: "Batch Queued",
  manual_upload_pending: "Manual Upload",
  image_generated: "Image Ready",
  no_keywords: "No Keywords",
  thin_keywords: "Thin Keywords",
  no_saved_keywords: "Keyword Save Miss",
  no_ideas: "No Stable Idea",
  design_save_failed: "Save Failed",
  skipped_duplicate: "Skipped Duplicate",
  skipped_provider: "Skipped Provider",
  skipped_error: "Skipped Error",
};

export const BRIEF_STATE_LABELS: Record<TrendPlanItem["briefState"], string> = {
  brief_ready: "Brief Ready",
  fallback_brief: "Fallback Brief",
  lazy_backfilled: "Backfilled",
  brief_missing: "Brief Missing",
};

export function getOriginChipClass(origin: TrendPlanItem["origin"]) {
  if (origin === "selected_from_trends") return "border-emerald-400/30 bg-emerald-500/10 text-emerald-200";
  if (origin === "fresh_live_scan") return "border-sky-400/30 bg-sky-500/10 text-sky-200";
  if (origin === "partial_live_recovery") return "border-amber-400/30 bg-amber-500/10 text-amber-200";
  return "border-white/10 bg-white/5 text-zinc-300";
}

export function getTrendStatusChipClass(status: TrendPlanItem["status"]) {
  if (status === "image_generated") return "border-emerald-400/30 bg-emerald-500/10 text-emerald-200";
  if (status === "batch_queued") return "border-sky-400/30 bg-sky-500/10 text-sky-200";
  if (status === "manual_upload_pending") return "border-amber-400/30 bg-amber-500/10 text-amber-200";
  if (status === "in_progress") return "border-sky-400/30 bg-sky-500/10 text-sky-200";
  if (status === "queued") return "border-white/10 bg-white/5 text-zinc-300";
  if (status === "skipped_provider") return "border-amber-400/30 bg-amber-500/10 text-amber-200";
  return "border-red-400/25 bg-red-500/10 text-red-200";
}

export function getBriefStateChipClass(briefState: TrendPlanItem["briefState"]) {
  if (briefState === "brief_ready") return "border-emerald-400/30 bg-emerald-500/10 text-emerald-200";
  if (briefState === "lazy_backfilled") return "border-sky-400/30 bg-sky-500/10 text-sky-200";
  if (briefState === "fallback_brief") return "border-amber-400/30 bg-amber-500/10 text-amber-200";
  return "border-red-400/25 bg-red-500/10 text-red-200";
}

export function formatTimestamp(value: string | null) {
  if (!value) return "Not started yet";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

export function getRunTargetGoal(status: AutomationStatusResponse["run"], settings: AutomationSettings) {
  return status.completionMode === "quality_target"
    ? Math.max(1, Number(settings.targetReadyImages ?? 1))
    : Math.max(1, Number(settings.maxImages || 1));
}

export function getRunProgress(status: AutomationStatusResponse["run"], settings: AutomationSettings) {
  const targetImages = getRunTargetGoal(status, settings);
  const baseByStage: Record<string, number> = {
    idle: 0,
    initializing: 5,
    trends: 18,
    keywords: 38,
    ideas: 58,
    images: 78,
    waiting_batch_results: 90,
    waiting_manual_images: 88,
    waiting_approval: 92,
    paused: 96,
    completed: 100,
    stopped: 100,
    error: 100,
  };

  const base = baseByStage[status.stage] ?? 10;
  const progressCount = status.completionMode === "quality_target"
    ? status.readyImages
    : status.generatedImages + status.queuedBatchImages;
  const imageContribution = Math.min(18, Math.round((progressCount / targetImages) * 18));
  return Math.min(100, base + imageContribution);
}

export function getSourcePreview(settings: AutomationSettings, productLabel: string) {
  const selectedCount = settings.selectedTrendTopics.length;
  if (settings.trendSourceMode === "selected") {
    return {
      title: "Selected Trends Only",
      summary: selectedCount > 0
        ? `Automation will start from your ${selectedCount} hand-picked trend${selectedCount === 1 ? "" : "s"} and will not run a fresh scan first.`
        : "Automation is set to selected-only mode, but no trends are armed yet.",
    };
  }

  if (settings.trendSourceMode === "hybrid") {
    const fillCount = Math.max(0, settings.maxTrendsToExplore - selectedCount);
    return {
      title: "Hybrid Selected + Fresh Fill",
      summary: selectedCount > 0
        ? `Automation will use your ${selectedCount} selected trend${selectedCount === 1 ? "" : "s"} first, then run a fresh ${productLabel.toLowerCase()} scan to fill ${fillCount} more slot${fillCount === 1 ? "" : "s"} if needed.`
        : `No selected trends are armed, so this hybrid run will behave like a fresh ${productLabel.toLowerCase()} scan until you send picks from Trends Scanner.`,
    };
  }

  return {
    title: "Fresh Scan Only",
    summary: settings.seedTopic.trim()
      ? `Automation will run a fresh ${productLabel.toLowerCase()} scan for "${settings.seedTopic.trim()}" and keep refilling with fresh live trends until the image stop count is reached.`
      : `Automation will run a fresh general ${productLabel.toLowerCase()} scan and keep refilling with strong live candidates until the image stop count is reached.`,
  };
}

export function ToggleCard({
  title,
  description,
  checked,
  onToggle,
  accent,
}: {
  title: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
  accent: "emerald" | "amber";
}) {
  const cardClass =
    accent === "emerald"
      ? checked
        ? "border-emerald-400/30 bg-emerald-500/10"
        : "border-white/10 bg-zinc-900"
      : checked
        ? "border-amber-400/30 bg-amber-500/10"
        : "border-white/10 bg-zinc-900";

  const switchClass =
    checked
      ? accent === "emerald"
        ? "border-emerald-400/50 bg-emerald-500/20"
        : "border-amber-400/50 bg-amber-500/20"
      : "border-white/10 bg-white/5";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={`rounded-2xl border px-4 py-3 text-left transition cursor-pointer active:scale-[0.99] touch-manipulation flex items-center justify-between gap-4 ${cardClass}`}
    >
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">{title}</p>
        <p className="text-sm text-zinc-300 mt-2 break-words">{description}</p>
      </div>
      <span className={`shrink-0 inline-flex h-11 w-20 items-center rounded-full border px-1 transition ${switchClass}`}>
        <span
          className={`inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-zinc-900 shadow transition-transform ${
            checked ? "translate-x-9" : "translate-x-0"
          }`}
        >
          {checked ? <CheckCircle2 size={16} /> : <Square size={12} />}
        </span>
      </span>
    </button>
  );
}
