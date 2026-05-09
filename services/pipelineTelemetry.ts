import { db } from "./db.ts";

export type PipelineMetricName =
  | "merch_brief_attempt"
  | "merch_brief_ai_success"
  | "merch_brief_fallback"
  | "merch_brief_fallback_timeout"
  | "merch_brief_fallback_error"
  | "merch_brief_fallback_normalized"
  // Phase 1 — observability for the merch brief integrity fixes.
  | "merch_brief_silent_fallback_caught"
  | "merch_brief_core_buyer_world_invalid_ai"
  | "merch_brief_topic_match_miss";

export interface PipelineTelemetrySummary {
  merchBriefAttemptCount: number;
  merchBriefAiSuccessCount: number;
  merchBriefFallbackCount: number;
  merchBriefFallbackTimeoutCount: number;
  merchBriefFallbackErrorCount: number;
  merchBriefFallbackNormalizedCount: number;
  merchBriefFallbackRate: number;
  merchBriefSilentFallbackCaughtCount: number;
  merchBriefCoreBuyerWorldInvalidAiCount: number;
  merchBriefTopicMatchMissCount: number;
}

let initialized = false;

function ensurePipelineTelemetryTable() {
  if (initialized) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS pipeline_runtime_counters (
      metric TEXT PRIMARY KEY,
      value INTEGER NOT NULL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  initialized = true;
}

export function incrementPipelineMetric(metric: PipelineMetricName, delta = 1) {
  ensurePipelineTelemetryTable();
  const normalizedDelta = Math.max(0, Math.round(Number(delta) || 0));
  if (normalizedDelta <= 0) return;

  db.prepare(`
    INSERT INTO pipeline_runtime_counters (metric, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(metric) DO UPDATE SET
      value = value + excluded.value,
      updated_at = CURRENT_TIMESTAMP
  `).run(metric, normalizedDelta);
}

export function getPipelineMetric(metric: PipelineMetricName) {
  ensurePipelineTelemetryTable();
  return Number((db.prepare(
    "SELECT value FROM pipeline_runtime_counters WHERE metric = ?",
  ).get(metric) as any)?.value || 0);
}

export function getPipelineTelemetrySummary(): PipelineTelemetrySummary {
  const merchBriefAttemptCount = getPipelineMetric("merch_brief_attempt");
  const merchBriefAiSuccessCount = getPipelineMetric("merch_brief_ai_success");
  const merchBriefFallbackCount = getPipelineMetric("merch_brief_fallback");
  const merchBriefFallbackTimeoutCount = getPipelineMetric("merch_brief_fallback_timeout");
  const merchBriefFallbackErrorCount = getPipelineMetric("merch_brief_fallback_error");
  const merchBriefFallbackNormalizedCount = getPipelineMetric("merch_brief_fallback_normalized");

  return {
    merchBriefAttemptCount,
    merchBriefAiSuccessCount,
    merchBriefFallbackCount,
    merchBriefFallbackTimeoutCount,
    merchBriefFallbackErrorCount,
    merchBriefFallbackNormalizedCount,
    merchBriefFallbackRate: merchBriefAttemptCount > 0
      ? Number((merchBriefFallbackCount / merchBriefAttemptCount).toFixed(4))
      : 0,
    merchBriefSilentFallbackCaughtCount: getPipelineMetric("merch_brief_silent_fallback_caught"),
    merchBriefCoreBuyerWorldInvalidAiCount: getPipelineMetric("merch_brief_core_buyer_world_invalid_ai"),
    merchBriefTopicMatchMissCount: getPipelineMetric("merch_brief_topic_match_miss"),
  };
}

export function resetPipelineTelemetryForTests() {
  ensurePipelineTelemetryTable();
  db.prepare("DELETE FROM pipeline_runtime_counters").run();
}
