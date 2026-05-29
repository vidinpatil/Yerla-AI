import { db } from "./db.ts";
import { log } from "./logger.ts";
import { EventService } from "./eventService.ts";

export enum JobStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  VALIDATING = 'validating',
  GENERATING_SEO = 'generating_seo',
  UPLOADING_IMAGE = 'uploading_image',
  CREATING_PRODUCTS = 'creating_products',
  COMPLETE = 'complete',
  ERROR = 'error'
}

export interface Job {
  id: number;
  design_id: number;
  template_filter_ids?: string | null;
  store_filter_ids?: string | null;
  seo_overrides_json?: string | null;
  status: JobStatus;
  error_message?: string;
}

const FINAL_STATUSES = [JobStatus.COMPLETE, JobStatus.ERROR] as const;

export class JobQueue {
  private static isProcessing = false;
  private static worker: ((job: Job) => Promise<void>) | null = null;
  private static currentJobId: number | null = null;

  static registerWorker(worker: (job: Job) => Promise<void>) {
    this.worker = worker;
    this.processNext();
  }

  static async addJob(designId: number, templateFilterIds?: number[], storeFilterIds?: number[], seoOverrides?: unknown) {
    const result = db.prepare(`
      INSERT INTO printify_jobs (design_id, template_filter_ids, store_filter_ids, seo_overrides_json, status, updated_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `).run(
      designId,
      Array.isArray(templateFilterIds) && templateFilterIds.length > 0 ? JSON.stringify(templateFilterIds) : null,
      Array.isArray(storeFilterIds) && storeFilterIds.length > 0 ? JSON.stringify(storeFilterIds) : null,
      seoOverrides && typeof seoOverrides === "object" ? JSON.stringify(seoOverrides) : null,
      JobStatus.PENDING
    );
    this.processNext();
    return result.lastInsertRowid;
  }

  static async updateJobStatus(jobId: number, status: JobStatus, errorMessage?: string) {
    const isFinal = FINAL_STATUSES.includes(status as (typeof FINAL_STATUSES)[number]);
    if (errorMessage) {
      db.prepare(`
        UPDATE printify_jobs
        SET status = ?, error_message = ?, updated_at = CURRENT_TIMESTAMP,
            started_at = COALESCE(started_at, CURRENT_TIMESTAMP),
            completed_at = CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE completed_at END
        WHERE id = ?
      `).run(status, errorMessage, isFinal ? 1 : 0, jobId);
    } else {
      db.prepare(`
        UPDATE printify_jobs
        SET status = ?, error_message = CASE WHEN ? THEN error_message ELSE NULL END,
            updated_at = CURRENT_TIMESTAMP,
            started_at = COALESCE(started_at, CURRENT_TIMESTAMP),
            completed_at = CASE WHEN ? THEN CURRENT_TIMESTAMP ELSE completed_at END
        WHERE id = ?
      `).run(status, isFinal ? 1 : 0, isFinal ? 1 : 0, jobId);
    }
    log('info', 'JOB_QUEUE', `Job ${jobId} status updated to ${status}`);
    
    // Emit event for real-time tracking
    EventService.emit('job_update', { id: jobId, status, error: errorMessage });
  }

  static async processNext() {
    if (this.isProcessing || !this.worker) return;
    this.isProcessing = true;

    try {
      const nextJob = db.prepare(`
        SELECT * FROM printify_jobs
        WHERE status = ?
        ORDER BY created_at ASC, id ASC
        LIMIT 1
      `).get(JobStatus.PENDING) as Job | undefined;
      
      if (nextJob) {
        this.currentJobId = nextJob.id;
        await this.updateJobStatus(nextJob.id, JobStatus.PROCESSING);
        await this.worker(nextJob);
        this.currentJobId = null;
        this.isProcessing = false;
        this.processNext();
      } else {
        this.currentJobId = null;
        this.isProcessing = false;
      }
    } catch (e: any) {
      console.error('[JOB_QUEUE] Error processing next job:', e);
      const message = e instanceof Error ? e.message : String(e);
      if (this.currentJobId !== null) {
        try {
          await this.updateJobStatus(this.currentJobId, JobStatus.ERROR, message || "Unexpected queue failure");
        } catch (statusErr) {
          // Don't let a status-update failure prevent the queue from continuing —
          // critical for the "50 jobs queued, one fails, others must keep going" path.
          console.error('[JOB_QUEUE] Failed to mark errored job; continuing anyway:', statusErr);
        }
      }
      this.currentJobId = null;
      this.isProcessing = false;
      // CRITICAL: after an unexpected error, still try the next PENDING job. Without
      // this, a single rogue throw inside the worker would stall the entire queue and
      // jobs 4-50 would never run. The worker's own try/catch in processPublishJob
      // should handle most failures gracefully, but this is the safety net.
      this.processNext();
    }
  }

  static async resumeJobs() {
    const interrupted = db.prepare(`
      SELECT id FROM printify_jobs
      WHERE status NOT IN (?, ?, ?, ?)
    `).all(JobStatus.PENDING, JobStatus.COMPLETE, JobStatus.ERROR, 'retried') as Array<{ id: number }>;

    if (interrupted.length > 0) {
      db.prepare(`
        UPDATE printify_jobs
        SET status = ?, error_message = ?, completed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE status NOT IN (?, ?, ?, ?)
      `).run(
        JobStatus.ERROR,
        "Interrupted by restart. Safe to retry.",
        JobStatus.PENDING,
        JobStatus.COMPLETE,
        JobStatus.ERROR,
        'retried'
      );
      log('warn', 'JOB_QUEUE', `Marked ${interrupted.length} interrupted publish job(s) as error after restart.`);
    }

    log('info', 'JOB_QUEUE', 'Resuming pending publish jobs...');
    this.processNext();
  }
}
