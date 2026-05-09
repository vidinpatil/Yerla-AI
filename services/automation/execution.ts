import { db } from "../db.ts";
import { buildPrompt } from "../../src/constants/styleGuide.ts";
import { normalizeProductType } from "../../src/constants/productProfiles.ts";
import { assessKeywordBatch } from "../keywordHelpers.ts";
import {
  ensureTrendMerchBriefForTrend,
  getTrendMerchBriefState,
  parseTrendMerchBrief,
  type TrendMerchBriefState,
} from "../merchBrief.ts";
import { callLocalJson } from "./localApi.ts";
import {
  buildFreshTrendPlanItems,
  buildSelectedTrendPlanItems,
  filterExcludedTopicCandidates,
  filterRecentTopicCandidates,
  getCandidateTopics,
  mergeTrackedTopics,
  prepareAutomationTrendCandidates,
  rankMatchedTrendCandidates,
  resolveSelectedTrendCandidates,
} from "./planning.ts";
import {
  buildAutomationCompletionSummary,
  getAutomationImageHeadroom,
  getAutomationTargetGoal,
  getEffectiveImageGoal,
  getReservedAttemptCount,
  shouldStopForImageTarget,
} from "./progress.ts";
import {
  buildImageOutcomeSnapshot,
  getBatchJobRowsForRun,
  getDailyPendingAutomationBatchCount,
  getDailySummary,
  getDesignById,
  getFreshLiveTrends,
  getGeneratedDesignStatuses,
  getLatestTrendId,
  getRecentlyUsedTrendTopics,
  getSavedKeywords,
  resolveSavedTrend,
  waitForFreshLiveTrends,
} from "./queries.ts";
import { selectAutomationIdea } from "./scoring.ts";
import { maybeApplyCooldown } from "./state.ts";
import { readSettings } from "./storage.ts";
import type {
  AutomationCompletionReason,
  AutomationRunState,
  AutomationSettings,
  AutomationTrendOrigin,
  AutomationTrendPlanItem,
  AutomationTrendPlanStatus,
} from "./types.ts";

type TrendProcessResult =
  | { outcome: "image_generated"; providerRecoveryUsed: boolean }
  | { outcome: "batch_queued"; providerRecoveryUsed: boolean }
  | { outcome: "manual_upload_pending"; providerRecoveryUsed: boolean }
  | {
      outcome: "no_keywords" | "thin_keywords" | "no_saved_keywords" | "no_ideas" | "design_save_failed";
      providerRecoveryUsed: boolean;
    };

type AutomationExecutionDeps = {
  appendRunLog: (message: string, level?: "info" | "warn" | "error") => void;
  getCurrentRun: () => AutomationRunState;
  maxTrackedTopics: number;
  publishAttempts: Map<number, number>;
  registerCurrentBatchCallback: () => void;
  stopApprovalWatcher: () => void;
  startApprovalWatcher: () => void;
  syncBatchCounts: (runId?: number | null) => void;
  syncImageOutcomeCounts: () => void;
  unregisterCurrentBatchCallback: () => void;
  updateRun: (updates: Partial<AutomationRunState>) => void;
  updateTrendPlanItem: (topic: string, updates: Partial<AutomationTrendPlanItem>) => void;
  weakReviewPublishSkips: Set<number>;
};

const AUTOMATION_KEYWORD_TIMEOUT_MS = 600000;
const AUTOMATION_KEYWORD_RECOVERY_TIMEOUT_MS = 300000;
const AUTOMATION_IDEA_TIMEOUT_MS = 480000;
export const AUTOMATION_IMAGE_TIMEOUT_MS = 600000;
const AUTOMATION_TREND_SCAN_BUDGET_MS = 300000;
const AUTOMATION_TREND_SCAN_TIMEOUT_MS = 600000;
const AUTOMATION_PUBLISH_QUEUE_TIMEOUT_MS = 120000;
const AUTOMATION_KEYWORD_SAVE_TIMEOUT_MS = 120000;
const AUTOMATION_DESIGN_SAVE_TIMEOUT_MS = 120000;

function isTransientAutomationError(error: any) {
  const message = String(error?.message || error || "").toLowerCase();
  return (
    message.includes("timeout") ||
    message.includes("aborted") ||
    message.includes("503") ||
    message.includes("overloaded") ||
    message.includes("high demand") ||
    message.includes("unavailable")
  );
}

function resolveAspectRatio(productType: string, settingsAspectRatio?: string) {
  // Explicit user choice from settings always wins. The picker in the
  // generation page (and the persisted Zustand store) is mirrored to
  // settings.imageAspectRatio so manual mode and automation share a single
  // source of truth.
  if (settingsAspectRatio && settingsAspectRatio !== "auto") {
    return settingsAspectRatio;
  }
  // "auto" (or unset) → fall back to the legacy product-type defaults so
  // existing automation runs that never touched the picker keep producing
  // the same aspect ratio they always have.
  switch (normalizeProductType(productType)) {
    case "phone-case":
      return "9:16";
    case "poster":
      return "4:5";
    default:
      return "1:1";
  }
}

function buildNoImageFailureMessage(params: {
  totalTrends: number;
  transientProviderSkips: number;
  nonTransientSkips: number;
  providerRecoveredNoImageCount: number;
  noKeywordCount: number;
  thinKeywordCount: number;
  noIdeaCount: number;
}) {
  if (
    params.transientProviderSkips > 0 &&
    params.transientProviderSkips + params.providerRecoveredNoImageCount >= params.totalTrends &&
    params.nonTransientSkips === 0 &&
    params.noIdeaCount === 0
  ) {
    return "Automation reached live trend and keyword exploration, but provider saturation blocked image-worthy output on every explored trend. Retry when Gemini demand is lower.";
  }

  if (params.noKeywordCount > 0 || params.thinKeywordCount > 0) {
    return "Automation explored the selected trends, but the keyword branches stayed too weak to turn into image-ready ideas. Try a more concrete seed topic or use stronger hand-picked trends.";
  }

  if (params.noIdeaCount > 0) {
    return "Automation reached keyword exploration, but the resulting branches did not turn into a stable top idea for image generation in this run. Try a more concrete seed topic or rerun later.";
  }

  return "Automation completed the explored trends, but none produced usable images in this run.";
}

export function createAutomationExecution(deps: AutomationExecutionDeps) {
  const getRun = deps.getCurrentRun;

  async function fetchFreshTrendCandidates(settings: AutomationSettings, trendFloorId: number) {
    let trendPayload: any = null;
    try {
      trendPayload = await callLocalJson("/api/generate/trends", {
        method: "POST",
        body: JSON.stringify({
          topic: settings.seedTopic,
          productType: settings.productType,
          mode: "broad",
          force: true,
          budgetMs: AUTOMATION_TREND_SCAN_BUDGET_MS,
        }),
      }, AUTOMATION_TREND_SCAN_TIMEOUT_MS);
    } catch (error: any) {
      deps.appendRunLog(`Broad scan request did not finish cleanly: ${error.message}`, "warn");
    }

    const trends = Array.isArray(trendPayload?.data)
      ? trendPayload.data
          .map((trend: any) => resolveSavedTrend(trend, settings.productType) || trend)
          .filter(Boolean)
      : [];

    if (trends.length > 0) {
      deps.appendRunLog(`Fresh trend scan returned ${trends.length} live candidate${trends.length === 1 ? "" : "s"} for this run.`);
      return trends.map((trend: any) => ({
        trend,
        origin: "fresh_live_scan" as const,
        briefState: getTrendMerchBriefState(parseTrendMerchBrief(trend?.merch_brief_json || trend?.merch_brief)),
      }));
    }

    const recoveredFreshTrends = await waitForFreshLiveTrends(
      settings.productType,
      trendFloorId,
      Math.max(settings.maxTrendsToExplore * 2, settings.maxTrendsToExplore),
    );
    if (recoveredFreshTrends.length > 0) {
      deps.appendRunLog(
        `Recovered ${recoveredFreshTrends.length} partial live trend${recoveredFreshTrends.length === 1 ? "" : "s"} from this run after the broad scan did not finish cleanly.`,
        "warn",
      );
      return recoveredFreshTrends.map((trend: any) => ({
        trend,
        origin: "partial_live_recovery" as const,
        briefState: getTrendMerchBriefState(parseTrendMerchBrief(trend?.merch_brief_json || trend?.merch_brief)),
      }));
    }

    return [];
  }

  function resolveTrendFromTopic(topic: string, productType: string) {
    return db.prepare(`
      SELECT *
      FROM trends
      WHERE topic = ?
        AND product_type = ?
        AND COALESCE(status, 'approved') != 'hidden'
      ORDER BY id DESC
      LIMIT 1
    `).get(topic, productType) as any;
  }

  function resolveTrendPlanEntry(entry: AutomationTrendPlanItem, productType: string) {
    if (entry.trendId && entry.trendId > 0) {
      const byId = db.prepare(`
        SELECT *
        FROM trends
        WHERE id = ?
          AND product_type = ?
          AND COALESCE(status, 'approved') != 'hidden'
        LIMIT 1
      `).get(entry.trendId, productType) as any;
      if (byId) return byId;
    }
    return resolveTrendFromTopic(entry.topic, productType);
  }

  async function generateAutomationKeywordPayload(preparedTrend: any, settings: AutomationSettings, briefState: TrendMerchBriefState) {
    const baseBody = {
      topics: [preparedTrend.topic],
      trendId: preparedTrend.id,
      productType: settings.productType,
    };
    const attempts = [
      {
        body: baseBody,
        timeoutMs: AUTOMATION_KEYWORD_TIMEOUT_MS,
        recoveryMode: false,
      },
      {
        body: {
          ...baseBody,
          skipSearchResearch: true,
          maxRefills: 0,
          keywordAttempts: 1,
        },
        timeoutMs: AUTOMATION_KEYWORD_RECOVERY_TIMEOUT_MS,
        recoveryMode: true,
      },
    ];

    let lastError: any = null;
    for (let attemptIndex = 0; attemptIndex < attempts.length; attemptIndex += 1) {
      const attempt = attempts[attemptIndex];
      try {
        const payload = await callLocalJson("/api/generate/keywords", {
          method: "POST",
          body: JSON.stringify(attempt.body),
        }, attempt.timeoutMs);
        return {
          payload,
          automationRecoveryUsed: attempt.recoveryMode,
        };
      } catch (error: any) {
        lastError = error;
        const transient = isTransientAutomationError(error);
        if (!transient || attemptIndex >= attempts.length - 1) break;

        const message = error?.message || String(error);
        deps.appendRunLog(
          `Keyword exploration for ${preparedTrend.topic} did not finish in full mode: ${message}. Retrying once in provider-light mode.`,
          "warn",
        );
        deps.updateTrendPlanItem(preparedTrend.topic, {
          briefState,
          note: "Keyword generation is retrying in provider-light mode after a transient timeout.",
        });
        deps.updateRun({
          stage: "keywords",
          stageMessage: `Retrying keywords for ${preparedTrend.topic} in provider-light mode`,
        });
        await maybeApplyCooldown(settings);
      }
    }

    throw lastError;
  }

  async function buildTrendPlan(settings: AutomationSettings, trendFloorId: number) {
    const maxTrends = Math.max(settings.maxTrendsToExplore, 1);
    const mode = settings.trendSourceMode;
    const selectedCandidates = mode === "fresh"
      ? []
      : await prepareAutomationTrendCandidates(resolveSelectedTrendCandidates(settings, resolveTrendFromTopic), "lazy_backfill");
    const selectedByTopic = getCandidateTopics(selectedCandidates);
    const plan = buildSelectedTrendPlanItems(selectedCandidates, maxTrends);

    if (plan.length > 0) {
      deps.appendRunLog(
        `Using ${plan.length} selected trend${plan.length === 1 ? "" : "s"} from Trends Scanner first.`,
      );
    }

    if (mode === "selected") {
      return plan.slice(0, maxTrends);
    }

    const freshCandidates = await prepareAutomationTrendCandidates(
      await fetchFreshTrendCandidates(settings, trendFloorId),
      "lazy_backfill",
    );
    if (freshCandidates.length === 0) {
      return plan.slice(0, maxTrends);
    }

    let rankedFreshCandidates = rankMatchedTrendCandidates(freshCandidates, !settings.seedTopic);

    if (settings.skipRecentTopics) {
      const recentTopics = getRecentlyUsedTrendTopics(settings.productType);
      const filteredFresh = filterRecentTopicCandidates(rankedFreshCandidates, recentTopics, selectedByTopic);
      rankedFreshCandidates = filteredFresh.candidates;
      if (filteredFresh.skipped > 0) {
        deps.updateRun({ duplicateSkips: getRun().duplicateSkips + filteredFresh.skipped });
        deps.appendRunLog(`Skipped ${filteredFresh.skipped} recently used fresh trend topic${filteredFresh.skipped === 1 ? "" : "s"} to keep runs fresher.`);
      }
    } else {
      rankedFreshCandidates = filterExcludedTopicCandidates(rankedFreshCandidates, selectedByTopic);
    }

    const freshPlan = buildFreshTrendPlanItems(
      rankedFreshCandidates,
      Math.max(0, maxTrends - plan.length),
      selectedByTopic,
      "run",
    );
    if (freshPlan.length === 0) {
      return plan.slice(0, maxTrends);
    }

    return [...plan, ...freshPlan].slice(0, maxTrends);
  }

  function appendTrendWaveToRun(plan: AutomationTrendPlanItem[]) {
    if (plan.length === 0) return;
    const run = getRun();
    deps.updateRun({
      scannedTrends: run.scannedTrends + plan.length,
      selectedTrendTopics: mergeTrackedTopics(run.selectedTrendTopics, plan.map((item) => item.topic), deps.maxTrackedTopics),
      trendPlan: [...run.trendPlan, ...plan],
    });
  }

  async function buildRefillTrendWave(settings: AutomationSettings) {
    if (settings.trendSourceMode === "selected") {
      return [] as AutomationTrendPlanItem[];
    }

    const maxTrends = Math.max(settings.maxTrendsToExplore, 1);
    const trendFloorId = getLatestTrendId();
    const freshCandidates = await prepareAutomationTrendCandidates(
      await fetchFreshTrendCandidates(settings, trendFloorId),
      "lazy_backfill",
    );
    if (freshCandidates.length === 0) {
      return [] as AutomationTrendPlanItem[];
    }

    const excludedTopics = new Set(getRun().trendPlan.map((item) => item.topic.trim().toLowerCase()));
    let rankedFreshCandidates = rankMatchedTrendCandidates(freshCandidates, !settings.seedTopic);

    if (settings.skipRecentTopics) {
      const recentTopics = getRecentlyUsedTrendTopics(settings.productType);
      const filteredFresh = filterRecentTopicCandidates(rankedFreshCandidates, recentTopics, excludedTopics);
      rankedFreshCandidates = filteredFresh.candidates;
      if (filteredFresh.skipped > 0) {
        deps.updateRun({ duplicateSkips: getRun().duplicateSkips + filteredFresh.skipped });
        deps.appendRunLog(`Skipped ${filteredFresh.skipped} duplicate or recently used refill trend topic${filteredFresh.skipped === 1 ? "" : "s"} while extending the campaign queue.`);
      }
    } else {
      rankedFreshCandidates = filterExcludedTopicCandidates(rankedFreshCandidates, excludedTopics);
    }

    return buildFreshTrendPlanItems(
      rankedFreshCandidates,
      maxTrends,
      excludedTopics,
      "refill",
    );
  }

  function getCurrentRunDailyUsage() {
    const run = getRun();
    return run.completionMode === "quality_target" ? run.attemptedImages : run.generatedImages;
  }

  function getCurrentRunReservedPendingUsage() {
    return Math.max(0, getRun().queuedBatchImages || 0);
  }

  function getAvailableDailyImageBudget(dailyImageCap: number) {
    const run = getRun();
    const completedToday = Math.max(0, getDailySummary().imagesToday - getCurrentRunDailyUsage());
    const pendingToday = getDailyPendingAutomationBatchCount(run.runId) + getCurrentRunReservedPendingUsage();
    return Math.max(0, dailyImageCap - completedToday - pendingToday);
  }

  async function maybeQueueApprovedDesigns(settings: AutomationSettings) {
    const run = getRun();
    if (!settings.autoPublishOnApproval || run.generatedDesignIds.length === 0) return;

    const rows = getGeneratedDesignStatuses(run.generatedDesignIds);
    const approvedCount = rows.filter((row) => row.status === "approved").length;
    deps.updateRun({
      approvedDesigns: approvedCount,
      publishedDesignIds: rows.filter((row) => row.publish_status === "complete").map((row) => row.id),
    });

    for (const row of rows) {
      const nextRun = getRun();
      if (row.status !== "approved") continue;
      if (row.image_quality_state === "weak_review" || row.image_quality_state === "broken") {
        if (!deps.weakReviewPublishSkips.has(row.id)) {
          deps.appendRunLog(`Approved design ${row.id} is flagged for ${row.image_quality_state === "broken" ? "broken image review" : "weak visual review"}, so automation will not auto-publish it. Manual publish is still available.`, "warn");
          deps.weakReviewPublishSkips.add(row.id);
        }
        continue;
      }
      if (nextRun.queuedDesignIds.includes(row.id) || row.publish_status === "complete" || row.publish_status === "pending" || row.publish_status === "processing") {
        continue;
      }

      // Attempt count is sourced from printify_jobs rows so the limit survives server
      // restarts. In-memory publishAttempts is kept as a fast-path cache and takes
      // the max of the two so a mid-flight attempt still counts before the job row
      // exists in the DB.
      const dbAttempts = Number(row.publish_attempt_count || 0);
      const memoryAttempts = deps.publishAttempts.get(row.id) || 0;
      const attempts = Math.max(dbAttempts, memoryAttempts);
      if (attempts >= 2) continue;

      deps.publishAttempts.set(row.id, attempts + 1);
      try {
        await callLocalJson(`/api/printify/publish/${row.id}`, {
          method: "POST",
          body: JSON.stringify({
            templateIds: settings.selectedTemplateIds,
          }),
        }, AUTOMATION_PUBLISH_QUEUE_TIMEOUT_MS);
        const afterQueueRun = getRun();
        deps.updateRun({
          queuedPublishes: afterQueueRun.queuedPublishes + 1,
          queuedDesignIds: [...afterQueueRun.queuedDesignIds, row.id],
        });
        deps.appendRunLog(`Queued approved design ${row.id} for Printify publish.`);
      } catch (error: any) {
        deps.appendRunLog(`Auto-publish skipped for design ${row.id}: ${error.message}`);
      }
    }
  }

  async function checkAndFinalizeBatchRun(settings: AutomationSettings = readSettings()) {
    deps.syncBatchCounts();

    const run = getRun();
    if (run.status === "stopped") {
      deps.unregisterCurrentBatchCallback();
      deps.stopApprovalWatcher();
      return;
    }

    if (run.pendingBatchJobs > 0) {
      if (run.status !== "paused") {
        deps.updateRun({
          status: "waiting_batch_results",
          isActive: true,
          stage: "waiting_batch_results",
          stageMessage: `Waiting for ${run.pendingBatchJobs} remote batch image job${run.pendingBatchJobs === 1 ? "" : "s"} to finish.`,
          lastError: null,
        });
      }
      return;
    }

    deps.unregisterCurrentBatchCallback();

    const settledRun = getRun();
    if (settledRun.status === "paused") {
      deps.updateRun({
        queuedBatchImages: 0,
        pendingBatchJobs: 0,
        stageMessage: settledRun.generatedImages > 0
          ? "All batch images are ready. Resume to continue the run state."
          : "All batch jobs finished while paused. Resume to inspect the final result.",
        lastError: settledRun.generatedImages === 0 ? "Batch jobs finished, but none produced usable images." : null,
      });
      return;
    }

    const dailyRemaining = getAvailableDailyImageBudget(settings.dailyImageCap);
    const continuationRun = getRun();
    if (!continuationRun.stopRequested && !continuationRun.pauseRequested && !shouldStopForImageTarget(settings, continuationRun, dailyRemaining) && dailyRemaining > 0) {
      deps.updateRun({
        status: "running",
        completionReason: null,
        isActive: true,
        stage: "trends",
        stageMessage: settings.completionMode === "quality_target"
          ? `Batch results landed. Continuing toward ${getAutomationTargetGoal(settings)} ready images.`
          : "Batch results landed. Continuing through the remaining trend queue.",
        lastError: null,
      });
      deps.appendRunLog(
        settings.completionMode === "quality_target"
          ? `Batch results landed. Automation is continuing because only ${getRun().readyImages}/${getAutomationTargetGoal(settings)} ready images have been collected so far.`
          : "Batch results landed. Automation is continuing through the remaining trend queue.",
      );
      void continueAutomation(settings).catch((error: any) => {
        deps.updateRun({
          status: "error",
          completionReason: "error",
          isActive: false,
          stage: "error",
          stageMessage: "Automation stopped on an error after batch results landed.",
          lastError: error.message || String(error),
        });
        deps.appendRunLog(`Automation failed after batch continuation: ${error.message || String(error)}`, "error");
        deps.stopApprovalWatcher();
      });
      return;
    }

    const completionRun = getRun();
    if (completionRun.generatedImages === 0) {
      deps.updateRun({
        status: "error",
        completionReason: "no_usable_images",
        isActive: false,
        stage: "error",
        stageMessage: "Automation stopped after batch results returned without any usable images.",
        lastError: "Automation completed batch submissions, but none produced usable images in this run.",
      });
      deps.appendRunLog("Batch image jobs finished, but none produced usable images in this run.", "error");
      deps.stopApprovalWatcher();
      return;
    }

    const targetGoal = getAutomationTargetGoal(settings);
    const finalRun = getRun();
    const completionReason: AutomationCompletionReason = settings.completionMode === "quality_target"
      ? finalRun.readyImages >= targetGoal
        ? "target_reached"
        : dailyRemaining <= 0
          ? "daily_cap_reached"
          : "attempt_cap_reached"
      : finalRun.generatedImages >= targetGoal
        ? "target_reached"
        : "trend_queue_exhausted";
    const completionSummary = `${buildAutomationCompletionSummary(settings, completionReason, targetGoal, finalRun)} Remote batch processing is finished.`;
    deps.updateRun({
      queuedBatchImages: 0,
      pendingBatchJobs: 0,
      status: settings.autoPublishOnApproval ? "waiting_approval" : "completed",
      completionReason: settings.autoPublishOnApproval ? "waiting_approval" : completionReason,
      isActive: settings.autoPublishOnApproval,
      stage: settings.autoPublishOnApproval ? "waiting_approval" : "completed",
      stageMessage: settings.autoPublishOnApproval
        ? `${completionSummary} Waiting for your manual approvals before auto-publish queueing.`
        : `${completionSummary} Completed and waiting in manual review.`,
      lastError: null,
    });
    deps.appendRunLog(
      settings.autoPublishOnApproval
        ? `${completionSummary} Automation is now waiting for manual approvals.`
        : `${completionSummary} Automation stopped at manual review.`,
    );

    if (settings.autoPublishOnApproval) {
      deps.startApprovalWatcher();
      await maybeQueueApprovedDesigns(settings);
    } else {
      deps.stopApprovalWatcher();
    }
  }

  async function processTrend(trend: any, settings: AutomationSettings) {
    const activeRun = getRun();
    if (activeRun.stopRequested || shouldStopForImageTarget(settings, activeRun, getAvailableDailyImageBudget(settings.dailyImageCap))) return;
    const preparedTrend = await ensureTrendMerchBriefForTrend(trend, "lazy_backfill") || trend;
    const briefState = getTrendMerchBriefState(parseTrendMerchBrief(preparedTrend?.merch_brief_json || preparedTrend?.merch_brief));

    deps.updateTrendPlanItem(preparedTrend.topic, {
      briefState,
      status: "in_progress",
      note: briefState === "brief_ready"
        ? "Keyword expansion started with a saved merch brief."
        : briefState === "fallback_brief"
          ? "Keyword expansion started with a fallback merch brief."
          : "Keyword expansion started after merch brief backfill.",
    });
    deps.appendRunLog(`Exploring keywords for ${preparedTrend.topic}.`);
    deps.updateRun({
      stage: "keywords",
      stageMessage: `Exploring keywords for ${preparedTrend.topic}`,
      latestTrendTopic: preparedTrend.topic,
    });
    const {
      payload: keywordPayload,
      automationRecoveryUsed,
    } = await generateAutomationKeywordPayload(preparedTrend, settings, briefState);

    const phrases = Array.isArray(keywordPayload?.phrases) ? keywordPayload.phrases : [];
    const plannerRecoveryUsed = keywordPayload?.mode === "recovery_planner";
    const providerRecoveryUsed = plannerRecoveryUsed || automationRecoveryUsed;
    if (plannerRecoveryUsed) {
      deps.appendRunLog(`Keyword batch for ${preparedTrend.topic} was recovered in planner mode after provider trouble.`, "warn");
      deps.updateTrendPlanItem(preparedTrend.topic, {
        briefState,
        note: "Keyword recovery planner took over after transient provider trouble.",
      });
    } else if (automationRecoveryUsed) {
      deps.appendRunLog(`Keyword batch for ${preparedTrend.topic} succeeded after retrying in provider-light mode.`, "warn");
      deps.updateTrendPlanItem(preparedTrend.topic, {
        briefState,
        note: "Keyword generation succeeded after provider-light retry.",
      });
    }
    if (phrases.length === 0) {
      deps.appendRunLog(`No keywords produced for ${preparedTrend.topic}.`, "warn");
      deps.updateTrendPlanItem(preparedTrend.topic, {
        briefState,
        status: "no_keywords",
        note: briefState === "fallback_brief"
          ? "No usable keyword branches were produced, even after falling back to a deterministic merch brief."
          : "No usable keyword branches were produced for this trend.",
      });
      return { outcome: "no_keywords", providerRecoveryUsed } as TrendProcessResult;
    }

    const keywordAssessment = assessKeywordBatch(phrases);
    if (settings.stopOnThinKeywordBatch && keywordAssessment.state === "thin") {
      deps.appendRunLog(`Stopped exploration for ${preparedTrend.topic} because the keyword batch was thin.`, "warn");
      deps.updateTrendPlanItem(preparedTrend.topic, {
        briefState,
        status: "thin_keywords",
        note: "The keyword batch was too thin to keep pushing safely.",
      });
      return { outcome: "thin_keywords", providerRecoveryUsed } as TrendProcessResult;
    }

    await maybeApplyCooldown(settings);
    await callLocalJson("/api/keywords", {
      method: "POST",
      body: JSON.stringify({ trendId: preparedTrend.id, phrases }),
    }, AUTOMATION_KEYWORD_SAVE_TIMEOUT_MS);

    const savedKeywords = getSavedKeywords(preparedTrend.id, settings.maxKeywordsPerTrend);
    if (savedKeywords.length === 0) {
      deps.appendRunLog(`Keyword save completed for ${preparedTrend.topic}, but no saved keyword rows were available for idea generation.`, "warn");
      deps.updateTrendPlanItem(preparedTrend.topic, {
        briefState,
        status: "no_saved_keywords",
        note: "Keyword rows did not persist cleanly enough for idea generation.",
      });
      return { outcome: "no_saved_keywords", providerRecoveryUsed } as TrendProcessResult;
    }

    const afterKeywordsRun = getRun();
    deps.updateRun({
      exploredKeywords: afterKeywordsRun.exploredKeywords + savedKeywords.length,
      latestKeywordPhrase: savedKeywords[0]?.phrase || afterKeywordsRun.latestKeywordPhrase,
    });

    // Aggregate-outcome flags. The manual flow saves up to ~10 designs per
    // keyword; before this restructure automation only ever picked ideas[0]
    // and returned after a single image, which forced the system to scan
    // many trends/keywords just to fill a small daily image budget. We now
    // walk the top-N ideas per keyword (configurable), still respecting the
    // daily image cap and target goal between every design.
    let anyImageGenerated = false;
    let anyBatchQueued = false;
    let anyDesignSaved = false;

    for (const keyword of savedKeywords) {
      const loopRun = getRun();
      if (loopRun.stopRequested || shouldStopForImageTarget(settings, loopRun, getAvailableDailyImageBudget(settings.dailyImageCap))) break;

      deps.appendRunLog(`Generating ideas for ${keyword.phrase}.`);
      deps.updateRun({
        stage: "ideas",
        stageMessage: `Generating ideas for ${keyword.phrase}`,
        latestKeywordPhrase: keyword.phrase,
      });
      await maybeApplyCooldown(settings);
      const ideasPayload = await callLocalJson("/api/generate/ideas", {
        method: "POST",
        body: JSON.stringify({
          keywordId: keyword.id,
          niche: keyword.phrase,
          nicheBranch: keyword.niche_branch,
          branchFamily: keyword.branch_family,
          buyerPersona: keyword.buyer_persona,
          buyerHook: keyword.buyer_hook,
          commercialAngle: keyword.commercial_angle,
          secondaryCommercialAngle: keyword.secondary_commercial_angle,
          commercialAngleReason: keyword.commercial_angle_reason,
          bestDesignAngle: keyword.best_design_angle,
          branchSellabilityScore: keyword.branch_sellability_score,
          exploratoryFlag: keyword.exploratory_flag,
          competitionReason: keyword.competition_reason,
          isGiftable: keyword.gifting_potential,
          productType: keyword.product_type,
        }),
      }, AUTOMATION_IDEA_TIMEOUT_MS);

      const ideas = Array.isArray(ideasPayload) ? ideasPayload : (Array.isArray(ideasPayload?.ideas) ? ideasPayload.ideas : []);
      const usableIdeas = ideas.filter((candidate: any) => candidate?.slogan);
      if (usableIdeas.length === 0) {
        deps.appendRunLog(`No usable ideas returned for ${keyword.phrase}.`, "warn");
        deps.updateTrendPlanItem(preparedTrend.topic, {
          briefState,
          status: "no_ideas",
          note: `No stable top idea was returned for "${keyword.phrase}".`,
        });
        continue;
      }

      // Cap the per-keyword design count by the user setting AND the
      // remaining headroom in the run's image budget. Without this we'd
      // happily save 5 designs even when the daily cap only has 1 image
      // left, which would burn through ideas without producing images.
      const budgetRunForKeyword = getRun();
      const dailyHeadroom = Math.max(0, getAvailableDailyImageBudget(settings.dailyImageCap));
      const imageHeadroom = getAutomationImageHeadroom(
        settings,
        budgetRunForKeyword,
        dailyHeadroom,
      );
      const designCapForKeyword = Math.min(
        usableIdeas.length,
        Math.max(1, Number(settings.designsPerKeyword) || 1),
        imageHeadroom,
      );

      if (designCapForKeyword <= 0) {
        // Budget already exhausted by the time this keyword started — bail
        // out of the keyword loop entirely; outer loop will close out.
        break;
      }

      const candidateIdeas = usableIdeas.slice(0, designCapForKeyword);

      for (let ideaIndex = 0; ideaIndex < candidateIdeas.length; ideaIndex += 1) {
        const innerLoopRun = getRun();
        if (innerLoopRun.stopRequested || shouldStopForImageTarget(settings, innerLoopRun, getAvailableDailyImageBudget(settings.dailyImageCap))) break;

        const candidate = candidateIdeas[ideaIndex];

        // Reuse the shared idea normalization contract here so automation stays aligned
        // with the manual flow if slogan selection logic evolves later.
        const selectedIdea = selectAutomationIdea(candidate);

        const chosenStyle =
          selectedIdea.best_style ||
          selectedIdea.style ||
          (Array.isArray(selectedIdea.styles) ? selectedIdea.styles[0] : null) ||
          "Clean Typography";
        const prompt = buildPrompt(selectedIdea, chosenStyle, {
          niche: keyword.phrase,
          productType: keyword.product_type || settings.productType,
        });

        const designLabel = candidateIdeas.length === 1
          ? `top idea`
          : `idea ${ideaIndex + 1} of ${candidateIdeas.length}`;

        deps.updateRun({
          stageMessage: `Saving ${designLabel} for ${keyword.phrase}`,
          latestIdeaText: selectedIdea.slogan,
        });
        await maybeApplyCooldown(settings);
        const design = await callLocalJson("/api/designs", {
          method: "POST",
          body: JSON.stringify({
            keywordId: keyword.id,
            idea: selectedIdea.slogan,
            niche_branch: selectedIdea.niche_branch || keyword.niche_branch || keyword.phrase,
            branch_family: selectedIdea.branch_family || keyword.branch_family || null,
            commercial_angle: selectedIdea.commercial_angle || keyword.commercial_angle || null,
            buyer_hook: selectedIdea.buyer_hook || keyword.buyer_hook || null,
            buyer_truth_used: selectedIdea.buyer_truth_used || null,
            humor_mechanism: selectedIdea.humor_mechanism || null,
            purchase_reason: selectedIdea.purchase_reason || null,
            style: chosenStyle,
            creative_direction: selectedIdea.creative_direction || null,
            style_reason: selectedIdea.style_reason || null,
            prompt,
            originality_score: selectedIdea.originality_score || 0,
            trademark_risk: selectedIdea.trademark_risk || "Low",
            brief_score: selectedIdea.brief_sellability_score ?? keyword.branch_sellability_score ?? 0,
            critic_score: selectedIdea.critic_score ?? null,
            // Phase 4.2 — pass through critic verdict so downstream re-rank
            // / audit / dashboards can read the same numbers the in-memory
            // ranker used. Optional fields; route persists nulls when absent.
            is_saturated: selectedIdea.is_saturated === true ? true : false,
            critic_improved_slogan: selectedIdea.critic_improved_slogan ?? null,
            relatability_score: selectedIdea.relatability_score ?? null,
            wearability_score: selectedIdea.wearability_score ?? null,
            humor_naturalness_score: selectedIdea.humor_naturalness_score ?? null,
            instant_clarity_score: selectedIdea.instant_clarity_score ?? null,
            competition_summary: selectedIdea.competition_summary ?? null,
            selection_note: selectedIdea.selection_note ?? null,
          }),
        }, AUTOMATION_DESIGN_SAVE_TIMEOUT_MS);

        const designId = Number(design?.id || 0);
        if (!designId) {
          deps.appendRunLog(`Idea save failed for ${keyword.phrase} (${designLabel}).`, "warn");
          deps.updateTrendPlanItem(preparedTrend.topic, {
            briefState,
            status: "design_save_failed",
            note: `An idea for "${keyword.phrase}" did not save as a design row.`,
          });
          // Keep trying the remaining candidate ideas — a single save failure
          // (transient DB error, validation glitch) shouldn't kill the whole
          // keyword. If ALL candidates fail across ALL keywords, the
          // aggregated-outcome block below returns design_save_failed.
          continue;
        }

        anyDesignSaved = true;

        const previousDesignIds = getRun().generatedDesignIds.filter((id) => id !== designId);
        const stylesUsedInRun = previousDesignIds.length > 0
          ? (db.prepare(`
              SELECT DISTINCT style
              FROM designs
              WHERE id IN (${previousDesignIds.map(() => "?").join(",")})
                AND style IS NOT NULL
            `).all(...previousDesignIds) as Array<{ style: string | null }>)
              .map((row) => String(row.style || "").trim())
              .filter(Boolean)
          : [];

        const afterDesignSaveRun = getRun();
        deps.updateRun({
          savedIdeas: afterDesignSaveRun.savedIdeas + 1,
          generatedDesignIds: [...afterDesignSaveRun.generatedDesignIds, designId],
        });

        const savedDesign = getDesignById(designId);
        if (!savedDesign) continue;

        if (settings.imageMode === "manual") {
          // Manual upload mode pauses automation as soon as the first design
          // is saved so the user can upload an image. Saving N designs here
          // would queue them all for manual upload at once which is the
          // wrong UX — preserve the existing one-at-a-time flow.
          const manualUploadRun = getRun();
          const manualQueue = manualUploadRun.manualUploadQueue.includes(designId)
            ? manualUploadRun.manualUploadQueue
            : [...manualUploadRun.manualUploadQueue, designId];
          deps.updateRun({
            status: "waiting_manual_images",
            isActive: false,
            stage: "waiting_manual_images",
            stageMessage: `Manual upload required for design ${designId}. Upload your image, then approve it normally to resume automation.`,
            manualUploadQueue: manualQueue,
          });
          deps.appendRunLog(`Saved design ${designId} for manual upload. Upload the image and approve it normally to resume automation.`);
          deps.updateTrendPlanItem(preparedTrend.topic, {
            briefState,
            status: "manual_upload_pending",
            note: `Saved a design from "${keyword.phrase}" and paused for your manual upload plus explicit approval.`,
          });
          return { outcome: "manual_upload_pending", providerRecoveryUsed } as TrendProcessResult;
        }

        deps.appendRunLog(`Generating image for design ${designId}.`);
        deps.updateRun({
          stage: "images",
          stageMessage: `Generating image for design ${designId}`,
        });
        await maybeApplyCooldown(settings);
        let imagePayload: any;
        try {
          imagePayload = await callLocalJson("/api/generate/image", {
            method: "POST",
            body: JSON.stringify({
              designId,
              prompt: savedDesign.prompt,
              aspectRatio: resolveAspectRatio(savedDesign.product_type || settings.productType, settings.imageAspectRatio),
              keywordId: savedDesign.keyword_id,
              niche: savedDesign.niche,
              productType: savedDesign.product_type || settings.productType,
              automationRunId: getRun().runId,
              commercial_angle: selectedIdea.commercial_angle || keyword.commercial_angle || null,
              usedStylesInRun: stylesUsedInRun,
            }),
          }, AUTOMATION_IMAGE_TIMEOUT_MS);
        } catch (error) {
          deps.syncBatchCounts();
          throw error;
        }

        if (imagePayload?.queued) {
          const queuedRun = getRun();
          deps.updateRun({
            queuedBatchImages: queuedRun.queuedBatchImages + 1,
            pendingBatchJobs: queuedRun.pendingBatchJobs + 1,
          });
          const queueProgressRun = getRun();
          const queuedLabel = settings.completionMode === "quality_target"
            ? `${getReservedAttemptCount({
                attemptedImages: queueProgressRun.attemptedImages,
                queuedBatchImages: queueProgressRun.queuedBatchImages,
              })}/${Number(settings.maxAttempts || 0)} reserved attempts`
            : `${queueProgressRun.queuedBatchImages}/${getAutomationTargetGoal(settings)} queued images`;
          deps.appendRunLog(`Queued remote batch image for design ${designId} (${queuedLabel}).`);
          deps.updateTrendPlanItem(preparedTrend.topic, {
            briefState,
            status: "batch_queued",
            note: `Queued a remote batch image from "${keyword.phrase}".`,
          });
          anyBatchQueued = true;
          // Continue to the next candidate idea so we fill the queue
          // with multiple designs from the same keyword instead of bailing.
          continue;
        }

        const imageNeedsReview = imagePayload?.imageQualityState === "weak_review" || imagePayload?.imageQualityState === "broken";
        if (imageNeedsReview) {
          const qualityLabel = imagePayload.imageQualityState === "broken" ? "broken image review" : "manual visual review";
          deps.appendRunLog(`Generated image for design ${designId}, but it was flagged for ${qualityLabel} before any publish action.`, "warn");
          deps.updateTrendPlanItem(preparedTrend.topic, {
            briefState,
            status: "image_generated",
            note: `Generated an image from "${keyword.phrase}", but it needs ${qualityLabel} before publishing.`,
          });
        }

        deps.syncBatchCounts();
        const progressRun = getRun();
        const progressLabel = settings.completionMode === "quality_target"
          ? `${progressRun.readyImages}/${getAutomationTargetGoal(settings)} ready, ${progressRun.attemptedImages}/${Number(settings.maxAttempts || progressRun.attemptedImages)} attempts`
          : `${progressRun.generatedImages}/${getAutomationTargetGoal(settings)} images`;
        deps.appendRunLog(`Generated image for design ${designId} (${progressLabel}).`);
        if (!imageNeedsReview) {
          deps.updateTrendPlanItem(preparedTrend.topic, {
            briefState,
            status: "image_generated",
            note: `Generated an image from "${keyword.phrase}".`,
          });
        }
        anyImageGenerated = true;
        // Continue to next candidate — produce more designs from this same
        // keyword while the budget allows. The outer keyword loop and the
        // outer trend loop both check budget, so we will not overshoot.
      }
    }

    // Aggregate outcome priority: a successful image beats anything else;
    // a queued batch beats no-result; otherwise we report the most accurate
    // failure mode for downstream counters in continueAutomation.
    if (anyImageGenerated) {
      return { outcome: "image_generated", providerRecoveryUsed } as TrendProcessResult;
    }
    if (anyBatchQueued) {
      return { outcome: "batch_queued", providerRecoveryUsed } as TrendProcessResult;
    }
    if (anyDesignSaved) {
      return { outcome: "design_save_failed", providerRecoveryUsed } as TrendProcessResult;
    }

    deps.updateTrendPlanItem(preparedTrend.topic, {
      briefState,
      status: "no_ideas",
      note: "Ideas were explored, but none stayed strong enough to reach image generation.",
    });
    return { outcome: "no_ideas", providerRecoveryUsed } as TrendProcessResult;
  }

  async function continueAutomation(settings: AutomationSettings) {
    let dailyRemaining = getAvailableDailyImageBudget(settings.dailyImageCap);
    const targetGoal = getAutomationTargetGoal(settings);
    let transientProviderSkips = 0;
    let nonTransientSkips = 0;
    let providerRecoveredNoImageCount = 0;
    let noKeywordCount = 0;
    let thinKeywordCount = 0;
    let noIdeaCount = 0;
    let refillWaveCount = 0;
    let attemptedAtLastRefill = getRun().attemptedImages;
    const refillGoal = settings.completionMode === "quality_target"
      ? Math.max(targetGoal, Math.min(Number(settings.maxAttempts || targetGoal), targetGoal * 2))
      : targetGoal;
    const maxRefillWaves = Math.max(3, Math.ceil(refillGoal / Math.max(settings.maxTrendsToExplore, 1)) * 4);
    let completionReason: AutomationCompletionReason = "trend_queue_exhausted";

    while (true) {
      const run = getRun();
      if (run.stopRequested) {
        deps.updateRun({
          status: "stopped",
          completionReason: "manual_stop",
          isActive: false,
          stage: "stopped",
          stageMessage: "Automation stopped by user.",
        });
        deps.appendRunLog("Automation stopped by user.");
        deps.stopApprovalWatcher();
        return;
      }

      if (run.pauseRequested) {
        deps.updateRun({
          status: "paused",
          completionReason: "manual_pause",
          isActive: false,
          stage: "paused",
          stageMessage: "Automation paused and can be resumed from this queue.",
        });
        deps.appendRunLog("Automation paused.");
        deps.stopApprovalWatcher();
        return;
      }

      dailyRemaining = getAvailableDailyImageBudget(settings.dailyImageCap);
      if (dailyRemaining <= 0) {
        completionReason = "daily_cap_reached";
        break;
      }

      const budgetRun = getRun();
      if (shouldStopForImageTarget(settings, budgetRun, dailyRemaining)) {
        completionReason = settings.completionMode === "quality_target" && budgetRun.readyImages < targetGoal
          ? "attempt_cap_reached"
          : "target_reached";
        break;
      }

      const queueRun = getRun();
      const trendQueue = queueRun.trendPlan.length > 0
        ? queueRun.trendPlan
        : queueRun.selectedTrendTopics.map((topic) => ({
            topic,
            trendId: null,
            origin: "unknown" as AutomationTrendOrigin,
            briefState: "brief_missing" as TrendMerchBriefState,
            status: "queued" as AutomationTrendPlanStatus,
            note: null,
          }));

      if (queueRun.nextTrendIndex >= trendQueue.length) {
        if (settings.trendSourceMode === "selected") {
          break;
        }

        if (refillWaveCount >= maxRefillWaves) {
          deps.appendRunLog(`Stopped extending the campaign queue after ${refillWaveCount} refill wave${refillWaveCount === 1 ? "" : "s"} to avoid a runaway loop.`, "warn");
          break;
        }

        // Productivity guard: if the previous wave produced zero image attempts,
        // refilling again is very likely to keep burning broad-scan quota on bad
        // trends. Stop instead of chasing the next wave.
        if (refillWaveCount > 0 && getRun().attemptedImages <= attemptedAtLastRefill) {
          deps.appendRunLog(
            `Stopped extending the campaign queue after refill wave ${refillWaveCount} because it did not produce any image attempts. Skipping further refills to protect quota.`,
            "warn",
          );
          break;
        }

        deps.updateRun({
          stage: "trends",
          stageMessage: settings.completionMode === "quality_target"
            ? `Refreshing the trend queue to keep pushing toward ${targetGoal} ready images.`
            : `Refreshing the trend queue to keep pushing toward ${getEffectiveImageGoal(settings, dailyRemaining)} images.`,
        });
        const refillPlan = await buildRefillTrendWave(settings);
        if (refillPlan.length === 0) {
          deps.appendRunLog("No additional live trend refill wave was available, so the campaign queue is exhausted.", "warn");
          break;
        }

        refillWaveCount += 1;
        attemptedAtLastRefill = getRun().attemptedImages;
        appendTrendWaveToRun(refillPlan);
        deps.appendRunLog(
          settings.completionMode === "quality_target"
            ? `Added ${refillPlan.length} fresh trend${refillPlan.length === 1 ? "" : "s"} in refill wave ${refillWaveCount}. Continuing toward ${targetGoal} ready images.`
            : `Added ${refillPlan.length} fresh trend${refillPlan.length === 1 ? "" : "s"} in refill wave ${refillWaveCount}. Continuing toward ${getEffectiveImageGoal(settings, dailyRemaining)} images.`,
        );
        await maybeApplyCooldown(settings);
        continue;
      }

      const entry = trendQueue[queueRun.nextTrendIndex];
      const trend = resolveTrendPlanEntry(entry, settings.productType);
      if (!trend) {
        deps.updateTrendPlanItem(entry.topic, {
          status: "skipped_error",
          note: "The saved trend could not be resolved from the local database.",
        });
        deps.appendRunLog(`Skipped ${entry.topic} because the saved trend row could not be resolved locally.`, "warn");
        deps.updateRun({ nextTrendIndex: queueRun.nextTrendIndex + 1 });
        nonTransientSkips += 1;
        continue;
      }

      const index = queueRun.nextTrendIndex;
      deps.updateRun({
        nextTrendIndex: index,
        latestTrendTopic: trend.topic,
        stageMessage: `Working on trend ${index + 1} of ${trendQueue.length}: ${trend.topic}`,
      });
      try {
        const result = await processTrend(trend, settings);
        if (result?.outcome === "manual_upload_pending") {
          deps.updateRun({
            nextTrendIndex: index + 1,
            lastError: null,
          });
          return;
        }
        if (result?.outcome && result.outcome !== "image_generated") {
          if (result.providerRecoveryUsed) {
            providerRecoveredNoImageCount += 1;
          }
          if (result.outcome === "no_keywords" || result.outcome === "no_saved_keywords") {
            noKeywordCount += 1;
          } else if (result.outcome === "thin_keywords") {
            thinKeywordCount += 1;
          } else if (result.outcome === "no_ideas" || result.outcome === "design_save_failed") {
            noIdeaCount += 1;
          }
        }
        deps.updateRun({ lastError: null });
      } catch (error: any) {
        const transient = isTransientAutomationError(error);
        const message = error?.message || String(error);
        if (transient) transientProviderSkips += 1;
        else nonTransientSkips += 1;
        deps.updateTrendPlanItem(trend.topic, {
          status: transient ? "skipped_provider" : "skipped_error",
          note: message,
        });
        deps.updateRun({
          lastError: transient ? null : message,
          stageMessage: transient
            ? `Skipped ${trend.topic} after a provider timeout and moved to the next trend.`
            : `Skipped ${trend.topic} after an automation error and moved to the next trend.`,
        });
        deps.appendRunLog(
          transient
            ? `Skipped trend ${trend.topic} after transient provider trouble: ${message}`
            : `Skipped trend ${trend.topic} after an automation error: ${message}`,
          transient ? "warn" : "error",
        );
      }
      deps.updateRun({ nextTrendIndex: index + 1 });
    }

    const finalLoopRun = getRun();
    if (finalLoopRun.pendingBatchJobs > 0 || finalLoopRun.queuedBatchImages > 0) {
      deps.updateRun({
        status: "waiting_batch_results",
        completionReason: null,
        isActive: true,
        stage: "waiting_batch_results",
        stageMessage: `Waiting for ${finalLoopRun.pendingBatchJobs || finalLoopRun.queuedBatchImages} remote batch image job${(finalLoopRun.pendingBatchJobs || finalLoopRun.queuedBatchImages) === 1 ? "" : "s"} to finish.`,
        lastError: null,
      });
      deps.appendRunLog(`Waiting for ${finalLoopRun.pendingBatchJobs || finalLoopRun.queuedBatchImages} remote batch image job${(finalLoopRun.pendingBatchJobs || finalLoopRun.queuedBatchImages) === 1 ? "" : "s"} to finish.`);
      deps.stopApprovalWatcher();
      deps.registerCurrentBatchCallback();
      return;
    }

    if (finalLoopRun.generatedImages === 0) {
      deps.updateRun({ completionReason: "no_usable_images" });
      throw new Error(buildNoImageFailureMessage({
        totalTrends: Math.max(finalLoopRun.trendPlan.length, finalLoopRun.selectedTrendTopics.length),
        transientProviderSkips,
        nonTransientSkips,
        providerRecoveredNoImageCount,
        noKeywordCount,
        thinKeywordCount,
        noIdeaCount,
      }));
    }

    const completedRun = getRun();
    const completionSummary = buildAutomationCompletionSummary(settings, completionReason, targetGoal, completedRun);

    deps.updateRun({
      status: settings.autoPublishOnApproval ? "waiting_approval" : "completed",
      completionReason: settings.autoPublishOnApproval ? "waiting_approval" : completionReason,
      isActive: settings.autoPublishOnApproval,
      stage: settings.autoPublishOnApproval ? "waiting_approval" : "completed",
      stageMessage: settings.autoPublishOnApproval
        ? `${completionSummary} Waiting for your manual approvals before auto-publish queueing.`
        : `${completionSummary} Completed and waiting in manual review.`,
    });
    deps.appendRunLog(
      settings.autoPublishOnApproval
        ? `${completionSummary} Automation is now waiting for manual approvals.`
        : `${completionSummary} Automation stopped at manual review.`,
    );

    if (settings.autoPublishOnApproval) {
      deps.startApprovalWatcher();
      await maybeQueueApprovedDesigns(settings);
    } else {
      deps.stopApprovalWatcher();
    }
  }

  async function runAutomation(settings: AutomationSettings) {
    const dailyRemaining = getAvailableDailyImageBudget(settings.dailyImageCap);
    if (dailyRemaining <= 0) {
      throw new Error("Daily image cap reached. Increase the cap or try again tomorrow.");
    }
    if (settings.completionMode === "quality_target") {
      if (dailyRemaining < Number(settings.maxAttempts || 0)) {
        deps.appendRunLog(`Daily image cap allows only ${dailyRemaining} more completed image attempt${dailyRemaining === 1 ? "" : "s"} in this quality-target run.`, "warn");
      }
    } else if (dailyRemaining < settings.maxImages) {
      deps.appendRunLog(`Daily image cap trims this run to ${dailyRemaining} image${dailyRemaining === 1 ? "" : "s"}.`, "warn");
    }
    const effectiveSettings = settings.completionMode === "attempt_target" && dailyRemaining < settings.maxImages
      ? { ...settings, maxImages: dailyRemaining }
      : settings;

    const trendFloorId = getLatestTrendId();
    const sourceLabel = effectiveSettings.trendSourceMode === "selected"
      ? "selected Trends Scanner picks"
      : effectiveSettings.trendSourceMode === "hybrid"
        ? "selected Trends Scanner picks first, then fresh live trends if needed"
        : "fresh live trends";
    deps.updateRun({
      stage: "trends",
      trendSourceMode: effectiveSettings.trendSourceMode,
      stageMessage: effectiveSettings.seedTopic
        ? `Preparing ${effectiveSettings.productType} automation for "${effectiveSettings.seedTopic}" using ${sourceLabel}`
        : `Preparing ${effectiveSettings.productType} automation using ${sourceLabel}`,
    });
    deps.appendRunLog(
      effectiveSettings.seedTopic
        ? `Starting ${effectiveSettings.productType} automation for "${effectiveSettings.seedTopic}" using ${sourceLabel}.`
        : `Starting general ${effectiveSettings.productType} automation without a seed topic using ${sourceLabel}.`,
    );
    const trendPlan = await buildTrendPlan(effectiveSettings, trendFloorId);
    if (trendPlan.length === 0) {
      if (effectiveSettings.trendSourceMode === "selected") {
        throw new Error("Automation could not start because none of the selected Trends Scanner topics are currently available for this product.");
      }
      throw new Error("Automation could not get fresh trends for this run. The live scan did not finish and no same-run live trends were saved.");
    }

    if (effectiveSettings.trendSourceMode === "hybrid" && effectiveSettings.selectedTrendTopics.length > 0) {
      const selectedCount = trendPlan.filter((item) => item.origin === "selected_from_trends").length;
      const filledCount = trendPlan.length - selectedCount;
      deps.appendRunLog(
        filledCount > 0
          ? `Hybrid mode kept ${selectedCount} selected trend${selectedCount === 1 ? "" : "s"} and filled ${filledCount} slot${filledCount === 1 ? "" : "s"} with fresh live trends.`
          : `Hybrid mode used only the selected Trends Scanner picks for this run.`,
      );
    }

    deps.updateRun({
      scannedTrends: trendPlan.length,
      selectedTrendTopics: trendPlan.map((item) => item.topic),
      trendPlan,
      nextTrendIndex: 0,
      latestTrendTopic: trendPlan[0]?.topic || null,
      stageMessage: `Selected ${trendPlan.length} trend${trendPlan.length === 1 ? "" : "s"} to explore`,
    });
    deps.appendRunLog(`Selected ${trendPlan.length} trend${trendPlan.length === 1 ? "" : "s"} to explore.`);
    await continueAutomation(effectiveSettings);
  }

  return {
    checkAndFinalizeBatchRun,
    continueAutomation,
    maybeQueueApprovedDesigns,
    runAutomation,
  };
}
