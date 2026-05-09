import { db } from "../db.ts";
import { rankAutomationTrendCandidates } from "./scoring.ts";
import { normalizeRunRow, parseJsonValue, parseStoredTrendSelection } from "./state.ts";

export type AutomationApprovalItem = {
  id: number;
  idea: string;
  prompt: string | null;
  image_url: string | null;
  status: string;
  image_quality_state?: string | null;
  created_at: string;
  keyword_id: number | null;
  product_type: string;
  publish_status: string;
};

export type AutomationDailySummary = {
  runsToday: number;
  imagesToday: number;
  approvalsToday: number;
  queuedPublishesToday: number;
  failuresToday: number;
};

export function getLatestTrendId() {
  const row = db.prepare("SELECT COALESCE(MAX(id), 0) as id FROM trends").get() as any;
  return Number(row?.id || 0);
}

export function resolveSavedTrend(trend: any, productType: string) {
  const trendId = Number(trend?.id || 0);
  if (trendId > 0) {
    const direct = db.prepare(`
      SELECT *
      FROM trends
      WHERE id = ?
        AND product_type = ?
      LIMIT 1
    `).get(trendId, productType) as any;
    if (direct) return direct;
  }

  const topic = String(trend?.topic || "").trim();
  if (!topic) return null;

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

export function getFreshLiveTrends(productType: string, minId: number, limit: number) {
  const rows = db.prepare(`
    SELECT *
    FROM trends
    WHERE id > ?
      AND product_type = ?
      AND COALESCE(status, 'approved') != 'hidden'
    ORDER BY sell_probability DESC, evidence_quality DESC, opportunity_score DESC, id DESC
    LIMIT ?
  `).all(minId, productType, Math.max(limit, 1)) as any[];

  return rankAutomationTrendCandidates(rows, true).slice(0, Math.max(limit, 1));
}

export async function waitForFreshLiveTrends(productType: string, minId: number, limit: number, attempts = 15, waitMs = 4000) {
  for (let index = 0; index < attempts; index += 1) {
    const trends = getFreshLiveTrends(productType, minId, limit);
    if (trends.length > 0) return trends;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  return [];
}

export function getSavedKeywords(trendId: number, limit: number) {
  return db.prepare(`
    SELECT k.*, t.buyer_persona, t.product_type
    FROM keywords k
    LEFT JOIN trends t ON t.id = k.trend_id
    WHERE k.trend_id = ?
      AND COALESCE(k.status, 'approved') != 'hidden'
    ORDER BY k.branch_sellability_score DESC, k.opportunity_score DESC, k.id DESC
    LIMIT ?
  `).all(trendId, limit) as any[];
}

export function getDesignById(designId: number) {
  return db.prepare(`
    SELECT d.*, k.phrase as niche, COALESCE(d.niche_branch, k.niche_branch, k.phrase) as niche_branch,
           COALESCE(d.branch_family, k.branch_family) as branch_family,
           COALESCE(d.buyer_hook, k.buyer_hook) as buyer_hook,
           COALESCE(d.commercial_angle, k.commercial_angle) as commercial_angle,
           COALESCE(NULLIF(d.brief_score, 0), k.branch_sellability_score, 0) as brief_score,
           t.product_type as product_type
    FROM designs d
    LEFT JOIN keywords k ON k.id = d.keyword_id
    LEFT JOIN trends t ON t.id = k.trend_id
    WHERE d.id = ?
    LIMIT 1
  `).get(designId) as any;
}

export function getGeneratedDesignStatuses(designIds: number[]) {
  if (designIds.length === 0) return [];
  const placeholders = designIds.map(() => "?").join(",");
  return db.prepare(`
    SELECT
      d.id,
      d.status,
      d.image_quality_state,
      COALESCE((
        SELECT pj.status
        FROM printify_jobs pj
        WHERE pj.design_id = d.id
        ORDER BY pj.id DESC
        LIMIT 1
      ), '') as publish_status,
      (
        SELECT COUNT(*)
        FROM printify_jobs pj
        WHERE pj.design_id = d.id
      ) as publish_attempt_count
    FROM designs d
    WHERE d.id IN (${placeholders})
  `).all(...designIds) as Array<{
    id: number;
    status: string;
    image_quality_state?: string | null;
    publish_status: string;
    publish_attempt_count: number;
  }>;
}

export function getBatchJobRowsForRun(runId: number | null) {
  if (!runId) return [] as Array<{ id: number; design_id: number; status: string }>;
  return db.prepare(`
    SELECT id, design_id, status
    FROM batch_image_jobs
    WHERE automation_run_id = ?
    ORDER BY id ASC
  `).all(runId) as Array<{ id: number; design_id: number; status: string }>;
}

export function buildImageOutcomeSnapshot(designIds: number[]) {
  if (designIds.length === 0) {
    return {
      attemptedImages: 0,
      generatedImages: 0,
      readyImages: 0,
      weakReviewImages: 0,
      brokenImages: 0,
    };
  }

  const row = db.prepare(`
    SELECT
      COUNT(*) as attempted_count,
      SUM(CASE WHEN image_url IS NOT NULL AND image_url != '' THEN 1 ELSE 0 END) as generated_count,
      SUM(CASE WHEN image_quality_state = 'weak_review' THEN 1 ELSE 0 END) as weak_review_count,
      SUM(CASE WHEN image_quality_state = 'broken' THEN 1 ELSE 0 END) as broken_count,
      SUM(CASE
        WHEN image_url IS NOT NULL
         AND image_url != ''
         AND image_quality_state = 'ready'
        THEN 1
        ELSE 0
      END) as ready_count
    FROM designs
    WHERE id IN (${designIds.map(() => "?").join(",")})
      AND (
        image_url IS NOT NULL
        OR image_quality_state IN ('ready', 'weak_review', 'broken')
      )
  `).get(...designIds) as any;

  return {
    attemptedImages: Number(row?.attempted_count || 0),
    generatedImages: Number(row?.generated_count || 0),
    readyImages: Number(row?.ready_count || 0),
    weakReviewImages: Number(row?.weak_review_count || 0),
    brokenImages: Number(row?.broken_count || 0),
  };
}

export function getRecentTopics(productType?: string) {
  const rows = db.prepare(`
    SELECT seed_topic
    FROM automation_runs
    WHERE seed_topic != ''
      ${productType ? "AND product_type = ?" : ""}
    ORDER BY id DESC
    LIMIT ?
  `).all(...(productType ? [productType, 8] : [8])) as Array<{ seed_topic: string }>;
  return [...new Set(rows.map((row) => row.seed_topic).filter(Boolean))];
}

export function getRecentlyUsedTrendTopics(productType: string) {
  const rows = db.prepare(`
    SELECT selected_trend_topics
    FROM automation_runs
    WHERE product_type = ?
      AND updated_at >= datetime('now', '-14 days')
    ORDER BY id DESC
    LIMIT 10
  `).all(productType) as Array<{ selected_trend_topics: string }>;
  const used = new Set<string>();
  for (const row of rows) {
    for (const topic of parseStoredTrendSelection(row.selected_trend_topics).topics) {
      if (topic) {
        used.add(String(topic));
        used.add(String(topic).toLowerCase());
      }
    }
  }
  return used;
}

export function getHistory() {
  const rows = db.prepare(`
    SELECT *
    FROM automation_runs
    ORDER BY id DESC
    LIMIT 12
  `).all() as any[];
  return rows.map(normalizeRunRow);
}

export function getRunRecentLogs(runId: number, limit: number) {
  return db.prepare(`
    SELECT message
    FROM automation_run_events
    WHERE run_id = ?
    ORDER BY id DESC
    LIMIT ?
  `).all(runId, limit)
    .map((row: any) => String(row.message || ""))
    .reverse();
}

export function getTrackedAutomationDesignIds(currentRunGeneratedDesignIds: number[]) {
  const recentRows = db.prepare(`
    SELECT generated_design_ids
    FROM automation_runs
    ORDER BY id DESC
    LIMIT 10
  `).all() as Array<{ generated_design_ids: string }>;
  const ids = new Set<number>(currentRunGeneratedDesignIds);
  for (const row of recentRows) {
    for (const id of parseJsonValue<number[]>(row.generated_design_ids, [])) {
      if (Number(id) > 0) ids.add(Number(id));
    }
  }
  return [...ids];
}

export function getApprovalQueue(designIds: number[]) {
  if (designIds.length === 0) return [] as AutomationApprovalItem[];
  const placeholders = designIds.map(() => "?").join(",");
  return db.prepare(`
    SELECT
      d.id,
      d.idea,
      d.prompt,
      d.image_url,
      d.status,
      d.image_quality_state,
      d.created_at,
      d.keyword_id,
      COALESCE(t.product_type, 't-shirt') as product_type,
      COALESCE((
        SELECT status
        FROM printify_jobs pj
        WHERE pj.design_id = d.id
        ORDER BY pj.id DESC
        LIMIT 1
      ), '') as publish_status
    FROM designs d
    LEFT JOIN keywords k ON k.id = d.keyword_id
    LEFT JOIN trends t ON t.id = k.trend_id
    WHERE d.id IN (${placeholders})
      AND d.status = 'approved'
      AND COALESCE((
        SELECT status
        FROM printify_jobs pj
        WHERE pj.design_id = d.id
        ORDER BY pj.id DESC
        LIMIT 1
      ), '') NOT IN ('pending', 'processing', 'validating', 'generating_seo', 'uploading_image', 'creating_products', 'complete')
    ORDER BY d.created_at DESC
    LIMIT 8
  `).all(...designIds) as AutomationApprovalItem[];
}

export function getManualUploadQueue(designIds: number[]) {
  if (designIds.length === 0) return [] as AutomationApprovalItem[];
  const placeholders = designIds.map(() => "?").join(",");
  const rows = db.prepare(`
    SELECT
      d.id,
      d.idea,
      d.prompt,
      d.image_url,
      d.status,
      d.image_quality_state,
      d.created_at,
      d.keyword_id,
      COALESCE(t.product_type, 't-shirt') as product_type,
      COALESCE((
        SELECT status
        FROM printify_jobs pj
        WHERE pj.design_id = d.id
        ORDER BY pj.id DESC
        LIMIT 1
      ), '') as publish_status
    FROM designs d
    LEFT JOIN keywords k ON k.id = d.keyword_id
    LEFT JOIN trends t ON t.id = k.trend_id
    WHERE d.id IN (${placeholders})
    ORDER BY d.created_at ASC
  `).all(...designIds) as AutomationApprovalItem[];

  const order = new Map(designIds.map((id, index) => [id, index]));
  return rows.sort((left, right) => (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0));
}

export function getDailySummary(): AutomationDailySummary {
  const row = db.prepare(`
    SELECT
      COUNT(*) as runs_today,
      COALESCE(SUM(
        CASE
          WHEN completion_mode = 'quality_target' AND attempted_images > 0 THEN attempted_images
          ELSE generated_images
        END
      ), 0) as images_today,
      COALESCE(SUM(approved_designs), 0) as approvals_today,
      COALESCE(SUM(queued_publishes), 0) as queued_today,
      COALESCE(SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END), 0) as failures_today
    FROM automation_runs
    WHERE date(created_at) = date('now', 'localtime')
  `).get() as any;
  return {
    runsToday: Number(row?.runs_today || 0),
    imagesToday: Number(row?.images_today || 0),
    approvalsToday: Number(row?.approvals_today || 0),
    queuedPublishesToday: Number(row?.queued_today || 0),
    failuresToday: Number(row?.failures_today || 0),
  };
}

export function getDailyPendingAutomationBatchCount(excludeRunId: number | null = null) {
  const excludeClause = excludeRunId ? "AND automation_run_id != ?" : "";
  const row = db.prepare(`
    SELECT COUNT(*) as count
    FROM batch_image_jobs
    WHERE status = 'pending'
      AND automation_run_id IS NOT NULL
      AND date(submitted_at, 'localtime') = date('now', 'localtime')
      ${excludeClause}
  `).get(...(excludeRunId ? [excludeRunId] : [])) as any;
  return Number(row?.count || 0);
}
