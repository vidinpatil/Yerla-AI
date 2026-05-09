import type { TrendMerchBriefState } from "../merchBrief.ts";

export type AutomationTrendSourceMode = "fresh" | "selected" | "hybrid";
export type AutomationTrendOrigin =
  | "selected_from_trends"
  | "fresh_live_scan"
  | "partial_live_recovery"
  | "unknown";
export type AutomationTrendPlanStatus =
  | "queued"
  | "in_progress"
  | "batch_queued"
  | "manual_upload_pending"
  | "image_generated"
  | "no_keywords"
  | "thin_keywords"
  | "no_saved_keywords"
  | "no_ideas"
  | "design_save_failed"
  | "skipped_duplicate"
  | "skipped_provider"
  | "skipped_error";

export type AutomationTrendPlanItem = {
  topic: string;
  trendId: number | null;
  origin: AutomationTrendOrigin;
  briefState: TrendMerchBriefState;
  status: AutomationTrendPlanStatus;
  note: string | null;
};

export type AutomationCompletionMode = "attempt_target" | "quality_target";
export type AutomationCompletionReason =
  | "target_reached"
  | "attempt_cap_reached"
  | "daily_cap_reached"
  | "trend_queue_exhausted"
  | "waiting_approval"
  | "manual_stop"
  | "manual_pause"
  | "no_usable_images"
  | "error";

export type AutomationSettings = {
  productType: string;
  seedTopic: string;
  trendSourceMode: AutomationTrendSourceMode;
  imageMode: "auto" | "manual";
  selectedTrendTopics: string[];
  completionMode: AutomationCompletionMode;
  maxImages: number;
  targetReadyImages?: number;
  maxAttempts?: number;
  maxTrendsToExplore: number;
  maxKeywordsPerTrend: number;
  // How many top-ranked design ideas to convert into design rows per keyword.
  // Each saved design gets an image generation call (or batch queue entry),
  // bounded by dailyImageCap and the run's target goal. Default 5 mirrors the
  // manual flow's behaviour, where the user can save up to 10 ideas per
  // keyword. Higher numbers extract more value from each trend/keyword scan
  // (lower API cost at the trend stage); 1 reverts to the legacy automation
  // behaviour (one design per keyword).
  designsPerKeyword: number;
  autoPublishOnApproval: boolean;
  selectedTemplateIds: number[];
  cooldownSeconds: number;
  dailyImageCap: number;
  skipRecentTopics: boolean;
  stopOnThinKeywordBatch: boolean;
  // Aspect ratio applied to every automation-generated image.
  // - "auto"    : preserve legacy behaviour (resolve from product type:
  //               phone-case → 9:16, poster → 4:5, everything else → 1:1).
  // - "1:1" / "3:4" / "16:9" / etc.  one of the 10 ratios from
  //               src/constants/aspectRatios.ts. Overrides the product-type
  //               default so the manual picker is the single source of
  //               truth across manual + automation flows.
  // Optional + defaults to "auto" so existing persisted settings keep
  // working unchanged.
  imageAspectRatio?: string;
};

export type AutomationRunStatus =
  | "idle"
  | "running"
  | "waiting_batch_results"
  | "waiting_manual_images"
  | "waiting_approval"
  | "completed"
  | "stopped"
  | "paused"
  | "error";

export type AutomationRunState = {
  status: AutomationRunStatus;
  completionMode: AutomationCompletionMode;
  completionReason: AutomationCompletionReason | null;
  runId: number | null;
  isActive: boolean;
  stopRequested: boolean;
  pauseRequested: boolean;
  startedAt: string | null;
  updatedAt: string | null;
  productType: string;
  seedTopic: string;
  trendSourceMode: AutomationTrendSourceMode;
  stage: string;
  stageMessage: string | null;
  scannedTrends: number;
  exploredKeywords: number;
  savedIdeas: number;
  attemptedImages: number;
  generatedImages: number;
  readyImages: number;
  weakReviewImages: number;
  brokenImages: number;
  queuedBatchImages: number;
  pendingBatchJobs: number;
  approvedDesigns: number;
  queuedPublishes: number;
  duplicateSkips: number;
  nextTrendIndex: number;
  selectedTrendTopics: string[];
  trendPlan: AutomationTrendPlanItem[];
  latestTrendTopic: string | null;
  latestKeywordPhrase: string | null;
  latestIdeaText: string | null;
  generatedDesignIds: number[];
  manualUploadQueue: number[];
  queuedDesignIds: number[];
  publishedDesignIds: number[];
  recentLogs: string[];
  lastError: string | null;
};

export type AutomationRunHistoryEntry = {
  id: number;
  status: AutomationRunStatus;
  completionMode: AutomationCompletionMode;
  completionReason: AutomationCompletionReason | null;
  stage: string;
  productType: string;
  seedTopic: string;
  trendSourceMode: AutomationTrendSourceMode;
  scannedTrends: number;
  exploredKeywords: number;
  savedIdeas: number;
  attemptedImages: number;
  generatedImages: number;
  readyImages: number;
  weakReviewImages: number;
  brokenImages: number;
  approvedDesigns: number;
  queuedPublishes: number;
  duplicateSkips: number;
  nextTrendIndex: number;
  selectedTrendTopics: string[];
  trendPlan: AutomationTrendPlanItem[];
  latestTrendTopic: string | null;
  latestKeywordPhrase: string | null;
  latestIdeaText: string | null;
  stageMessage: string | null;
  lastError: string | null;
  startedAt: string | null;
  updatedAt: string | null;
  completedAt: string | null;
};

export const DEFAULT_AUTOMATION_SETTINGS: AutomationSettings = {
  productType: "t-shirt",
  seedTopic: "",
  trendSourceMode: "fresh",
  imageMode: "auto",
  selectedTrendTopics: [],
  completionMode: "attempt_target",
  maxImages: 3,
  maxTrendsToExplore: 2,
  maxKeywordsPerTrend: 1,
  designsPerKeyword: 5,
  autoPublishOnApproval: false,
  selectedTemplateIds: [],
  cooldownSeconds: 2,
  dailyImageCap: 8,
  skipRecentTopics: true,
  stopOnThinKeywordBatch: false,
  imageAspectRatio: "auto",
};

export function createIdleAutomationRunState(): AutomationRunState {
  return {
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
  };
}
