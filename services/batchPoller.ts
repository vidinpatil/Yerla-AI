import { db } from "./db.ts";
import { emitDataUpdate } from "./dataEvents.ts";
import { DesignService } from "./designService.ts";
import { EventService } from "./eventService.ts";
import { pollBatchJob } from "./gemini.ts";
import { log } from "./logger.ts";

const POLL_INTERVAL_MS = 2 * 60 * 1000;
const MAX_JOB_AGE_HOURS = 48;

let pollerTimer: NodeJS.Timeout | null = null;
let isPolling = false;
const automationCallbacks = new Map<number, () => void>();

export function registerAutomationBatchCallback(runId: number, callback: () => void) {
  automationCallbacks.set(runId, callback);
}

export function unregisterAutomationBatchCallback(runId: number) {
  automationCallbacks.delete(runId);
}

export function getPendingBatchCount() {
  return Number((db.prepare(`
    SELECT COUNT(*) as count
    FROM batch_image_jobs
    WHERE status = 'pending'
      AND submitted_at > datetime('now', '-${MAX_JOB_AGE_HOURS} hours')
  `).get() as any)?.count || 0);
}

export function getPendingBatchCountForRun(runId: number | null) {
  if (!runId) return 0;
  return Number((db.prepare(`
    SELECT COUNT(*) as count
    FROM batch_image_jobs
    WHERE automation_run_id = ?
      AND status = 'pending'
      AND submitted_at > datetime('now', '-${MAX_JOB_AGE_HOURS} hours')
  `).get(runId) as any)?.count || 0);
}

async function processPendingJobs() {
  if (isPolling) return;
  isPolling = true;

  try {
    const pendingJobs = db.prepare(`
      SELECT bj.*,
             COALESCE(k.phrase, d.idea, 'design') as design_niche,
             COALESCE(d.aspect_ratio, '1:1') as design_aspect_ratio,
             COALESCE(d.niche_branch, k.niche_branch, k.phrase, 'design') as design_niche_branch
      FROM batch_image_jobs bj
      LEFT JOIN designs d ON d.id = bj.design_id
      LEFT JOIN keywords k ON k.id = d.keyword_id
      WHERE bj.status = 'pending'
        AND bj.submitted_at > datetime('now', '-${MAX_JOB_AGE_HOURS} hours')
      ORDER BY bj.submitted_at ASC
    `).all() as any[];

    if (pendingJobs.length === 0) return;

    log("info", "BATCH_POLLER", `Polling ${pendingJobs.length} pending batch job(s).`);

    for (const job of pendingJobs) {
      try {
        const result = await pollBatchJob(job.batch_job_id);
        if (!result.done) continue;

        if (result.error) {
          db.prepare(`
            UPDATE batch_image_jobs
            SET status = 'failed',
                error_message = ?,
                completed_at = CURRENT_TIMESTAMP
            WHERE id = ?
          `).run(String(result.error).substring(0, 500), job.id);

          db.prepare(`
            UPDATE designs
            SET status = 'pending'
            WHERE id = ?
              AND status = 'batch_queued'
          `).run(job.design_id);

          emitDataUpdate({ designs: true, stats: true, reason: "batch_image_failed" });
          const callback = job.automation_run_id ? automationCallbacks.get(job.automation_run_id) : null;
          callback?.();
          continue;
        }

        if (result.imageBase64 && job.design_id) {
          const finalizeResult = await DesignService.finalizeBatchImage(
            job.id,
            job.design_id,
            result.imageBase64,
            job.design_aspect_ratio || "1:1",
            job.design_niche_branch || job.design_niche || "design"
          );

          if (typeof finalizeResult !== "string" && finalizeResult?.state === "broken") {
            emitDataUpdate({ designs: true, stats: true, reason: "batch_image_failed" });
          } else {
            emitDataUpdate({ designs: true, stats: true, reason: "batch_image_ready" });
            EventService.emit("batch_image_ready", {
              designId: job.design_id,
              automationRunId: job.automation_run_id || null,
            });
          }

          const callback = job.automation_run_id ? automationCallbacks.get(job.automation_run_id) : null;
          callback?.();
        }
      } catch (error: any) {
        log("warn", "BATCH_POLLER", `Error polling job ${job.batch_job_id}: ${error.message}`);
      }
    }

    db.prepare(`
      UPDATE batch_image_jobs
      SET status = 'timed_out',
          error_message = 'Job exceeded maximum wait time. Google Batch jobs can expire after 48 hours.',
          completed_at = CURRENT_TIMESTAMP
      WHERE status = 'pending'
        AND submitted_at <= datetime('now', '-${MAX_JOB_AGE_HOURS} hours')
    `).run();

    const timedOutRunIds = db.prepare(`
      SELECT DISTINCT automation_run_id
      FROM batch_image_jobs
      WHERE status = 'timed_out'
        AND completed_at > datetime('now', '-1 minute')
        AND automation_run_id IS NOT NULL
    `).all() as Array<{ automation_run_id: number }>;

    db.prepare(`
      UPDATE designs
      SET status = 'pending'
      WHERE id IN (
        SELECT design_id
        FROM batch_image_jobs
        WHERE status = 'timed_out'
          AND completed_at > datetime('now', '-1 minute')
      )
        AND status = 'batch_queued'
    `).run();

    if (timedOutRunIds.length > 0) {
      emitDataUpdate({ designs: true, stats: true, reason: "batch_jobs_timed_out" });
      for (const row of timedOutRunIds) {
        automationCallbacks.get(row.automation_run_id)?.();
      }
    }
  } finally {
    isPolling = false;
  }
}

export function triggerBatchPoll() {
  void processPendingJobs();
}

export function startBatchPoller() {
  if (pollerTimer) return;
  log("info", "BATCH_POLLER", `Starting batch poller with ${getPendingBatchCount()} pending job(s).`);
  void processPendingJobs();
  pollerTimer = setInterval(() => {
    void processPendingJobs();
  }, POLL_INTERVAL_MS);
}

export function stopBatchPoller() {
  if (!pollerTimer) return;
  clearInterval(pollerTimer);
  pollerTimer = null;
}
