import { getProductProfile } from "../src/constants/productProfiles.ts";
import { createAutomationRuntime } from "./automation/runtime.ts";
import {
  assertAutomationSettingsValid,
  chooseSelectedTrendMode,
  sanitizeAutomationSettings,
  uniqueTrimmedTopics,
} from "./automation/state.ts";
import {
  getApprovalQueue as getAutomationApprovalQueue,
  getDailySummary,
  getHistory,
  getManualUploadQueue as getAutomationManualUploadQueue,
  getRecentTopics,
} from "./automation/queries.ts";
import {
  getTemplatesForStatus,
  readSettings,
  writeSettings,
} from "./automation/storage.ts";

export type {
  AutomationCompletionMode,
  AutomationCompletionReason,
  AutomationRunHistoryEntry,
  AutomationRunStatus,
  AutomationSettings,
  AutomationTrendOrigin,
  AutomationTrendPlanItem,
  AutomationTrendPlanStatus,
  AutomationTrendSourceMode,
} from "./automation/types.ts";
export { sanitizeAutomationSettings } from "./automation/state.ts";
export { rankAutomationTrendCandidates, selectAutomationIdea } from "./automation/scoring.ts";
export { getAutomationImageHeadroom, getAutomationTargetGoal, shouldStopForImageTarget } from "./automation/progress.ts";

let automationRuntime: ReturnType<typeof createAutomationRuntime>;

function buildAutomationStatus() {
  const settings = readSettings();
  const templates = getTemplatesForStatus();
  const runSnapshot = automationRuntime.getCurrentRunBatchSnapshot();
  const trackedDesignIds = automationRuntime.getTrackedAutomationDesignIds();
  const manualUploadDesignIds = automationRuntime.getCurrentRun().manualUploadQueue
    .filter((id) => Number.isFinite(id) && id > 0);

  return {
    settings,
    run: !runSnapshot.runId && runSnapshot.status === "idle"
      ? {
          ...runSnapshot,
          completionMode: settings.completionMode,
        }
      : runSnapshot,
    templates,
    history: getHistory(),
    approvalQueue: getAutomationApprovalQueue(trackedDesignIds),
    manualUploadQueue: getAutomationManualUploadQueue(manualUploadDesignIds),
    dailySummary: getDailySummary(),
    recentTopics: getRecentTopics(settings.productType),
    productProfile: getProductProfile(settings.productType),
  };
}

automationRuntime = createAutomationRuntime(buildAutomationStatus);

export class AutomationService {
  static getStatus() {
    return buildAutomationStatus();
  }

  static getSettings() {
    return readSettings();
  }

  static saveSettings(input: any) {
    const settings = sanitizeAutomationSettings(input);
    assertAutomationSettingsValid(settings);
    writeSettings(settings);
    automationRuntime.scheduleAutomationUpdate(true);
    return settings;
  }

  // Lightweight partial update for the imageAspectRatio field. Used by the
  // generation-page picker so changing the aspect ratio doesn't require
  // round-tripping the full settings payload (which could clobber other
  // in-flight edits in the automation panel). Validation reuses the same
  // sanitiser, so an invalid ratio falls back to "auto" rather than
  // poisoning the row.
  static updateImageAspectRatio(value: any) {
    const current = readSettings();
    // Re-running the full sanitiser (instead of mutating just the one
    // field) ensures every other value also matches the latest schema —
    // safe even if the persisted row was written by an older version.
    const next = sanitizeAutomationSettings({
      ...current,
      imageAspectRatio: value,
    });
    assertAutomationSettingsValid(next);
    writeSettings(next);
    automationRuntime.scheduleAutomationUpdate(true);
    return next;
  }

  static armSelectedTrends(input: any) {
    const currentSettings = readSettings();
    const selectedTrendTopics = uniqueTrimmedTopics(input?.selectedTrendTopics);
    if (selectedTrendTopics.length === 0) {
      throw new Error("Select at least one trend before sending it to automation.");
    }

    const nextSettings = sanitizeAutomationSettings({
      ...currentSettings,
      productType: input?.productType || currentSettings.productType,
      seedTopic: input?.seedTopic !== undefined ? input.seedTopic : currentSettings.seedTopic,
      selectedTrendTopics,
      trendSourceMode: input?.trendSourceMode || chooseSelectedTrendMode(selectedTrendTopics.length, currentSettings.maxTrendsToExplore),
    });

    writeSettings(nextSettings);
    automationRuntime.scheduleAutomationUpdate(true);
    return {
      settings: nextSettings,
      sourceMode: nextSettings.trendSourceMode,
      selectedTrendCount: nextSettings.selectedTrendTopics.length,
      usedHybridFill: nextSettings.trendSourceMode === "hybrid",
    };
  }

  static async start() {
    return automationRuntime.start();
  }

  static pause() {
    return automationRuntime.pause();
  }

  static async resume() {
    return automationRuntime.resume();
  }

  static async retryStep() {
    return automationRuntime.retryStep();
  }

  static async retryRun() {
    return automationRuntime.retryRun();
  }

  static abandon() {
    return automationRuntime.abandon();
  }

  static stop() {
    return automationRuntime.stop();
  }

  static notifyManualImageUploaded(designId: number) {
    return automationRuntime.notifyManualImageUploaded(designId);
  }

  static async resumeAfterManualApproval(designId: number) {
    return automationRuntime.resumeAfterManualApproval(designId);
  }

  static async resumeBatchAutomation() {
    return automationRuntime.resumeBatchAutomation();
  }

  static async resumeManualUploadAutomation() {
    return automationRuntime.resumeManualUploadAutomation();
  }
}

export function getStatus() {
  return AutomationService.getStatus();
}
