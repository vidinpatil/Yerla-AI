import { Router } from "express";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { db } from "../services/db.ts";
import { emitDataUpdate } from "../services/dataEvents.ts";
import { triggerBatchPoll } from "../services/batchPoller.ts";
import { log } from "../services/logger.ts";
import { DesignService } from "../services/designService.ts";
import { AutomationService } from "../services/automationService.ts";
import { callTextGemini, getSpeedMode } from "../services/gemini.ts";
import { approvedDesignsDir, uploadsDir } from "../services/paths.ts";
import { invalidateSeoPreviewCache } from "../services/printify/seoPreviewCache.ts";
import { canonicalizeSloganForDedupe, safeJsonParse } from "../services/utils.ts";
import { saveOriginalImageNextTo } from "../services/design/imageSupport.ts";
import { buildPrompt, styleNames } from "../src/constants/styleGuide.ts";
import { checkTrademark } from "./keys.ts";

const router = Router();
const DEFAULT_SAFER_STYLE = "Clean Typography";
const MANUAL_UPLOAD_STYLE = "Manual Upload";
const MANUAL_UPLOAD_PROMPT = "Manual uploaded design.";
const DESIGN_WITH_CONTEXT_SELECT = `
  SELECT d.*, COALESCE(k.phrase, d.niche_branch, d.idea, 'Manual Upload') as niche, COALESCE(d.niche_branch, k.niche_branch, k.phrase, d.idea) as niche_branch,
         COALESCE(d.branch_family, k.branch_family) as branch_family,
         COALESCE(d.buyer_hook, k.buyer_hook) as buyer_hook,
         COALESCE(d.commercial_angle, k.commercial_angle) as commercial_angle,
         COALESCE(NULLIF(d.brief_score, 0), k.branch_sellability_score, 0) as brief_score,
         t.product_type as product_type
  FROM designs d
  LEFT JOIN keywords k ON k.id = d.keyword_id
  LEFT JOIN trends t ON t.id = k.trend_id
`;

function getDesignWithContext(id: number) {
  return hydrateDesignRow(db.prepare(`${DESIGN_WITH_CONTEXT_SELECT} WHERE d.id = ? LIMIT 1`).get(id) as any);
}

function normalizeOptionalText(value: any) {
  const normalized = String(value || "").replace(/\s+/g, " ").trim();
  return normalized || null;
}

function deriveManualUploadIdea(fileName: string, explicitIdea?: string) {
  const fromIdea = String(explicitIdea || "").replace(/\s+/g, " ").trim();
  if (fromIdea) return fromIdea;
  const stem = path.parse(String(fileName || "manual-design")).name;
  const normalized = stem
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return normalized || `Manual Design ${Date.now()}`;
}

function hydrateDesignRow(row: any) {
  if (!row) return row;
  const review = safeJsonParse(row.image_quality_review_json, null);
  return {
    ...row,
    background_editor_applied: Number(row.background_editor_applied || 0),
    image_quality_review: review && typeof review === "object"
      ? {
          overallScore: Number(review.overallScore || review.score || 0),
          reasons: Array.isArray(review.reasons) ? review.reasons.map((value: any) => String(value || "").trim()).filter(Boolean) : [],
        }
      : null,
  };
}

async function persistUploadedDesignImage(
  design: any,
  body: any,
  options: { preserveApprovedStatus?: boolean } = {},
) {
  const id = Number(design?.id || 0);
  if (!Number.isFinite(id) || id <= 0) {
    throw new Error("Invalid design id");
  }

  const rawBase64 = String(body?.imageBase64 || "").trim();
  if (!rawBase64) {
    throw new Error("imageBase64 is required");
  }

  const cleanedBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "");
  const inputBuffer = Buffer.from(cleanedBase64, "base64");
  if (!inputBuffer.length) {
    throw new Error("Uploaded image is empty or invalid");
  }

  const backgroundEditorApplied = Boolean(body?.backgroundEditorApplied);
  const preserveApprovedStatus = Boolean(options.preserveApprovedStatus ?? body?.preserveApprovedStatus);
  const normalizedBuffer = await sharp(inputBuffer).rotate().png().toBuffer();

  const shouldKeepApproved = preserveApprovedStatus && String(design.status || "").toLowerCase() === "approved";
  const fileName = shouldKeepApproved
    ? `approved_edit_${id}_${Date.now()}.png`
    : `manual_upload_${id}_${Date.now()}.png`;
  const filePath = path.join(shouldKeepApproved ? approvedDesignsDir : uploadsDir, fileName);
  await fs.promises.writeFile(filePath, normalizedBuffer);
  saveOriginalImageNextTo(filePath, normalizedBuffer);

  if (shouldKeepApproved) {
    db.prepare(`
      UPDATE designs
      SET image_url = ?,
          exported_path = ?,
          status = 'approved',
          image_quality_state = 'ready',
          image_quality_score = 100,
          image_quality_review_json = ?,
          image_quality_retry_count = 0,
          background_editor_applied = ?
      WHERE id = ?
    `).run(
      `/approved/${fileName}`,
      filePath,
      JSON.stringify({
        overallScore: 100,
        state: "ready",
        reasons: ["Manual background editor saved back to the approved gallery image."],
      }),
      backgroundEditorApplied ? 1 : 0,
      id,
    );
  } else {
    DesignService.persistDesignImageOutcome({
      designId: id,
      imageUrl: `/generated/${fileName}`,
      aspectRatio: String(design.aspect_ratio || "1:1"),
      review: null,
      retryCount: Number(design.image_quality_retry_count || 0),
      status: "pending",
      backgroundEditorApplied,
    });
    db.prepare(`
      UPDATE designs
      SET image_quality_state = 'ready',
          image_quality_score = 100,
          image_quality_review_json = ?,
          image_quality_retry_count = 0,
          background_editor_applied = ?
      WHERE id = ?
    `).run(
      JSON.stringify({
        overallScore: 100,
        state: "ready",
        reasons: ["Manual upload accepted without the AI image-quality gate."],
      }),
      backgroundEditorApplied ? 1 : 0,
      id,
    );
  }

  return {
    imageUrl: shouldKeepApproved ? `/approved/${fileName}` : `/generated/${fileName}`,
    shouldKeepApproved,
  };
}

function getRiskRank(risk: string | null | undefined) {
  const ranks: Record<string, number> = { Low: 0, Medium: 1, High: 2 };
  return ranks[risk || "Low"] ?? 0;
}

function truncateWords(text: string, maxWords = 7) {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, maxWords)
    .join(" ")
    .trim();
}

function buildFallbackSaferSlogan(design: any) {
  const branch = truncateWords(design.niche_branch || design.niche || design.idea || "This Niche");
  switch (design.commercial_angle) {
    case "humor_sarcasm":
      return `${branch} Club`;
    case "emotional_sentimental":
      return `${branch} Means Everything`;
    case "profession_tribe":
      return `${branch} Everyday`;
    case "gifting":
      return `Gift for ${branch}`;
    case "aesthetic_lifestyle":
      return `${branch} Social Club`;
    case "pride_identity":
    default:
      return `Proud ${branch}`;
  }
}

function pickDistinctVariantStyle(parent: any) {
  const currentStyle = String(parent?.style || DEFAULT_SAFER_STYLE).trim() || DEFAULT_SAFER_STYLE;
  const idea = String(parent?.idea || "").trim();
  const keywordId = Number(parent?.keyword_id || 0);

  if (!idea || keywordId <= 0 || styleNames.length === 0) {
    return currentStyle;
  }

  const siblingRows = db.prepare(`
    SELECT style
    FROM designs
    WHERE keyword_id = ? AND idea = ? AND style IS NOT NULL AND TRIM(style) != ''
    ORDER BY created_at ASC, id ASC
  `).all(keywordId, idea) as Array<{ style: string }>;

  const usedStyles = new Set(
    siblingRows
      .map((row) => String(row?.style || "").trim())
      .filter(Boolean),
  );

  const baseIndex = Math.max(0, styleNames.indexOf(currentStyle));
  for (let offset = 1; offset < styleNames.length; offset += 1) {
    const candidate = styleNames[(baseIndex + offset) % styleNames.length];
    if (candidate !== currentStyle && !usedStyles.has(candidate)) {
      return candidate;
    }
  }

  for (let offset = 1; offset < styleNames.length; offset += 1) {
    const candidate = styleNames[(baseIndex + offset) % styleNames.length];
    if (candidate !== currentStyle) {
      return candidate;
    }
  }

  return currentStyle;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isRecoverableIdeaError(error: any) {
  const message = String(error?.message || error || "").replace(/\s+/g, " ").trim().toLowerCase();
  return (
    message.includes("503") ||
    message.includes("502") ||
    message.includes("504") ||
    message.includes("overload") ||
    message.includes("high demand") ||
    message.includes("currently unavailable") ||
    message.includes("unavailable") ||
    message.includes("service unavailable") ||
    message.includes("timed out") ||
    message.includes("timeout") ||
    message.includes("temporary server error") ||
    message.includes("internal error") ||
    message.includes("socket hang up") ||
    message.includes("econnreset") ||
    message.includes("enotfound") ||
    message.includes("econnrefused") ||
    message.includes("fetch failed")
  );
}

async function buildSaferVariantPlan(design: any, styleOverride?: string) {
  const fallback = {
    slogan: buildFallbackSaferSlogan(design),
    creative_direction: design.creative_direction || "Commercial POD bestseller",
    angle_reason: `${design.commercial_angle || "commercial"} concept kept generic to reduce legal risk.`,
  };

  try {
    const response = await callTextGemini(async (ai) => {
      const result = await ai.models.generateContent({
        model: "gemini-2.5-flash-lite",
        contents: `You are rewriting a print-on-demand product slogan into a safer similar version.

ORIGINAL SLOGAN: "${design.idea}"
NICHE: ${design.niche || design.niche_branch || "General niche"}
NICHE BRANCH: ${design.niche_branch || design.niche || "General niche"}
COMMERCIAL ANGLE: ${design.commercial_angle || "general"}
CURRENT STYLE: ${styleOverride || design.style || DEFAULT_SAFER_STYLE}
CREATIVE DIRECTION: ${design.creative_direction || "Commercial POD bestseller"}

GOAL:
- Keep the same buyer and same commercial reason to buy
- Remove anything that sounds too close to protected phrases, titles, or branded wording
- Stay concise, natural, and marketable for the original buyer
- Do not mention brands, characters, events, lyrics, teams, or copyrighted references
- Keep it natural, not robotic

Return only JSON:
{
  "slogan": "new safer slogan",
  "creative_direction": "updated creative direction",
  "angle_reason": "why this rewrite still sells"
}`,
        config: { responseMimeType: "application/json", maxOutputTokens: 256 }
      });
      return result.text;
    });

    const parsed = safeJsonParse(response, fallback);
    const slogan = String(parsed?.slogan || fallback.slogan).replace(/\s+/g, " ").trim();
    return {
      slogan: slogan || fallback.slogan,
      creative_direction: String(parsed?.creative_direction || fallback.creative_direction).replace(/\s+/g, " ").trim() || fallback.creative_direction,
      angle_reason: String(parsed?.angle_reason || fallback.angle_reason).replace(/\s+/g, " ").trim() || fallback.angle_reason,
    };
  } catch {
    return fallback;
  }
}

async function finalizeSaferVariant(design: any, plan: { slogan: string; creative_direction: string; angle_reason: string }) {
  let slogan = plan.slogan;
  let trademark = await checkTrademark(slogan);

  if (getRiskRank(trademark?.risk_level) >= getRiskRank("High")) {
    const fallbackSlogan = buildFallbackSaferSlogan(design);
    if (fallbackSlogan && fallbackSlogan !== slogan) {
      const fallbackTrademark = await checkTrademark(fallbackSlogan);
      if (getRiskRank(fallbackTrademark?.risk_level) <= getRiskRank(trademark?.risk_level)) {
        slogan = fallbackSlogan;
        trademark = fallbackTrademark;
      }
    }
  }

  return { slogan, trademark };
}

// ── Generation ───────────────────────────────────────────────
router.post("/generate/ideas", async (req: any, res) => {
  try {
    let result: any = null;
    const ideaAttempts = Math.max(1, Math.min(2, Number(req.body?.ideaAttempts || 2)));
    for (let attempt = 0; attempt < ideaAttempts; attempt += 1) {
      try {
        result = await DesignService.generateIdeas({ ...req.body, requestId: req.requestId });
        const ideas = Array.isArray(result)
          ? result
          : (Array.isArray(result?.ideas) ? result.ideas : []);
        const batchState = String(result?.batchAssessment?.state || "");
        if (attempt < ideaAttempts - 1 && (ideas.length === 0 || batchState === "thin")) {
          log("warn", "IDEAS", `Retrying live idea generation after weak batch (${ideas.length}, ${batchState || "unknown"}).`);
          await sleep(5000);
          continue;
        }
        break;
      } catch (error: any) {
        if (attempt >= ideaAttempts - 1 || !isRecoverableIdeaError(error)) throw error;
        log("warn", "IDEAS", `Retrying live idea generation after transient failure: ${error.message}`);
        await sleep(5000);
      }
    }
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.post("/generate/image", async (req: any, res) => {
  const startedAt = Date.now();
  const designId = Number(req.body?.designId);
  const model = String(req.body?.imageModel || "").trim() || "stored-default";
  try {
    log("info", "IMAGE", `Route start design ${Number.isFinite(designId) ? designId : "new"} model=${model} request=${req.requestId || "n/a"}`);
    const speedMode = getSpeedMode();
    if (speedMode === "batch") {
      const result = await DesignService.submitImageBatch({ ...req.body, requestId: req.requestId });
      emitDataUpdate({ designs: true, stats: true, reason: "batch_image_submitted" });
      triggerBatchPoll();
      log("info", "IMAGE", `Route queued design ${Number.isFinite(designId) ? designId : "new"} model=${model} ms=${Date.now() - startedAt}`);
      res.json({ success: true, ...result });
      return;
    }

    const result = await DesignService.generateImage({ ...req.body, requestId: req.requestId });
    emitDataUpdate({ stats: true, designs: true, reason: "design_image_generated" });
    log("info", "IMAGE", `Route done design ${Number.isFinite(designId) ? designId : "new"} model=${model} ms=${Date.now() - startedAt}`);
    if (typeof result === "string") {
      res.json({ success: true, imageUrl: result });
      return;
    }
    res.json({ success: true, ...result });
  } catch (error: any) {
    if (Number.isFinite(designId)) {
      emitDataUpdate({ stats: true, designs: true, reason: "design_image_generation_failed" });
    }
    log("error", "IMAGE", `Route fail design ${Number.isFinite(designId) ? designId : "new"} model=${model} ms=${Date.now() - startedAt} reason=${String(error?.message || error || "unknown").slice(0, 180)}`);
    res.status(500).json({ error: error.message });
  }
});

// ── Design Management ──────────────────────────────────────────
router.get("/designs/:id/final-image-prompt", (req, res) => {
  try {
    const designId = Number(req.params.id);
    if (!Number.isFinite(designId) || designId <= 0) {
      return res.status(400).json({ error: "Invalid design id" });
    }

    const promptMode = typeof req.query.promptMode === "string" ? req.query.promptMode : undefined;
    const aspectRatio = typeof req.query.aspectRatio === "string" ? req.query.aspectRatio : undefined;
    const result = DesignService.buildFinalImagePromptPreview({
      designId,
      promptMode,
      aspectRatio,
    });
    res.json({ success: true, ...result });
  } catch (error: any) {
    const message = error?.message || "Failed to build final image prompt";
    res.status(message === "Design not found" ? 404 : 500).json({ error: message });
  }
});

router.post("/designs", (req, res) => {
  try {
    const {
      keywordId,
      idea,
      niche_branch,
      commercial_angle,
      branch_family,
      buyer_hook,
      buyer_truth_used,
      humor_mechanism,
      purchase_reason,
      composition_layout,
      style,
      creative_direction,
      style_reason,
      prompt,
      originality_score = 0,
      trademark_risk = "Low",
      critic_score = null,
      brief_score = 0,
      // Phase 4.2 — optional critic verdict fields. All default to undefined
      // so existing callers (older API shape, manual UI saves) keep working;
      // automation passes them through from the idea generator.
      is_saturated,
      critic_improved_slogan,
      relatability_score,
      wearability_score,
      humor_naturalness_score,
      instant_clarity_score,
      competition_summary,
      selection_note,
    } = req.body;

    if (!keywordId || !idea || !prompt) {
      return res.status(400).json({ error: "keywordId, idea, and prompt are required" });
    }

    const keyword = db.prepare(`
      SELECT trend_id, phrase, niche_branch, commercial_angle, branch_family, buyer_hook, branch_sellability_score
      FROM keywords
      WHERE id = ?
      LIMIT 1
    `).get(keywordId) as any;

    // Phase 3.2 — trend-scoped fresh-idea dedupe.
    // Variant endpoints (POST /designs/variant, POST /designs/safer-variant)
    // intentionally re-use the slogan across styles and DO NOT pass through
    // this code path, so they keep working unchanged. We only block
    // identical (canonical) slogans within the SAME trend, which is where
    // duplicate "Empty Nest. Full Passport." rows came from.
    const sloganCanonical = canonicalizeSloganForDedupe(idea);
    if (sloganCanonical && keyword?.trend_id) {
      const duplicate = db.prepare(`
        SELECT d.id
        FROM designs d
        JOIN keywords k ON k.id = d.keyword_id
        WHERE k.trend_id = ?
          AND d.slogan_canonical = ?
          AND COALESCE(d.status, 'pending') != 'rejected'
        ORDER BY d.created_at ASC, d.id ASC
        LIMIT 1
      `).get(keyword.trend_id, sloganCanonical) as { id: number } | undefined;
      if (duplicate?.id) {
        log(
          "info",
          "DESIGNS",
          `Skipped duplicate slogan within trend ${keyword.trend_id} for keyword ${keywordId}: existing design ${duplicate.id}`,
        );
        // Volume-safe response: success=true, skipped=true. The automation
        // runner reads `success` and continues to the next idea instead of
        // treating this as a generation failure.
        return res.json({
          success: true,
          duplicate: true,
          skipped: true,
          existingId: duplicate.id,
        });
      }
    }

    // Phase 4.2 — coerce critic-verdict inputs into safe-for-INSERT shapes.
    // is_saturated is stored as INTEGER 0/1; missing => 0. Score fields are
    // numbers in [0,1] when present, otherwise null. Text fields are
    // null-on-empty.
    const persistIsSaturated = is_saturated === true || is_saturated === 1 ? 1 : 0;
    const numericOrNull = (value: any) => {
      if (value === undefined || value === null || value === "") return null;
      const numeric = Number(value);
      return Number.isFinite(numeric) ? numeric : null;
    };

    const result = db.prepare(`
      INSERT INTO designs (
        keyword_id, idea, niche_branch, commercial_angle, style, creative_direction,
        style_reason, prompt, composition_layout, status, originality_score, trademark_risk, critic_score,
        branch_family, buyer_hook, buyer_truth_used, humor_mechanism, purchase_reason, brief_score, slogan_canonical,
        is_saturated, critic_improved_slogan, relatability_score, wearability_score,
        humor_naturalness_score, instant_clarity_score, competition_summary, selection_note
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      keywordId,
      idea,
      niche_branch || keyword?.niche_branch || keyword?.phrase || null,
      commercial_angle || keyword?.commercial_angle || null,
      style || null,
      creative_direction || null,
      style_reason || null,
      prompt,
      composition_layout || null,
      originality_score || 0,
      trademark_risk || "Low",
      critic_score,
      branch_family || keyword?.branch_family || null,
      buyer_hook || keyword?.buyer_hook || null,
      normalizeOptionalText(buyer_truth_used),
      normalizeOptionalText(humor_mechanism),
      normalizeOptionalText(purchase_reason),
      brief_score || 0,
      sloganCanonical || null,
      persistIsSaturated,
      normalizeOptionalText(critic_improved_slogan),
      numericOrNull(relatability_score),
      numericOrNull(wearability_score),
      numericOrNull(humor_naturalness_score),
      numericOrNull(instant_clarity_score),
      normalizeOptionalText(competition_summary),
      normalizeOptionalText(selection_note)
    );

    const inserted = getDesignWithContext(Number(result.lastInsertRowid));

    log("info", "DESIGNS", `Saved design idea for keyword ${keywordId}`);
    emitDataUpdate({ stats: true, designs: true, reason: "design_saved" });
    res.json(inserted);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.post("/designs/manual-upload", async (req, res) => {
  let designId: number | null = null;
  try {
    const fileName = String(req.body?.fileName || "").trim();
    if (!fileName) {
      return res.status(400).json({ error: "fileName is required" });
    }

    const imageBase64 = String(req.body?.imageBase64 || "").trim();
    if (!imageBase64) {
      return res.status(400).json({ error: "imageBase64 is required" });
    }

    const idea = deriveManualUploadIdea(fileName, req.body?.idea);
    const prompt = normalizeOptionalText(req.body?.prompt) || MANUAL_UPLOAD_PROMPT;
    const productType = normalizeOptionalText(req.body?.productType);
    const style = normalizeOptionalText(req.body?.style) || MANUAL_UPLOAD_STYLE;
    const creativeDirection = normalizeOptionalText(req.body?.creative_direction) || "Manual uploaded design awaiting approval.";
    const branchFamily = normalizeOptionalText(req.body?.branch_family) || "Manual Upload";
    const buyerHook = normalizeOptionalText(req.body?.buyer_hook) || "Manual upload waiting for optional cleanup and approval.";

    const result = db.prepare(`
      INSERT INTO designs (
        keyword_id, idea, niche_branch, branch_family, buyer_hook, style,
        creative_direction, style_reason, prompt, aspect_ratio, status,
        originality_score, trademark_risk, brief_score, composition_layout
      )
      VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, '1:1', 'pending', ?, 'Low', ?, ?)
    `).run(
      idea,
      normalizeOptionalText(req.body?.niche_branch) || idea,
      branchFamily,
      buyerHook,
      style,
      creativeDirection,
      normalizeOptionalText(req.body?.style_reason) || "Manual upload routed into the normal approval workflow.",
      productType ? `${prompt}\nProduct type: ${productType}.` : prompt,
      Number(req.body?.originality_score ?? 0.5) || 0.5,
      Number(req.body?.brief_score ?? 0.5) || 0.5,
      normalizeOptionalText(req.body?.composition_layout),
    );

    designId = Number(result.lastInsertRowid);
    const design = getDesignWithContext(designId);
    await persistUploadedDesignImage(design, req.body);

    const inserted = getDesignWithContext(designId);
    emitDataUpdate({ stats: true, designs: true, reason: "design_manual_uploaded" });
    AutomationService.notifyManualImageUploaded(designId);
    log("info", "DESIGNS", `Manual design uploaded ${designId}`);
    res.json(inserted);
  } catch (error: any) {
    if (designId) {
      db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    }
    res.status(500).json({ error: error.message || "Failed to create manual upload design" });
  }
});

router.get("/designs", (req, res) => {
  const { keyword_id, status, limit = 50, offset = 0 } = req.query;
  let query = `${DESIGN_WITH_CONTEXT_SELECT} WHERE 1=1`;
  const params: any[] = [];

  if (keyword_id) {
    query += " AND d.keyword_id = ?";
    params.push(keyword_id);
  }
  if (status) {
    query += " AND d.status = ?";
    params.push(status);
  }

  query += " ORDER BY d.created_at DESC LIMIT ? OFFSET ?";
  params.push(parseInt(limit as string), parseInt(offset as string));

  const designs = (db.prepare(query).all(...params) as any[]).map(hydrateDesignRow);
  res.json(designs);
});

// Paginated Published Designs (Special horizontal list bottom).
// "Published History" only shows designs that ACTUALLY have at least one successful
// Printify draft — not every approved design in the gallery. The truth source is
// printify_jobs.template_results (a JSON array): a design counts as published when
// there's a complete job row with at least one entry whose `status === "success"`
// AND has a non-empty `product_id`. This matches the canonical check at
// services/printify/publishTargets.ts:40. We approximate the JSON inspection in SQL
// with two LIKE clauses against the stringified column — JSON.stringify writes
// `"status":"success"` and `"product_id":"…"` in a stable, whitespace-free form
// so the match is reliable in practice.
router.get("/designs/published", (req, res) => {
  const limit = parseInt(req.query.limit as string) || 50;
  const page = parseInt(req.query.page as string) || 1;
  const offset = (page - 1) * limit;

  const publishedFilter = `
    d.status = 'approved'
    AND d.exported_path IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM printify_jobs pj
      WHERE pj.design_id = d.id
        AND pj.status = 'complete'
        AND pj.template_results LIKE '%"status":"success"%'
        AND pj.template_results LIKE '%"product_id":%'
    )
  `;

  const designs = (db.prepare(`
    SELECT d.*, k.phrase as niche, COALESCE(d.niche_branch, k.niche_branch, k.phrase) as niche_branch,
           COALESCE(d.branch_family, k.branch_family) as branch_family,
           COALESCE(d.buyer_hook, k.buyer_hook) as buyer_hook,
           COALESCE(d.commercial_angle, k.commercial_angle) as commercial_angle,
           COALESCE(NULLIF(d.brief_score, 0), k.branch_sellability_score, 0) as brief_score,
           t.product_type as product_type
    FROM designs d
    LEFT JOIN keywords k ON k.id = d.keyword_id
    LEFT JOIN trends t ON t.id = k.trend_id
    WHERE ${publishedFilter}
    ORDER BY d.created_at DESC
    LIMIT ? OFFSET ?
  `).all(limit, offset) as any[]).map(hydrateDesignRow);

  const total = db.prepare(`
    SELECT COUNT(*) as count FROM designs d
    WHERE ${publishedFilter}
  `).get() as { count: number };

  res.json({
    designs,
    total: total.count,
    page,
    limit,
    hasMore: total.count > offset + designs.length
  });
});

router.post("/designs/variant", (req, res) => {
  try {
    const parentId = Number(req.body?.parentId);
    if (!Number.isFinite(parentId) || parentId <= 0) {
      return res.status(400).json({ error: "parentId is required" });
    }

    const parent = getDesignWithContext(parentId);
    if (!parent) {
      return res.status(404).json({ error: "Parent design not found" });
    }

    const variantStyle = pickDistinctVariantStyle(parent);
    const variantStyleReason = parent.style_reason
      ? `${parent.style_reason} Reimagine this variant in ${variantStyle} so it feels clearly different from the original ${parent.style || DEFAULT_SAFER_STYLE} treatment.`
      : `Use ${variantStyle} to create a clearly different visual treatment from the original ${parent.style || DEFAULT_SAFER_STYLE} version while keeping the same commercial hook.`;
    const variantPrompt = buildPrompt({
      slogan: parent.idea,
      visualDescription: parent.creative_direction || "Commercial POD bestseller",
      creative_direction: parent.creative_direction || "Commercial POD bestseller",
      style_reason: variantStyleReason,
      niche_branch: parent.niche_branch || parent.niche || null,
      commercial_angle: parent.commercial_angle || null,
      buyer_truth_used: parent.buyer_truth_used || null,
      humor_mechanism: parent.humor_mechanism || null,
      purchase_reason: parent.purchase_reason || null,
      product_type: parent.product_type || "t-shirt",
    }, variantStyle, {
      niche: parent.niche || parent.niche_branch || "General niche",
      productType: parent.product_type || "t-shirt",
    });

    // Phase 3.2 — variant flow is intentionally exempt from trend-scoped
    // dedupe (a variant IS a deliberate re-use of the same slogan with a
    // different style). We still write slogan_canonical for consistency so
    // the column is populated for every row.
    const variantSloganCanonical = canonicalizeSloganForDedupe(parent.idea);

    // Phase 4.2 — carry the parent's critic verdict into the variant. The
    // slogan IS the parent's slogan, so the verdict still applies. This
    // changes NO existing behavior; it just stops dropping the new columns
    // on the floor.
    const result = db.prepare(`
      INSERT INTO designs (
        keyword_id, idea, niche_branch, commercial_angle, style, creative_direction,
        style_reason, prompt, aspect_ratio, status, originality_score, trademark_risk,
        critic_score, composition_layout, branch_family, buyer_hook, buyer_truth_used, humor_mechanism, purchase_reason, brief_score, slogan_canonical,
        is_saturated, critic_improved_slogan, relatability_score, wearability_score,
        humor_naturalness_score, instant_clarity_score, competition_summary, selection_note
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      parent.keyword_id,
      parent.idea,
      parent.niche_branch || parent.niche || null,
      parent.commercial_angle || null,
      variantStyle,
      parent.creative_direction || null,
      variantStyleReason,
      variantPrompt,
      parent.aspect_ratio || "1:1",
      parent.originality_score || 0,
      parent.trademark_risk || "Low",
      parent.critic_score ?? null,
      parent.composition_layout || null,
      parent.branch_family || null,
      parent.buyer_hook || null,
      parent.buyer_truth_used || null,
      parent.humor_mechanism || null,
      parent.purchase_reason || null,
      parent.brief_score || 0,
      variantSloganCanonical || null,
      parent.is_saturated ? 1 : 0,
      parent.critic_improved_slogan || null,
      parent.relatability_score ?? null,
      parent.wearability_score ?? null,
      parent.humor_naturalness_score ?? null,
      parent.instant_clarity_score ?? null,
      parent.competition_summary || null,
      parent.selection_note || null
    );

    const variant = getDesignWithContext(Number(result.lastInsertRowid));
    log("info", "DESIGNS", `Created manual image variant ${variant.id} from parent ${parentId}`);
    emitDataUpdate({ stats: true, designs: true, reason: "design_variant_created" });
    res.json(variant);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.post("/designs/:id/safer-variant", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid design id" });
    }

    const source = getDesignWithContext(id);
    if (!source) {
      return res.status(404).json({ error: "Design not found" });
    }

    const style = String(req.body?.styleOverride || source.style || DEFAULT_SAFER_STYLE).trim() || DEFAULT_SAFER_STYLE;
    const plan = await buildSaferVariantPlan(source, style);
    const { slogan, trademark } = await finalizeSaferVariant(source, plan);
    const prompt = buildPrompt({
      slogan,
      visualDescription: source.creative_direction || "Commercial POD bestseller",
      creative_direction: plan.creative_direction || source.creative_direction || "Commercial POD bestseller",
      style_reason: source.style_reason || `Use ${style} to keep the design clear, commercially readable, and premium.`,
      niche_branch: source.niche_branch || source.niche || null,
      commercial_angle: source.commercial_angle || null,
      angle_reason: plan.angle_reason,
      buyer_truth_used: source.buyer_truth_used || null,
      humor_mechanism: source.humor_mechanism || null,
      purchase_reason: source.purchase_reason || null,
      product_type: source.product_type || "t-shirt",
    }, style, { niche: source.niche || source.niche_branch || "General niche", productType: source.product_type || "t-shirt" });

    // Phase 3.2 — safer-variant flow is also exempt from trend-scoped dedupe
    // (it deliberately rewrites a slogan to be safer; if the rewrite happens
    // to land on an existing slogan, that's still a legitimate user action).
    // We still write slogan_canonical for the new (rewritten) slogan.
    const saferSloganCanonical = canonicalizeSloganForDedupe(slogan);

    // Phase 4.2 — for safer variants the slogan is REWRITTEN, so the old
    // critic_improved_slogan and is_saturated flags don't apply to the new
    // line. We reset is_saturated to 0 and drop critic_improved_slogan, but
    // carry the numeric subscores forward as a best-effort baseline (they
    // were computed for a similar buyer / niche). This preserves existing
    // safer-variant behavior — the variant route still produces a row, just
    // with the new columns now populated honestly.
    const result = db.prepare(`
      INSERT INTO designs (
        keyword_id, idea, niche_branch, commercial_angle, style, creative_direction,
        style_reason, prompt, aspect_ratio, status, originality_score, trademark_risk,
        critic_score, composition_layout, branch_family, buyer_hook, buyer_truth_used, humor_mechanism, purchase_reason, brief_score, slogan_canonical,
        is_saturated, critic_improved_slogan, relatability_score, wearability_score,
        humor_naturalness_score, instant_clarity_score, competition_summary, selection_note
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      source.keyword_id,
      slogan,
      source.niche_branch || source.niche || null,
      source.commercial_angle || null,
      style,
      plan.creative_direction || source.creative_direction || null,
      source.style_reason || null,
      prompt,
      source.aspect_ratio || "1:1",
      source.originality_score || 0,
      trademark?.risk_level || "Low",
      source.critic_score ?? null,
      source.composition_layout || null,
      source.branch_family || null,
      source.buyer_hook || null,
      source.buyer_truth_used || null,
      source.humor_mechanism || null,
      source.purchase_reason || null,
      source.brief_score || 0,
      saferSloganCanonical || null,
      0,
      null,
      source.relatability_score ?? null,
      source.wearability_score ?? null,
      source.humor_naturalness_score ?? null,
      source.instant_clarity_score ?? null,
      source.competition_summary || null,
      source.selection_note || null
    );

    const design = getDesignWithContext(Number(result.lastInsertRowid));
    log("info", "DESIGNS", `Created safer similar variant ${design.id} from source ${id}`);
    emitDataUpdate({ stats: true, designs: true, reason: "safer_variant_created" });
    res.json({ design, trademark });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

router.post("/designs/:id/upload-image", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid design id" });
    }

    const design = getDesignWithContext(id);
    if (!design) {
      return res.status(404).json({ error: "Design not found" });
    }

    const { imageUrl } = await persistUploadedDesignImage(design, req.body, {
      preserveApprovedStatus: Boolean(req.body?.preserveApprovedStatus),
    });

    emitDataUpdate({ stats: true, designs: true, reason: "design_image_uploaded_manual" });
    AutomationService.notifyManualImageUploaded(id);
    log("info", "DESIGNS", `Manual image uploaded for design ${id}`);
    res.json({ success: true, imageUrl });
  } catch (error: any) {
    const message = error?.message || "Failed to upload manual image";
    const status = /required|empty|invalid/i.test(message) ? 400 : 500;
    res.status(status).json({ error: message });
  }
});

router.post("/designs/:id/approve", async (req, res) => {
  const { id } = req.params;
  try {
    const result = await DesignService.exportApprovedDesign(Number(id));
    db.prepare("UPDATE designs SET status = 'approved' WHERE id = ?").run(id);
    emitDataUpdate({ stats: true, designs: true, publishedDesigns: true, reason: "design_approved" });
    let automationResumed = false;
    let automationResumeError: string | null = null;
    try {
      automationResumed = await AutomationService.resumeAfterManualApproval(Number(id));
    } catch (resumeError: any) {
      automationResumeError = resumeError?.message || String(resumeError);
      log("warn", "AUTOMATION", `Manual-approval automation resume failed for design ${id}: ${automationResumeError}`);
    }
    res.json({ success: true, automationResumed, automationResumeError, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/designs/:id/reject", (req, res) => {
  db.prepare("UPDATE designs SET status = 'rejected' WHERE id = ?").run(req.params.id);
  emitDataUpdate({ stats: true, designs: true, publishedDesigns: true, reason: "design_rejected" });
  res.json({ success: true });
});

router.patch("/designs/:id", (req, res) => {
  const { refinement_text, composition_layout } = req.body;
  const { id } = req.params;
  
  if (refinement_text !== undefined) {
    db.prepare("UPDATE designs SET refinement_text = ? WHERE id = ?").run(refinement_text, id);
  }
  if (composition_layout !== undefined) {
    db.prepare("UPDATE designs SET composition_layout = ? WHERE id = ?").run(composition_layout, id);
  }

  emitDataUpdate({ designs: true, publishedDesigns: true, reason: "design_updated" });
  res.json({ success: true });
});

// Safely delete one design file from disk. Only files inside the project's data
// directories (approvedDesignsDir / uploadsDir) are touched. Anything else is
// refused — protects against accidentally unlinking unrelated files if a bad
// path ever lands in image_url/exported_path.
function safeDeleteDesignFile(filePath: string | null | undefined) {
  if (!filePath || typeof filePath !== "string") return;
  let absPath: string;
  try {
    const trimmed = filePath.split("?")[0].split("#")[0].trim();
    if (!trimmed) return;
    if (trimmed.startsWith("/approved/") || trimmed.startsWith("approved/")) {
      absPath = path.join(approvedDesignsDir, path.basename(trimmed));
    } else if (trimmed.startsWith("/generated/") || trimmed.startsWith("generated/")) {
      absPath = path.join(uploadsDir, path.basename(trimmed));
    } else if (path.isAbsolute(trimmed)) {
      absPath = path.resolve(trimmed);
    } else {
      absPath = path.resolve(trimmed);
    }
  } catch {
    return;
  }

  // Must be inside one of our two known design-file directories.
  const safeRoots = [path.resolve(approvedDesignsDir), path.resolve(uploadsDir)];
  const isInSafeDir = safeRoots.some((root) => absPath.startsWith(root + path.sep) || absPath === root);
  if (!isInSafeDir) {
    log("warn", "DESIGNS", `Refusing to delete file outside known data dirs: ${absPath}`);
    return;
  }

  try {
    if (fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
    }
  } catch (err: any) {
    // File-deletion failures should NOT block the DB cleanup — log and move on.
    log("warn", "DESIGNS", `Could not delete file ${absPath}: ${err?.message || err}`);
  }
}

// Full design deletion. Removes the row, the image file(s) from disk, related
// printify_jobs + batch_image_jobs, and any in-memory SEO preview cache for the
// design. Refuses to run if a publish job is currently active for the design
// (so we don't tear the design out from under a worker mid-job).
router.delete("/designs/:id", (req, res) => {
  const designId = Number(req.params.id);
  if (!Number.isFinite(designId) || designId <= 0) {
    return res.status(400).json({ error: "Invalid design ID" });
  }

  const design = db.prepare(
    "SELECT id, image_url, exported_path FROM designs WHERE id = ?"
  ).get(designId) as { id: number; image_url?: string; exported_path?: string } | undefined;

  if (!design) {
    return res.status(404).json({ error: "Design not found" });
  }

  // Block deletion if a publish job is in progress for this design — pulling
  // the design row out mid-flight would crash the worker. The user can either
  // wait for the job to finish/fail, or cancel the queue entry first.
  const activeJob = db.prepare(
    "SELECT id, status FROM printify_jobs WHERE design_id = ? AND status NOT IN ('complete', 'error', 'retried') LIMIT 1"
  ).get(designId) as { id: number; status: string } | undefined;
  if (activeJob) {
    return res.status(409).json({
      error: `This design has an active publish job (status: ${activeJob.status}). Wait for it to finish or fail, then try again.`,
      activeJobId: activeJob.id,
    });
  }

  // Image files: best-effort delete (we still proceed with DB cleanup if file is gone).
  safeDeleteDesignFile(design.image_url);
  safeDeleteDesignFile(design.exported_path);

  // Related rows: delete in reverse-FK order even though SQLite isn't enforcing FKs here.
  const batchDeleted = db.prepare("DELETE FROM batch_image_jobs WHERE design_id = ?").run(designId).changes;
  const jobsDeleted = db.prepare("DELETE FROM printify_jobs WHERE design_id = ?").run(designId).changes;
  const designDeleted = db.prepare("DELETE FROM designs WHERE id = ?").run(designId).changes;

  // Clear any cached SEO preview for this design — otherwise a re-uploaded design
  // with the same ID slot (rare but possible if SQLite recycles) could serve stale SEO.
  try {
    invalidateSeoPreviewCache(designId);
  } catch (err: any) {
    log("warn", "DESIGNS", `SEO cache invalidation skipped: ${err?.message || err}`);
  }

  log("info", "DESIGNS", `Deleted design ${designId}`, {
    designDeleted,
    jobsDeleted,
    batchDeleted,
  });

  emitDataUpdate({ stats: true, designs: true, publishedDesigns: true, reason: "design_deleted" });
  res.json({
    success: true,
    designId,
    removed: { design: designDeleted, jobs: jobsDeleted, batchJobs: batchDeleted },
  });
});

export default router;
