import { Router } from "express";
import { db } from "../services/db.ts";
import { buildAiAccessOverview, buildAiAccessPacksForKey, setStoredPublicBaseUrl } from "../services/aiAccess.ts";
import { createApiKey, deleteApiKey, revokeApiKey } from "../services/apiKeyAuth.ts";
import { log, logBuffer } from "../services/logger.ts";
import { getSpeedMode } from "../services/gemini.ts";
import { getStoredPromptMode, setStoredPromptMode } from "../services/design/promptMode.ts";
import { PROMPT_MODES } from "../src/constants/promptModes.ts";
import { getStoredImageModel, setStoredImageModel } from "../services/imageModel.ts";
import { GEMINI_IMAGE_MODEL_OPTIONS } from "../src/constants/geminiModels.ts";
import {
  DEFAULT_SEO_TEXT_MODELS,
  DEFAULT_SEO_VISION_MODELS,
  getStoredSeoTextModels,
  getStoredSeoVisionModels,
  normalizeSeoModelList,
  setStoredSeoTextModels,
  setStoredSeoVisionModels,
} from "../services/seoModels.ts";
import { invalidateSeoPreviewCache } from "../services/printify/seoPreviewCache.ts";
import { getPipelineTelemetrySummary } from "../services/pipelineTelemetry.ts";
import { appRootDir, dataRootDir, distDir, uploadsDir, approvedDesignsDir } from "../services/paths.ts";
import fs from "fs";
import path from "path";
import { emitDataUpdate } from "../services/dataEvents.ts";
import {
  FULL_RESET_CONFIRMATION,
  buildBackupPayload,
  buildFullResetPreview,
  clearMediaCache,
  isAcceptedBackupApp,
  performFullSystemReset,
  performPartialSystemReset,
  restoreBackupPayload,
} from "./systemSupport.ts";

const router = Router();
const MAX_AI_ACCESS_RATE_LIMIT_PER_MIN = 10000;
const exportsDir = approvedDesignsDir;
const LOCAL_BACKGROUND_REMOVAL_URL = "http://127.0.0.1:8787/remove-background";
const LOCAL_BACKGROUND_REMOVAL_TIMEOUT_MS = 120_000;

export {
  BACKUP_APP_NAME,
  LEGACY_BACKUP_APPS,
  FULL_RESET_CONFIRMATION,
  FULL_RESET_TABLES,
  buildFullResetPreview,
  countDirectoryEntries,
  isAcceptedBackupApp,
  isPathWithinDataRoot,
  serializeJsonField,
} from "./systemSupport.ts";

router.get("/settings/mode", (_req, res) => {
  res.json({ mode: getSpeedMode() });
});

router.post("/settings/mode", (req, res) => {
  const { mode } = req.body;
  if (!["free", "batch", "paid"].includes(mode)) {
    return res.status(400).json({ error: "mode must be free, batch, or paid" });
  }
  db.prepare("INSERT INTO settings (key, value) VALUES ('speed_mode', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(mode);
  log("info", "SETTINGS", `Speed mode set to: ${mode}`);
  res.json({ success: true, mode });
});

router.get("/settings/prompt-mode", (_req, res) => {
  res.json({ mode: getStoredPromptMode() });
});

router.post("/settings/prompt-mode", (req, res) => {
  const { mode } = req.body;
  if (!PROMPT_MODES.includes(mode)) {
    return res.status(400).json({ error: "mode must be full or compact" });
  }
  const savedMode = setStoredPromptMode(mode);
  log("info", "SETTINGS", `Image prompt mode set to: ${savedMode}`);
  res.json({ success: true, mode: savedMode });
});

router.get("/settings/image-model", (_req, res) => {
  res.json({ model: getStoredImageModel(), options: GEMINI_IMAGE_MODEL_OPTIONS });
});

router.post("/settings/image-model", (req, res) => {
  const { model } = req.body;
  if (!GEMINI_IMAGE_MODEL_OPTIONS.some((option) => option.id === model)) {
    return res.status(400).json({ error: "model must be gemini-3.1-flash-image-preview or gemini-2.5-flash-image" });
  }
  const savedModel = setStoredImageModel(model);
  log("info", "SETTINGS", `Image generation model set to: ${savedModel}`);
  res.json({ success: true, model: savedModel, options: GEMINI_IMAGE_MODEL_OPTIONS });
});

// ── SEO model lists ──────────────────────────────────────────────────────────
// Position 0 of each list = the "default" the user picked (runs first). The rest
// are fallbacks tried in order on actual failure. The quality gate is identical
// across attempts, so reorder/add/remove never compromises output quality.
router.get("/settings/seo-models", (_req, res) => {
  res.json({
    text: getStoredSeoTextModels(),
    vision: getStoredSeoVisionModels(),
    defaults: {
      text: [...DEFAULT_SEO_TEXT_MODELS],
      vision: [...DEFAULT_SEO_VISION_MODELS],
    },
  });
});

router.post("/settings/seo-models", (req, res) => {
  const textInput = req.body?.text;
  const visionInput = req.body?.vision;
  if (textInput === undefined && visionInput === undefined) {
    return res.status(400).json({ error: "Provide at least one of `text` or `vision` arrays." });
  }

  let savedText = getStoredSeoTextModels();
  let savedVision = getStoredSeoVisionModels();
  let changedAny = false;

  if (textInput !== undefined) {
    const normalized = normalizeSeoModelList(textInput);
    if (normalized.length === 0) {
      return res.status(400).json({ error: "`text` must contain at least one valid model id." });
    }
    savedText = setStoredSeoTextModels(normalized);
    log("info", "SETTINGS", `SEO text model list set to: ${savedText.join(", ")}`);
    changedAny = true;
  }

  if (visionInput !== undefined) {
    const normalized = normalizeSeoModelList(visionInput);
    if (normalized.length === 0) {
      return res.status(400).json({ error: "`vision` must contain at least one valid model id." });
    }
    savedVision = setStoredSeoVisionModels(normalized);
    log("info", "SETTINGS", `SEO vision model list set to: ${savedVision.join(", ")}`);
    changedAny = true;
  }

  // Wipe the in-memory SEO preview cache so the next preview re-runs against the
  // freshly-saved model order. Without this, the user could reorder models and
  // still get the old draft from a previous model run for up to 5 minutes
  // (cache TTL). The cache key is (designId, templateId, storeId, marketplace)
  // and intentionally does NOT include the model list — clearing on settings
  // change is the cheaper, more reliable correctness path than versioning every
  // key with a model-list hash.
  if (changedAny) {
    invalidateSeoPreviewCache();
    log("info", "SETTINGS", "Cleared SEO preview cache after model list update.");
  }

  res.json({
    text: savedText,
    vision: savedVision,
    defaults: {
      text: [...DEFAULT_SEO_TEXT_MODELS],
      vision: [...DEFAULT_SEO_VISION_MODELS],
    },
  });
});

function normalizeAiScopes(value: any) {
  const raw = String(value || "*")
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  if (raw.length === 0) return "*";
  if (raw.includes("*")) {
    return raw.length === 1 ? "*" : null;
  }

  const allowed = new Set(["read", "write", "admin"]);
  const unique = Array.from(new Set(raw));
  if (unique.some((scope) => !allowed.has(scope))) return null;
  return unique.join(",");
}

router.get("/settings/ai-access", (_req, res) => {
  res.json(buildAiAccessOverview());
});

router.post("/settings/ai-access", (req, res) => {
  const publicBaseUrl = req.body?.publicBaseUrl;
  const normalized = publicBaseUrl ? setStoredPublicBaseUrl(publicBaseUrl) : setStoredPublicBaseUrl("");
  if (publicBaseUrl && !normalized) {
    return res.status(400).json({ error: "publicBaseUrl must be a valid http or https URL." });
  }
  res.json(buildAiAccessOverview());
});

router.post("/settings/ai-access/keys", (req, res) => {
  const label = String(req.body?.label || "").trim() || `AI Client ${new Date().toISOString().replace("T", " ").slice(0, 16)}`;
  const scopes = normalizeAiScopes(req.body?.scopes);
  const rateLimit = Number(req.body?.rate_limit_per_min ?? 300);

  if (!scopes) {
    return res.status(400).json({ error: "scopes must be *, read, write, admin, or a comma-separated combination of read/write/admin." });
  }
  if (!Number.isFinite(rateLimit) || rateLimit < 1 || rateLimit > MAX_AI_ACCESS_RATE_LIMIT_PER_MIN) {
    return res.status(400).json({ error: `rate_limit_per_min must be between 1 and ${MAX_AI_ACCESS_RATE_LIMIT_PER_MIN}.` });
  }

  const created = createApiKey({
    label,
    scopes,
    rate_limit_per_min: Math.round(rateLimit),
  });

  res.status(201).json({
    key: created,
    packs: buildAiAccessPacksForKey(created),
    overview: buildAiAccessOverview(),
  });
});

router.post("/settings/ai-access/keys/:id/revoke", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(400).json({ error: "Invalid id." });
  }
  if (!revokeApiKey(id)) {
    return res.status(404).json({ error: "AI access key not found." });
  }
  res.json({ success: true, overview: buildAiAccessOverview() });
});

router.delete("/settings/ai-access/keys/:id", (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    return res.status(400).json({ error: "Invalid id." });
  }
  if (!deleteApiKey(id)) {
    return res.status(404).json({ error: "AI access key not found." });
  }
  res.json({ success: true, overview: buildAiAccessOverview() });
});

router.get("/logs", (req, res) => {
  const limit = Math.min(parseInt(String(req.query.limit || "100")), 200);
  const level = req.query.level as string;
  let entries = [...logBuffer].reverse();
  if (level && level !== "all") entries = entries.filter((entry) => entry.level === level);
  res.json(entries.slice(0, limit));
});

router.delete("/logs", (_req, res) => {
  logBuffer.length = 0;
  res.json({ success: true });
});

async function readRawRequestBody(req: any, limitBytes = 60 * 1024 * 1024) {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > limitBytes) {
      throw new Error("Image payload is too large for local background removal.");
    }
    chunks.push(buffer);
  }

  return Buffer.concat(chunks);
}

router.post("/background/remove-local", async (req, res) => {
  const contentType = String(req.headers["content-type"] || "");
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    return res.status(400).json({ error: "Expected multipart/form-data image upload." });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LOCAL_BACKGROUND_REMOVAL_TIMEOUT_MS);

  try {
    const body = await readRawRequestBody(req);
    const response = await fetch(LOCAL_BACKGROUND_REMOVAL_URL, {
      method: "POST",
      headers: {
        "content-type": contentType,
      },
      body,
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return res.status(502).json({
        error: "Local background removal server failed to process the image.",
        status: response.status,
        detail: detail.slice(0, 500),
      });
    }

    const result = Buffer.from(await response.arrayBuffer());
    res.type(response.headers.get("content-type") || "image/png");
    return res.send(result);
  } catch (error: any) {
    const timedOut = error?.name === "AbortError";
    return res.status(timedOut ? 504 : 502).json({
      error: timedOut
        ? "Local background removal server timed out."
        : "Local background removal server is not available.",
      detail: error?.message || String(error),
    });
  } finally {
    clearTimeout(timeout);
  }
});

router.get("/health", (_req, res) => {
  try {
    const usableKeys = (db.prepare(`
      SELECT COUNT(*) as c
      FROM api_keys
      WHERE status = 'active'
        AND is_verified = 1
        AND (rate_limited_until IS NULL OR rate_limited_until < CURRENT_TIMESTAMP)
    `).get() as any)?.c || 0;
    const dbOk = !!db.prepare("SELECT 1").get();
    const today = new Date().toISOString().split("T")[0];
    const quotaUsed = (db.prepare("SELECT used FROM quota WHERE date = ?").get(today) as any)?.used || 0;
    const pendingJobs = (db.prepare("SELECT COUNT(*) as c FROM printify_jobs WHERE status NOT IN ('complete','error','retried')").get() as any)?.c || 0;
    const pendingBatchJobs = (db.prepare("SELECT COUNT(*) as c FROM batch_image_jobs WHERE status = 'pending'").get() as any)?.c || 0;
    const failedJobs = (db.prepare("SELECT COUNT(*) as c FROM printify_jobs WHERE status = 'error'").get() as any)?.c || 0;
    const geminiKey = process.env.GEMINI_API_KEY ? "configured" : "missing";
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      database: dbOk ? "ok" : "error",
      activeApiKeys: usableKeys,
      quotaUsedToday: quotaUsed,
      pendingPrintifyJobs: pendingJobs,
      pendingBatchJobs,
      failedPrintifyJobs: failedJobs,
      envGeminiKey: geminiKey,
      runtime: {
        mode: process.env.YERLA_TAURI === "1" ? "tauri" : process.env.NODE_ENV === "production" ? "production" : "development",
        appRoot: appRootDir,
        dataRoot: dataRootDir,
        distDir,
        backgroundRemoval: {
          browserEngine: "imgly",
          browserAssets: "remote-or-configured-public-path",
          localServerUrl: LOCAL_BACKGROUND_REMOVAL_URL,
          localServerTimeoutMs: LOCAL_BACKGROUND_REMOVAL_TIMEOUT_MS,
        },
      },
    });
  } catch (e: any) {
    res.status(500).json({ status: "error", error: e.message });
  }
});

router.get("/diagnostics/gemini", (_req, res) => {
  try {
    const textReadyCount = (db.prepare(`
      SELECT COUNT(*) as c
      FROM api_keys
      WHERE status = 'active' AND is_verified = 1 AND key_type IN ('text', 'all')
    `).get() as any)?.c || 0;
    const imageReadyCount = (db.prepare(`
      SELECT COUNT(*) as c
      FROM api_keys
      WHERE status = 'active' AND is_verified = 1 AND key_type IN ('image', 'all')
    `).get() as any)?.c || 0;
    const invalidCount = (db.prepare("SELECT COUNT(*) as c FROM api_keys WHERE status = 'invalid'").get() as any)?.c || 0;
    const rateLimitedCount = (db.prepare(`
      SELECT COUNT(*) as c
      FROM api_keys
      WHERE status = 'active' AND is_verified = 1 AND rate_limited_until > CURRENT_TIMESTAMP
    `).get() as any)?.c || 0;
    const pendingBatchJobs = (db.prepare(`
      SELECT COUNT(*) as c
      FROM batch_image_jobs
      WHERE status = 'pending'
    `).get() as any)?.c || 0;
    const envGeminiKey = process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY";
    const pipelineTelemetry = getPipelineTelemetrySummary();

    const diagnostics = {
      timestamp: new Date().toISOString(),
      speedMode: getSpeedMode(),
      textReady: textReadyCount > 0 || Boolean(envGeminiKey),
      imageReady: imageReadyCount > 0 || Boolean(envGeminiKey),
      textReadyCount,
      imageReadyCount,
      invalidCount,
      rateLimitedCount,
      envGeminiKey: Boolean(envGeminiKey),
      pendingBatchJobs,
      pipelineTelemetry,
    };

    log("info", "DIAGNOSTICS", "Gemini diagnostics refreshed", diagnostics);
    res.json(diagnostics);
  } catch (e: any) {
    log("error", "DIAGNOSTICS", `Gemini diagnostics failed: ${e.message}`);
    res.status(500).json({ error: e.message });
  }
});

router.get("/stats", (_req, res) => {
  try {
    const trendsCount = (db.prepare("SELECT COUNT(*) as count FROM trends").get() as any).count;
    const keywordsCount = (db.prepare("SELECT COUNT(*) as count FROM keywords").get() as any).count;
    const designsCount = (db.prepare("SELECT COUNT(*) as count FROM designs").get() as any).count;
    const generatedImagesCount = (db.prepare("SELECT COUNT(*) as count FROM designs WHERE image_url IS NOT NULL AND image_url != ''").get() as any).count;
    const pendingBatchJobs = (db.prepare("SELECT COUNT(*) as count FROM batch_image_jobs WHERE status = 'pending'").get() as any).count;
    const approvedCount = (db.prepare("SELECT COUNT(*) as count FROM designs WHERE status = 'approved'").get() as any).count;
    const today = new Date().toISOString().split("T")[0];
    const quota = (db.prepare("SELECT used FROM quota WHERE date = ?").get(today) as any) || { used: 0 };
    const allKeys = db.prepare("SELECT text_used_today, image_used_today, seo_used_today, used_today FROM api_keys WHERE status != 'invalid' AND is_verified = 1").all() as any[];
    const textUsed = allKeys.reduce((sum: number, key: any) => sum + (key.text_used_today || 0), 0);
    const imageUsed = allKeys.reduce((sum: number, key: any) => sum + (key.image_used_today || 0), 0);
    const seoUsed = allKeys.reduce((sum: number, key: any) => sum + (key.seo_used_today || 0), 0);
    const userKeyCount = (db.prepare("SELECT COUNT(*) as c FROM api_keys WHERE status != 'invalid' AND is_verified = 1").get() as any)?.c || 0;
    const pipelineTelemetry = getPipelineTelemetrySummary();
    res.json({ trendsCount, keywordsCount, designsCount, generatedImagesCount, pendingBatchJobs, approvedCount, quotaUsed: quota.used, textUsed, imageUsed, seoUsed, userKeyCount, pipelineTelemetry });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/quota/increment", (_req, res) => {
  try {
    const today = new Date().toISOString().split("T")[0];
    db.prepare("INSERT INTO quota (date, used) VALUES (?, 1) ON CONFLICT(date) DO UPDATE SET used = used + 1").run(today);
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/backup", (_req, res) => {
  try {
    const backup = buildBackupPayload();
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Content-Disposition", `attachment; filename="yerla-ai-backup-${new Date().toISOString().split("T")[0]}.json"`);
    res.json(backup);
    log("info", "BACKUP", `Backup created: ${(backup.api_keys as any[]).length} keys, ${(backup.templates as any[]).length} templates`);
  } catch (e: any) {
    log("error", "BACKUP", `Backup failed: ${e.message}`);
    res.status(500).json({ error: e.message });
  }
});

router.post("/restore", (req, res) => {
  try {
    const backup = req.body;
    if (!backup || !isAcceptedBackupApp(backup.app) || !backup.version) {
      return res.status(400).json({ error: "Invalid backup file. Please use a config backup created by YERLA AI or the legacy NANA POD APP." });
    }

    const results = restoreBackupPayload(backup);
    log("info", "RESTORE", `Restore complete: ${JSON.stringify(results)}`);
    emitDataUpdate({ apiKeys: true, printify: true, stats: true, reason: "backup_restored" });
    res.json({ success: true, ...results });
  } catch (e: any) {
    log("error", "RESTORE", `Restore failed: ${e.message}`);
    res.status(500).json({ error: e.message });
  }
});

router.get("/system/full-reset/preview", async (_req, res) => {
  try {
    res.json(await buildFullResetPreview());
  } catch (error: any) {
    log("error", "SYSTEM", `Failed to build full reset preview: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

router.post("/system/full-reset", async (req, res) => {
  const confirmation = String(req.body?.confirmation || "").trim();
  if (confirmation !== FULL_RESET_CONFIRMATION) {
    return res.status(400).json({
      error: `Type ${FULL_RESET_CONFIRMATION} to confirm a full reset.`,
    });
  }

  try {
    const preview = await buildFullResetPreview();
    if (!preview.canRunNow) {
      return res.status(409).json({
        error: "Finish or clear active Printify jobs before running a full reset.",
        activePublishJobs: preview.activePublishJobs,
      });
    }

    res.json(await performFullSystemReset(preview));
  } catch (error: any) {
    log("error", "SYSTEM", `Full reset failed: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

router.post("/system/reset", async (_req, res) => {
  try {
    await performPartialSystemReset();
    log("warn", "SYSTEM", "Power Refresh completed: research/design data, logs, media cache cleared; Printify shop + templates + keys preserved.");
    res.json({
      success: true,
      cleared: [
        "trends",
        "keywords",
        "designs",
        "publish_job_history",
        "research_cache",
        "batch_image_jobs",
        "generated_image_files",
        "thumbnail_cache",
        "log_buffer",
      ],
      preserved: [
        "gemini_api_keys",
        "yerla_api_keys",
        "printify_api_key",
        "printify_shop_id",
        "printify_templates",
        "app_settings",
        "speed_mode",
        "quota_usage",
      ],
    });
  } catch (error: any) {
    log("error", "SYSTEM", `Power Refresh failed: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

router.post("/cache/media/clear", async (_req, res) => {
  try {
    res.json(await clearMediaCache());
  } catch (error: any) {
    log("error", "CACHE", `Failed to clear thumbnail cache: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

router.get("/download", (req, res) => {
  try {
    const { url, filename } = req.query;
    if (!url || typeof url !== "string") return res.status(400).json({ error: "url is required" });

    const safeUrl = decodeURIComponent(url);
    const isAllowed = safeUrl.startsWith("/generated/") || safeUrl.startsWith("/approved/");
    if (!isAllowed) return res.status(403).json({ error: "Access denied" });

    const relativePath = safeUrl.replace(/^\/(generated|approved)\//, "");
    const folder = safeUrl.startsWith("/generated/") ? uploadsDir : exportsDir;
    const filePath = path.join(folder, relativePath);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "File not found" });
    }

    res.download(filePath, (filename as string) || path.basename(filePath));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

export default router;
