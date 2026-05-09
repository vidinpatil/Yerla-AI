import { db } from "../db.ts";
import { coercePersistedAutomationSettings, sanitizeAutomationSettings } from "./state.ts";
import { DEFAULT_AUTOMATION_SETTINGS, type AutomationRunState, type AutomationSettings } from "./types.ts";

const SETTINGS_KEY = "automation_settings";

export function readSettings() {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(SETTINGS_KEY) as any;
  if (!row?.value) return { ...DEFAULT_AUTOMATION_SETTINGS };
  try {
    return coercePersistedAutomationSettings(sanitizeAutomationSettings(JSON.parse(String(row.value))));
  } catch {
    return { ...DEFAULT_AUTOMATION_SETTINGS };
  }
}

export function writeSettings(settings: AutomationSettings) {
  db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(SETTINGS_KEY, JSON.stringify(settings));
}

export function createRunRecord(settings: AutomationSettings) {
  const result = db.prepare(`
    INSERT INTO automation_runs (
      status, stage, completion_mode, product_type, seed_topic, settings_json, started_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  `).run("running", "initializing", settings.completionMode, settings.productType, settings.seedTopic, JSON.stringify(settings));
  return Number(result.lastInsertRowid || 0);
}

export function syncRunRecord(currentRun: AutomationRunState) {
  if (!currentRun.runId) return;
  db.prepare(`
    UPDATE automation_runs
    SET status = ?,
        stage = ?,
        completion_mode = ?,
        completion_reason = ?,
        product_type = ?,
        seed_topic = ?,
        scanned_trends = ?,
        explored_keywords = ?,
        saved_ideas = ?,
        generated_images = ?,
        attempted_images = ?,
        ready_images = ?,
        weak_review_images = ?,
        broken_images = ?,
        approved_designs = ?,
        queued_publishes = ?,
        duplicate_skips = ?,
        next_trend_index = ?,
        generated_design_ids = ?,
        manual_upload_queue = ?,
        queued_design_ids = ?,
        published_design_ids = ?,
        selected_trend_topics = ?,
        latest_trend_topic = ?,
        latest_keyword_phrase = ?,
        latest_idea_text = ?,
        stage_message = ?,
        last_error = ?,
        updated_at = CURRENT_TIMESTAMP,
        completed_at = CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE completed_at END
    WHERE id = ?
  `).run(
    currentRun.status,
    currentRun.stage,
    currentRun.completionMode,
    currentRun.completionReason,
    currentRun.productType,
    currentRun.seedTopic,
    currentRun.scannedTrends,
    currentRun.exploredKeywords,
    currentRun.savedIdeas,
    currentRun.generatedImages,
    currentRun.attemptedImages,
    currentRun.readyImages,
    currentRun.weakReviewImages,
    currentRun.brokenImages,
    currentRun.approvedDesigns,
    currentRun.queuedPublishes,
    currentRun.duplicateSkips,
    currentRun.nextTrendIndex,
    JSON.stringify(currentRun.generatedDesignIds),
    JSON.stringify(currentRun.manualUploadQueue),
    JSON.stringify(currentRun.queuedDesignIds),
    JSON.stringify(currentRun.publishedDesignIds),
    JSON.stringify(currentRun.trendPlan.length > 0 ? currentRun.trendPlan : currentRun.selectedTrendTopics),
    currentRun.latestTrendTopic,
    currentRun.latestKeywordPhrase,
    currentRun.latestIdeaText,
    currentRun.stageMessage,
    currentRun.lastError,
    ["completed", "stopped", "paused", "error"].includes(currentRun.status) ? 1 : 0,
    currentRun.runId
  );
}

export function recordRunEvent(runId: number | null, message: string, level: "info" | "warn" | "error" = "info") {
  if (!runId) return;
  db.prepare(`
    INSERT INTO automation_run_events (run_id, level, message)
    VALUES (?, ?, ?)
  `).run(runId, level, message);
}

export function getTemplatesForStatus() {
  return db.prepare(`
    SELECT id, name, is_active
    FROM printify_templates
    ORDER BY is_active DESC, created_at DESC, id DESC
  `).all() as Array<{ id: number; name: string; is_active: number }>;
}
