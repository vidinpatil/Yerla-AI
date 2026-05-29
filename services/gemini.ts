import { GoogleGenAI } from "@google/genai";
import { db } from "./db.ts";
import { withRetry, safeJsonParse } from "./utils.ts";
import { log, logBuffer, generateRequestId, LogLevel } from "./logger.ts";
import { emitDataUpdate } from "./dataEvents.ts";
import { getStoredImageModelResource } from "./imageModel.ts";
import { getGeminiImageModelResource } from "../src/constants/geminiModels.ts";

type SpeedMode = 'free' | 'batch' | 'paid';
const TEXT_MODEL_DELAY_MS = 4000;
const FREE_MODE_IMAGE_DELAY_MS = 30000;
const FREE_MODE_IMAGE_INTERVAL_MS = 31000;
const DEFAULT_GEMINI_TIMEOUT_MS = 180000;
const TEXT_GEMINI_TIMEOUT_MS = 150000;
const SEO_GEMINI_TIMEOUT_MS = 210000;
const IMAGE_GEMINI_TIMEOUT_MS = 240000;
const QUOTA_RETRY_DELAY_MS = 8000;
const QUOTA_HTML_RETRY_DELAY_MS = 10000;
const QUOTA_DEFAULT_RETRY_SECONDS = 60;
const QUOTA_HTML_RETRY_SECONDS = 120;
const DAILY_QUOTA_EXHAUSTION_SECONDS = 3600;
const MIN_RATE_LIMIT_SECONDS = 10;
const RATE_LIMIT_BUFFER_SECONDS = 3;
const MODEL_OVERLOAD_BASE_RETRY_DELAY_MS = 5000;
const MODEL_OVERLOAD_RETRY_STEP_MS = 3000;
const TRANSIENT_SERVER_RETRY_DELAY_MS = 5000;

// ── Speed mode helpers ────────────────────────────────────────
// Rate limits:
//   FREE:  Text/SEO = 15 RPM max → 4s delay | Image = 2 RPM max → 30s delay
//   PAID:  Text/SEO = 15 RPM still (charged, don't exceed) → 4s delay
//          Image = no RPM limit (you're paying) → 0 delay
export const getSpeedMode = (): SpeedMode => {
  try {
    const mode = String((db.prepare("SELECT value FROM settings WHERE key = 'speed_mode'").get() as any)?.value || 'free');
    return mode === 'paid' || mode === 'batch' ? mode : 'free';
  } catch { return 'free'; }
};

export const getTextDelay = (): number => TEXT_MODEL_DELAY_MS;  // Always 4s = 15 RPM max (both free & paid)
export const getImageDelay = (): number => getSpeedMode() === 'paid' ? 0 : FREE_MODE_IMAGE_DELAY_MS; // paid=unlimited, free=2 RPM (30s)
export const getSeoDelay = (): number => TEXT_MODEL_DELAY_MS;   // Always 4s = 15 RPM max (both free & paid)
let freeModeImageQueue: Promise<void> = Promise.resolve();
let freeModeNextImageAt = 0;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function emitGeminiUsageUpdate(reason: string) {
  emitDataUpdate({ stats: true, apiKeys: true, reason });
}

function isModelOverloadError(errorMsg: string): boolean {
  return (
    errorMsg.includes("503") ||
    errorMsg.includes("overload") ||
    errorMsg.includes("high demand") ||
    errorMsg.includes("currently unavailable") ||
    errorMsg.includes("unavailable") ||
    errorMsg.includes("service unavailable")
  );
}

function isTransientServerError(errorMsg: string): boolean {
  return (
    errorMsg.includes("500") ||
    errorMsg.includes("502") ||
    errorMsg.includes("504") ||
    errorMsg.includes("internal error") ||
    errorMsg.includes("deadline exceeded") ||
    errorMsg.includes("timed out") ||
    errorMsg.includes("timeout") ||
    errorMsg.includes("socket hang up") ||
    errorMsg.includes("econnreset") ||
    errorMsg.includes("enotfound") ||
    errorMsg.includes("econnrefused") ||
    errorMsg.includes("fetch failed") ||
    errorMsg.includes("upstream request timeout") ||
    errorMsg.includes("upstream connect error")
  );
}

function isOperationTimeoutError(errorMsg: string): boolean {
  return errorMsg.includes("timed out after");
}

async function reserveFreeModeImageSlot() {
  if (getSpeedMode() !== 'free') return;

  const previous = freeModeImageQueue;
  let releaseQueue!: () => void;
  freeModeImageQueue = new Promise<void>((resolve) => {
    releaseQueue = resolve;
  });

  await previous;

  try {
    const waitMs = Math.max(0, freeModeNextImageAt - Date.now());
    if (waitMs > 0) {
      await sleep(waitMs);
    }

    freeModeNextImageAt = Date.now() + FREE_MODE_IMAGE_INTERVAL_MS;
  } finally {
    releaseQueue();
  }
}

export function resetDailyQuotasIfNeeded() {
  const today = new Date().toISOString().split('T')[0];
  db.prepare(`
    UPDATE api_keys 
    SET used_today = 0, text_used_today = 0, image_used_today = 0, seo_used_today = 0, status = 'active', rate_limited_until = NULL
    WHERE status != 'invalid' AND (
      DATE(last_used) < ?
      OR last_used IS NULL
    )
  `).run(today);
}

// ── Generic Gemini call with key rotation and error handling ──
// All three public call functions delegate to this.
interface CallOptions {
  keyType: 'text' | 'image';        // Which key pool to use
  counterColumn: string;             // DB column to increment (text_used_today, image_used_today, seo_used_today)
  delayMs: number;                   // Delay before each call
  label: string;                     // Label for error messages
  reserveSlot?: boolean;             // Whether to reserve free-mode image slot
  perKeyDelay?: boolean;             // Whether to apply per-key delay (image mode)
  timeoutMs?: number;                // Per-attempt timeout guard
}

async function runOperationWithTimeout<T>(operationPromise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timeoutHandle: NodeJS.Timeout | undefined;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new Error(`${label} timed out after ${Math.ceil(timeoutMs / 1000)}s`));
      }, timeoutMs);
    });
    return await Promise.race([operationPromise, timeoutPromise]);
  } finally {
    if (timeoutHandle) clearTimeout(timeoutHandle);
  }
}

async function callGeminiGeneric(
  operation: (ai: any) => Promise<any>,
  retryCount: number,
  options: CallOptions,
  selfRetry: (op: (ai: any) => Promise<any>, rc: number) => Promise<any>
): Promise<any> {
  resetDailyQuotasIfNeeded();
  db.prepare("UPDATE api_keys SET rate_limited_until = NULL WHERE rate_limited_until < CURRENT_TIMESTAMP").run();

  if (options.reserveSlot) {
    await reserveFreeModeImageSlot();
  }

  // Pick keys matching the type, or 'all' (universal); fall back to any active key
  let keys = db.prepare(`
    SELECT * FROM api_keys 
    WHERE status = 'active' AND is_verified = 1
    AND key_type IN (?, 'all')
    AND (rate_limited_until IS NULL OR rate_limited_until < CURRENT_TIMESTAMP)
    ORDER BY used_today ASC, id ASC
  `).all(options.keyType) as any[];

  // Fallback: any verified active key
  if (keys.length === 0) {
    keys = db.prepare(`
      SELECT * FROM api_keys 
      WHERE status = 'active' AND is_verified = 1
      AND (rate_limited_until IS NULL OR rate_limited_until < CURRENT_TIMESTAMP)
      ORDER BY used_today ASC, id ASC
    `).all() as any[];
  }

  // Final Fallback: Use system GEMINI_API_KEY if no user keys are available
  const sysKey = process.env.GEMINI_API_KEY;
  if (keys.length === 0 && sysKey && sysKey !== "MY_GEMINI_API_KEY") {
    keys = [{ id: 'system', key: sysKey.trim(), label: 'System Key', status: 'active' }];
  }

  if (keys.length === 0) {
    const rateLimited = db.prepare(`SELECT *, (strftime('%s', rate_limited_until) - strftime('%s', 'now')) as wait_time FROM api_keys WHERE status = 'active' AND is_verified = 1 AND rate_limited_until > CURRENT_TIMESTAMP`).all() as any[];
    if (rateLimited.length > 0) {
      const minWait = Math.max(1, Math.min(...rateLimited.map((k: any) => k.wait_time)));
      throw new Error(`All ${options.label} API keys are rate limited. Retry in ${minWait}s or add keys in Settings.`);
    }

    const exhaustedCount = (db.prepare("SELECT COUNT(*) as count FROM api_keys WHERE status = 'exhausted' AND is_verified = 1").get() as any).count;
    const invalidCount = (db.prepare("SELECT COUNT(*) as count FROM api_keys WHERE status = 'invalid'").get() as any).count;
    const unverifiedCount = (db.prepare("SELECT COUNT(*) as count FROM api_keys WHERE status = 'active' AND is_verified = 0").get() as any).count;
    
    let msg = `No verified active ${options.label} API keys available. `;
    if (exhaustedCount > 0) msg += "All Gemini API keys reached daily quota. ";
    if (invalidCount > 0) msg += `${invalidCount} keys are marked as invalid. `;
    if (unverifiedCount > 0) msg += `${unverifiedCount} keys are unverified. Please verify them in Settings. `;
    msg += "Please go to Settings to add more keys or try 'Reset All Keys' if you believe the quota has reset.";
    throw new Error(msg);
  }

  const errors: string[] = [];
  const now = Date.now();

  for (let i = 0; i < keys.length; i++) {
    const apiKey = keys[i];

    // Per-key delay (used in image mode to rate-limit per key)
    if (options.perKeyDelay) {
      const lastUsed = apiKey.last_used ? new Date(apiKey.last_used).getTime() : 0;
      const timeSinceLastUse = now - lastUsed;
      const minDelay = options.delayMs;
      if (timeSinceLastUse < minDelay) {
        await sleep(minDelay - timeSinceLastUse);
      }
    } else {
      // Simple delay before each call (text/SEO mode)
      await sleep(options.delayMs);
    }

    const ai = new GoogleGenAI({ apiKey: apiKey.key.trim() });

    try {
      const result = await runOperationWithTimeout(
        operation(ai),
        options.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS,
        options.label
      );

      // Update per-model usage counters
      const counterUpdates = options.counterColumn === 'seo_used_today'
        ? 'used_today = used_today + 1, text_used_today = text_used_today + 1, seo_used_today = seo_used_today + 1'
        : options.counterColumn === 'image_used_today'
        ? 'used_today = used_today + 1, image_used_today = image_used_today + 1'
        : 'used_today = used_today + 1, text_used_today = text_used_today + 1';

      if (apiKey.id !== 'system') {
        db.prepare(`UPDATE api_keys SET ${counterUpdates}, last_used = CURRENT_TIMESTAMP, rate_limited_until = NULL WHERE id = ?`).run(apiKey.id);
      }
      
      // Auto-increment global quota on success
      const today = new Date().toISOString().split('T')[0];
      db.prepare(`INSERT INTO quota (date, used) VALUES (?, 1) ON CONFLICT(date) DO UPDATE SET used = used + 1`).run(today);
      emitGeminiUsageUpdate("gemini_usage_recorded");
      
      return result;
    } catch (error: any) {
      const rawError = error.message || String(error);
      const errorMsg = rawError.toLowerCase();

      // Invalid project quota (hard failure)
      if (errorMsg.includes("limit: 0") || (errorMsg.includes("quota exceeded") && errorMsg.includes("project"))) {
        if (apiKey.id !== 'system') {
          db.prepare("UPDATE api_keys SET status = 'invalid' WHERE id = ?").run(apiKey.id);
          emitGeminiUsageUpdate("gemini_key_invalid_project_quota");
        }
        errors.push(`Key ${apiKey.id}: invalid project quota`);
        continue;
      }

      // Rate limit / quota exhaustion
      if (errorMsg.includes("429") || errorMsg.includes("quota") || errorMsg.includes("limit exceeded") || errorMsg.includes("resource_exhausted") || errorMsg.includes("quota_exceeded_html")) {
        if (errorMsg.includes("429") && retryCount === 0) {
          await sleep(errorMsg.includes("quota_exceeded_html") ? QUOTA_HTML_RETRY_DELAY_MS : QUOTA_RETRY_DELAY_MS);
          return selfRetry(operation, 1);
        }
        let retrySeconds = errorMsg.includes("quota_exceeded_html") ? QUOTA_HTML_RETRY_SECONDS : QUOTA_DEFAULT_RETRY_SECONDS;
        let isDaily = errorMsg.includes("perday") || errorMsg.includes("daily") || errorMsg.includes("per_day") || errorMsg.includes("resource_exhausted");
        try {
          if (rawError.includes('{')) {
            const parsed = safeJsonParse(rawError.substring(rawError.indexOf('{')));
            const details = parsed.error?.details || [];
            const retryInfo = details.find((d: any) => d['@type'] === 'type.googleapis.com/google.rpc.RetryInfo');
            if (retryInfo?.retryDelay) retrySeconds = Math.ceil(parseFloat(retryInfo.retryDelay));
            if (details.find((d: any) => d.violations?.some((v: any) => v.quotaId?.toLowerCase().includes('perday') || v.quotaMetric?.toLowerCase().includes('perday')))) isDaily = true;
          }
        } catch (e) {}
        if (isDaily && retrySeconds > DAILY_QUOTA_EXHAUSTION_SECONDS) {
          db.prepare("UPDATE api_keys SET status = 'exhausted' WHERE id = ?").run(apiKey.id);
          emitGeminiUsageUpdate("gemini_key_daily_quota_exhausted");
          errors.push(`Key ${apiKey.id}: daily quota exhausted`);
        } else {
          const wait = Math.max(MIN_RATE_LIMIT_SECONDS, retrySeconds + RATE_LIMIT_BUFFER_SECONDS);
          db.prepare("UPDATE api_keys SET rate_limited_until = datetime('now', '+' || ? || ' seconds') WHERE id = ?").run(wait, apiKey.id);
          emitGeminiUsageUpdate("gemini_key_rate_limited");
          errors.push(`Key ${apiKey.id}: rate limited ${wait}s`);
        }
        continue;
      }

      // Invalid API key
      if (
        errorMsg.includes("api key not valid") ||
        errorMsg.includes("api_key_invalid") ||
        errorMsg.includes("permission denied") ||
        errorMsg.includes("forbidden") ||
        (errorMsg.includes("invalid_argument") && errorMsg.includes("api key"))
      ) {
        if (apiKey.id !== 'system') {
          db.prepare("UPDATE api_keys SET status = 'invalid' WHERE id = ?").run(apiKey.id);
          emitGeminiUsageUpdate("gemini_key_invalid");
        }
        errors.push(`Key ${apiKey.id}: invalid`);
        continue;
      }

      // Model overload (503)
      if (isModelOverloadError(errorMsg)) {
        if (retryCount < 1) {
          const delay = MODEL_OVERLOAD_BASE_RETRY_DELAY_MS + (retryCount * MODEL_OVERLOAD_RETRY_STEP_MS);
          await sleep(delay);
          return selfRetry(operation, retryCount + 1);
        }
        errors.push(`Key ${apiKey.id}: model overloaded (503)`);
        continue;
      }

      // Transient server error (500, timeout, etc.)
      if (isTransientServerError(errorMsg)) {
        if (retryCount < 1 && !isOperationTimeoutError(errorMsg)) {
          await sleep(TRANSIENT_SERVER_RETRY_DELAY_MS);
          return selfRetry(operation, retryCount + 1);
        }
        errors.push(`Key ${apiKey.id}: temporary server error (${rawError.substring(0, 100)})`);
        continue;
      }

      // Non-auth 400 errors (model not found, bad request) - don't kill the key
      if (errorMsg.includes("400") || errorMsg.includes("not found") || errorMsg.includes("model")) {
        errors.push(`Key ${apiKey.id}: request error (${rawError.substring(0, 100)})`);
        continue;
      }

      // Unknown error
      errors.push(`Key ${apiKey.id}: ${rawError.substring(0, 150)}`);
      continue;
    }
  }

  throw new Error(`${options.label} failed: ${errors.join('; ')}`);
}

// ── Public API ───────────────────────────────────────────────

type TextGeminiCallOptions = {
  timeoutMs?: number;
};

function resolveTextGeminiTimeout(timeoutMs?: number) {
  const numericTimeout = Number(timeoutMs);
  if (!Number.isFinite(numericTimeout) || numericTimeout <= 0) {
    return TEXT_GEMINI_TIMEOUT_MS;
  }
  return Math.round(numericTimeout);
}

export async function callTextGemini(operation: (ai: any) => Promise<any>, retryCount = 0, options: TextGeminiCallOptions = {}) {
  return callGeminiGeneric(operation, retryCount, {
    keyType: 'text',
    counterColumn: 'text_used_today',
    delayMs: getTextDelay(),
    label: 'Text generation',
    timeoutMs: resolveTextGeminiTimeout(options.timeoutMs),
  }, (op, rc) => callTextGemini(op, rc, options));
}

type SeoGeminiCallOptions = {
  timeoutMs?: number;
};

export async function callSeoGemini(
  operation: (ai: any) => Promise<any>,
  retryCount = 0,
  options: SeoGeminiCallOptions = {},
) {
  const numericTimeout = Number(options.timeoutMs);
  return callGeminiGeneric(operation, retryCount, {
    keyType: 'text',
    counterColumn: 'seo_used_today',
    delayMs: getSeoDelay(),
    label: 'SEO generation',
    timeoutMs: Number.isFinite(numericTimeout) && numericTimeout > 0
      ? Math.round(numericTimeout)
      : SEO_GEMINI_TIMEOUT_MS,
  }, (op, rc) => callSeoGemini(op, rc, options));
}

export async function callGeminiWithRotation(operation: (ai: any) => Promise<any>, retryCount = 0) {
  return callGeminiGeneric(operation, retryCount, {
    keyType: 'image',
    counterColumn: 'image_used_today',
    delayMs: getImageDelay(),
    label: 'Image generation',
    reserveSlot: true,
    perKeyDelay: true,
    timeoutMs: IMAGE_GEMINI_TIMEOUT_MS,
  }, (op, rc) => callGeminiWithRotation(op, rc));
}

const BATCH_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

function extractInlineImageFromGenerateContentResponse(response: any): {
  imageBase64?: string;
  mimeType?: string;
} | null {
  const candidates = Array.isArray(response?.candidates) ? response.candidates : [];
  for (const candidate of candidates) {
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    for (const part of parts) {
      const inline = part?.inlineData;
      if (inline?.data) {
        return {
          imageBase64: inline.data,
          mimeType: inline.mimeType || 'image/png',
        };
      }
    }
  }
  return null;
}

function parseBatchResultLines(fileText: string): {
  imageBase64?: string;
  mimeType?: string;
  error?: string;
} {
  const lines = String(fileText || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const parsed = safeJsonParse(line, null);
    if (!parsed || typeof parsed !== "object") continue;
    if (parsed.error) {
      return { error: String(parsed.error?.message || parsed.error || "Batch result line failed") };
    }
    const extracted = extractInlineImageFromGenerateContentResponse(parsed.response || parsed);
    if (extracted?.imageBase64) {
      return extracted;
    }
  }

  return { error: "Batch results file contained no image data." };
}

async function downloadBatchResultsFile(fileName: string, apiKey: string) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/download/v1beta/${fileName}:download?alt=media&key=${encodeURIComponent(apiKey)}`,
    { method: 'GET' }
  );

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    return {
      error: `Failed to download batch results file (${response.status}): ${errorText.substring(0, 300)}`,
    };
  }

  const fileText = await response.text();
  return parseBatchResultLines(fileText);
}

function getBatchApiKeyRecord() {
  resetDailyQuotasIfNeeded();
  db.prepare("UPDATE api_keys SET rate_limited_until = NULL WHERE rate_limited_until < CURRENT_TIMESTAMP").run();

  let key = db.prepare(`
    SELECT *
    FROM api_keys
    WHERE status = 'active'
      AND is_verified = 1
      AND key_type IN ('image', 'all')
      AND (rate_limited_until IS NULL OR rate_limited_until < CURRENT_TIMESTAMP)
    ORDER BY used_today ASC, id ASC
    LIMIT 1
  `).get() as any;

  if (!key) {
    key = db.prepare(`
      SELECT *
      FROM api_keys
      WHERE status = 'active'
        AND is_verified = 1
        AND (rate_limited_until IS NULL OR rate_limited_until < CURRENT_TIMESTAMP)
      ORDER BY used_today ASC, id ASC
      LIMIT 1
    `).get() as any;
  }

  if (!key) {
    const systemKey = process.env.GEMINI_API_KEY;
    if (systemKey && systemKey !== "MY_GEMINI_API_KEY") {
      return { id: "system", key: systemKey.trim() };
    }
    throw new Error("No active API key available for batch image submission.");
  }

  return key;
}

function recordBatchImageUsage(keyId: number | string) {
  const today = new Date().toISOString().split('T')[0];
  db.prepare(`
    INSERT INTO quota (date, used) VALUES (?, 1)
    ON CONFLICT(date) DO UPDATE SET used = used + 1
  `).run(today);

  if (keyId === 'system') {
    emitGeminiUsageUpdate("batch_image_usage_recorded");
    return;
  }

  db.prepare(`
    UPDATE api_keys
    SET used_today = used_today + 1,
        image_used_today = image_used_today + 1,
        last_used = CURRENT_TIMESTAMP,
        rate_limited_until = NULL
    WHERE id = ?
  `).run(keyId);
  emitGeminiUsageUpdate("batch_image_usage_recorded");
}

export async function submitImageBatchJob(params: {
  prompt: string;
  aspectRatio: string;
  referenceImageBase64?: string;
  referenceMimeType?: string;
  imageModel?: string;
}): Promise<string> {
  const apiKeyRecord = getBatchApiKeyRecord();
  const parts: any[] = [];
  if (params.referenceImageBase64) {
    parts.push({
      inlineData: {
        mimeType: params.referenceMimeType || 'image/png',
        data: params.referenceImageBase64,
      },
    });
  }
  parts.push({ text: params.prompt });
  const imageModelResource = params.imageModel
    ? getGeminiImageModelResource(params.imageModel)
    : getStoredImageModelResource();
  const endpoint = `${BATCH_API_BASE}/${imageModelResource}:batchGenerateContent?key=${encodeURIComponent(apiKeyRecord.key)}`;
  const buildGenerationConfig = (useLegacyImageConfig = false) => ({
    responseModalities: ['IMAGE'],
    ...(useLegacyImageConfig
      ? { imageGenerationConfig: { aspectRatio: params.aspectRatio } }
      : { imageConfig: { aspectRatio: params.aspectRatio } }),
  });
  const buildOfficialBatchBody = (useLegacyImageConfig = false) => ({
    batch: {
      input_config: {
        requests: {
          requests: [
            {
              request: {
                contents: [{ parts }],
                generationConfig: buildGenerationConfig(useLegacyImageConfig),
              },
            },
          ],
        },
      },
    },
  });
  const buildLegacyBatchBody = (useLegacyImageConfig = false) => ({
    requests: [
      {
        model: imageModelResource,
        contents: [{ parts }],
        generationConfig: buildGenerationConfig(useLegacyImageConfig),
      },
    ],
  });
  const submitBatchRequest = (body: Record<string, unknown>) => fetch(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );

  let response = await submitBatchRequest(buildOfficialBatchBody(false));

  if (!response.ok) {
    let finalErrorText = await response.text();
    let lowered = finalErrorText.toLowerCase();

    const looksLikeImageConfigFieldError = () =>
      response.status === 400 &&
      (
        lowered.includes("imageconfig") ||
        lowered.includes("image_config") ||
        lowered.includes("image config")
      ) &&
      (
        lowered.includes("unknown") ||
        lowered.includes("unrecognized") ||
        lowered.includes("invalid") ||
        lowered.includes("field")
      );

    const tryRequest = async (
      body: Record<string, unknown>,
      logMessage?: string,
      fallbackErrorText?: string,
    ) => {
      if (logMessage) log("warn", "GEMINI", logMessage);
      response = await submitBatchRequest(body);
      if (response.ok) {
        const data = await response.json();
        const batchJobId = String(data?.name || data?.operationName || "").trim();
        if (!batchJobId) {
          throw new Error("Batch API did not return an operation name.");
        }
        recordBatchImageUsage(apiKeyRecord.id);
        return batchJobId;
      }
      finalErrorText = await response.text().catch(() => fallbackErrorText || finalErrorText);
      lowered = finalErrorText.toLowerCase();
      return "";
    };

    if (looksLikeImageConfigFieldError()) {
      const batchJobId = await tryRequest(
        buildOfficialBatchBody(true),
        "Batch API rejected imageConfig in official envelope; retrying once with legacy imageGenerationConfig.",
        finalErrorText,
      );
      if (batchJobId) return batchJobId;
    }

    const legacyBatchJobId = await tryRequest(
      buildLegacyBatchBody(false),
      "Batch API rejected the official batch envelope; retrying once with the legacy inline request shape.",
      finalErrorText,
    );
    if (legacyBatchJobId) return legacyBatchJobId;

    if (looksLikeImageConfigFieldError()) {
      const legacyImageConfigBatchJobId = await tryRequest(
        buildLegacyBatchBody(true),
        "Batch API rejected imageConfig in legacy envelope; retrying once with legacy imageGenerationConfig.",
        finalErrorText,
      );
      if (legacyImageConfigBatchJobId) return legacyImageConfigBatchJobId;
    }

    const finalLowered = finalErrorText.toLowerCase();
    if (apiKeyRecord.id !== 'system') {
      if (
        finalLowered.includes("api key not valid") ||
        finalLowered.includes("api_key_invalid") ||
        finalLowered.includes("permission denied") ||
        finalLowered.includes("forbidden")
      ) {
        db.prepare("UPDATE api_keys SET status = 'invalid' WHERE id = ?").run(apiKeyRecord.id);
        emitGeminiUsageUpdate("batch_image_key_invalid");
      } else if (
        response.status === 429 ||
        finalLowered.includes("quota") ||
        finalLowered.includes("resource_exhausted") ||
        finalLowered.includes("limit exceeded")
      ) {
        db.prepare("UPDATE api_keys SET rate_limited_until = datetime('now', '+120 seconds') WHERE id = ?").run(apiKeyRecord.id);
        emitGeminiUsageUpdate("batch_image_key_rate_limited");
      }
    }
    throw new Error(`Batch API submission failed (${response.status}): ${finalErrorText.substring(0, 300)}`);
  }

  const data = await response.json();
  const batchJobId = String(data?.name || data?.operationName || "").trim();
  if (!batchJobId) {
    throw new Error("Batch API did not return an operation name.");
  }

  recordBatchImageUsage(apiKeyRecord.id);
  return batchJobId;
}

export async function pollBatchJob(batchJobId: string): Promise<{
  done: boolean;
  imageBase64?: string;
  mimeType?: string;
  error?: string;
}> {
  const apiKeyRecord = getBatchApiKeyRecord();
  const response = await fetch(
    `${BATCH_API_BASE}/${batchJobId}?key=${encodeURIComponent(apiKeyRecord.key)}`,
    { method: 'GET' }
  );

  if (!response.ok) {
    const errorText = await response.text();
    const lowered = errorText.toLowerCase();
    if (apiKeyRecord.id !== 'system') {
      if (
        response.status === 429 ||
        lowered.includes("quota") ||
        lowered.includes("resource_exhausted") ||
        lowered.includes("limit exceeded")
      ) {
        db.prepare("UPDATE api_keys SET rate_limited_until = datetime('now', '+120 seconds') WHERE id = ?").run(apiKeyRecord.id);
        emitGeminiUsageUpdate("batch_poll_key_rate_limited");
      } else if (
        lowered.includes("api key not valid") ||
        lowered.includes("api_key_invalid") ||
        lowered.includes("permission denied") ||
        lowered.includes("forbidden")
      ) {
        db.prepare("UPDATE api_keys SET status = 'invalid' WHERE id = ?").run(apiKeyRecord.id);
        emitGeminiUsageUpdate("batch_poll_key_invalid");
      }
    }
    return { done: false, error: `Poll failed (${response.status}): ${errorText.substring(0, 300)}` };
  }

  const data = await response.json();
  const state = String(data?.state || data?.metadata?.state || "").trim();
  const completedStates = new Set([
    "JOB_STATE_SUCCEEDED",
    "JOB_STATE_FAILED",
    "JOB_STATE_CANCELLED",
    "JOB_STATE_EXPIRED",
  ]);
  const done = typeof data?.done === "boolean" ? data.done : completedStates.has(state);

  if (!done) return { done: false };

  if (data?.error) {
    return {
      done: true,
      error: String(data.error?.message || data.error || 'Batch job failed on Google side'),
    };
  }
  if (state === "JOB_STATE_FAILED" || state === "JOB_STATE_CANCELLED" || state === "JOB_STATE_EXPIRED") {
    return {
      done: true,
      error: state === "JOB_STATE_CANCELLED"
        ? "Batch job was cancelled."
        : state === "JOB_STATE_EXPIRED"
          ? "Batch job expired before results were retrieved."
          : "Batch job failed on Google side.",
    };
  }

  try {
    const inlineContainers = [
      ...(Array.isArray(data?.response?.inlinedResponses) ? data.response.inlinedResponses : []),
      ...(Array.isArray(data?.dest?.inlinedResponses) ? data.dest.inlinedResponses : []),
    ];

    for (const item of inlineContainers) {
      if (item?.error) {
        return {
          done: true,
          error: String(item.error?.message || item.error || "Batch inline response failed"),
        };
      }
      const extracted = extractInlineImageFromGenerateContentResponse(item?.response || item);
      if (extracted?.imageBase64) {
        return {
          done: true,
          imageBase64: extracted.imageBase64,
          mimeType: extracted.mimeType,
        };
      }
    }

    const directResponse = extractInlineImageFromGenerateContentResponse(data?.response);
    if (directResponse?.imageBase64) {
      return {
        done: true,
        imageBase64: directResponse.imageBase64,
        mimeType: directResponse.mimeType,
      };
    }

    const resultFileName = String(
      data?.dest?.fileName ||
      data?.dest?.file_name ||
      data?.response?.responsesFile ||
      data?.response?.responses_file ||
      ""
    ).trim();
    if (resultFileName) {
      const downloaded = await downloadBatchResultsFile(resultFileName, apiKeyRecord.key);
      return {
        done: true,
        imageBase64: downloaded.imageBase64,
        mimeType: downloaded.mimeType,
        error: downloaded.error,
      };
    }

    return { done: true, error: "Batch job completed but no image data was returned." };
  } catch (error: any) {
    return { done: true, error: `Failed to parse batch job response: ${error.message}` };
  }
}
