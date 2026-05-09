import { normalizeProductType } from "../../src/constants/productProfiles.ts";
import { isSupportedAspectRatio } from "../../src/constants/aspectRatios.ts";
import {
  DEFAULT_AUTOMATION_SETTINGS,
  type AutomationCompletionMode,
  type AutomationRunHistoryEntry,
  type AutomationSettings,
  type AutomationTrendOrigin,
  type AutomationTrendPlanItem,
  type AutomationTrendSourceMode,
} from "./types.ts";

export function clampInt(value: any, min: number, max: number, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function uniquePositiveIds(values: any) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map((value) => Number(value)).filter((value) => Number.isFinite(value) && value > 0))];
}

export function uniqueTrimmedTopics(values: any, limit = 12) {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const topic = String(value || "").trim();
    if (!topic) continue;
    const key = topic.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(topic);
    if (result.length >= limit) break;
  }
  return result;
}

function normalizeTrendSourceMode(value: any): AutomationTrendSourceMode {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "selected" || normalized === "hybrid" || normalized === "fresh") {
    return normalized;
  }
  return DEFAULT_AUTOMATION_SETTINGS.trendSourceMode;
}

function normalizeCompletionMode(value: any): AutomationCompletionMode {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "quality_target" || normalized === "attempt_target") {
    return normalized;
  }
  return DEFAULT_AUTOMATION_SETTINGS.completionMode;
}

function parseOptionalCount(value: any, min: number, max: number) {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.min(max, Math.max(min, Math.round(parsed)));
}

export function parseJsonValue<T>(value: any, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(String(value));
  } catch {
    return fallback;
  }
}

function normalizeTrendPlanItem(value: any): AutomationTrendPlanItem | null {
  if (!value) return null;
  if (typeof value === "string") {
    const topic = value.trim();
    if (!topic) return null;
    return {
      topic,
      trendId: null,
      origin: "unknown",
      briefState: "brief_missing",
      status: "queued",
      note: null,
    };
  }

  const topic = String(value.topic || "").trim();
  if (!topic) return null;
  const origin = ["selected_from_trends", "fresh_live_scan", "partial_live_recovery", "unknown"].includes(String(value.origin))
    ? (String(value.origin) as AutomationTrendOrigin)
    : "unknown";
  const status = [
    "queued",
    "in_progress",
    "batch_queued",
    "manual_upload_pending",
    "image_generated",
    "no_keywords",
    "thin_keywords",
    "no_saved_keywords",
    "no_ideas",
    "design_save_failed",
    "skipped_duplicate",
    "skipped_provider",
    "skipped_error",
  ].includes(String(value.status))
    ? (String(value.status) as AutomationTrendPlanItem["status"])
    : "queued";

  return {
    topic,
    trendId: Number.isFinite(Number(value.trendId)) && Number(value.trendId) > 0 ? Number(value.trendId) : null,
    origin,
    briefState: ["brief_ready", "fallback_brief", "lazy_backfilled", "brief_missing"].includes(String(value.briefState))
      ? value.briefState
      : "brief_missing",
    status,
    note: value.note ? String(value.note) : null,
  };
}

export function parseStoredTrendSelection(value: any) {
  const parsed = parseJsonValue<any[]>(value, []);
  const trendPlan = parsed
    .map((entry) => normalizeTrendPlanItem(entry))
    .filter(Boolean) as AutomationTrendPlanItem[];
  return {
    trendPlan,
    topics: uniqueTrimmedTopics(trendPlan.map((item) => item.topic)),
  };
}

export function maybeApplyCooldown(settings: AutomationSettings) {
  const waitMs = clampInt(settings.cooldownSeconds, 0, 60, DEFAULT_AUTOMATION_SETTINGS.cooldownSeconds) * 1000;
  if (!waitMs) return Promise.resolve();
  return delay(waitMs);
}

export function normalizeRunRow(row: any): AutomationRunHistoryEntry {
  const storedSelection = parseStoredTrendSelection(row.selected_trend_topics);
  const storedSettings = parseJsonValue<any>(row.settings_json, {});
  return {
    id: Number(row.id || 0),
    status: row.status || "idle",
    completionMode: normalizeCompletionMode(row.completion_mode || storedSettings?.completionMode),
    completionReason: row.completion_reason || null,
    stage: row.stage || "idle",
    productType: row.product_type || "t-shirt",
    seedTopic: row.seed_topic || "",
    trendSourceMode: normalizeTrendSourceMode(storedSettings?.trendSourceMode),
    scannedTrends: Number(row.scanned_trends || 0),
    exploredKeywords: Number(row.explored_keywords || 0),
    savedIdeas: Number(row.saved_ideas || 0),
    attemptedImages: Number(row.attempted_images || 0),
    generatedImages: Number(row.generated_images || 0),
    readyImages: Number(row.ready_images || 0),
    weakReviewImages: Number(row.weak_review_images || 0),
    brokenImages: Number(row.broken_images || 0),
    approvedDesigns: Number(row.approved_designs || 0),
    queuedPublishes: Number(row.queued_publishes || 0),
    duplicateSkips: Number(row.duplicate_skips || 0),
    nextTrendIndex: Number(row.next_trend_index || 0),
    selectedTrendTopics: storedSelection.topics,
    trendPlan: storedSelection.trendPlan,
    latestTrendTopic: row.latest_trend_topic || null,
    latestKeywordPhrase: row.latest_keyword_phrase || null,
    latestIdeaText: row.latest_idea_text || null,
    stageMessage: row.stage_message || null,
    lastError: row.last_error || null,
    startedAt: row.started_at || null,
    updatedAt: row.updated_at || null,
    completedAt: row.completed_at || null,
  };
}

export function sanitizeAutomationSettings(value: any): AutomationSettings {
  return {
    productType: normalizeProductType(value?.productType),
    seedTopic: String(value?.seedTopic || "").trim(),
    trendSourceMode: normalizeTrendSourceMode(value?.trendSourceMode),
    imageMode: value?.imageMode === "manual" ? "manual" : "auto",
    selectedTrendTopics: uniqueTrimmedTopics(value?.selectedTrendTopics),
    completionMode: normalizeCompletionMode(value?.completionMode),
    maxImages: clampInt(value?.maxImages, 1, 100, DEFAULT_AUTOMATION_SETTINGS.maxImages),
    targetReadyImages: parseOptionalCount(value?.targetReadyImages, 1, 500),
    maxAttempts: parseOptionalCount(value?.maxAttempts, 1, 1000),
    maxTrendsToExplore: clampInt(value?.maxTrendsToExplore, 1, 10, DEFAULT_AUTOMATION_SETTINGS.maxTrendsToExplore),
    maxKeywordsPerTrend: clampInt(value?.maxKeywordsPerTrend, 1, 5, DEFAULT_AUTOMATION_SETTINGS.maxKeywordsPerTrend),
    // Bound 1..10. 1 = legacy single-design behaviour, 10 = match the manual
    // flow ceiling. Default 5 strikes a balance between extracting value from
    // each keyword and not flooding the daily image budget on a single trend.
    designsPerKeyword: clampInt(value?.designsPerKeyword, 1, 10, DEFAULT_AUTOMATION_SETTINGS.designsPerKeyword),
    autoPublishOnApproval: Boolean(value?.autoPublishOnApproval),
    selectedTemplateIds: uniquePositiveIds(value?.selectedTemplateIds),
    cooldownSeconds: clampInt(value?.cooldownSeconds, 0, 60, DEFAULT_AUTOMATION_SETTINGS.cooldownSeconds),
    dailyImageCap: clampInt(value?.dailyImageCap, 1, 500, DEFAULT_AUTOMATION_SETTINGS.dailyImageCap),
    skipRecentTopics: value?.skipRecentTopics !== undefined ? Boolean(value.skipRecentTopics) : DEFAULT_AUTOMATION_SETTINGS.skipRecentTopics,
    stopOnThinKeywordBatch: value?.stopOnThinKeywordBatch !== undefined ? Boolean(value.stopOnThinKeywordBatch) : DEFAULT_AUTOMATION_SETTINGS.stopOnThinKeywordBatch,
    // Coerce imageAspectRatio against the canonical list:
    //   - "auto" or any unknown / malformed value          → "auto"
    //   - one of the 10 supported ratios from constants    → keep as-is
    // This prevents stale clients or hand-edited DB rows from injecting an
    // invalid ratio that Gemini would reject (or worse, silently fall back
    // to square output for).
    imageAspectRatio: (() => {
      const raw = value?.imageAspectRatio;
      if (raw == null || raw === "auto") return "auto";
      const trimmed = String(raw).trim();
      if (!trimmed || trimmed === "auto") return "auto";
      return isSupportedAspectRatio(trimmed) ? trimmed : "auto";
    })(),
  };
}

export function coercePersistedAutomationSettings(settings: AutomationSettings): AutomationSettings {
  if (
    settings.completionMode === "quality_target" &&
    (!Number.isFinite(settings.targetReadyImages) || !Number.isFinite(settings.maxAttempts))
  ) {
    return {
      ...settings,
      completionMode: "attempt_target",
      targetReadyImages: undefined,
      maxAttempts: undefined,
    };
  }
  return settings;
}

export function assertAutomationSettingsValid(settings: AutomationSettings) {
  if (settings.completionMode !== "quality_target") return;
  if (!Number.isFinite(settings.targetReadyImages) || (settings.targetReadyImages || 0) < 1) {
    throw new Error("Quality-target automation requires a targetReadyImages value.");
  }
  if (!Number.isFinite(settings.maxAttempts) || (settings.maxAttempts || 0) < 1) {
    throw new Error("Quality-target automation requires a maxAttempts value.");
  }
  if ((settings.maxAttempts || 0) < (settings.targetReadyImages || 0)) {
    throw new Error("Quality-target automation maxAttempts must be at least as large as targetReadyImages.");
  }
}

export function chooseSelectedTrendMode(topicCount: number, maxTrendsToExplore: number) {
  if (topicCount <= 0) return "fresh" as AutomationTrendSourceMode;
  return topicCount >= Math.max(1, maxTrendsToExplore) ? "selected" : "hybrid";
}
