import fs from "fs";
import path from "path";
import { HarmBlockThreshold, HarmCategory, Modality } from "@google/genai";
import { db } from "../db.ts";
import { log } from "../logger.ts";
import { callGeminiWithRotation as callImageGemini, submitImageBatchJob } from "../gemini.ts";
import { processImage } from "../imagePipeline.ts";
import { uploadsDir, approvedDesignsDir } from "../paths.ts";
import { parseTrendMerchBrief, type TrendMerchBrief } from "../merchBrief.ts";
import { buildImagePromptVariants as buildImagePromptVariantsSupport } from "./imagePromptBuilder.ts";
import {
  loadImageBufferFromUrl as loadImageBufferFromUrlSupport,
  loadOriginalImageBufferFromUrl,
  saveOriginalImageNextTo,
  removeOriginalImageNextTo,
  normalizeGeneratedImageToPng,
} from "./imageSupport.ts";
import {
  buildImageExecutionPlan,
  reviewGeneratedImage,
  type ImageExecutionPlan,
  type ImageQualityReview,
} from "./imageQuality.ts";
import {
  applyVisionVerdict,
  consultVisionGate,
  shouldConsultVisionGate,
} from "./imageVisionGate.ts";
import { getStoredPromptMode } from "./promptMode.ts";
import { getStoredImageModel } from "../imageModel.ts";
import { normalizePromptMode, type PromptMode } from "../../src/constants/promptModes.ts";
import { normalizeGeminiImageModel, type GeminiImageModel } from "../../src/constants/geminiModels.ts";

const exportsDir = approvedDesignsDir;

type ImageGenerationContext = {
  designId: number | null;
  targetKeywordId: number | null;
  finalAspectRatio: string;
  prompt: string;
  promptVariants: string[];
  promptMode: PromptMode;
  displaySlogan: string;
  displayStyle: string;
  displayNiche: string;
  displayNicheBranch: string;
  displayBuyerPersona: string;
  displayCreativeDirection: string;
  displayProductType: string;
  displayBuyerHook: string;
  displayBuyerTruthUsed: string;
  displayHumorMechanism: string;
  displayPurchaseReason: string;
  executionPlan: ImageExecutionPlan;
  commercialAngleForPrompt?: string;
  commercialAngleReason?: string;
};

type GeneratedImageAttempt = {
  imageUrl: string;
  filePath: string;
  review: ImageQualityReview;
};

function shouldUseRepairAttempt(current: GeneratedImageAttempt, repair: GeneratedImageAttempt) {
  if (repair.review.state === "ready" && current.review.state !== "ready") return true;
  if (current.review.state === "broken" && repair.review.state !== "broken") return true;
  return repair.review.overallScore > current.review.overallScore;
}

function mergePromptMerchBriefs(
  trendBrief: TrendMerchBrief | null,
  keywordBrief: TrendMerchBrief | null,
): TrendMerchBrief | null {
  if (!trendBrief && !keywordBrief) return null;
  if (!trendBrief) return keywordBrief;
  if (!keywordBrief) return trendBrief;

  const mergedScore = Number((((trendBrief.briefScore || 0) * 0.4) + ((keywordBrief.briefScore || 0) * 0.6)).toFixed(3));

  return {
    ...trendBrief,
    ...keywordBrief,
    buyerRoles: [...new Set([...(keywordBrief.buyerRoles || []), ...(trendBrief.buyerRoles || [])])].slice(0, 4),
    emotionalHooks: [...new Set([...(keywordBrief.emotionalHooks || []), ...(trendBrief.emotionalHooks || [])])].slice(0, 4),
    identityHooks: [...new Set([...(keywordBrief.identityHooks || []), ...(trendBrief.identityHooks || [])])].slice(0, 4),
    phraseLanes: [...new Set([...(keywordBrief.phraseLanes || []), ...(trendBrief.phraseLanes || [])])].slice(0, 5),
    visualLanes: [...new Set([...(keywordBrief.visualLanes || []), ...(trendBrief.visualLanes || [])])].slice(0, 5),
    keywordSeeds: [...new Set([...(keywordBrief.keywordSeeds || []), ...(trendBrief.keywordSeeds || [])])].slice(0, 6),
    giftAngles: [...new Set([...(keywordBrief.giftAngles || []), ...(trendBrief.giftAngles || [])])].slice(0, 4),
    humorAngles: [...new Set([...(keywordBrief.humorAngles || []), ...(trendBrief.humorAngles || [])])].slice(0, 4),
    buyerTensions: [...new Set([...(keywordBrief.buyerTensions || []), ...(trendBrief.buyerTensions || [])])].slice(0, 3),
    insiderJokes: [...new Set([...(keywordBrief.insiderJokes || []), ...(trendBrief.insiderJokes || [])])].slice(0, 3),
    giftMoments: [...new Set([...(keywordBrief.giftMoments || []), ...(trendBrief.giftMoments || [])])].slice(0, 3),
    purchaseTriggers: [...new Set([...(keywordBrief.purchaseTriggers || []), ...(trendBrief.purchaseTriggers || [])])].slice(0, 3),
    thumbnailHooks: [...new Set([...(keywordBrief.thumbnailHooks || []), ...(trendBrief.thumbnailHooks || [])])].slice(0, 3),
    commercialModes: [...new Set([...(keywordBrief.commercialModes || []), ...(trendBrief.commercialModes || [])])].slice(0, 4),
    humorModes: [...new Set([...(keywordBrief.humorModes || []), ...(trendBrief.humorModes || [])])].slice(0, 4),
    visualMetaphors: [...new Set([...(keywordBrief.visualMetaphors || []), ...(trendBrief.visualMetaphors || [])])].slice(0, 4),
    shirtTests: [...new Set([...(keywordBrief.shirtTests || []), ...(trendBrief.shirtTests || [])])].slice(0, 4),
    thumbnailTests: [...new Set([...(keywordBrief.thumbnailTests || []), ...(trendBrief.thumbnailTests || [])])].slice(0, 4),
    humorIntensityDefault: keywordBrief.humorIntensityDefault || trendBrief.humorIntensityDefault,
    weirdnessCeiling: keywordBrief.weirdnessCeiling || trendBrief.weirdnessCeiling,
    copyGuardrails: [...new Set([...(keywordBrief.copyGuardrails || []), ...(trendBrief.copyGuardrails || [])])].slice(0, 4),
    avoidList: [...new Set([...(keywordBrief.avoidList || []), ...(trendBrief.avoidList || [])])].slice(0, 4),
    recommendedStyle: keywordBrief.recommendedStyle || trendBrief.recommendedStyle,
    coreBuyerWorld: keywordBrief.coreBuyerWorld || trendBrief.coreBuyerWorld,
    briefScore: mergedScore,
    sourceMode: keywordBrief.sourceMode || trendBrief.sourceMode,
  };
}

export function serializeImageQualityReview(review: ImageQualityReview | null) {
  return review ? JSON.stringify({
    overallScore: review.overallScore,
    state: review.state,
    reasons: review.reasons,
  }) : null;
}

export function appendRepairPrompt(promptVariants: string[], rawPrompt: string, repairPrompt: string) {
  const repairBlock = String(repairPrompt || "").trim();
  if (!repairBlock) {
    return { promptVariants, rawPrompt };
  }
  return {
    promptVariants: promptVariants.map((variant) => `${variant}\n\n${repairBlock}`.trim()),
    rawPrompt: `${rawPrompt}\n\n${repairBlock}`.trim(),
  };
}

export async function removeFileIfExists(filePath: string) {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch {
    // ignore orphan cleanup errors
  }
  // Also clean up the *_original.png companion so discarded retry attempts
  // don't leave orphan originals on disk.
  removeOriginalImageNextTo(filePath);
}

export async function requestImagePng(promptVariants: string[], rawPrompt: string, aspectRatio: string, imageModel: GeminiImageModel = getStoredImageModel()) {
  return callImageGemini(async (ai) => {
    const generateWithModel = async (promptText: string) => ai.models.generateContent({
      model: imageModel,
      contents: { parts: [{ text: promptText }] },
      config: {
        responseModalities: [Modality.IMAGE],
        imageConfig: { aspectRatio: aspectRatio as any },
        safetySettings: [
          { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
          { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
          { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
          { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
        ],
      },
    });

    const hasImageData = (response: any): boolean => {
      const parts = response.candidates?.[0]?.content?.parts || [];
      const textParts = parts.filter((part: any) => part.text).map((part: any) => part.text).join(" ");
      if (textParts.toLowerCase().includes("<!doctype") || textParts.toLowerCase().includes("<html")) {
        log("error", "IMAGE", "AI returned HTML error page instead of image");
        return false;
      }
      return parts.some((part: any) => part.inlineData?.data);
    };

    let response = await generateWithModel(promptVariants[0]);
    if (!hasImageData(response)) {
      log("info", "IMAGE", `Attempt 1 returned no image (${response.candidates?.[0]?.finishReason}). Trying fallback 2...`);
      response = await generateWithModel(promptVariants[1]);
    }
    if (!hasImageData(response)) {
      log("info", "IMAGE", `Attempt 2 returned no image (${response.candidates?.[0]?.finishReason}). Trying fallback 3...`);
      response = await generateWithModel(promptVariants[2]);
    }
    if (!hasImageData(response)) {
      log("info", "IMAGE", "Attempt 3 returned no image. Trying repair-safe raw prompt as last resort...");
      response = await generateWithModel(rawPrompt);
    }

    const parts = response.candidates?.[0]?.content?.parts || [];
    let base64Data = "";

    for (const part of parts) {
      if (!part.inlineData?.data) continue;
      const testBuffer = Buffer.from(part.inlineData.data.substring(0, 100), "base64");
      const decoded = testBuffer.toString("utf8");
      if (decoded.toLowerCase().includes("<!doctype") || decoded.toLowerCase().includes("<html")) {
        log("error", "IMAGE", "Inline data decoded to HTML - rejecting corrupted response");
        continue;
      }
      base64Data = part.inlineData.data;
      break;
    }

    if (!base64Data) {
      throw new Error("All image generation attempts failed - no valid image data returned");
    }

    const buffer = Buffer.from(base64Data, "base64");
    return normalizeGeneratedImageToPng(buffer, "AI image generation");
  });
}

export async function renderReviewedImageAttempt(context: ImageGenerationContext, promptVariants: string[], rawPrompt: string) {
  const buffer = await requestImagePng(promptVariants, rawPrompt, context.finalAspectRatio);
  const sanitizedNiche = context.displayNiche.toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "").substring(0, 50);
  const fileName = `${sanitizedNiche}_${context.designId || "new"}_${Date.now()}.png`;
  const filePath = path.join(uploadsDir, fileName);

  // Persist the raw Gemini PNG so export/deep-clean can re-process from the
  // pristine source instead of stacking destructive passes on the already-
  // processed gallery image.
  saveOriginalImageNextTo(filePath, buffer);

  await processImage(buffer, {
    aspectRatio: context.finalAspectRatio,
    exportPath: filePath,
    cleanupMode: "solid-white",
  });

  const pixelReview = await reviewGeneratedImage({
    imagePath: filePath,
    productType: context.displayProductType,
    style: context.displayStyle,
    slogan: context.displaySlogan,
    executionPlan: context.executionPlan,
  });

  // LLM vision "soft second opinion" gate: only consulted when the pixel
  // heuristics already flagged the image as weak_review or broken. On a
  // ready verdict we skip the LLM entirely (saves quota). The gate can
  // upgrade a non-ready verdict to ready if the LLM judges the image
  // shippable, or annotate the reasons when it concurs. Any failure
  // (timeout, quota, parse error) falls back to the pixel verdict
  // unchanged — never blocks the pipeline.
  let review = pixelReview;
  if (shouldConsultVisionGate(pixelReview)) {
    const visionResult = await consultVisionGate({
      imagePath: filePath,
      productType: context.displayProductType,
      style: context.displayStyle,
      slogan: context.displaySlogan,
      pixelReview,
    });
    review = applyVisionVerdict(pixelReview, visionResult);
  }

  return {
    imageUrl: `/generated/${fileName}`,
    filePath,
    review,
  } as GeneratedImageAttempt;
}

export function persistDesignImageOutcome(params: {
  designId: number;
  imageUrl: string | null;
  aspectRatio: string;
  review: ImageQualityReview | null;
  retryCount: number;
  status?: string;
  backgroundEditorApplied?: boolean;
}) {
  db.prepare(`
    UPDATE designs
    SET image_url = ?,
        status = ?,
        aspect_ratio = ?,
        image_quality_state = ?,
        image_quality_score = ?,
        image_quality_review_json = ?,
        image_quality_retry_count = ?,
        background_editor_applied = ?
    WHERE id = ?
  `).run(
    params.imageUrl,
    params.status || "pending",
    params.aspectRatio,
    params.review?.state || null,
    params.review?.overallScore ?? 0,
    serializeImageQualityReview(params.review),
    params.retryCount,
    params.backgroundEditorApplied ? 1 : 0,
    params.designId,
  );
}

function buildImageFailureReason(error: unknown) {
  const message = String((error as any)?.message || error || "").toLowerCase();
  if (message.includes("timed out after")) return "Gemini timed out.";
  if (message.includes("no valid image data") || message.includes("returned no image")) return "Gemini returned no image.";
  if (message.includes("rate limited") || message.includes("quota")) return "Gemini rate limited.";
  if (message.includes("invalid") && message.includes("key")) return "Gemini key failed.";
  return "Image generation failed.";
}

function persistDesignImageFailure(params: {
  designId: number;
  aspectRatio: string;
  reason: string;
}) {
  db.prepare(`
    UPDATE designs
    SET status = 'pending',
        aspect_ratio = ?,
        image_quality_state = 'broken',
        image_quality_score = 0,
        image_quality_review_json = ?,
        image_quality_retry_count = 0
    WHERE id = ?
  `).run(
    params.aspectRatio,
    serializeImageQualityReview({
      overallScore: 0,
      state: "broken",
      reasons: [params.reason],
      repairPrompt: "",
    }),
    params.designId,
  );
}

function getImagePromptLengthMeta(prompt: string, promptVariants: string[]) {
  return {
    raw: String(prompt || "").length,
    primary: String(promptVariants?.[0] || "").length,
    fallback2: String(promptVariants?.[1] || "").length,
    fallback3: String(promptVariants?.[2] || "").length,
  };
}

export function resolveImageGenerationContext(params: any): ImageGenerationContext {
  const {
    designId,
    prompt: manualPrompt,
    niche,
    keyword,
    style,
    trend_id,
    keyword_id,
    trendId,
    keywordId,
    aspectRatio,
  } = params;
  const promptMode = normalizePromptMode(params.promptMode || getStoredPromptMode());
  const normalizedDesignId = Number.isFinite(Number(designId)) ? Number(designId) : null;
  const requestedTrendId = trendId ?? trend_id;
  const requestedKeywordId = keywordId ?? keyword_id;
  let finalAspectRatio = aspectRatio || "1:1";

  let prompt = String(manualPrompt || "").trim();
  let targetKeywordId = requestedKeywordId;
  let displaySlogan = params.slogan || params.title || params.idea || "";
  let displayStyle = style || "";
  let displayNiche = niche || keyword || "";
  let displayNicheBranch = params.nicheBranch || params.niche_branch || "";
  let displayBuyerPersona = params.buyerPersona || params.buyer_persona || "";
  let displayBuyerHook = params.buyerHook || params.buyer_hook || "";
  let displayBuyerTruthUsed = params.buyerTruthUsed || params.buyer_truth_used || "";
  let displayHumorMechanism = params.humorMechanism || params.humor_mechanism || "";
  let displayPurchaseReason = params.purchaseReason || params.purchase_reason || "";
  let displayCreativeDirection = "";
  let displayProductType = params.productType || params.product_type || "t-shirt";
  let compositionLayout = params.composition_layout || null;
  let refinementText = params.refinement_text || null;
  let visualLanes: string[] = [];
  let humorAngles: string[] = [];
  let emotionalHooks: string[] = [];
  let buyerTensions: string[] = [];
  let insiderJokes: string[] = [];
  let giftMoments: string[] = [];
  let purchaseTriggers: string[] = [];
  let thumbnailHooks: string[] = [];
  let commercialModes: string[] = [];
  let humorModes: string[] = [];
  let visualMetaphors: string[] = [];
  let shirtTests: string[] = [];
  let thumbnailTests: string[] = [];
  let humorIntensityDefault: "safe" | "strong" | "weird" | undefined;
  let weirdnessCeiling: string | undefined;
  let commercialAngleForPrompt = params.commercial_angle || params.commercialAngle || "";
  let commercialAngleReason = params.commercial_angle_reason || params.commercialAngleReason || "";
  let promptBrief = null as ReturnType<typeof parseTrendMerchBrief>;

  if (normalizedDesignId) {
    const design = db.prepare("SELECT * FROM designs WHERE id = ?").get(normalizedDesignId) as any;
    if (!design) throw new Error("Design not found");
    prompt = prompt || design.prompt;
    targetKeywordId = targetKeywordId || design.keyword_id;
    finalAspectRatio = aspectRatio || design.aspect_ratio || "1:1";
    displaySlogan = design.idea || displaySlogan;
    displayStyle = design.style || displayStyle;
    displayNiche = design.niche || displayNiche;
    displayNicheBranch = design.niche_branch || displayNicheBranch;
    displayBuyerHook = design.buyer_hook || displayBuyerHook;
    displayBuyerTruthUsed = design.buyer_truth_used || displayBuyerTruthUsed;
    displayHumorMechanism = design.humor_mechanism || displayHumorMechanism;
    displayPurchaseReason = design.purchase_reason || displayPurchaseReason;
    displayCreativeDirection = design.creative_direction || "";
    displayProductType = design.product_type || displayProductType;
    compositionLayout = compositionLayout || design.composition_layout || null;
    refinementText = refinementText || design.refinement_text || null;
    commercialAngleForPrompt = commercialAngleForPrompt || design.commercial_angle || "";
  }

  let styleGuide = "";
  if (requestedTrendId || targetKeywordId) {
    const trend = requestedTrendId
      ? db.prepare("SELECT topic, visual_style_guide, buyer_persona, product_type, merch_brief_json FROM trends WHERE id = ?").get(requestedTrendId)
      : db.prepare(`
          SELECT
            t.topic,
            t.visual_style_guide,
            t.buyer_persona,
            t.product_type,
            t.merch_brief_json,
            k.phrase,
            k.niche_branch,
            k.commercial_angle,
            k.commercial_angle_reason,
            k.buyer_hook,
            k.trend_merch_brief_json
          FROM trends t
          JOIN keywords k ON k.trend_id = t.id
          WHERE k.id = ?
        `).get(targetKeywordId);
    if ((trend as any)?.visual_style_guide) styleGuide = `STYLE:\n${(trend as any).visual_style_guide}`;
    if (!displayNiche && (trend as any)?.phrase) displayNiche = (trend as any).phrase;
    if (!displayNiche && (trend as any)?.topic) displayNiche = (trend as any).topic;
    // P19: keyword-level fields are more specific - always prefer them over design-level fields.
    // niche_branch and buyer_hook on trend row = keyword columns when queried via keyword_id join.
    if ((trend as any)?.niche_branch) displayNicheBranch = (trend as any).niche_branch;
    if (!displayNicheBranch && (trend as any)?.phrase) displayNicheBranch = (trend as any).phrase;
    if ((trend as any)?.buyer_hook) displayBuyerPersona = (trend as any).buyer_hook;
    if (!displayBuyerPersona && (trend as any)?.buyer_persona) displayBuyerPersona = (trend as any).buyer_persona;
    if ((trend as any)?.buyer_hook) displayBuyerHook = (trend as any).buyer_hook;
    if ((trend as any)?.product_type) displayProductType = (trend as any).product_type;
    if ((trend as any)?.commercial_angle) {
      commercialAngleForPrompt = (trend as any).commercial_angle;
    }
    if ((trend as any)?.commercial_angle_reason) {
      commercialAngleReason = (trend as any).commercial_angle_reason;
    }

    const trendBrief = parseTrendMerchBrief((trend as any)?.merch_brief_json);
    const keywordBrief = parseTrendMerchBrief((trend as any)?.trend_merch_brief_json);
    promptBrief = mergePromptMerchBriefs(trendBrief, keywordBrief);
    if (promptBrief) {
      visualLanes = Array.isArray(promptBrief.visualLanes) ? promptBrief.visualLanes : [];
      humorAngles = Array.isArray(promptBrief.humorAngles) ? promptBrief.humorAngles : [];
      emotionalHooks = Array.isArray(promptBrief.emotionalHooks) ? promptBrief.emotionalHooks : [];
      buyerTensions = Array.isArray(promptBrief.buyerTensions) ? promptBrief.buyerTensions : [];
      insiderJokes = Array.isArray(promptBrief.insiderJokes) ? promptBrief.insiderJokes : [];
      giftMoments = Array.isArray(promptBrief.giftMoments) ? promptBrief.giftMoments : [];
      purchaseTriggers = Array.isArray(promptBrief.purchaseTriggers) ? promptBrief.purchaseTriggers : [];
      thumbnailHooks = Array.isArray(promptBrief.thumbnailHooks) ? promptBrief.thumbnailHooks : [];
      commercialModes = Array.isArray(promptBrief.commercialModes) ? promptBrief.commercialModes : [];
      humorModes = Array.isArray(promptBrief.humorModes) ? promptBrief.humorModes : [];
      visualMetaphors = Array.isArray(promptBrief.visualMetaphors) ? promptBrief.visualMetaphors : [];
      shirtTests = Array.isArray(promptBrief.shirtTests) ? promptBrief.shirtTests : [];
      thumbnailTests = Array.isArray(promptBrief.thumbnailTests) ? promptBrief.thumbnailTests : [];
      humorIntensityDefault = ["safe", "strong", "weird"].includes(String(promptBrief.humorIntensityDefault))
        ? (String(promptBrief.humorIntensityDefault) as any)
        : undefined;
      weirdnessCeiling = promptBrief.weirdnessCeiling;
    }
  }

  const usedStylesInRun = Array.isArray(params.usedStylesInRun)
    ? params.usedStylesInRun
        .map((value: any) => String(value || "").trim())
        .filter(Boolean)
    : [];

  const executionPlan = buildImageExecutionPlan({
    productType: displayProductType,
    slogan: displaySlogan,
    style: displayStyle,
    niche: displayNiche,
    nicheBranch: displayNicheBranch,
    buyerPersona: displayBuyerPersona,
    buyerHook: displayBuyerHook,
    commercialAngle: commercialAngleForPrompt,
    commercialAngleReason,
    compositionLayout,
    usedStylesInRun,
    merchBrief: promptBrief,
  });

  const promptVariants = buildImagePromptVariantsSupport({
    prompt,
    styleGuide,
    aspectRatio: finalAspectRatio,
    productType: displayProductType,
    slogan: displaySlogan,
    style: displayStyle,
    niche: displayNiche,
    nicheBranch: displayNicheBranch || undefined,
    buyerPersona: displayBuyerPersona || undefined,
    creativeDirection: displayCreativeDirection,
    compositionLayout,
    refinementText,
    visualLanes,
    humorAngles,
    emotionalHooks,
    commercialAngle: commercialAngleForPrompt || undefined,
    usedStylesInRun,
    executionPlan,
    recommendedStyle: promptBrief?.recommendedStyle,
    primaryPhraseLane: executionPlan.primaryPhraseLane,
    buyerRoleFocus: executionPlan.buyerRoleFocus,
    copyGuardrails: promptBrief?.copyGuardrails || [],
    visualAvoids: promptBrief?.avoidList || [],
    commercialAngleReason: commercialAngleReason || undefined,
    commercialMode: commercialModes[0] || undefined,
    humorMode: humorModes[0] || undefined,
    humorIntensity: humorIntensityDefault,
    buyerTension: buyerTensions[0] || undefined,
    insiderTruth: insiderJokes[0] || undefined,
    giftTrigger: giftMoments[0] || undefined,
    purchaseTrigger: purchaseTriggers[0] || undefined,
    thumbnailHook: thumbnailHooks[0] || undefined,
    shirtTest: shirtTests[0] || undefined,
    thumbnailTest: thumbnailTests[0] || undefined,
    visualMetaphor: visualMetaphors[0] || undefined,
    weirdnessCeiling,
    buyerTruthUsed: displayBuyerTruthUsed || undefined,
    humorMechanism: displayHumorMechanism || undefined,
    purchaseReason: displayPurchaseReason || undefined,
    promptMode,
  });

  return {
    designId,
    targetKeywordId,
    finalAspectRatio,
    prompt,
    promptVariants,
    promptMode,
    displaySlogan,
    displayStyle,
    displayNiche,
    displayNicheBranch,
    displayBuyerPersona,
    displayCreativeDirection,
    displayProductType,
    displayBuyerHook,
    displayBuyerTruthUsed,
    displayHumorMechanism,
    displayPurchaseReason,
    executionPlan,
    commercialAngleForPrompt: commercialAngleForPrompt || undefined,
    commercialAngleReason: commercialAngleReason || undefined,
  };
}

export function buildFinalImagePromptPreview(params: any) {
  const context = resolveImageGenerationContext(params);
  return {
    designId: context.designId,
    promptMode: context.promptMode,
    aspectRatio: context.finalAspectRatio,
    basePrompt: context.prompt,
    finalPrompt: context.promptVariants[0] || context.prompt,
    fallbackPrompts: context.promptVariants.slice(1),
    promptLengths: {
      basePrompt: context.prompt.length,
      finalPrompt: (context.promptVariants[0] || context.prompt).length,
      fallbackPrompts: context.promptVariants.slice(1).map((prompt) => prompt.length),
    },
  };
}

export async function exportApprovedDesign(designId: number) {
  const designInfo = db.prepare(`
    SELECT d.*, k.phrase as main_keyword, k.trend_id, t.topic as trend_topic
    FROM designs d
    LEFT JOIN keywords k ON d.keyword_id = k.id
    LEFT JOIN trends t ON k.trend_id = t.id
    WHERE d.id = ?
  `).get(designId) as any;

  if (!designInfo?.image_url) throw new Error("No image to export");

  // The user explicitly does NOT want a second background-removal pass on
  // approve — the gallery image (already cleaned at generation time) is what
  // they previewed and approved. Re-running cleanup here was damaging the
  // artwork. So: load the gallery image directly and use 'preserve' mode
  // (resize + metadata stamp only). The pristine *_original.png stays on
  // disk so the gallery's manual "deep clean" button can still re-process
  // from the source when the user explicitly wants aggressive cleanup.
  const galleryBuffer = loadImageBufferFromUrlSupport(designInfo.image_url);
  if (!galleryBuffer || galleryBuffer.length < 5000) {
    throw new Error("Image buffer missing or too small");
  }
  const buffer = galleryBuffer;
  // Track whether a pristine original exists so we can mirror it next to the
  // approved file (gallery deep-clean still works on /approved/ URLs).
  const originalBuffer = loadOriginalImageBufferFromUrl(designInfo.image_url);

  let sanitizedKeyword = "design";
  if (designInfo?.main_keyword) {
    sanitizedKeyword = designInfo.main_keyword.toLowerCase()
      .replace(/\s+/g, "_")
      .replace(/[^a-z0-9_]/g, "")
      .substring(0, 60);
  }

  const fileName = `${sanitizedKeyword}_${designId}_${Math.floor(Date.now() / 1000)}.png`;
  const exportPath = path.join(exportsDir, fileName);
  const publicApprovedPath = `/approved/${fileName}`;

  const metadata = {
    niche: designInfo?.main_keyword || "General",
    trend_topic: designInfo?.trend_topic || "General",
    main_keyword: designInfo?.main_keyword || "General",
    design_concept: designInfo?.idea || "General",
    design_style: designInfo?.style || "General",
    trend_id: designInfo?.trend_id || 0,
    keyword_id: designInfo?.keyword_id || 0,
    generated_at: new Date().toISOString(),
    system: "POD Design AI",
  };

  await processImage(buffer, {
    aspectRatio: designInfo?.aspect_ratio || "1:1",
    metadata,
    exportPath,
    // 'preserve' = no background removal. The gallery image was already
    // cleaned at generation time; this just resizes + adds metadata for
    // export. If a buyer wants a more aggressive cleanup, they can use the
    // gallery's "Deep Clean" button which re-processes from the pristine
    // original via deepCleanImage().
    cleanupMode: "preserve",
  });

  // Mirror the pristine source next to the approved file so the gallery
  // deep-clean button on /approved/ URLs still has a clean source to re-
  // process from. Without this, an approved design loses access to the
  // optional aggressive cleanup path.
  if (originalBuffer) {
    saveOriginalImageNextTo(exportPath, originalBuffer);
  }

  db.prepare("UPDATE designs SET exported_path = ?, image_url = ? WHERE id = ?").run(exportPath, publicApprovedPath, designId);
  log("info", "DESIGNS", `Design ${designId} processed and exported to ${publicApprovedPath}`);

  return { exported: true, publicApprovedPath };
}

export async function generateImage(params: any) {
  const generationStartedAt = Date.now();
  const generationContext = resolveImageGenerationContext(params);
  const imageModel = normalizeGeminiImageModel(params.imageModel || params.image_model || getStoredImageModel());
  const promptLengths = getImagePromptLengthMeta(generationContext.prompt, generationContext.promptVariants);
  log(
    "info",
    "IMAGE",
    `Start design ${generationContext.designId || "new"} model=${imageModel} mode=${generationContext.promptMode} aspect=${generationContext.finalAspectRatio} chars=${promptLengths.primary}/${promptLengths.fallback2}/${promptLengths.fallback3}`,
  );

  const useImageQualityGate = process.env.YERLA_DISABLE_IMAGE_QUALITY_GATE !== "1";
  try {
    if (useImageQualityGate) {
      const qualityContext = generationContext;
      const firstReviewedAttempt = await renderReviewedImageAttempt(
        qualityContext,
        qualityContext.promptVariants,
        qualityContext.prompt,
      );

      let finalReviewedAttempt = firstReviewedAttempt;
      let retryCount = 0;

      if (firstReviewedAttempt.review.state !== "ready") {
        retryCount = 1;
        const repairedPromptSet = appendRepairPrompt(
          qualityContext.promptVariants,
          qualityContext.prompt,
          firstReviewedAttempt.review.repairPrompt,
        );
        try {
          const repairAttempt = await renderReviewedImageAttempt(
            qualityContext,
            repairedPromptSet.promptVariants,
            repairedPromptSet.rawPrompt,
          );
          if (shouldUseRepairAttempt(firstReviewedAttempt, repairAttempt)) {
            finalReviewedAttempt = repairAttempt;
            await removeFileIfExists(firstReviewedAttempt.filePath);
          } else {
            await removeFileIfExists(repairAttempt.filePath);
            log("info", "IMAGE", `Repair attempt for design ${qualityContext.designId || "new"} scored lower than the first image; keeping the first flagged image.`);
          }
        } catch (error: any) {
          if (firstReviewedAttempt.review.state === "weak_review") {
            finalReviewedAttempt = {
              ...firstReviewedAttempt,
              review: {
                ...firstReviewedAttempt.review,
                reasons: [
                  ...firstReviewedAttempt.review.reasons,
                  `Repair retry could not finish: ${String(error?.message || error || "unknown error")}`.trim(),
                ].slice(0, 5),
              },
            };
            log("warn", "IMAGE", `Repair retry failed for design ${qualityContext.designId || "new"}; keeping first weak-review image.`);
          } else {
            finalReviewedAttempt = {
              ...firstReviewedAttempt,
              review: {
                ...firstReviewedAttempt.review,
                reasons: [
                  ...firstReviewedAttempt.review.reasons,
                  `Repair retry could not finish: ${String(error?.message || error || "unknown error")}`.trim(),
                ].slice(0, 5),
              },
            };
            log("warn", "IMAGE", `Repair retry failed for design ${qualityContext.designId || "new"}; keeping first flagged image.`);
          }
        }
      }

      if (qualityContext.designId) {
        persistDesignImageOutcome({
          designId: qualityContext.designId,
          imageUrl: finalReviewedAttempt.imageUrl,
          aspectRatio: qualityContext.finalAspectRatio,
          review: finalReviewedAttempt.review,
          retryCount,
        });
      }

      log(
        "info",
        "IMAGE",
        `Done design ${qualityContext.designId || "new"} model=${imageModel} state=${finalReviewedAttempt.review.state} retry=${retryCount} ms=${Date.now() - generationStartedAt}`,
      );

      return {
        imageUrl: finalReviewedAttempt.imageUrl,
        imageQualityState: finalReviewedAttempt.review.state,
        imageQualityScore: finalReviewedAttempt.review.overallScore,
        imageQualityReasons: finalReviewedAttempt.review.reasons,
      };
    }

    const {
      designId,
      finalAspectRatio,
      prompt,
      promptVariants,
      displayNiche,
    } = generationContext;

    const result = await callImageGemini(async (ai) => {
      const generateWithModel = async (promptText: string) => ai.models.generateContent({
        model: imageModel,
        contents: { parts: [{ text: promptText }] },
        config: {
          responseModalities: [Modality.IMAGE],
          imageConfig: { aspectRatio: finalAspectRatio as any },
          safetySettings: [
            { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
            { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
            { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
            { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH },
          ],
        },
      });

      const hasImageData = (response: any): boolean => {
        const parts = response.candidates?.[0]?.content?.parts || [];
        const textParts = parts.filter((part: any) => part.text).map((part: any) => part.text).join(" ");
        if (textParts.toLowerCase().includes("<!doctype") || textParts.toLowerCase().includes("<html")) {
          log("error", "IMAGE", "AI returned HTML error page instead of image");
          return false;
        }
        return parts.some((part: any) => part.inlineData?.data);
      };

      let response = await generateWithModel(promptVariants[0]);

      if (!hasImageData(response)) {
        log("info", "IMAGE", `Attempt 1 returned no image (${response.candidates?.[0]?.finishReason}). Trying fallback 2...`);
        response = await generateWithModel(promptVariants[1]);
      }

      if (!hasImageData(response)) {
        log("info", "IMAGE", `Attempt 2 returned no image (${response.candidates?.[0]?.finishReason}). Trying fallback 3...`);
        response = await generateWithModel(promptVariants[2]);
      }

      if (!hasImageData(response)) {
        log("info", "IMAGE", "Attempt 3 returned no image. Trying raw prompt as last resort...");
        response = await generateWithModel(prompt);
      }

      const parts = response.candidates?.[0]?.content?.parts || [];
      let base64Data = "";

      for (const part of parts) {
        if (!part.inlineData?.data) continue;

        const testBuffer = Buffer.from(part.inlineData.data.substring(0, 100), "base64");
        const decoded = testBuffer.toString("utf8");
        if (decoded.toLowerCase().includes("<!doctype") || decoded.toLowerCase().includes("<html")) {
          log("error", "IMAGE", "Inline data decoded to HTML - rejecting corrupted response");
          continue;
        }

        base64Data = part.inlineData.data;
        break;
      }

      if (!base64Data) throw new Error("All 4 image generation attempts failed - no valid image data returned");

      const buffer = await normalizeGeneratedImageToPng(Buffer.from(base64Data, "base64"), "AI image generation");
      const sanitizedNiche = displayNiche.toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "").substring(0, 50);
      const fileName = `${sanitizedNiche}_${designId || "new"}_${Date.now()}.png`;
      const filePath = path.join(uploadsDir, fileName);

      saveOriginalImageNextTo(filePath, buffer);
      await processImage(buffer, { aspectRatio: finalAspectRatio, exportPath: filePath, cleanupMode: "solid-white" });
      return `/generated/${fileName}`;
    });

    if (designId) {
      db.prepare("UPDATE designs SET image_url = ?, status = 'pending', aspect_ratio = ? WHERE id = ?").run(result, finalAspectRatio, designId);
    }

    log(
      "info",
      "IMAGE",
      `Done design ${designId || "new"} model=${imageModel} state=ready retry=0 ms=${Date.now() - generationStartedAt}`,
    );

    return result;
  } catch (error: any) {
    const reason = buildImageFailureReason(error);
    if (generationContext.designId) {
      persistDesignImageFailure({
        designId: generationContext.designId,
        aspectRatio: generationContext.finalAspectRatio,
        reason,
      });
    }
    log(
      "warn",
      "IMAGE",
      `Fail design ${generationContext.designId || "new"} model=${imageModel} mode=${generationContext.promptMode} ms=${Date.now() - generationStartedAt} reason=${reason} raw=${String(error?.message || error || "unknown").slice(0, 180)}`,
    );

    if (generationContext.designId) {
      return {
        imageUrl: null,
        imageQualityState: "broken" as const,
        imageQualityScore: 0,
        imageQualityReasons: [reason],
      };
    }

    throw error;
  }
}

export async function submitImageBatch(params: any) {
  const useImageQualityGate = process.env.YERLA_DISABLE_IMAGE_QUALITY_GATE !== "1";
  if (useImageQualityGate) {
    const qualityContext = resolveImageGenerationContext(params);

    if (!qualityContext.designId) {
      throw new Error("Batch image submission requires an existing design.");
    }

    const qualityImageModel = normalizeGeminiImageModel(params.imageModel || params.image_model || getStoredImageModel());
    const qualityBatchJobId = await submitImageBatchJob({
      prompt: qualityContext.promptVariants[0],
      aspectRatio: qualityContext.finalAspectRatio,
      imageModel: qualityImageModel,
    });

    db.prepare(`
      INSERT INTO batch_image_jobs (
        design_id,
        automation_run_id,
        batch_job_id,
        status
      ) VALUES (?, ?, ?, 'pending')
    `).run(
      qualityContext.designId,
      Number.isFinite(Number(params.automationRunId)) ? Number(params.automationRunId) : null,
      qualityBatchJobId,
    );

    db.prepare(`
      UPDATE designs
      SET status = 'batch_queued',
          aspect_ratio = ?,
          image_quality_state = NULL,
          image_quality_score = 0,
          image_quality_review_json = NULL,
          image_quality_retry_count = 0
      WHERE id = ?
    `).run(qualityContext.finalAspectRatio, qualityContext.designId);

    log("info", "IMAGE", `Queued design ${qualityContext.designId} for remote batch image generation (${qualityContext.displayNiche || "design"})`);
    return { queued: true, batchJobId: qualityBatchJobId, designId: qualityContext.designId, imageUrl: null };
  }

  const {
    designId,
    finalAspectRatio,
    promptVariants,
    displayNiche,
  } = resolveImageGenerationContext(params);

  if (!designId) {
    throw new Error("Batch image submission requires an existing design.");
  }

  const fallbackImageModel = normalizeGeminiImageModel(params.imageModel || params.image_model || getStoredImageModel());
  const batchJobId = await submitImageBatchJob({
    prompt: promptVariants[0],
    aspectRatio: finalAspectRatio,
    imageModel: fallbackImageModel,
  });

  db.prepare(`
    INSERT INTO batch_image_jobs (
      design_id,
      automation_run_id,
      batch_job_id,
      status
    ) VALUES (?, ?, ?, 'pending')
  `).run(
    designId,
    Number.isFinite(Number(params.automationRunId)) ? Number(params.automationRunId) : null,
    batchJobId,
  );

  db.prepare(`
    UPDATE designs
    SET status = 'batch_queued',
        aspect_ratio = ?
    WHERE id = ?
  `).run(finalAspectRatio, designId);

  log("info", "IMAGE", `Queued design ${designId} for remote batch image generation (${displayNiche || "design"})`);
  return { queued: true, batchJobId, designId, imageUrl: null };
}

export async function finalizeBatchImage(
  batchJobDbId: number,
  designId: number,
  imageBase64: string,
  aspectRatio: string,
  displayNiche: string,
) {
  const useImageQualityGate = process.env.YERLA_DISABLE_IMAGE_QUALITY_GATE !== "1";
  if (useImageQualityGate) {
    const qualityBuffer = await normalizeGeneratedImageToPng(Buffer.from(imageBase64, "base64"), "Batch API image");

    const qualityContext = resolveImageGenerationContext({ designId, aspectRatio });
    const qualitySanitizedNiche = String(displayNiche || qualityContext.displayNiche || "design")
      .toLowerCase()
      .replace(/\s+/g, "_")
      .replace(/[^a-z0-9_]/g, "")
      .substring(0, 50);
    const qualityFileName = `${qualitySanitizedNiche}_${designId}_${Date.now()}.png`;
    const qualityFilePath = path.join(uploadsDir, qualityFileName);

    saveOriginalImageNextTo(qualityFilePath, qualityBuffer);
    await processImage(qualityBuffer, { aspectRatio, exportPath: qualityFilePath, cleanupMode: "solid-white" });
    const qualityImageUrl = `/generated/${qualityFileName}`;
    const qualityPixelReview = await reviewGeneratedImage({
      imagePath: qualityFilePath,
      productType: qualityContext.displayProductType,
      style: qualityContext.displayStyle,
      slogan: qualityContext.displaySlogan,
      executionPlan: qualityContext.executionPlan,
    });

    // LLM vision second-opinion for the batch path. Mirrors the
    // renderReviewedImageAttempt logic so manual generation and batch
    // generation apply the same hybrid quality gate. Only consulted when
    // pixel heuristics flagged the image; ready verdicts skip the LLM
    // call. Any failure falls back to the pixel verdict unchanged.
    let qualityReview = qualityPixelReview;
    if (shouldConsultVisionGate(qualityPixelReview)) {
      const visionResult = await consultVisionGate({
        imagePath: qualityFilePath,
        productType: qualityContext.displayProductType,
        style: qualityContext.displayStyle,
        slogan: qualityContext.displaySlogan,
        pixelReview: qualityPixelReview,
      });
      qualityReview = applyVisionVerdict(qualityPixelReview, visionResult);
    }
    const currentDesignQuality = db.prepare(`
      SELECT image_quality_retry_count
      FROM designs
      WHERE id = ?
      LIMIT 1
    `).get(designId) as any;
    const currentRetryCount = Number(currentDesignQuality?.image_quality_retry_count || 0);

    persistDesignImageOutcome({
      designId,
      imageUrl: qualityImageUrl,
      aspectRatio,
      review: qualityReview,
      retryCount: currentRetryCount,
    });

    db.prepare(`
      UPDATE batch_image_jobs
      SET status = 'completed',
          completed_at = CURRENT_TIMESTAMP,
          error_message = NULL
      WHERE id = ?
    `).run(batchJobDbId);

    log("info", "IMAGE", `Finalized batch image for design ${designId} with quality state ${qualityReview.state}`);
    return {
      state: qualityReview.state,
      imageUrl: qualityImageUrl,
      review: qualityReview,
    };
  }

  const buffer = await normalizeGeneratedImageToPng(Buffer.from(imageBase64, "base64"), "Batch API image");

  const sanitizedNiche = String(displayNiche || "design")
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .substring(0, 50);
  const fileName = `${sanitizedNiche}_${designId}_${Date.now()}.png`;
  const filePath = path.join(uploadsDir, fileName);

  saveOriginalImageNextTo(filePath, buffer);
  await processImage(buffer, { aspectRatio, exportPath: filePath, cleanupMode: "solid-white" });
  const imageUrl = `/generated/${fileName}`;

  db.prepare(`
    UPDATE designs
    SET image_url = ?,
        status = 'pending',
        aspect_ratio = ?
    WHERE id = ?
  `).run(imageUrl, aspectRatio, designId);

  db.prepare(`
    UPDATE batch_image_jobs
    SET status = 'completed',
        completed_at = CURRENT_TIMESTAMP,
        error_message = NULL
    WHERE id = ?
  `).run(batchJobDbId);

  log("info", "IMAGE", `Finalized batch image for design ${designId}`);
  return imageUrl;
}

export async function deepCleanImage(designId: number) {
  const design = db.prepare("SELECT * FROM designs WHERE id = ?").get(designId) as any;
  if (!design?.image_url) throw new Error("No image to clean");

  // Prefer the pristine *_original.png so deep-clean does not stack a second
  // destructive pass on an already-cleaned image. Fall back to the current
  // gallery image only for legacy designs that predate original-preservation.
  const originalBuffer = loadOriginalImageBufferFromUrl(design.image_url);
  const buffer = originalBuffer || loadImageBufferFromUrlSupport(design.image_url);
  if (!buffer) throw new Error("Could not load image buffer");

  const fileName = design.image_url.split("/").pop();
  const filePath = path.join(uploadsDir, fileName);

  // This will run the Triple-Engine Precision Pipeline (processImage)
  await processImage(buffer, {
    aspectRatio: design.aspect_ratio || "1:1",
    exportPath: filePath,
    cleanupMode: "precision",
  });

  log("info", "DESIGNS", `Design ${designId} deep cleaned using Triple-Engine Pipeline${originalBuffer ? " from pristine source" : ""}`);
  return design.image_url;
}

export async function deepCleanImageByUrl(imageUrl: string) {
  const originalBuffer = loadOriginalImageBufferFromUrl(imageUrl);
  const buffer = originalBuffer || loadImageBufferFromUrlSupport(imageUrl);
  if (!buffer) throw new Error("Could not load image buffer");

  const fileName = imageUrl.split("/").pop();
  const filePath = path.join(uploadsDir, fileName);

  // This will run the Triple-Engine Precision Pipeline (processImage)
  await processImage(buffer, {
    aspectRatio: "1:1", // Default for unapproved ideas
    exportPath: filePath,
    cleanupMode: "precision",
  });

  log("info", "DESIGNS", `Image at ${imageUrl} deep cleaned using Triple-Engine Pipeline${originalBuffer ? " from pristine source" : ""}`);
  return imageUrl;
}
