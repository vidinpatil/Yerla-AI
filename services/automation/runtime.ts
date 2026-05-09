import { db } from "../db.ts";
import {
  getPendingBatchCountForRun,
  registerAutomationBatchCallback,
  unregisterAutomationBatchCallback,
} from "../batchPoller.ts";
import { log } from "../logger.ts";
import { EventService } from "../eventService.ts";
import { createAutomationExecution } from "./execution.ts";
import {
  createIdleAutomationRunState,
  type AutomationRunState,
  type AutomationSettings,
  type AutomationTrendPlanItem,
} from "./types.ts";
import {
  assertAutomationSettingsValid,
  normalizeRunRow,
  parseJsonValue,
} from "./state.ts";
import {
  buildImageOutcomeSnapshot,
  getBatchJobRowsForRun,
  getRunRecentLogs as listAutomationRunRecentLogs,
  getTrackedAutomationDesignIds as listTrackedAutomationDesignIds,
} from "./queries.ts";
import {
  createRunRecord,
  readSettings,
  recordRunEvent as persistRunEvent,
  syncRunRecord as persistRunRecord,
} from "./storage.ts";

const MAX_RECENT_LOGS = 30;
const APPROVAL_WATCH_MS = 12000;
const MAX_AUTOMATION_TRACKED_TOPICS = 200;

function nowIso() {
  return new Date().toISOString();
}

export function createAutomationRuntime(getStatusSnapshot: () => any) {
  let currentRun: AutomationRunState = createIdleAutomationRunState();

  let approvalWatcher: NodeJS.Timeout | null = null;
  let approvalWatcherTickRunning = false;
  let automationUpdateTimer: NodeJS.Timeout | null = null;
  const publishAttempts = new Map<number, number>();
  const weakReviewPublishSkips = new Set<number>();

  function getCurrentRun() {
    return currentRun;
  }

  function syncRunRecord() {
    persistRunRecord(currentRun);
  }

  function recordRunEvent(message: string, level: "info" | "warn" | "error" = "info") {
    persistRunEvent(currentRun.runId, message, level);
  }

  function flushAutomationUpdate() {
    if (automationUpdateTimer) {
      clearTimeout(automationUpdateTimer);
      automationUpdateTimer = null;
    }
    EventService.emit("automation_update", getStatusSnapshot());
  }

  function scheduleAutomationUpdate(immediate = false) {
    if (immediate) {
      flushAutomationUpdate();
      return;
    }

    if (automationUpdateTimer) return;
    automationUpdateTimer = setTimeout(() => {
      automationUpdateTimer = null;
      EventService.emit("automation_update", getStatusSnapshot());
    }, 250);
  }

  function updateRun(updates: Partial<AutomationRunState>) {
    currentRun = {
      ...currentRun,
      ...updates,
      updatedAt: nowIso(),
    };
    syncRunRecord();
    scheduleAutomationUpdate();
  }

  function appendRunLog(message: string, level: "info" | "warn" | "error" = "info") {
    const line = `${new Date().toLocaleTimeString("en-US", { hour12: false })} ${message}`;
    currentRun = {
      ...currentRun,
      recentLogs: [...currentRun.recentLogs, line].slice(-MAX_RECENT_LOGS),
      updatedAt: nowIso(),
    };
    syncRunRecord();
    recordRunEvent(line, level);
    scheduleAutomationUpdate();
    log(level, "AUTOMATION", message);
  }

  function unregisterCurrentBatchCallback() {
    if (currentRun.runId) {
      unregisterAutomationBatchCallback(currentRun.runId);
    }
  }

  function resetRunForStart(settings: AutomationSettings) {
    unregisterCurrentBatchCallback();
    publishAttempts.clear();
    weakReviewPublishSkips.clear();
    const runId = createRunRecord(settings);
    currentRun = {
      status: "running",
      completionMode: settings.completionMode,
      completionReason: null,
      runId,
      isActive: true,
      stopRequested: false,
      pauseRequested: false,
      startedAt: nowIso(),
      updatedAt: nowIso(),
      productType: settings.productType,
      seedTopic: settings.seedTopic,
      trendSourceMode: settings.trendSourceMode,
      stage: "initializing",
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
    syncRunRecord();
    scheduleAutomationUpdate(true);
  }

  function syncBatchCounts(runId: number | null = currentRun.runId) {
    const pendingBatchJobs = getPendingBatchCountForRun(runId);
    const queuedBatchImages = getBatchJobRowsForRun(runId).filter((row) => row.status === "pending").length;
    const outcomeSnapshot = buildImageOutcomeSnapshot(currentRun.generatedDesignIds);

    updateRun({
      attemptedImages: outcomeSnapshot.attemptedImages,
      generatedImages: outcomeSnapshot.generatedImages,
      readyImages: outcomeSnapshot.readyImages,
      weakReviewImages: outcomeSnapshot.weakReviewImages,
      brokenImages: outcomeSnapshot.brokenImages,
      queuedBatchImages,
      pendingBatchJobs,
    });
  }

  function syncImageOutcomeCounts() {
    const outcomeSnapshot = buildImageOutcomeSnapshot(currentRun.generatedDesignIds);
    updateRun({
      attemptedImages: outcomeSnapshot.attemptedImages,
      generatedImages: outcomeSnapshot.generatedImages,
      readyImages: outcomeSnapshot.readyImages,
      weakReviewImages: outcomeSnapshot.weakReviewImages,
      brokenImages: outcomeSnapshot.brokenImages,
    });
  }

  function getCurrentRunBatchSnapshot() {
    const pendingBatchJobs = getPendingBatchCountForRun(currentRun.runId);
    const queuedBatchImages = getBatchJobRowsForRun(currentRun.runId).filter((row) => row.status === "pending").length;
    const outcomeSnapshot = buildImageOutcomeSnapshot(currentRun.generatedDesignIds);
    return {
      ...currentRun,
      attemptedImages: outcomeSnapshot.attemptedImages,
      generatedImages: outcomeSnapshot.generatedImages,
      readyImages: outcomeSnapshot.readyImages,
      weakReviewImages: outcomeSnapshot.weakReviewImages,
      brokenImages: outcomeSnapshot.brokenImages,
      pendingBatchJobs,
      queuedBatchImages,
    };
  }

  function updateTrendPlanItem(topic: string, updates: Partial<AutomationTrendPlanItem>) {
    const normalizedTopic = String(topic || "").trim().toLowerCase();
    if (!normalizedTopic || currentRun.trendPlan.length === 0) return;
    updateRun({
      trendPlan: currentRun.trendPlan.map((item) =>
        item.topic.trim().toLowerCase() === normalizedTopic
          ? {
              ...item,
              ...updates,
              note: updates.note !== undefined ? updates.note : item.note,
            }
          : item
      ),
    });
  }

  function getRunRecentLogs(runId: number) {
    return listAutomationRunRecentLogs(runId, MAX_RECENT_LOGS);
  }

  function getTrackedAutomationDesignIds() {
    return listTrackedAutomationDesignIds(currentRun.generatedDesignIds);
  }

  let execution: ReturnType<typeof createAutomationExecution>;

  function startApprovalWatcher() {
    if (approvalWatcher) return;
    approvalWatcher = setInterval(() => {
      // Guard against overlapping ticks: if the previous tick is still publishing
      // (network-slow Printify calls can easily exceed APPROVAL_WATCH_MS), skip
      // this tick instead of firing a second concurrent publish for the same design.
      if (approvalWatcherTickRunning) return;
      const settings = readSettings();
      if (!currentRun.isActive && currentRun.status !== "waiting_approval") return;
      if (!settings.autoPublishOnApproval) return;
      approvalWatcherTickRunning = true;
      void execution.maybeQueueApprovedDesigns(settings)
        .finally(() => {
          approvalWatcherTickRunning = false;
        });
    }, APPROVAL_WATCH_MS);
  }

  function stopApprovalWatcher() {
    if (approvalWatcher) {
      clearInterval(approvalWatcher);
      approvalWatcher = null;
    }
    approvalWatcherTickRunning = false;
  }

  function registerCurrentBatchCallback() {
    if (!currentRun.runId) return;
    registerAutomationBatchCallback(currentRun.runId, () => {
      void execution.checkAndFinalizeBatchRun(readSettings());
    });
  }

  execution = createAutomationExecution({
    appendRunLog,
    getCurrentRun,
    maxTrackedTopics: MAX_AUTOMATION_TRACKED_TOPICS,
    publishAttempts,
    registerCurrentBatchCallback,
    startApprovalWatcher,
    stopApprovalWatcher,
    syncBatchCounts,
    syncImageOutcomeCounts,
    unregisterCurrentBatchCallback,
    updateRun,
    updateTrendPlanItem,
    weakReviewPublishSkips,
  });

  async function start() {
    if (
      currentRun.isActive ||
      ["running", "waiting_batch_results", "waiting_manual_images", "waiting_approval", "paused"].includes(currentRun.status)
    ) {
      throw new Error("Finish, stop, or resume the current automation run before starting a new one.");
    }

    const settings = readSettings();
    assertAutomationSettingsValid(settings);

    resetRunForStart(settings);
    startApprovalWatcher();
    void execution.runAutomation(settings).catch((error: any) => {
      updateRun({
        status: "error",
        completionReason: "error",
        isActive: false,
        stage: "error",
        stageMessage: "Automation stopped on an error. You can retry this run from the control panel.",
        lastError: error.message || String(error),
      });
      appendRunLog(`Automation failed: ${error.message || String(error)}`, "error");
      stopApprovalWatcher();
    });

    return getStatusSnapshot();
  }

  function pause() {
    if (!currentRun.isActive && currentRun.status !== "running" && currentRun.status !== "waiting_approval" && currentRun.status !== "waiting_batch_results" && currentRun.status !== "waiting_manual_images") {
      throw new Error("Automation is not running.");
    }

    if (currentRun.status === "waiting_approval" || currentRun.status === "waiting_batch_results" || currentRun.status === "waiting_manual_images") {
      updateRun({
        isActive: false,
        pauseRequested: false,
        completionReason: "manual_pause",
        status: "paused",
        stage: "paused",
        stageMessage: currentRun.status === "waiting_batch_results"
          ? "Batch wait paused. Remote jobs will keep running and resume will reattach to them."
          : currentRun.status === "waiting_manual_images"
            ? "Manual upload wait paused. Resume to restore the pending upload queue."
            : "Approval watcher paused. Resume to re-arm auto-publish watching.",
      });
      appendRunLog(
        currentRun.status === "waiting_batch_results"
          ? "Batch wait paused."
          : currentRun.status === "waiting_manual_images"
            ? "Manual upload wait paused."
            : "Approval watcher paused.",
      );
      stopApprovalWatcher();
      return getStatusSnapshot();
    }

    updateRun({
      pauseRequested: true,
      completionReason: null,
      stageMessage: "Pause requested. The run will pause after the current trend finishes.",
    });
    appendRunLog("Pause requested.");
    return getStatusSnapshot();
  }

  async function resume() {
    if (currentRun.status !== "paused") {
      throw new Error("Automation is not paused.");
    }

    const settings = readSettings();
    if (currentRun.manualUploadQueue.length > 0) {
      updateRun({
        isActive: false,
        pauseRequested: false,
        stopRequested: false,
        completionReason: null,
        status: "waiting_manual_images",
        stage: "waiting_manual_images",
        stageMessage: `Waiting for ${currentRun.manualUploadQueue.length} manually uploaded design${currentRun.manualUploadQueue.length === 1 ? "" : "s"}. Upload the image, then approve it normally to resume automation.`,
        lastError: null,
      });
      return getStatusSnapshot();
    }

    if (currentRun.pendingBatchJobs > 0) {
      registerCurrentBatchCallback();
      updateRun({
        isActive: true,
        pauseRequested: false,
        stopRequested: false,
        completionReason: null,
        status: "waiting_batch_results",
        stage: "waiting_batch_results",
        stageMessage: `Batch wait resumed. Waiting for ${currentRun.pendingBatchJobs} remote image job${currentRun.pendingBatchJobs === 1 ? "" : "s"}.`,
        lastError: null,
      });
      return getStatusSnapshot();
    }

    if (currentRun.generatedImages > 0 && currentRun.stageMessage?.toLowerCase().includes("approval")) {
      updateRun({
        isActive: settings.autoPublishOnApproval,
        pauseRequested: false,
        stopRequested: false,
        completionReason: settings.autoPublishOnApproval ? "waiting_approval" : currentRun.completionReason,
        status: settings.autoPublishOnApproval ? "waiting_approval" : "completed",
        stage: settings.autoPublishOnApproval ? "waiting_approval" : "completed",
        stageMessage: settings.autoPublishOnApproval
          ? "Approval watcher resumed."
          : "Run already completed.",
      });
      if (settings.autoPublishOnApproval) {
        startApprovalWatcher();
        void execution.maybeQueueApprovedDesigns(settings);
      }
      return getStatusSnapshot();
    }

    updateRun({
      status: "running",
      completionReason: null,
      isActive: true,
      pauseRequested: false,
      stopRequested: false,
      stage: "trends",
      stageMessage: "Automation resumed from the saved trend queue.",
      lastError: null,
    });
    void execution.continueAutomation(settings).catch((error: any) => {
      updateRun({
        status: "error",
        completionReason: "error",
        isActive: false,
        stage: "error",
        stageMessage: "Automation stopped on an error. You can retry this run from the control panel.",
        lastError: error.message || String(error),
      });
      appendRunLog(`Automation failed after resume: ${error.message || String(error)}`, "error");
      stopApprovalWatcher();
    });
    return getStatusSnapshot();
  }

  async function retryStep() {
    if (currentRun.status === "paused") {
      return resume();
    }
    // If batch wait seems stuck (callback never fired despite remote jobs actually
    // finishing), force a re-check. This reads batch rows fresh from the DB and
    // re-runs the finalize path, which is safe to call repeatedly.
    if (currentRun.status === "waiting_batch_results") {
      appendRunLog("Forcing a fresh check of pending batch jobs at user request.");
      await execution.checkAndFinalizeBatchRun(readSettings());
      return getStatusSnapshot();
    }
    if (currentRun.status !== "error") {
      throw new Error("Retry step is only available after a paused, stuck, or failed run.");
    }

    const settings = readSettings();
    updateRun({
      status: "running",
      completionReason: null,
      isActive: true,
      pauseRequested: false,
      stopRequested: false,
      stage: "trends",
      stageMessage: "Retrying the automation from the saved run state.",
      lastError: null,
    });
    appendRunLog("Retrying failed automation step.");
    void execution.continueAutomation(settings).catch((error: any) => {
      updateRun({
        status: "error",
        completionReason: "error",
        isActive: false,
        stage: "error",
        stageMessage: "Automation stopped on an error. You can retry again or restart the run.",
        lastError: error.message || String(error),
      });
      appendRunLog(`Retry step failed: ${error.message || String(error)}`, "error");
      stopApprovalWatcher();
    });
    return getStatusSnapshot();
  }

  async function retryRun() {
    if (currentRun.isActive || currentRun.status === "running") {
      throw new Error("Automation is already running.");
    }
    return start();
  }

  function abandon() {
    unregisterCurrentBatchCallback();
    updateRun({
      isActive: false,
      pauseRequested: false,
      stopRequested: false,
      completionReason: "manual_stop",
      status: "stopped",
      stage: "stopped",
      stageMessage: "Run closed from the automation console.",
    });
    appendRunLog("Run marked as closed.");
    stopApprovalWatcher();
    return getStatusSnapshot();
  }

  function stop() {
    if (!currentRun.isActive && currentRun.status !== "running" && currentRun.status !== "waiting_approval" && currentRun.status !== "waiting_batch_results" && currentRun.status !== "waiting_manual_images" && currentRun.status !== "paused") {
      return getStatusSnapshot();
    }

    unregisterCurrentBatchCallback();
    updateRun({
      stopRequested: true,
      pauseRequested: false,
      isActive: false,
      completionReason: "manual_stop",
      status: currentRun.status === "waiting_approval" || currentRun.status === "waiting_batch_results" || currentRun.status === "waiting_manual_images" || currentRun.status === "paused" ? "stopped" : currentRun.status,
      stage: currentRun.status === "waiting_approval" || currentRun.status === "waiting_batch_results" || currentRun.status === "waiting_manual_images" || currentRun.status === "paused" ? "stopped" : currentRun.stage,
      stageMessage: "Stop requested.",
    });
    appendRunLog("Stop requested.");
    stopApprovalWatcher();
    return getStatusSnapshot();
  }

  function notifyManualImageUploaded(designId: number) {
    if (!currentRun.manualUploadQueue.includes(designId)) {
      return getStatusSnapshot();
    }

    appendRunLog(`Manual image uploaded for design ${designId}. Waiting for your normal approval click before automation resumes.`);
    scheduleAutomationUpdate(true);
    return getStatusSnapshot();
  }

  async function resumeAfterManualApproval(designId: number) {
    if (!currentRun.manualUploadQueue.includes(designId)) {
      return false;
    }

    const remainingQueue = currentRun.manualUploadQueue.filter((id) => id !== designId);
    syncImageOutcomeCounts();
    const settings = readSettings();

    if (remainingQueue.length > 0) {
      updateRun({
        manualUploadQueue: remainingQueue,
        status: "waiting_manual_images",
        completionReason: null,
        isActive: false,
        stage: "waiting_manual_images",
        stageMessage: `Design ${designId} was approved. ${remainingQueue.length} manual upload${remainingQueue.length === 1 ? "" : "s"} still need approval before automation can resume.`,
        lastError: null,
      });
      appendRunLog(`Approved design ${designId}. Automation is still waiting on ${remainingQueue.length} manual upload item${remainingQueue.length === 1 ? "" : "s"}.`);
      if (settings.autoPublishOnApproval) {
        await execution.maybeQueueApprovedDesigns(settings);
      }
      return true;
    }

    updateRun({
      manualUploadQueue: [],
      status: "running",
      completionReason: null,
      isActive: true,
      stopRequested: false,
      pauseRequested: false,
      stage: "trends",
      stageMessage: `Approved design ${designId}. Resuming automation from the next saved trend.`,
      lastError: null,
    });
    appendRunLog(`Approved design ${designId}. Automation is resuming from the next saved trend.`);

    if (settings.autoPublishOnApproval) {
      startApprovalWatcher();
      await execution.maybeQueueApprovedDesigns(settings);
    }

    void execution.continueAutomation(settings).catch((error: any) => {
      updateRun({
        status: "error",
        completionReason: "error",
        isActive: false,
        stage: "error",
        stageMessage: "Automation stopped on an error after manual approval resumed the run.",
        lastError: error.message || String(error),
      });
      appendRunLog(`Automation failed after manual approval resume: ${error.message || String(error)}`, "error");
      stopApprovalWatcher();
    });
    return true;
  }

  async function resumeBatchAutomation() {
    const row = db.prepare(`
      SELECT *
      FROM automation_runs
      WHERE status = 'waiting_batch_results'
      ORDER BY id DESC
      LIMIT 1
    `).get() as any;

    if (!row) return;

    const normalized = normalizeRunRow(row);
    currentRun = {
      ...currentRun,
      status: "waiting_batch_results",
      completionMode: normalized.completionMode,
      completionReason: normalized.completionReason,
      runId: normalized.id,
      isActive: true,
      stopRequested: false,
      pauseRequested: false,
      startedAt: normalized.startedAt,
      updatedAt: normalized.updatedAt,
      productType: normalized.productType,
      seedTopic: normalized.seedTopic,
      trendSourceMode: normalized.trendSourceMode,
      stage: "waiting_batch_results",
      stageMessage: normalized.stageMessage || "Restored automation batch wait after app restart.",
      scannedTrends: normalized.scannedTrends,
      exploredKeywords: normalized.exploredKeywords,
      savedIdeas: normalized.savedIdeas,
      attemptedImages: normalized.attemptedImages,
      generatedImages: normalized.generatedImages,
      readyImages: normalized.readyImages,
      weakReviewImages: normalized.weakReviewImages,
      brokenImages: normalized.brokenImages,
      queuedBatchImages: 0,
      pendingBatchJobs: 0,
      approvedDesigns: normalized.approvedDesigns,
      queuedPublishes: normalized.queuedPublishes,
      duplicateSkips: normalized.duplicateSkips,
      nextTrendIndex: normalized.nextTrendIndex,
      selectedTrendTopics: normalized.selectedTrendTopics,
      trendPlan: normalized.trendPlan,
      latestTrendTopic: normalized.latestTrendTopic,
      latestKeywordPhrase: normalized.latestKeywordPhrase,
      latestIdeaText: normalized.latestIdeaText,
      generatedDesignIds: parseJsonValue<number[]>(row.generated_design_ids, []),
      manualUploadQueue: [],
      queuedDesignIds: parseJsonValue<number[]>(row.queued_design_ids, []),
      publishedDesignIds: parseJsonValue<number[]>(row.published_design_ids, []),
      recentLogs: getRunRecentLogs(normalized.id),
      lastError: normalized.lastError,
    };

    syncBatchCounts(normalized.id);
    registerCurrentBatchCallback();
    await execution.checkAndFinalizeBatchRun(readSettings());
    scheduleAutomationUpdate(true);
  }

  async function resumeManualUploadAutomation() {
    const row = db.prepare(`
      SELECT *
      FROM automation_runs
      WHERE status = 'waiting_manual_images'
      ORDER BY id DESC
      LIMIT 1
    `).get() as any;

    if (!row) return;

    const normalized = normalizeRunRow(row);
    const manualUploadQueue = parseJsonValue<number[]>(row.manual_upload_queue, []).filter((id) => Number(id) > 0);
    currentRun = {
      ...currentRun,
      status: "waiting_manual_images",
      completionMode: normalized.completionMode,
      completionReason: normalized.completionReason,
      runId: normalized.id,
      isActive: false,
      stopRequested: false,
      pauseRequested: false,
      startedAt: normalized.startedAt,
      updatedAt: normalized.updatedAt,
      productType: normalized.productType,
      seedTopic: normalized.seedTopic,
      trendSourceMode: normalized.trendSourceMode,
      stage: "waiting_manual_images",
      stageMessage: normalized.stageMessage || "Restored manual upload wait after app restart.",
      scannedTrends: normalized.scannedTrends,
      exploredKeywords: normalized.exploredKeywords,
      savedIdeas: normalized.savedIdeas,
      attemptedImages: normalized.attemptedImages,
      generatedImages: normalized.generatedImages,
      readyImages: normalized.readyImages,
      weakReviewImages: normalized.weakReviewImages,
      brokenImages: normalized.brokenImages,
      queuedBatchImages: 0,
      pendingBatchJobs: 0,
      approvedDesigns: normalized.approvedDesigns,
      queuedPublishes: normalized.queuedPublishes,
      duplicateSkips: normalized.duplicateSkips,
      nextTrendIndex: normalized.nextTrendIndex ?? normalized.trendPlan.length,
      selectedTrendTopics: normalized.selectedTrendTopics,
      trendPlan: normalized.trendPlan,
      latestTrendTopic: normalized.latestTrendTopic,
      latestKeywordPhrase: normalized.latestKeywordPhrase,
      latestIdeaText: normalized.latestIdeaText,
      generatedDesignIds: parseJsonValue<number[]>(row.generated_design_ids, []),
      manualUploadQueue,
      queuedDesignIds: parseJsonValue<number[]>(row.queued_design_ids, []),
      publishedDesignIds: parseJsonValue<number[]>(row.published_design_ids, []),
      recentLogs: getRunRecentLogs(normalized.id),
      lastError: normalized.lastError,
    };

    syncImageOutcomeCounts();
    scheduleAutomationUpdate(true);
  }

  return {
    abandon,
    getCurrentRun,
    getCurrentRunBatchSnapshot,
    getTrackedAutomationDesignIds,
    notifyManualImageUploaded,
    pause,
    resume,
    resumeAfterManualApproval,
    resumeBatchAutomation,
    resumeManualUploadAutomation,
    retryRun,
    retryStep,
    scheduleAutomationUpdate,
    start,
    stop,
  };
}
