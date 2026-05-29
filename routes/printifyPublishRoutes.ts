import type { Router } from "express";
import { db } from "../services/db.ts";
import { PrintifyService } from "../services/printifyService.ts";
import { JobQueue } from "../services/jobQueue.ts";
import { safeJsonParse } from "../services/utils.ts";
import { log } from "../services/logger.ts";
import { emitDataUpdate } from "../services/dataEvents.ts";
import {
  findDuplicateTemplate,
  loadTemplates,
  serializeJsonField,
} from "./printifySupport.ts";
import {
  filterPublishableTemplates,
  loadPublishedTemplateTargetsForDesign,
} from "../services/printify/publishTargets.ts";
import { normalizeSeoOverridesForTemplates } from "../services/printify/seoOverrides.ts";

function classifySeoPreviewFailure(message: string) {
  const lower = String(message || "").toLowerCase();
  // 429: quota or rate-limit. These come back from gemini.ts when all keys are out of budget.
  // Distinguished from 503 (model overloaded) because the user's action is different:
  // 429 means "wait until midnight / add more keys", 503 means "retry in a few minutes".
  if (
    /daily quota|reached daily quota|quota exhausted|all .* api keys are rate limited|no verified active|no active api key|resource_exhausted|exhausted/.test(lower)
  ) {
    return { status: 429, code: "seo_quota_exhausted", retryAfterSeconds: 3600 };
  }
  if (/rate limited|rate limit/.test(lower)) {
    return { status: 429, code: "seo_rate_limited", retryAfterSeconds: 60 };
  }
  if (/overloaded|503|service unavailable|high demand|currently unavailable/.test(lower)) {
    return { status: 503, code: "seo_model_unavailable", retryAfterSeconds: 30 };
  }
  // Add "operation was aborted" + "deadline exceeded" (Google's slow-response signals)
  // to the timeout class. Without this, slow-but-not-rejected attempts fall through to
  // generic 500, which the UI shows as "SEO generation failed" instead of the more
  // accurate "SEO preview timed out — try again".
  if (/timed out|timeout|operation was aborted|deadline exceeded|deadline_exceeded/.test(lower)) {
    return { status: 504, code: "seo_timeout", retryAfterSeconds: 30 };
  }
  if (/high-quality seo draft unavailable|image seo analysis unavailable/.test(lower)) {
    return { status: 422, code: "seo_quality_rejected" };
  }
  return { status: 500, code: "seo_preview_failed" };
}

function parseIdList(input: unknown) {
  if (Array.isArray(input)) {
    return Array.from(new Set(input.map((value) => Number(value)).filter((value) => Number.isFinite(value) && value > 0)));
  }
  const raw = String(input || "").trim();
  if (!raw) return [];
  return Array.from(new Set(
    raw.split(",").map((value) => Number(value.trim())).filter((value) => Number.isFinite(value) && value > 0),
  ));
}

function parseJobJsonFields(job: any) {
  return {
    ...job,
    seo_bullet_points: safeJsonParse(job.seo_bullet_points || "[]", []),
    seo_tags: safeJsonParse(job.seo_tags || "[]", []),
    seo_overrides_json: safeJsonParse(job.seo_overrides_json || "{}", {}),
    template_results: safeJsonParse(job.template_results || "[]", []),
    template_filter_ids: safeJsonParse(job.template_filter_ids || "[]", []),
    store_filter_ids: safeJsonParse(job.store_filter_ids || "[]", []),
  };
}

export function registerPrintifyPublishRoutes(router: Router) {
  router.get("/printify/templates", (_req, res) => {
    res.json(loadTemplates());
  });

  router.get("/printify/preflight/:designId", async (req, res) => {
    try {
      const designId = Number(req.params.designId);
      if (!Number.isFinite(designId)) {
        return res.status(400).json({ error: "Invalid design ID" });
      }

      const preflight = await PrintifyService.buildPublishPreflight(designId, {
        storeIds: parseIdList(req.query.storeIds),
        templateIds: parseIdList(req.query.templateIds),
      });
      log(
        preflight.ready ? "info" : "warn",
        "PRINTIFY",
        `Preflight ${preflight.ready ? "ready" : "blocked"} for design ${designId}`,
        { templateCount: preflight.summary.activeTemplates, safeMode: preflight.safeMode },
      );
      res.json(preflight);
    } catch (err: any) {
      log("error", "PRINTIFY", `Preflight failed for design ${req.params.designId}`, err.message);
      res.status(500).json({ error: err.message });
    }
  });

  router.get("/printify/seo-preview/:designId", async (req, res) => {
    try {
      const designId = Number(req.params.designId);
      if (!Number.isFinite(designId)) {
        return res.status(400).json({ error: "Invalid design ID" });
      }

      const rawTemplateId = String(req.query.templateId || "").trim();
      if (rawTemplateId && (!Number.isFinite(Number(rawTemplateId)) || Number(rawTemplateId) <= 0)) {
        return res.status(400).json({ error: "Invalid template ID" });
      }

      const templateId = Number(rawTemplateId || 0);
      const storeId = Number(req.query.storeId || 0) || null;
      const preview = await PrintifyService.buildSeoPreview(
        designId,
        Number.isFinite(templateId) && templateId > 0 ? templateId : null,
        storeId,
      );
      res.json(preview);
    } catch (err: any) {
      const message = err.message || "Failed to build SEO preview";
      log("error", "PRINTIFY", `SEO preview failed for design ${req.params.designId}`, message);
      if (/not found/i.test(message)) {
        return res.status(404).json({ error: message });
      }
      const failure = classifySeoPreviewFailure(message);
      if (failure.retryAfterSeconds) {
        res.set("Retry-After", String(failure.retryAfterSeconds));
      }
      res.status(failure.status).json({ error: message, code: failure.code });
    }
  });

  router.post("/printify/templates", (req, res) => {
    const template = req.body;
    try {
      const storeId = Number(template.store_id || 0);
      if (!storeId) {
        return res.status(400).json({ error: "A store must be selected for this template." });
      }
      const duplicate = findDuplicateTemplate(storeId, template.blueprint_id, template.print_provider_id);
      if (duplicate) {
        return res.status(409).json({
          error: `A template already exists for blueprint ${duplicate.blueprint_id} and provider ${duplicate.print_provider_id} (${duplicate.name}).`,
        });
      }

      db.prepare(`
        INSERT INTO printify_templates (
          store_id, name, blueprint_id, print_provider_id, variant_ids, mockup_ids, price_markup,
          design_settings, placement, placement_preset, manual_costs, base_cost, is_active, aspect_ratio
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        storeId,
        template.name,
        template.blueprint_id,
        template.print_provider_id,
        serializeJsonField(template.variant_ids, "[]"),
        serializeJsonField(template.mockup_ids, "[]"),
        serializeJsonField(template.price_markup, '{"type":"margin","value":40}'),
        serializeJsonField(template.design_settings, "{}"),
        template.placement || "front",
        template.placement_preset || "large_front",
        serializeJsonField(template.manual_costs, "{}"),
        Number(template.base_cost ?? 1500),
        template.is_active ? 1 : 0,
        template.aspect_ratio || "1:1",
      );
      log("info", "PRINTIFY", `Template created: ${template.name || "Unnamed template"}`);
      emitDataUpdate({ printify: true, reason: "printify_template_created" });
      res.json({ success: true });
    } catch (err: any) {
      log("error", "PRINTIFY", `Template create failed: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  });

  router.put("/printify/templates/:id", (req, res) => {
    const templateId = Number(req.params.id);
    const template = req.body;
    try {
      const storeId = Number(template.store_id || 0);
      if (!storeId) {
        return res.status(400).json({ error: "A store must be selected for this template." });
      }
      const duplicate = findDuplicateTemplate(storeId, template.blueprint_id, template.print_provider_id, templateId);
      if (duplicate) {
        return res.status(409).json({
          error: `A template already exists for blueprint ${duplicate.blueprint_id} and provider ${duplicate.print_provider_id} (${duplicate.name}).`,
        });
      }

      db.prepare(`
        UPDATE printify_templates
        SET store_id=?, name=?, blueprint_id=?, print_provider_id=?, variant_ids=?, mockup_ids=?, price_markup=?,
            design_settings=?, placement=?, placement_preset=?, manual_costs=?, base_cost=?, is_active=?,
            aspect_ratio=?, updated_at=CURRENT_TIMESTAMP
        WHERE id=?
      `).run(
        storeId,
        template.name,
        template.blueprint_id,
        template.print_provider_id,
        serializeJsonField(template.variant_ids, "[]"),
        serializeJsonField(template.mockup_ids, "[]"),
        serializeJsonField(template.price_markup, '{"type":"margin","value":40}'),
        serializeJsonField(template.design_settings, "{}"),
        template.placement || "front",
        template.placement_preset || "large_front",
        serializeJsonField(template.manual_costs, "{}"),
        Number(template.base_cost ?? 1500),
        template.is_active ? 1 : 0,
        template.aspect_ratio || "1:1",
        templateId,
      );
      log("info", "PRINTIFY", `Template updated: ${template.name || `Template ${templateId}`}`);
      emitDataUpdate({ printify: true, reason: "printify_template_updated" });
      res.json({ success: true });
    } catch (err: any) {
      log("error", "PRINTIFY", `Template update failed: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  });

  router.post("/printify/templates/:id/toggle", (req, res) => {
    try {
      db.prepare(`
        UPDATE printify_templates
        SET is_active = CASE WHEN is_active = 1 THEN 0 ELSE 1 END,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(req.params.id);
      log("info", "PRINTIFY", `Template toggled: ${req.params.id}`);
      emitDataUpdate({ printify: true, reason: "printify_template_toggled" });
      res.json({ success: true });
    } catch (err: any) {
      log("error", "PRINTIFY", `Template toggle failed: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  });

  router.delete("/printify/templates/:id", (req, res) => {
    try {
      db.prepare("DELETE FROM printify_templates WHERE id = ?").run(req.params.id);
      log("warn", "PRINTIFY", `Template deleted: ${req.params.id}`);
      emitDataUpdate({ printify: true, reason: "printify_template_deleted" });
      res.json({ success: true });
    } catch (err: any) {
      log("error", "PRINTIFY", `Template delete failed: ${err.message}`);
      res.status(500).json({ error: err.message });
    }
  });

  router.post("/printify/publish/:designId", async (req, res) => {
    const designId = parseInt(req.params.designId, 10);
    const templateIds = parseIdList(req.body?.templateIds);
    const storeIds = parseIdList(req.body?.storeIds);
    const safeMode = PrintifyService.isSafeModeEnabled();
    const existingJob = db
      .prepare("SELECT id, status FROM printify_jobs WHERE design_id = ? AND status NOT IN ('complete', 'error', 'retried') ORDER BY id DESC LIMIT 1")
      .get(designId) as any;

    if (existingJob) {
      return res.status(400).json({ error: "This design is already in the publish queue." });
    }

    const activeTemplates = PrintifyService.getTemplates(true, storeIds).filter((template: any) => (
      templateIds.length === 0 || templateIds.includes(Number(template.id))
    ));
    if (!activeTemplates.length) {
      return res.status(400).json({ error: "No active Printify templates are configured for the selected publish scope." });
    }

    const publishedTargets = loadPublishedTemplateTargetsForDesign(designId);
    const publishableTemplates = filterPublishableTemplates(activeTemplates, publishedTargets);
    if (!publishableTemplates.length) {
      return res.status(400).json({
        error: "Nothing new to publish. Every selected template target already has a successful Printify draft for this design.",
      });
    }

    const queuedTemplateIds = publishableTemplates.map((template: any) => Number(template.id)).filter((id: number) => id > 0);
    const queuedStoreIds = Array.from(new Set(
      publishableTemplates.map((template: any) => Number(template.store_id || 0)).filter((id: number) => id > 0),
    ));
    const seoOverridesResult = normalizeSeoOverridesForTemplates(req.body?.seoOverrides, publishableTemplates);
    if (seoOverridesResult.errors.length > 0) {
      return res.status(400).json({
        error: `Fix SEO before queueing: ${seoOverridesResult.errors.join(" ")}`,
        errors: seoOverridesResult.errors,
      });
    }

    const activeJobCount = (db
      .prepare("SELECT COUNT(*) as c FROM printify_jobs WHERE status NOT IN ('complete', 'error', 'retried')")
      .get() as any)?.c || 0;
    const jobId = await JobQueue.addJob(designId, queuedTemplateIds, queuedStoreIds, seoOverridesResult.overrides);
    const queuePosition = activeJobCount + 1;
    log("info", "PRINTIFY", `Queued publish job ${jobId} for design ${designId}`, {
      safeMode,
      queuePosition,
      requestedTemplateCount: activeTemplates.length,
      queuedTemplateCount: queuedTemplateIds.length,
      seoOverrideCount: Object.keys(seoOverridesResult.overrides).length,
    });
    emitDataUpdate({ printify: true, reason: "printify_job_queued" });
    res.json({
      jobId,
      queuePosition,
      templateIds: queuedTemplateIds,
      storeIds: queuedStoreIds,
      skippedAlreadyPublished: activeTemplates.length - publishableTemplates.length,
      message: queuePosition > 1
        ? `Queued ${queuedTemplateIds.length} new draft target${queuedTemplateIds.length === 1 ? "" : "s"}. ${queuePosition - 1} job${queuePosition - 1 === 1 ? "" : "s"} ahead, then this design will run automatically.`
        : `Queued ${queuedTemplateIds.length} new draft target${queuedTemplateIds.length === 1 ? "" : "s"}. This design will start automatically now.`,
    });
  });

  router.post("/printify/jobs/:jobId/retry", async (req, res) => {
    try {
      const jobId = Number(req.params.jobId);
      const job = db.prepare("SELECT * FROM printify_jobs WHERE id = ?").get(jobId) as any;
      if (!job) return res.status(404).json({ error: "Job not found" });
      if (job.status !== "error") return res.status(400).json({ error: "Only failed jobs can be retried." });

      const existingJob = db
        .prepare("SELECT * FROM printify_jobs WHERE design_id = ? AND status NOT IN ('complete', 'error', 'retried') ORDER BY id DESC LIMIT 1")
        .get(job.design_id) as any;
      if (existingJob) {
        return res.status(400).json({ error: "Another publish job is already active for this design." });
      }

      const retryJobId = await JobQueue.addJob(
        job.design_id,
        safeJsonParse(job.template_filter_ids || "[]", []),
        safeJsonParse(job.store_filter_ids || "[]", []),
        safeJsonParse(job.seo_overrides_json || "{}", {}),
      );
      db.prepare("UPDATE printify_jobs SET status = 'retried' WHERE id = ?").run(jobId);
      log("warn", "PRINTIFY", `Retry queued for failed job ${jobId} as new job ${retryJobId}`);
      emitDataUpdate({ printify: true, reason: "printify_job_retried" });
      res.json({ success: true, retryJobId });
    } catch (err: any) {
      log("error", "PRINTIFY", `Retry failed for job ${req.params.jobId}`, err.message);
      res.status(500).json({ error: err.message });
    }
  });

  router.get("/printify/jobs", (_req, res) => {
    const jobs = db.prepare(`
      SELECT
        j.*,
        d.idea,
        d.style,
        d.image_url,
        COALESCE(k.phrase, '') AS niche
      FROM printify_jobs j
      LEFT JOIN designs d ON d.id = j.design_id
      LEFT JOIN keywords k ON k.id = d.keyword_id
      ORDER BY j.created_at DESC, j.id DESC
    `).all() as any[];

    res.json(
      jobs.map((job) => ({
        ...parseJobJsonFields(job),
        idea: job.idea || `Design #${job.design_id}`,
        style: job.style || "",
        niche: job.niche || "",
        image_url: job.image_url || "",
      })),
    );
  });

  router.get("/printify/jobs/:jobId", (req, res) => {
    const job = db.prepare("SELECT * FROM printify_jobs WHERE id = ?").get(req.params.jobId) as any;
    if (!job) return res.status(404).json({ error: "Job not found" });
    res.json(parseJobJsonFields(job));
  });
}
