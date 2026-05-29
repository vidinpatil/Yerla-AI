import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import sharp from "sharp";
import axios from "axios";
import { clearBrightBackgroundThreshold, clearEdgeConnectedBackground, clearSmallIslands, processImage } from "../services/imagePipeline.ts";
import { normalizeGeneratedImageToPng } from "../services/design/imageSupport.ts";
import { normalizePrintifyMockups, selectDefaultVariantIdFromMockups } from "../services/printifyMockups.ts";
import { calculateVariantPrice, resolveTemplateCost } from "../services/printifyPricing.ts";
import {
  assessTopicQuality,
  assessTrendBatch,
  computeBroadScanSellProbability,
  computeEvidenceQuality,
  computeKeywordExpansionReadiness,
  normalizeBuyerPersona,
  normalizeSourceLabel as normalizeResearchSourceLabel,
} from "../services/researchQualifiers.ts";
import {
  buildBroadSearchTarget,
  buildTopicFreshnessGuidance,
  buildTopicFreshnessProfile,
  dedupeTopicList,
  normalizeSearchTopic,
  scoreTopicFreshnessPenalty,
  selectBestTrendResults,
} from "../services/researchService.ts";
import { shouldRunLowResultTrendRescue } from "../services/research/ranking.ts";
import { isRecoverableResearchError } from "../services/research/broadScan.ts";
import { validateTopicGrammar } from "../services/research/validators.ts";
import {
  assessIdeaBatch,
  buildFallbackBriefs,
  computeBuyerTruthReadinessScore,
  computeCommercialSignalScore,
  computeHumorNaturalnessScore,
  computeInstantClarityScore,
  computeRelatabilityScore,
  computeStyleFitScore,
  computeTextRenderReadinessScore,
  computeWearabilityScore,
  getAiishSloganBlacklistPromptText,
  getTextRenderRiskLevel,
  getIdeaSortScore,
  normalizeBrief,
  normalizeIdeaCandidate,
  rankIdeaCandidates,
} from "../services/designHelpers.ts";
import { buildCommercialBriefPrompt } from "../services/design/briefBuilder.ts";
import { getCommercialAngleLabel, normalizeCommercialAngle } from "../src/constants/commercialAngles.ts";
import {
  assessKeywordBatch,
  isWeakCreativeSeedKeyword,
  isWeakCreativeSeedPhrase,
  normalizeKeywordRecord,
  normalizeFreeText,
  containsBrandRisk,
  diversifyKeywordOrder,
} from "../services/keywordHelpers.ts";
import { computeLegacyTrendQualification, normalizeTrendRecord } from "../services/trendHelpers.ts";
import { buildImagePromptVariants } from "../services/design/imagePromptBuilder.ts";
import { buildImageExecutionPlan, reviewGeneratedImage } from "../services/design/imageQuality.ts";
import { applyVisionVerdict, shouldConsultVisionGate } from "../services/design/imageVisionGate.ts";
import {
  buildIdeaGenerationPrompt,
  filterGenericMerchFillerIdeas,
  enrichIdeaWithMatchedBrief,
  filterSaturatedIdeas,
  resolveCreativeIdeaPromptContext,
} from "../services/design/ideaGeneration.ts";
import { buildEditedPngName, dataUrlToBase64Payload, hexToRgb, rgbToHex } from "../src/features/backgroundEditor/backgroundEditorUtils.ts";
import {
  applySmartProtectionPath,
  floodFillProtectionMask,
  refineEdgePixels,
  removeHaloPixels,
} from "../src/features/backgroundEditor/backgroundEditorAlgorithms.ts";
import { resolveExportScale } from "../src/features/backgroundEditor/backgroundEditorExport.ts";
import {
  assessKeywordBatchUi,
  assessTrendBatchUi,
  getBatchStatePresentation,
  getBranchPresentation,
  getConceptPresentation,
  getTrendQualification,
  normalizeFractionLike,
  normalizePercentLike,
} from "../src/utils/marketUi.ts";
import { getKeywordCardPresentation } from "../src/features/keywords/keywordsPresentation.ts";
import { getGalleryDetailImageState } from "../src/features/gallery/galleryHelpers.ts";
import { parsePersistedStorageValue } from "../src/store/useStore.ts";
import { inspectMerchBriefHealth } from "../scripts/repair_corrupt_merch_briefs.ts";
import { safeJsonParse, withRetry } from "../services/utils.ts";
import { approvedDesignsDir, uploadsDir } from "../services/paths.ts";

function parsePositiveInt(value: unknown, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function parseIdList(value: unknown) {
  return String(value || "")
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((id) => Number.isInteger(id) && id > 0);
}

function resolvePreviewSmokeOptions(env: Record<string, string | undefined>) {
  return {
    dbPath: env.PRINTIFY_PREVIEW_DB_PATH || path.join(process.cwd(), "data", "pod_system.db"),
    requestedStoreIds: parseIdList(env.PRINTIFY_PREVIEW_STORE_IDS),
    requestedTemplateIds: parseIdList(env.PRINTIFY_PREVIEW_TEMPLATE_IDS),
    maxJobs: parsePositiveInt(env.PRINTIFY_PREVIEW_MAX_JOBS, 5),
    fetchTimeoutMs: parsePositiveInt(env.PRINTIFY_PREVIEW_FETCH_TIMEOUT_MS, 10000),
    maxResults: parsePositiveInt(env.PRINTIFY_PREVIEW_MAX_RESULTS, 3),
    dbOnly: env.PRINTIFY_PREVIEW_DB_ONLY === "1",
  };
}

function resolveIdeaReviewOptions(env: Record<string, string | undefined>) {
  return {
    keywordId: parsePositiveInt(env.IDEA_REVIEW_KEYWORD_ID, 0),
    niche: env.IDEA_REVIEW_NICHE || "",
    productType: env.IDEA_REVIEW_PRODUCT_TYPE || "t-shirt",
    isGiftable: env.IDEA_REVIEW_IS_GIFTABLE === "1",
    outDir: env.IDEA_REVIEW_OUT_DIR || path.join(process.cwd(), "generated", "idea-review"),
    briefTimeoutMs: parsePositiveInt(env.IDEA_REVIEW_BRIEF_TIMEOUT_MS, 20000),
    ideaTimeoutMs: parsePositiveInt(env.IDEA_REVIEW_IDEA_TIMEOUT_MS, 45000),
    researchTimeoutMs: parsePositiveInt(env.IDEA_REVIEW_RESEARCH_TIMEOUT_MS, 20000),
    skipResearch: env.IDEA_REVIEW_SKIP_RESEARCH === "1",
  };
}

function buildIdeaReviewMarkdown(snapshot: any) {
  const lines = [
    "# Idea Review Snapshot",
    "",
    "## Summary",
    JSON.stringify(snapshot.summary || {}, null, 2),
    "",
    "## Briefs",
    JSON.stringify(snapshot.briefs || [], null, 2),
    "",
    "## Normalized Ideas",
    JSON.stringify(snapshot.normalizedIdeas || [], null, 2),
    "",
    "## Raw Response",
    String(snapshot.rawResponseText || ""),
  ];
  return lines.join("\n");
}

function resolveStoreIdForResult(result: any, templates: any[], selectedStores: any[]) {
  const directStoreId = Number(result?.store_id || 0);
  if (directStoreId > 0) return directStoreId;
  const templateId = Number(result?.template_id || 0);
  const templateStoreId = Number(templates.find((template) => Number(template.id) === templateId)?.store_id || 0);
  if (templateStoreId > 0) return templateStoreId;
  return selectedStores.length === 1 ? Number(selectedStores[0]?.id || 0) : 0;
}

function parseTemplateResults(job: any) {
  try {
    const parsed = JSON.parse(String(job?.template_results || "[]"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function resolveScopedResults(job: any, templates: any[], selectedStores: any[], requestedStoreIds: number[], requestedTemplateIds: number[], maxResults: number) {
  return parseTemplateResults(job)
    .filter((result) => String(result?.status || "").toLowerCase() === "success")
    .filter((result) => {
      const templateId = Number(result?.template_id || 0);
      const storeId = resolveStoreIdForResult(result, templates, selectedStores);
      return (!requestedTemplateIds.length || requestedTemplateIds.includes(templateId))
        && (!requestedStoreIds.length || requestedStoreIds.includes(storeId));
    })
    .slice(0, maxResults);
}

function buildPreviewSmokeCandidates(recentJobs: any[], templates: any[], stores: any[], requestedStoreIds: number[], requestedTemplateIds: number[], maxJobs: number, maxResults: number) {
  return recentJobs
    .slice(0, maxJobs)
    .map((job) => {
      const scopedResults = resolveScopedResults(job, templates, stores, requestedStoreIds, requestedTemplateIds, maxResults);
      const hasProductId = Boolean(String(job?.printify_product_id || "").trim());
      return {
        job,
        scopedResults,
        resolvableCount: hasProductId ? scopedResults.length : 0,
      };
    })
    .sort((a, b) => b.resolvableCount - a.resolvableCount || Number(b.job?.id || 0) - Number(a.job?.id || 0));
}

function resolveFullSmokeMode(env: Record<string, string | undefined>) {
  return {
    livePrintify: env.SMOKE_ENABLE_LIVE_PRINTIFY === "1",
    liveAi: env.SMOKE_ENABLE_LIVE_AI === "1",
    fetchTimeoutMs: parsePositiveInt(env.SMOKE_FETCH_TIMEOUT_MS, 30000),
    livePrintifyTimeoutMs: parsePositiveInt(env.SMOKE_LIVE_PRINTIFY_TIMEOUT_MS, 120000),
    liveAiTimeoutMs: parsePositiveInt(env.SMOKE_LIVE_AI_TIMEOUT_MS, 120000),
  };
}
import { buildThumbnailSourcePath, buildThumbnailTargetPath, startYerlaServer } from "../server.ts";
import {
  buildBlueprintImageFallbackMockups,
  extractMockupViews,
  extractPrintAreas,
  maskApiKey,
  parseStoredJson,
  serializeJsonField,
  toArray,
} from "../routes/printify.ts";
import { buildConfigResponse } from "../routes/printifySupport.ts";
import {
  BACKUP_APP_NAME,
  buildFullResetPreview,
  FULL_RESET_CONFIRMATION,
  FULL_RESET_TABLES,
  LEGACY_BACKUP_APPS,
  isAcceptedBackupApp,
  isPathWithinDataRoot,
  serializeJsonField as serializeSystemJsonField,
} from "../routes/system.ts";
import { buildBackupPayload, restoreBackupPayload } from "../routes/systemSupport.ts";
import {
  buildSeoPreviewCacheKey,
  getCachedSeoPreview,
  invalidateSeoPreviewCache,
  setCachedSeoPreview,
} from "../services/printify/seoPreviewCache.ts";
import {
  buildInspireKeywordScores,
  buildInspireVisualStyleGuide,
  canonicalizeTopic,
  estimateGiftingPotential,
  getInspireAnalysisConfidence,
  getRiskRank,
  normalizeInspiredIdea,
} from "../routes/inspire.ts";
import { ensureInspireKeywordContext, resolveInspireApprovedPaths } from "../routes/inspireSupport.ts";
import { reconcileInspireIdeasWithDesigns } from "../src/features/inspire/inspireHelpers.ts";
import {
  buildRecoverableKeywordFallbackResult,
  buildKeywordExpansionGuidance,
  curateKeywordBatchForQuality,
  synthesizeCoverageKeywordFallbacks,
} from "../routes/keywords.ts";
import {
  deriveShopperSearchRoot,
  formatCoverageBucketsForPrompt,
  isPoisonedKeywordPhrase,
  normalizeKeywordCandidates,
} from "../routes/keywordsPlanner.ts";
import {
  classifyGeminiKeyErrorMessage,
  isPlaceholderGeminiKey,
} from "../routes/keys.ts";
import { buildPrompt } from "../src/constants/styleGuide.ts";
import { sortKeywordsByChance, sortTrendsByChance } from "../src/store/slices/dataSlice.ts";
import {
  buildBulkImageSummary,
  getBulkImageConcurrencyLimit,
  runBulkImageGenerationQueue,
  selectPendingImageDesigns,
} from "../src/store/dataSliceHelpers/bulkImageGeneration.ts";
import { getProductProfile, normalizeProductType } from "../src/constants/productProfiles.ts";
import { fetchWithRetry } from "../src/utils/fetchWithRetry.ts";
import { createApiKey } from "../services/apiKeyAuth.ts";
import { db } from "../services/db.ts";
import { pollBatchJob, submitImageBatchJob } from "../services/gemini.ts";
import { JobQueue, JobStatus } from "../services/jobQueue.ts";
import {
  getPipelineTelemetrySummary,
  incrementPipelineMetric,
  resetPipelineTelemetryForTests,
} from "../services/pipelineTelemetry.ts";
import { inspectPrintifyToken, normalizeSeoContentForListing, PrintifyService } from "../services/printifyService.ts";
import { buildSeoDesignFacts } from "../services/printify/seoContext.ts";
import { buildSeoIntentPack } from "../services/printify/seoIntentPack.ts";
import { normalizeSeoOverridesForTemplates } from "../services/printify/seoOverrides.ts";
import { buildProductDescription, collectTemplateScopedPublishedSeoRows, normalizeStoredMockupIds, resolvePublishPlacementConfig, resolveSeoProductContext } from "../services/printify/support.ts";
import {
  getAutomationImageHeadroom,
  getAutomationTargetGoal,
  rankAutomationTrendCandidates,
  sanitizeAutomationSettings,
  selectAutomationIdea,
  shouldStopForImageTarget,
} from "../services/automationService.ts";
import { AUTOMATION_IMAGE_TIMEOUT_MS } from "../services/automation/execution.ts";
import { parseStoredTrendSelection } from "../services/automation/state.ts";
import {
  buildFallbackTrendMerchBrief,
  buildMerchBriefPromptBlock,
  chunkMerchBriefItems,
  getTrendMerchBriefState,
  MERCH_BRIEF_GENERATION_CHUNK_SIZE,
  parseTrendMerchBrief,
  shouldReuseTrendMerchBrief,
} from "../services/merchBrief.ts";
import {
  detectPoisonedBriefContent,
  deriveTopicFirstCoreBuyerWorld,
  validateCoreBuyerWorld,
} from "../services/merchBrief/core.ts";
import { canonicalizeSloganForDedupe } from "../services/utils.ts";
import {
  matchAiBriefItemsToInputs,
  topicSimilarity,
} from "../services/merchBrief/generation.ts";
import { buildBuyerTruthHumorBlock, buildKeywordMerchRulesBlock } from "../src/constants/merchPromptRules.ts";
import { DesignService } from "../services/designService.ts";

const runLiveKeywordSmoke =
  process.argv.includes("--live-keyword-smoke") ||
  fs.existsSync(path.join(process.cwd(), "tests", ".run-live-keyword-smoke"));
const TEST_TINY_PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+NMJkAAAAASUVORK5CYII=";

function writePrintifyTestImage(fileName: string) {
  const fullPath = path.join(uploadsDir, fileName);
  fs.writeFileSync(fullPath, Buffer.from(TEST_TINY_PNG_BASE64, "base64"));
  return {
    fileName,
    fullPath,
    imageUrl: `/generated/${fileName}`,
  };
}

function createPrintifyTestStore(params: {
  name: string;
  marketplace?: "generic" | "etsy" | "amazon";
  apiKey?: string;
  shopId?: string;
  shopName?: string;
  isActive?: boolean;
  isDefault?: boolean;
}) {
  const result = db.prepare(`
    INSERT INTO printify_stores (
      name, api_key, shop_id, shop_name, marketplace, is_active, is_default, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
  `).run(
    params.name,
    params.apiKey || "test-printify-token",
    params.shopId || `shop-${Date.now()}`,
    params.shopName || `${params.name} Shop`,
    params.marketplace || "generic",
    params.isActive === false ? 0 : 1,
    params.isDefault === true ? 1 : 0,
  );
  return Number(result.lastInsertRowid);
}

function createPrintifyTestTemplate(params: {
  storeId: number;
  name: string;
  blueprintId: number;
  providerId: number;
  placement?: string;
}) {
  const result = db.prepare(`
    INSERT INTO printify_templates (
      store_id, name, blueprint_id, print_provider_id, variant_ids, mockup_ids,
      price_markup, design_settings, placement, placement_preset, manual_costs,
      base_cost, is_active, aspect_ratio, updated_at
    ) VALUES (?, ?, ?, ?, '[]', '[]', '{"type":"margin","value":40}', '{"x":0.5,"y":0.5,"scale":0.95}',
      ?, 'large_front', '{}', 1500, 1, '1:1', CURRENT_TIMESTAMP)
  `).run(
    params.storeId,
    params.name,
    params.blueprintId,
    params.providerId,
    params.placement || "front",
  );
  return Number(result.lastInsertRowid);
}

function createPrintifyTestDesign(params: {
  idea: string;
  imageUrl: string;
  status?: string;
  style?: string;
  nicheBranch?: string;
}) {
  const result = db.prepare(`
    INSERT INTO designs (
      keyword_id, idea, niche_branch, commercial_angle, style, prompt,
      image_url, status, originality_score, trademark_risk
    ) VALUES (NULL, ?, ?, 'gifting', ?, 'Create a premium POD design', ?, ?, 0.7, 'Low')
  `).run(
    params.idea,
    params.nicheBranch || "test niche branch",
    params.style || "Clean Typography",
    params.imageUrl,
    params.status || "approved",
  );
  return Number(result.lastInsertRowid);
}

function testClearEdgeConnectedBackground() {
  const width = 5;
  const height = 5;
  const data = new Uint8Array(width * height * 4);

  const setPixel = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    const idx = (y * width + x) * 4;
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = a;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      setPixel(x, y, 255, 255, 255, 255);
    }
  }

  setPixel(1, 1, 0, 0, 0, 255);
  setPixel(2, 1, 0, 0, 0, 255);
  setPixel(3, 1, 0, 0, 0, 255);
  setPixel(1, 2, 0, 0, 0, 255);
  setPixel(3, 2, 0, 0, 0, 255);
  setPixel(1, 3, 0, 0, 0, 255);
  setPixel(2, 3, 0, 0, 0, 255);
  setPixel(3, 3, 0, 0, 0, 255);
  setPixel(2, 2, 255, 255, 255, 255);

  clearEdgeConnectedBackground(data, width, height, [{ r: 255, g: 255, b: 255 }], 15);

  const alphaAt = (x: number, y: number) => data[(y * width + x) * 4 + 3];

  assert.equal(alphaAt(0, 0), 0);
  assert.equal(alphaAt(4, 4), 0);
  assert.equal(alphaAt(2, 2), 255);
  assert.equal(alphaAt(1, 1), 255);
}

function testProtectedBackgroundMask() {
  const width = 5;
  const height = 5;
  const data = new Uint8Array(width * height * 4);

  const setPixel = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    const idx = (y * width + x) * 4;
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = a;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      setPixel(x, y, 255, 255, 255, 255);
    }
  }

  setPixel(2, 2, 30, 30, 30, 255);
  const protect = new Set<number>([2 + (2 * width)]);

  clearEdgeConnectedBackground(data, width, height, [{ r: 255, g: 255, b: 255 }], 8, [], protect);
  clearSmallIslands(data, width, height, [{ r: 255, g: 255, b: 255 }], 8, 20, protect);

  const centerAlpha = data[((2 * width) + 2) * 4 + 3];
  const cornerAlpha = data[3];

  assert.equal(centerAlpha, 255);
  assert.equal(cornerAlpha, 0);
}

function testClearBrightBackgroundThreshold() {
  const data = new Uint8Array([
    250, 250, 250, 255,
    210, 210, 210, 255,
    40, 40, 40, 255,
  ]);

  clearBrightBackgroundThreshold(data, 240);

  assert.equal(data[3], 0);
  assert.equal(data[7], 255);
  assert.equal(data[11], 255);
}

async function testGenerationCleanupRemovesWhiteButKeepsInteriorLightDetail() {
  const width = 40;
  const height = 40;
  const data = Buffer.alloc(width * height * 4, 255);
  const setPixel = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    const idx = ((y * width) + x) * 4;
    data[idx] = r;
    data[idx + 1] = g;
    data[idx + 2] = b;
    data[idx + 3] = a;
  };

  for (let y = 10; y < 30; y++) {
    for (let x = 10; x < 30; x++) {
      setPixel(x, y, 20, 20, 20);
    }
  }
  for (let y = 18; y < 23; y++) {
    for (let x = 18; x < 23; x++) {
      setPixel(x, y, 248, 248, 248);
    }
  }

  const input = await sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
  const output = await processImage(input, {
    targetWidth: width,
    targetHeight: height,
    aspectRatio: "1:1",
    cleanupMode: "generation",
  });
  const { data: outputData, info } = await sharp(output).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const cornerAlpha = outputData[3];
  let preservedLightPixels = 0;

  for (let i = 0; i < info.width * info.height; i++) {
    const idx = i * 4;
    if (
      outputData[idx] > 235 &&
      outputData[idx + 1] > 235 &&
      outputData[idx + 2] > 235 &&
      outputData[idx + 3] > 200
    ) {
      preservedLightPixels++;
    }
  }

  assert.equal(cornerAlpha, 0);
  assert.ok(preservedLightPixels > 0, "generation cleanup should preserve light details that are enclosed by artwork");
}

async function testGeneratedJpegNormalizesToPng() {
  const jpegBuffer = await sharp({
    create: {
      width: 8,
      height: 8,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .jpeg()
    .toBuffer();

  assert.equal(jpegBuffer.slice(0, 3).toString("hex"), "ffd8ff");

  const pngBuffer = await normalizeGeneratedImageToPng(jpegBuffer, "test image");

  assert.equal(pngBuffer.slice(0, 8).toString("hex"), "89504e470d0a1a0a");
}

async function testSolidWhiteGenerationModeKeepsOpaqueBackground() {
  const width = 24;
  const height = 24;
  const data = Buffer.alloc(width * height * 4, 255);
  for (let y = 8; y < 16; y++) {
    for (let x = 8; x < 16; x++) {
      const idx = ((y * width) + x) * 4;
      data[idx] = 20;
      data[idx + 1] = 20;
      data[idx + 2] = 20;
      data[idx + 3] = 255;
    }
  }

  const input = await sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
  const output = await processImage(input, {
    targetWidth: width,
    targetHeight: height,
    aspectRatio: "1:1",
    cleanupMode: "solid-white",
  });
  const { data: outputData, info } = await sharp(output).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

  let transparentPixels = 0;
  for (let i = 0; i < info.width * info.height; i++) {
    if (outputData[i * 4 + 3] < 255) transparentPixels++;
  }

  assert.equal(transparentPixels, 0);
  assert.deepEqual(Array.from(outputData.slice(0, 4)), [255, 255, 255, 255]);
}

function testBackgroundEditorUtils() {
  assert.equal(buildEditedPngName("shirt-design.webp"), "shirt-design-edited.png");
  assert.equal(buildEditedPngName(""), "yerla-image-edited.png");

  const rgb = hexToRgb("#0FA3C7");
  assert.deepEqual(rgb, { r: 15, g: 163, b: 199 });
  assert.equal(rgbToHex(rgb), "#0FA3C7");

  const payload = dataUrlToBase64Payload("data:image/png;base64,QUJDRA==");
  assert.deepEqual(payload, { mimeType: "image/png", base64: "QUJDRA==" });
}

function testBackgroundEditorAlgorithmsRefineAndHalo() {
  const edgeInput = new Uint8ClampedArray([
    0, 0, 0, 255,   0, 0, 0, 255,   0, 0, 0, 255,
    0, 0, 0, 255,   0, 0, 0, 120,   0, 0, 0, 255,
    0, 0, 0, 255,   0, 0, 0, 255,   0, 0, 0, 255,
  ]);
  const refined = refineEdgePixels({ width: 3, height: 3, data: edgeInput });
  assert.equal(refined[(1 * 3 + 1) * 4 + 3], 255);

  const haloInput = new Uint8ClampedArray(7 * 7 * 4);
  const solidIndex = (3 * 7 + 3) * 4;
  haloInput[solidIndex] = 200;
  haloInput[solidIndex + 1] = 100;
  haloInput[solidIndex + 2] = 50;
  haloInput[solidIndex + 3] = 255;
  const fringeIndex = (3 * 7 + 4) * 4;
  haloInput[fringeIndex] = 20;
  haloInput[fringeIndex + 1] = 20;
  haloInput[fringeIndex + 2] = 20;
  haloInput[fringeIndex + 3] = 120;
  const haloRemoved = removeHaloPixels({ width: 7, height: 7, data: haloInput });
  assert.ok(haloRemoved[fringeIndex] > 20);
  assert.ok(haloRemoved[fringeIndex + 1] > 20);
  assert.ok(haloRemoved[fringeIndex + 2] > 20);
}

function testBackgroundEditorAlgorithmsProtectionTools() {
  const width = 4;
  const height = 4;
  const image = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    image[i * 4] = 100;
    image[i * 4 + 1] = 110;
    image[i * 4 + 2] = 120;
    image[i * 4 + 3] = 255;
  }

  const flood = floodFillProtectionMask({
    image: { width, height, data: image },
    mask: { width, height, data: new Uint8ClampedArray(width * height * 4) },
    startX: 1,
    startY: 1,
    tolerance: 5,
    mode: "protect",
  });
  assert.equal(flood.changed, true);
  assert.equal(flood.data[(1 * width + 1) * 4 + 3], 128);

  const smart = applySmartProtectionPath({
    image: { width, height, data: image },
    mask: { width, height, data: new Uint8ClampedArray(width * height * 4) },
    path: [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 2, y: 2 }],
    brushSize: 2,
    smartTolerance: 20,
    mode: "protect",
  });
  assert.equal(smart.changed, true);
  assert.ok(Array.from(smart.data).some((value, index) => index % 4 === 3 && value === 128));
}

function testBackgroundEditorExportScale() {
  assert.equal(resolveExportScale(1000, 500, "Original"), 1);
  assert.equal(resolveExportScale(1000, 500, "1080p"), 1.92);
  assert.equal(resolveExportScale(1000, 500, "2K"), 2.56);
  assert.equal(resolveExportScale(1000, 500, "4K"), 3.84);
}

function testResolveTemplateCost() {
  const manualSizeCost = resolveTemplateCost(
    { options: { size: "XL" } },
    { XL: 2150, M: 1750 },
    1500
  );
  assert.equal(manualSizeCost, 2150);

  const fallbackCost = resolveTemplateCost(
    { options: { size: "S" } },
    { XL: 2150 },
    1500
  );
  assert.equal(fallbackCost, 1500);

  const variantCostFallback = resolveTemplateCost(
    { options: { size: "S" }, cost: 1850 },
    {},
    0
  );
  assert.equal(variantCostFallback, 1850);
}

function testCalculateVariantPrice() {
  assert.equal(calculateVariantPrice(1500, { type: "margin", value: 40 }), 2500);
  assert.equal(calculateVariantPrice(1500, { type: "profit", value: 10 }), 2500);
  assert.equal(calculateVariantPrice(1500, { type: "retail", value: 25 }), 2500);
}

function testReconcileInspireIdeasWithCompletedBatchDesigns() {
  const ideas = [{
    slogan: "Retro Plant Mom",
    batchQueued: true,
    generatedDesignId: 42,
    imageUrl: undefined,
  }];

  const reconciled = reconcileInspireIdeasWithDesigns(ideas, [{
    id: 42,
    status: "pending",
    image_url: "/generated/retro_plant_mom.png",
  }]);

  assert.equal(reconciled[0]?.imageUrl, "/generated/retro_plant_mom.png");
  assert.equal(reconciled[0]?.batchQueued, false);
}

function testAutomationSettingsNormalizeSafely() {
  const settings = sanitizeAutomationSettings({
    productType: "PHONE CASE",
    seedTopic: "  teacher bows  ",
    trendSourceMode: "SELECTED",
    selectedTrendTopics: ["  Bow Mom Era  ", "Bow Mom Era", "", "Teacher Bows"],
    completionMode: "QUALITY_TARGET",
    maxImages: 99,
    targetReadyImages: "12",
    maxAttempts: "20",
    maxTrendsToExplore: 0,
    maxKeywordsPerTrend: "2",
    designsPerKeyword: "99",
    autoPublishOnApproval: 1,
    selectedTemplateIds: [1, "2", "bad", 2, -4],
    cooldownSeconds: 99,
    dailyImageCap: 999,
    skipRecentTopics: 0,
    stopOnThinKeywordBatch: "1",
    imageAspectRatio: "21:9",
  });

  assert.equal(settings.productType, "phone-case");
  assert.equal(settings.seedTopic, "teacher bows");
  assert.equal(settings.trendSourceMode, "selected");
  assert.deepEqual(settings.selectedTrendTopics, ["Bow Mom Era", "Teacher Bows"]);
  assert.equal(settings.completionMode, "quality_target");
  assert.equal(settings.maxImages, 99);
  assert.equal(settings.targetReadyImages, 12);
  assert.equal(settings.maxAttempts, 20);
  assert.equal(settings.maxTrendsToExplore, 1);
  assert.equal(settings.maxKeywordsPerTrend, 2);
  assert.equal(settings.designsPerKeyword, 10);
  assert.equal(settings.autoPublishOnApproval, true);
  assert.deepEqual(settings.selectedTemplateIds, [1, 2]);
  assert.equal(settings.cooldownSeconds, 60);
  assert.equal(settings.dailyImageCap, 500);
  assert.equal(settings.skipRecentTopics, false);
  assert.equal(settings.stopOnThinKeywordBatch, true);
  assert.equal(settings.imageAspectRatio, "21:9");

  const invalidAspectRatioSettings = sanitizeAutomationSettings({
    imageAspectRatio: "bad-ratio",
  });
  assert.equal(invalidAspectRatioSettings.imageAspectRatio, "auto");
}

function testAutomationTrendPlanPreservesManualUploadStatus() {
  const parsed = parseStoredTrendSelection(JSON.stringify([{
    topic: "Teacher retirement gifts",
    trendId: 123,
    origin: "selected_from_trends",
    briefState: "brief_ready",
    status: "manual_upload_pending",
    note: "Waiting for manual image upload.",
  }]));

  assert.equal(parsed.trendPlan[0]?.status, "manual_upload_pending");
  assert.equal(parsed.trendPlan[0]?.topic, "Teacher retirement gifts");
}

function testAutomationTargetHelpersRespectQualityMode() {
  const attemptSettings = sanitizeAutomationSettings({
    completionMode: "attempt_target",
    maxImages: 5,
  });
  const qualitySettings = sanitizeAutomationSettings({
    completionMode: "quality_target",
    maxImages: 5,
    targetReadyImages: 4,
    maxAttempts: 6,
  });

  assert.equal(getAutomationTargetGoal(attemptSettings), 5);
  assert.equal(getAutomationTargetGoal(qualitySettings), 4);
  assert.equal(
    shouldStopForImageTarget(qualitySettings, {
      generatedImages: 3,
      readyImages: 3,
      attemptedImages: 5,
      queuedBatchImages: 1,
    }, 4),
    true
  );
  assert.equal(
    shouldStopForImageTarget(qualitySettings, {
      generatedImages: 3,
      readyImages: 4,
      attemptedImages: 4,
      queuedBatchImages: 0,
    }, 10),
    true
  );
  assert.equal(
    shouldStopForImageTarget(attemptSettings, {
      generatedImages: 5,
      readyImages: 5,
      attemptedImages: 5,
      queuedBatchImages: 0,
    }, 10),
    true
  );
}

function testAutomationImageHeadroomUsesReadyImagesInQualityMode() {
  const qualitySettings = sanitizeAutomationSettings({
    completionMode: "quality_target",
    targetReadyImages: 5,
    maxAttempts: 10,
    maxImages: 5,
  });

  assert.equal(
    getAutomationImageHeadroom(qualitySettings, {
      generatedImages: 5,
      readyImages: 2,
      attemptedImages: 5,
      queuedBatchImages: 0,
    }, 10),
    3,
    "weak/broken generated images should not consume ready-image headroom"
  );
  assert.equal(
    shouldStopForImageTarget(qualitySettings, {
      generatedImages: 5,
      readyImages: 2,
      attemptedImages: 5,
      queuedBatchImages: 0,
    }, 10),
    false
  );
  assert.equal(
    getAutomationImageHeadroom(qualitySettings, {
      generatedImages: 5,
      readyImages: 2,
      attemptedImages: 5,
      queuedBatchImages: 2,
    }, 10),
    1,
    "queued batch images reserve ready-target headroom"
  );
  assert.equal(
    getAutomationImageHeadroom(qualitySettings, {
      generatedImages: 9,
      readyImages: 2,
      attemptedImages: 9,
      queuedBatchImages: 1,
    }, 10),
    0,
    "attempt cap should still stop quality-target runs"
  );

  const attemptSettings = sanitizeAutomationSettings({
    completionMode: "attempt_target",
    maxImages: 5,
  });
  assert.equal(
    getAutomationImageHeadroom(attemptSettings, {
      generatedImages: 3,
      readyImages: 1,
      attemptedImages: 3,
      queuedBatchImages: 1,
    }, 10),
    1,
    "attempt mode should keep generated-image behavior"
  );
}

function testAutomationImageTimeoutCoversQualityGateWindow() {
  assert.equal(
    AUTOMATION_IMAGE_TIMEOUT_MS,
    600000,
    "automation image generation should allow the full 10-minute quality-gate window"
  );
}

async function testBulkImageGenerationQueueCancelsBeforeNextChunk() {
  const started: number[] = [];
  let cancelRequested = false;
  const result = await runBulkImageGenerationQueue({
    designs: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }],
    concurrencyLimit: 2,
    isCancelRequested: () => cancelRequested,
    generateImage: async (design) => {
      started.push(design.id);
      if (design.id === 2) cancelRequested = true;
      return { ok: true, queued: false };
    },
  });

  assert.deepEqual(started, [1, 2]);
  assert.equal(result.processed, 2);
  assert.equal(result.generated, 2);
  assert.equal(result.cancelled, true);
  assert.equal(result.skipped, 3);
}

async function testBulkImageGenerationQueueFinishesStartedChunk() {
  const started: number[] = [];
  let cancelRequested = false;
  const result = await runBulkImageGenerationQueue({
    designs: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }, { id: 6 }],
    concurrencyLimit: 3,
    isCancelRequested: () => cancelRequested,
    generateImage: async (design) => {
      started.push(design.id);
      if (design.id === 1) cancelRequested = true;
      return { ok: true, queued: design.id === 2 };
    },
  });

  assert.deepEqual(started, [1, 2, 3]);
  assert.equal(result.processed, 3);
  assert.equal(result.generated, 2);
  assert.equal(result.queued, 1);
  assert.equal(result.cancelled, true);
  assert.equal(result.skipped, 3);
}

function testBulkImageGenerationSelectionSummaryAndConcurrency() {
  assert.equal(getBulkImageConcurrencyLimit("free"), 1);
  assert.equal(getBulkImageConcurrencyLimit("paid"), 3);
  assert.equal(getBulkImageConcurrencyLimit("batch"), 3);

  const pending = selectPendingImageDesigns([
    { id: 1, status: "pending", image_url: null },
    { id: 2, status: "pending", image_url: "/generated/one.png" },
    { id: 3, status: "approved", image_url: null },
    { id: 4, status: "pending", image_url: "" },
  ] as any[]);
  assert.deepEqual(pending.map((item) => item.id), [1, 4]);

  const cancelled = buildBulkImageSummary({
    total: 6,
    processed: 3,
    generated: 2,
    queued: 1,
    failed: 0,
    cancelled: true,
    skipped: 3,
  });
  assert.equal(cancelled.toastType, "info");
  assert.equal(cancelled.taskStatus, "complete");
  assert.match(cancelled.message, /Cancelled after 3\/6 processed/i);
  assert.match(cancelled.message, /3 pending images were left untouched/i);

  const failedOnly = buildBulkImageSummary({
    total: 1,
    processed: 1,
    generated: 0,
    queued: 0,
    failed: 1,
    cancelled: false,
    skipped: 0,
  });
  assert.equal(failedOnly.toastType, "error");
  assert.equal(failedOnly.taskStatus, "error");
  assert.match(failedOnly.message, /failed 1/i);
}

function testTrendMerchBriefFallbackStaysStructured() {
  const brief = buildFallbackTrendMerchBrief({
    topic: "Pickleball Moms",
    sell_reason: "Strong identity and gifting lane for pickleball moms.",
    buyer_persona: "Weekend moms who love pickleball and shop for funny gifts.",
    signal_breakdown: JSON.stringify({
      amazon_demand: "Amazon search suggestions show pickleball mom gift phrases.",
      etsy_presence: "Etsy shows active pickleball mom shirt listings.",
    }),
    product_type: "t-shirt",
    visual_style_guide: JSON.stringify({
      typography: "retro varsity",
      colors: ["green", "cream"],
      composition: "center chest badge",
      graphics: "paddle and ball accents",
      overall_vibe: "wearable weekend club energy",
    }),
  });

  assert.equal(brief.version, 1);
  assert.equal(brief.productType, "t-shirt");
  assert.match(brief.coreBuyerWorld, /pickleball moms/i);
  assert.ok(brief.keywordSeeds.length >= 3);
  assert.ok(brief.phraseLanes.length >= 3);
  assert.ok(brief.visualLanes.length >= 2);
  assert.ok(brief.copyGuardrails.length >= 2);
  assert.ok(Array.isArray(brief.commercialModes) && brief.commercialModes.length >= 1);
  assert.ok(Array.isArray(brief.shirtTests) && brief.shirtTests.length >= 1);
  assert.ok(Array.isArray(brief.thumbnailTests) && brief.thumbnailTests.length >= 1);
  assert.ok(brief.humorIntensityDefault == null || ["safe", "strong", "weird"].includes(String(brief.humorIntensityDefault)));
  assert.ok(brief.briefScore >= 0.58);
  assert.ok(typeof brief.recommendedStyle === "string" && brief.recommendedStyle.length > 0);
}

function testTrendMerchBriefFallbackIsRetryable() {
  const fallbackBrief = buildFallbackTrendMerchBrief({
    topic: "Retired Gardeners",
    buyer_persona: "Retired gardeners who buy practical hobby humor gifts.",
    product_type: "t-shirt",
  }, "fallback");
  const scanBrief = {
    ...fallbackBrief,
    sourceMode: "scan" as const,
  };
  const lazyBrief = {
    ...fallbackBrief,
    sourceMode: "lazy_backfill" as const,
  };

  assert.equal(shouldReuseTrendMerchBrief(fallbackBrief), false);
  assert.equal(shouldReuseTrendMerchBrief(parseTrendMerchBrief(JSON.stringify(fallbackBrief))), false);
  assert.equal(shouldReuseTrendMerchBrief(scanBrief), true);
  assert.equal(shouldReuseTrendMerchBrief(lazyBrief), true);
}

function testTrendMerchBriefParseAndPromptBlock() {
  const fallbackBrief = {
    ...buildFallbackTrendMerchBrief({
      topic: "Camping Dog Moms",
      sell_reason: "High overlap between dog identity and camping gift buyers.",
      buyer_persona: "Women who camp with dogs and buy wearable trip apparel.",
      product_type: "t-shirt",
    }),
    commercialModes: ["buyer-truth"],
    humorModes: ["self-own"],
    visualMetaphors: ["badge-like dog trail emblem"],
    shirtTests: ["A dog-camping buyer should wear this beyond the campsite."],
    thumbnailTests: ["The dog-camping hook reads in two seconds."],
    humorIntensityDefault: "strong" as const,
  };

  const parsed = parseTrendMerchBrief(JSON.stringify(fallbackBrief));
  const promptBlock = buildMerchBriefPromptBlock(parsed);

  assert.ok(parsed);
  assert.equal(getTrendMerchBriefState(parsed), "fallback_brief");
  assert.match(promptBlock, /MERCH STRATEGY BRIEF/i);
  assert.match(promptBlock, /Buyer world:/i);
  assert.match(promptBlock, /Keyword seeds:/i);
  assert.match(promptBlock, /Recommended style:/i);
  assert.match(promptBlock, /Commercial modes:/i);
  assert.match(promptBlock, /Humor modes:/i);
  assert.match(promptBlock, /Visual metaphors:/i);
  assert.match(promptBlock, /Shirt tests:/i);
  assert.match(promptBlock, /Thumbnail tests:/i);
}

function testTrendMerchBriefInvalidRecommendedStyleIsDropped() {
  const parsed = parseTrendMerchBrief({
    version: 1,
    productType: "t-shirt",
    coreBuyerWorld: "introvert coffee lovers",
    buyerRoles: ["lover"],
    emotionalHooks: ["quiet confidence"],
    identityHooks: ["introvert identity"],
    phraseLanes: ["coffee introvert shirt"],
    visualLanes: ["clean typographic layout"],
    keywordSeeds: ["introvert coffee tee"],
    giftAngles: ["gift for introverts"],
    humorAngles: ["dry humor"],
    copyGuardrails: ["keep it wearable"],
    avoidList: ["brand names"],
    recommendedStyle: "Totally Fake Style",
    generatedAt: new Date().toISOString(),
    sourceMode: "scan",
  });

  assert.equal(parsed?.recommendedStyle, undefined);
}

function testTrendMerchBriefRecommendsTierOneStyles() {
  const retroTech = buildFallbackTrendMerchBrief({
    topic: "Floppy Disk Tech Nostalgia",
    buyer_persona: "Retro tech lovers who miss old computers and dramatic identity shirts.",
    visual_style_guide: JSON.stringify({
      composition: "magazine collage with oversized headline",
      overall_vibe: "bootleg retro-tech energy",
    }),
    product_type: "t-shirt",
  });
  const groovy = buildFallbackTrendMerchBrief({
    topic: "Groovy Nurse Positivity",
    buyer_persona: "Nurses who love upbeat retro encouragement graphics.",
    visual_style_guide: JSON.stringify({
      typography: "wavy retro lettering",
      overall_vibe: "warm teacher-and-nurse sunshine aesthetic",
    }),
    product_type: "t-shirt",
  });
  const mascot = buildFallbackTrendMerchBrief({
    topic: "Coffee Chaos Club",
    buyer_persona: "Coffee-fueled sarcastic buyers who like playful vintage badge humor.",
    visual_style_guide: JSON.stringify({
      composition: "patch emblem with mascot",
      overall_vibe: "vintage mascot club energy",
    }),
    product_type: "t-shirt",
  });
  const tarot = buildFallbackTrendMerchBrief({
    topic: "Celestial Introvert Reader",
    buyer_persona: "Bookish introverts who like mystical moon-and-stars gift aesthetics.",
    visual_style_guide: JSON.stringify({
      composition: "tarot-inspired vertical frame",
      overall_vibe: "mystical celestial card",
    }),
    product_type: "t-shirt",
  });

  assert.equal(retroTech.recommendedStyle, "90s Bootleg");
  assert.equal(groovy.recommendedStyle, "70s Wavy Retro");
  assert.equal(mascot.recommendedStyle, "Vintage Mascot");
  assert.equal(tarot.recommendedStyle, "Tarot Card");
}

// Phase 1.3 — validateCoreBuyerWorld must reject every shape we observed in the
// live DB and accept the obviously good ones. The bad strings come straight
// from the corrupt rows we found.
function testValidateCoreBuyerWorldRejectsBrokenShapes() {
  const broken = [
    "primarily likely women retireds",
    "of teenagers who moms",
    "individuals who actively",
    "librarians or their retireds",
    "hobbyist or professional lovers",
    "new grandparents or",
    "hobbyist photographers of",
    "passionate home bakers retireds",
    "retireds",
    "individuals or who actively",
  ];
  for (const value of broken) {
    const result = validateCoreBuyerWorld(value);
    assert.equal(result.ok, false, `expected "${value}" to be rejected, got ${JSON.stringify(result)}`);
    assert.ok(result.reason && typeof result.reason === "string", `expected a reason for "${value}"`);
  }
}

function testValidateCoreBuyerWorldAcceptsCleanShapes() {
  const good = [
    "retired nurses",
    "night shift nurses",
    "home bakers",
    "elementary teachers",
    "empty nesters",
    "boy moms",
    "dog rescue moms",
    "amateur photographers",
    "first time homeowners",
    "weekend warriors",
    "urban beekeepers",
  ];
  for (const value of good) {
    const result = validateCoreBuyerWorld(value);
    assert.equal(result.ok, true, `expected "${value}" to be accepted, got ${JSON.stringify(result)}`);
  }
}

function testValidateCoreBuyerWorldHandlesBoundaryInputs() {
  assert.equal(validateCoreBuyerWorld("").ok, false);
  assert.equal(validateCoreBuyerWorld(null).ok, false);
  assert.equal(validateCoreBuyerWorld(undefined).ok, false);
  // Word-count cap: thirteen-word strings are rejected even if otherwise clean.
  assert.equal(validateCoreBuyerWorld("a b c d e f g h i j k l m").ok, false);
  // Very short single-token noun phrases are still acceptable as a last resort.
  assert.equal(validateCoreBuyerWorld("nurses").ok, true);
}

// Phase 1.4 — buildFallbackTrendMerchBrief must produce a non-garbage
// coreBuyerWorld for the exact inputs that produced corrupt rows in the DB.
function testFallbackBriefProducesCleanCoreBuyerWorldForBrokenInputs() {
  const cases: Array<{ topic: string; persona: string }> = [
    { topic: "Retired Nurse who prefers plants over people", persona: "Primarily retired nurses, likely women aged 50+" },
    { topic: "Retired Librarian who still shushes loud talkers", persona: "Retired librarians or their friends and family" },
    { topic: "Parent of Teens and a Master Chaos Coordinator", persona: "Parents of teenagers who are also moms juggling chaos" },
    { topic: "Weekend Warrior who spends Mondays recovering", persona: "Individuals who actively pursue extreme weekend activities" },
    { topic: "Farmers Market Enthusiast who judges produce critically", persona: "Individuals who regularly visit farmers markets" },
    { topic: "First-Time Homeowner who now understands plumbing", persona: "New homeowners typically aged 28-40" },
    { topic: "Urban Beekeeper who saves the world one hive at a time", persona: "Hobbyist or professional beekeepers in cities" },
    { topic: "Amateur Photographer who captures life's candid moments", persona: "Hobbyist photographers of life's small moments" },
    { topic: "Night Shift Nurse fueled by coffee and sarcasm", persona: "Night shift RN nurses on long shifts" },
    { topic: "Home Baker who kneads therapy into every loaf", persona: "Passionate home bakers who use baking as stress relief" },
    { topic: "New Grandparent who still out-hikes their kids", persona: "New grandparents or active retirees who hike" },
  ];
  for (const { topic, persona } of cases) {
    const brief = buildFallbackTrendMerchBrief({
      topic,
      buyer_persona: persona,
      product_type: "t-shirt",
    });
    const validation = validateCoreBuyerWorld(brief.coreBuyerWorld);
    assert.equal(
      validation.ok,
      true,
      `topic ${JSON.stringify(topic)} produced invalid coreBuyerWorld ${JSON.stringify(brief.coreBuyerWorld)} (reason=${validation.reason || "n/a"})`,
    );
    assert.ok(brief.coreBuyerWorld.length > 0, `topic ${JSON.stringify(topic)} produced empty coreBuyerWorld`);
  }
}

function testFallbackBriefPreservesCoreBuyerWorldOnGoodTopics() {
  // Regression test: previously-good fallback outputs must not regress.
  const brief = buildFallbackTrendMerchBrief({
    topic: "Boy Mom fueled by caffeine and mud stains",
    buyer_persona: "Mothers of boys who embrace messy chaos and rely on caffeine",
    product_type: "t-shirt",
  });
  const validation = validateCoreBuyerWorld(brief.coreBuyerWorld);
  assert.equal(validation.ok, true, `expected good coreBuyerWorld, got ${JSON.stringify(brief.coreBuyerWorld)}`);
  // The topic-first head ("boy mom") should be preserved in some form.
  assert.ok(
    /boy\s+mom/.test(brief.coreBuyerWorld),
    `expected coreBuyerWorld to retain "boy mom" identity, got ${JSON.stringify(brief.coreBuyerWorld)}`,
  );
}

// Phase 1.2 — topicSimilarity / matchAiBriefItemsToInputs.
function testTopicSimilarityHandlesCommonShapes() {
  // Exact match -> 1.
  assert.equal(topicSimilarity("Retired Nurses", "Retired Nurses"), 1);
  // Punctuation difference still treated as identical after canonicalization.
  assert.equal(topicSimilarity("Retired Nurses!", "retired nurses"), 1);
  // Totally unrelated -> low (well below threshold).
  assert.ok(topicSimilarity("Retired Nurses", "Empty Nesters") < 0.5);
  // Empty inputs are safe.
  assert.equal(topicSimilarity("", "Retired Nurses"), 0);
  assert.equal(topicSimilarity("Retired Nurses", ""), 0);
  // Same-role-different-modifier should still sit BELOW the 0.85 threshold:
  // "retired nurses" vs "retired librarians" share the modifier but the
  // role differs. We don't want a false positive here.
  assert.ok(
    topicSimilarity("Retired Nurses", "Retired Librarians") < 0.85,
    "different roles must not cross the matcher threshold",
  );
}

// Phase 1.6 fix — head-aware similarity for the production rephrase shapes.
// Before this fix, the matcher scored these cases at 0.17-0.36 and missed the
// 0.85 threshold, defeating the whole point of fuzzy matching.
function testTopicSimilarityCatchesShortenedHeadRephrasings() {
  const cases: Array<[string, string]> = [
    ["Retired Nurse who prefers plants over people", "Retired Nurse"],
    ["Retired Librarian who still shushes loud talkers", "Retired Librarian"],
    ["Amateur Photographer who captures life's candid moments", "Amateur Photographer"],
    ["Boy Mom fueled by caffeine and mud stains", "Boy Mom"],
    ["Empty Nester who is rediscovering hobbies", "Empty Nester"],
    ["Night Shift Nurse fueled by coffee and sarcasm", "Night Shift Nurse"],
  ];
  for (const [full, head] of cases) {
    const score = topicSimilarity(full, head);
    assert.ok(
      score >= 0.85,
      `topicSimilarity(${JSON.stringify(full)}, ${JSON.stringify(head)}) was ${score.toFixed(3)}, expected >= 0.85`,
    );
    // Symmetric: order shouldn't matter.
    const reverse = topicSimilarity(head, full);
    assert.ok(
      reverse >= 0.85,
      `reverse topicSimilarity(${JSON.stringify(head)}, ${JSON.stringify(full)}) was ${reverse.toFixed(3)}, expected >= 0.85`,
    );
  }
  // Pure regression sanity: deriveTopicFirstCoreBuyerWorld continues to strip
  // the relative clause and any verb-phrase tail.
  assert.equal(deriveTopicFirstCoreBuyerWorld("Retired Nurse who prefers plants"), "retired nurse");
  assert.equal(deriveTopicFirstCoreBuyerWorld("Boy Mom fueled by caffeine"), "boy mom");
}

function testMatchAiBriefItemsToInputsClaimsBestExactlyOnce() {
  const inputs = [
    { topic: "Retired Nurses" },
    { topic: "Empty Nesters" },
    { topic: "Pickleball Grandmas" },
  ];
  // AI returns: same topics but with extra punctuation and one rephrasing.
  const ai = [
    { topic: "Empty Nesters!" },
    { topic: "Retired Nurses." },
    { topic: "Pickleball Grandmas" },
  ];
  const matches = matchAiBriefItemsToInputs(inputs, ai);
  assert.equal(matches.length, 3);
  assert.equal(matches[0]?.aiIndex, 1);
  assert.equal(matches[1]?.aiIndex, 0);
  assert.equal(matches[2]?.aiIndex, 2);
  // No double-claims.
  const claimed = new Set(matches.map((m) => m?.aiIndex));
  assert.equal(claimed.size, 3);
}

function testMatchAiBriefItemsToInputsReturnsNullBelowThreshold() {
  const inputs = [{ topic: "Retired Nurses" }, { topic: "Pickleball Grandmas" }];
  // Truly-unrelated AI items: nothing should be force-mapped by position
  // (which is what the original broken behavior did).
  const ai = [
    { topic: "Empty Nesters Rediscovering Hobbies" },
    { topic: "Urban Beekeepers Saving the World" },
  ];
  const matches = matchAiBriefItemsToInputs(inputs, ai);
  assert.equal(matches.length, 2);
  assert.equal(matches[0], null, "Retired Nurses has no plausible candidate");
  assert.equal(matches[1], null, "Pickleball Grandmas has no plausible candidate");
}

// Phase 1.6 fix — the matcher must handle the production case where AI
// returns a shortened head ("Retired Nurse") for an input that's a full
// sentence ("Retired Nurse who prefers plants over people").
function testMatchAiBriefItemsToInputsCatchesShortenedHeadRephrases() {
  const inputs = [
    { topic: "Retired Nurse who prefers plants over people" },
    { topic: "Boy Mom fueled by caffeine and mud stains" },
    { topic: "Pickleball Grandmas" },
  ];
  // AI returned them with shortened heads + reorder + one totally unrelated
  // extra item. The matcher must still bind input -> ai correctly.
  const ai = [
    { topic: "Boy Mom" },
    { topic: "Empty Nesters Rediscovering Hobbies" }, // unrelated, must not bind to #2
    { topic: "Retired Nurse" },
    { topic: "Pickleball Grandmas Who Play On Sundays" },
  ];
  const matches = matchAiBriefItemsToInputs(inputs, ai);
  assert.equal(matches[0]?.aiIndex, 2, "Retired Nurse rephrase should map to ai[2]");
  assert.equal(matches[1]?.aiIndex, 0, "Boy Mom rephrase should map to ai[0]");
  assert.equal(matches[2]?.aiIndex, 3, "Pickleball Grandmas should map to ai[3]");
  // claim-once: each AI index used at most once.
  const claimed = matches.map((m) => m?.aiIndex).filter((v) => v !== undefined);
  assert.equal(new Set(claimed).size, claimed.length);
}

// Phase 1.6 — poison detection. The exact fallback-template humorAngles we
// found in the live DB for trends labeled `sourceMode: "scan"` must be
// flagged as poisoned, regardless of structural score.
function testDetectPoisonedBriefContentFlagsKnownTemplates() {
  const poisonHumorAngles = detectPoisonedBriefContent({
    coreBuyerWorld: "retired librarians",
    humorAngles: [
      "insider truth only librarians or their retireds would text a friend about",
      "self-own about the daily reality of being librarians or their retireds",
    ],
    insiderJokes: ["Quiet please. (I'm retired.)"],
  });
  assert.equal(poisonHumorAngles.poisoned, true);
  assert.equal(poisonHumorAngles.reason, "fallback_template_humor_angles");

  const poisonInsiderJokes = detectPoisonedBriefContent({
    coreBuyerWorld: "retired nurses",
    humorAngles: ["Tired but caffeinated."],
    insiderJokes: [
      "self-own about the daily reality of being primarily likely women retireds",
    ],
  });
  assert.equal(poisonInsiderJokes.poisoned, true);
  assert.equal(poisonInsiderJokes.reason, "fallback_template_insider_jokes");

  const poisonCoreBuyerWorld = detectPoisonedBriefContent({
    coreBuyerWorld: "primarily likely women retireds",
    humorAngles: ["Real human humor here."],
    insiderJokes: ["Real insider truth here."],
  });
  assert.equal(poisonCoreBuyerWorld.poisoned, true);
  assert.equal(poisonCoreBuyerWorld.reason, "invalid_core_buyer_world");

  // Also catches the other fallback prefixes we know about.
  for (const prefix of [
    "dry honesty about what",
    "intersection crossover:",
    "profession-burnout or hobby-money punchline",
  ]) {
    const result = detectPoisonedBriefContent({
      coreBuyerWorld: "retired nurses",
      humorAngles: [`${prefix} retired nurses today`],
      insiderJokes: [],
    });
    assert.equal(result.poisoned, true, `expected prefix "${prefix}" to be poisonous`);
  }
}

function testDetectPoisonedBriefContentAcceptsRealOutput() {
  // Regression test using actual non-poisoned humor angles from the live DB
  // (Empty Nester / Boy Mom / Home Barista trends).
  const cases = [
    {
      coreBuyerWorld: "empty nesters",
      humorAngles: [
        "Owning the immense relief of an empty, clean house despite loving the kids",
        "Highlighting the sudden abundance of free time and disposable income now spent on self",
      ],
      insiderJokes: [
        "Is that dust or just the absence of teenagers?",
        "My grocery bill just halved itself.",
      ],
    },
    {
      coreBuyerWorld: "boy moms",
      humorAngles: [
        "Exaggerating the necessity of caffeine for survival",
        "Embracing the inevitable mess that comes with boys",
      ],
      insiderJokes: [
        "Is it wine o'clock yet? No, it's just 8 AM, time for more coffee.",
      ],
    },
    {
      coreBuyerWorld: "home bakers",
      humorAngles: [
        "Exaggerating the financial investment in brewing equipment.",
        "Obsession with specific brewing parameters (grind size, temperature).",
      ],
      insiderJokes: [
        "My favorite filter is an expensive one.",
        "I speak fluent espresso.",
      ],
    },
  ];
  for (const brief of cases) {
    const result = detectPoisonedBriefContent(brief);
    assert.equal(result.poisoned, false, `expected non-poison for ${brief.coreBuyerWorld}, got ${JSON.stringify(result)}`);
  }
}

function testDetectPoisonedBriefContentHandlesEmptyAndMissingFields() {
  // Brief with empty arrays + valid coreBuyerWorld -> NOT poisoned.
  // (We deliberately don't poison briefs just because humorAngles is empty;
  // that's a Phase 2 concern, not a Phase 1 truth-tag.)
  const empty = detectPoisonedBriefContent({
    coreBuyerWorld: "retired nurses",
    humorAngles: [],
    insiderJokes: [],
  });
  assert.equal(empty.poisoned, false);

  // Missing fields entirely (undefined) -> still safe.
  const missing = detectPoisonedBriefContent({ coreBuyerWorld: "retired nurses" });
  assert.equal(missing.poisoned, false);
}

function testMatchAiBriefItemsToInputsHandlesFewerOrEmptyAiResponses() {
  const inputs = [{ topic: "A" }, { topic: "B" }, { topic: "C" }];
  // Empty AI response -> all null.
  assert.deepEqual(matchAiBriefItemsToInputs(inputs, []).every((entry) => entry === null), true);
  assert.deepEqual(matchAiBriefItemsToInputs(inputs, null as any).every((entry) => entry === null), true);
  // Fewer items than inputs -> only those above threshold get matched.
  const matches = matchAiBriefItemsToInputs(inputs, [{ topic: "B" }]);
  assert.equal(matches[0], null);
  assert.equal(matches[1]?.aiIndex, 0);
  assert.equal(matches[2], null);
}

function testPipelineTelemetrySummaryTracksFallbackRate() {
  resetPipelineTelemetryForTests();

  incrementPipelineMetric("merch_brief_attempt", 5);
  incrementPipelineMetric("merch_brief_ai_success", 3);
  incrementPipelineMetric("merch_brief_fallback", 2);
  incrementPipelineMetric("merch_brief_fallback_timeout", 1);
  incrementPipelineMetric("merch_brief_fallback_normalized", 1);
  incrementPipelineMetric("merch_brief_fallback_error", 1);

  const summary = getPipelineTelemetrySummary();

  assert.equal(summary.merchBriefAttemptCount, 5);
  assert.equal(summary.merchBriefAiSuccessCount, 3);
  assert.equal(summary.merchBriefFallbackCount, 2);
  assert.equal(summary.merchBriefFallbackTimeoutCount, 1);
  assert.equal(summary.merchBriefFallbackNormalizedCount, 1);
  assert.equal(summary.merchBriefFallbackErrorCount, 1);
  assert.equal(summary.merchBriefFallbackRate, 0.4);

  resetPipelineTelemetryForTests();
}

function testPrintifyDesignDataBackfillsTrendProductType() {
  const marker = `printify-product-${Date.now()}`;
  let trendId = 0;
  let keywordId = 0;
  let designId = 0;

  try {
    trendId = Number(db.prepare(`
      INSERT INTO trends (topic, canonical_topic, source, product_type, status)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      `coffee sarcasm ${marker}`,
      `coffee sarcasm ${marker}`,
      "unit-test",
      "mug",
      "approved"
    ).lastInsertRowid);

    keywordId = Number(db.prepare(`
      INSERT INTO keywords (trend_id, phrase, niche_branch, status)
      VALUES (?, ?, ?, ?)
    `).run(
      trendId,
      `coffee sarcasm mug ${marker}`,
      `coffee sarcasm mug ${marker}`,
      "approved"
    ).lastInsertRowid);

    designId = Number(db.prepare(`
      INSERT INTO designs (keyword_id, idea, prompt, status)
      VALUES (?, ?, ?, ?)
    `).run(
      keywordId,
      `Coffee & Sarcasm ${marker}`,
      "Create a commercial mug graphic",
      "approved"
    ).lastInsertRowid);

    const designData = (PrintifyService as any).getDesignData(designId);
    assert.equal(designData.product_type, "mug");
  } finally {
    if (designId) db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    if (keywordId) db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordId);
    if (trendId) db.prepare("DELETE FROM trends WHERE id = ?").run(trendId);
  }
}

function testAutomationTrendRankingPrefersBuyerWorldOverMetaTopic() {
  const ranked = rankAutomationTrendCandidates([
    {
      topic: "Hyper-Specific Retro 2000s Nostalgia",
      sell_probability: 83,
      merchability_score: 0.78,
      expandability_score: 0.58,
      topic_strength_score: 0.66,
      sell_reason: "Retro appeal is visible",
      buyer_persona: "General nostalgia shoppers",
    },
    {
      topic: "Pickleball Grandmas",
      sell_probability: 80,
      merchability_score: 0.76,
      expandability_score: 0.8,
      topic_strength_score: 0.79,
      sell_reason: "Strong identity, humor, and gifting lane",
      buyer_persona: "Grandmas who play pickleball and family gift buyers",
    },
  ], true);

  assert.equal(ranked[0].topic, "Pickleball Grandmas");
}

function testNormalizePrintifyMockups() {
  const mockups = normalizePrintifyMockups(
    [
      {
        id: 11,
        label: "Front flat",
        position: "front",
        is_default: true,
        files: [
          { src: "https://example.com/front-xl.png", variant_ids: [101, 102] },
          { src: "https://example.com/front-mug.png", variant_ids: [999] },
        ],
      },
      {
        id: 12,
        label: "Back lifestyle",
        position: "back",
        files: [{ src: "https://example.com/back.png", variant_ids: [102] }],
      },
    ],
    [101, 102]
  );

  assert.equal(mockups.length, 2);
  assert.equal(mockups[0].id, "11");
  assert.deepEqual(mockups[0].variant_ids, [101, 102]);
  assert.equal(mockups[0].source, "catalog_view");
  assert.equal(mockups[1].available_variant_count, 1);
}

function testSelectDefaultVariantIdFromMockups() {
  const defaultVariantId = selectDefaultVariantIdFromMockups(
    ["12"],
    [
      { id: "11", label: "Front", position: "front", src: "front.png", variant_ids: [101], is_default: true, available_variant_count: 1, source: "catalog_view" },
      { id: "12", label: "Back", position: "back", src: "back.png", variant_ids: [102], is_default: false, available_variant_count: 1, source: "catalog_view" },
    ],
    [101, 102]
  );

  assert.equal(defaultVariantId, 102);
}

function testResolvePublishPlacementConfigUsesCompositionIntent() {
  const pocket = resolvePublishPlacementConfig({
    template: {
      name: "Unisex T-Shirt",
      blueprint_id: 12,
      placement: "front",
      placement_preset: "large_front",
    },
    printAreas: [{ title: "front" }],
    designSettings: { x: 0.5, y: 0.5, scale: 1 },
    designData: {
      product_type: "t-shirt",
      composition_layout: "Minimalist Left Pocket Crest",
    },
  });

  const mug = resolvePublishPlacementConfig({
    template: {
      name: "Ceramic Mug",
      blueprint_id: 999,
      placement: "front",
      placement_preset: "large_front",
    },
    printAreas: [{ title: "front" }],
    designSettings: { x: 0.5, y: 0.5, scale: 1 },
    designData: {
      product_type: "mug",
      composition_layout: "Minimalist Left Pocket Crest",
    },
  });

  assert.equal(pocket.overrideApplied, true);
  assert.equal(pocket.designSettings.x, 0.34);
  assert.equal(pocket.designSettings.y, 0.27);
  assert.ok((pocket.designSettings.scale || 0) <= 0.42);
  assert.equal(mug.overrideApplied, false);
  assert.equal(mug.designSettings.scale, 1);
}

function testCommercialAngleNormalization() {
  assert.equal(normalizeCommercialAngle("humor"), "humor_sarcasm");
  assert.equal(normalizeCommercialAngle("Pride / Identity"), "pride_identity");
  assert.equal(normalizeCommercialAngle("Humor / Sarcasm"), "humor_sarcasm");
  assert.equal(normalizeCommercialAngle("Emotional / Sentimental"), "emotional_sentimental");
  assert.equal(normalizeCommercialAngle("Aesthetic / Lifestyle"), "aesthetic_lifestyle");
  assert.equal(normalizeCommercialAngle("gift"), "gifting");
  assert.equal(getCommercialAngleLabel("aesthetic"), "Aesthetic / Lifestyle");
}

function testNormalizeBuyerPersonaStructured() {
  const normalized = normalizeBuyerPersona({
    age: "25-45",
    interests: ["pickleball", "funny apparel"],
    buyer_type: "gift buyer",
  });

  assert.match(normalized, /25-45/);
  assert.match(normalized, /pickleball/);
  assert.ok(!normalized.includes("[object Object]"));
}

function testNormalizeTrendRecordCarriesMerchBrief() {
  const merchBrief = buildFallbackTrendMerchBrief({
    topic: "Teacher Bows",
    sell_reason: "Giftable teacher identity with visual motif.",
    buyer_persona: "Elementary teachers who love playful classroom style.",
    product_type: "t-shirt",
  });

  const normalized = normalizeTrendRecord({
    topic: "Teacher Bows",
    source: "Google Trends",
    buyer_persona: "Elementary teachers who love playful classroom style.",
    merch_brief_json: JSON.stringify(merchBrief),
    merch_brief_score: merchBrief.briefScore,
  });

  assert.equal(normalized.merch_brief_state, "fallback_brief");
  assert.equal(normalized.merch_brief?.coreBuyerWorld, merchBrief.coreBuyerWorld);
  assert.equal(normalized.merch_brief_score, merchBrief.briefScore);
}

function testNormalizeResearchSourceLabel() {
  const normalized = normalizeResearchSourceLabel(
    "Reddit discussion and YouTube commentary mentioned it.",
    {
      amazon_demand: "Amazon search volume is visible",
      etsy_presence: "Etsy listings are active",
      google_trends: "Search interest is rising",
    }
  );

  assert.equal(normalized, "Amazon, Etsy, Google Trends, Reddit, YouTube");
}

function testAssessTopicQualityPrefersMerchableTopics() {
  const merchable = assessTopicQuality("Funny Pickleball Mom Life", "Sells as identity humor", "Moms who play pickleball");
  const generic = assessTopicQuality("Regenerative Agriculture Advocates", "Policy-minded audience", "General supporters");

  assert.ok(merchable.merchability > generic.merchability);
  assert.ok(merchable.expandability > generic.expandability);
  assert.equal(generic.genericCommunityMatch, true);
}

function testComputeEvidenceQualityRewardsCoverage() {
  const strong = computeEvidenceQuality(
    {
      amazon_demand: "Amazon has multiple shirts",
      etsy_presence: "Etsy has active listings",
      google_trends: "Search interest rising",
      social_velocity: "TikTok mentions accelerating",
      pinterest: "Pins and boards are active",
      merch_bsr: "Comparable merch shows strong BSR",
      seasonal: "Evergreen demand",
    },
    0.78,
    "Buyers already purchase this lane",
    "Identity buyers"
  );

  const weak = computeEvidenceQuality(
    { google_trends: "Some search volume" },
    0.52,
    "",
    ""
  );

  assert.ok(strong > weak);
}

function testBroadScanSellProbabilitySeparatesStrongAndWeak() {
  const strong = computeBroadScanSellProbability(0.82, 0.79, 6, 0.81);
  const weak = computeBroadScanSellProbability(0.42, 0.31, 2, 0.39);

  assert.ok(strong > weak);
  assert.ok(strong - weak >= 15);
}

function testAssessTrendBatchRequestsRefillForThinBatch() {
  const thin = assessTrendBatch([
    { sell_probability: 68, merchability_score: 0.58, expandability_score: 0.51 },
    { sell_probability: 64, merchability_score: 0.5, expandability_score: 0.47 },
  ]);
  const strong = assessTrendBatch([
    { sell_probability: 84, merchability_score: 0.74, expandability_score: 0.72 },
    { sell_probability: 81, merchability_score: 0.7, expandability_score: 0.68 },
    { sell_probability: 79, merchability_score: 0.69, expandability_score: 0.65 },
    { sell_probability: 77, merchability_score: 0.68, expandability_score: 0.63 },
    { sell_probability: 75, merchability_score: 0.66, expandability_score: 0.62 },
    { sell_probability: 73, merchability_score: 0.64, expandability_score: 0.6 },
    { sell_probability: 72, merchability_score: 0.63, expandability_score: 0.59 },
    { sell_probability: 71, merchability_score: 0.62, expandability_score: 0.58 },
  ]);

  assert.equal(thin.state, "thin");
  assert.equal(thin.shouldRefill, true);
  assert.equal(strong.state, "strong");
  assert.equal(strong.shouldRefill, false);
}

function testLowResultTrendRescueDecision() {
  const lowResultRanked = [
    { topic: "Retired Gardeners", sell_probability: 72, merchability_score: 0.62, expandability_score: 0.58 },
    { topic: "Cat Cafe Nurses", sell_probability: 70, merchability_score: 0.6, expandability_score: 0.56 },
    { topic: "Pickleball Grandpas", sell_probability: 69, merchability_score: 0.59, expandability_score: 0.55 },
    { topic: "Camping Dog Moms", sell_probability: 68, merchability_score: 0.58, expandability_score: 0.54 },
  ] as any[];
  const lowResultAssessment = assessTrendBatch(lowResultRanked);

  assert.equal(
    shouldRunLowResultTrendRescue({
      ranked: lowResultRanked,
      assessment: lowResultAssessment,
      remainingMs: 90000,
    }),
    true,
    "thin low-volume batches should get one rescue pass when there is time"
  );
  assert.equal(
    shouldRunLowResultTrendRescue({
      ranked: lowResultRanked,
      assessment: lowResultAssessment,
      remainingMs: 30000,
    }),
    false,
    "low-result rescue should not start when the scan budget is nearly exhausted"
  );

  const strongRanked = [
    { topic: "Retired Nurse Hikers", sell_probability: 84, merchability_score: 0.74, expandability_score: 0.72 },
    { topic: "Pickleball Grandma Gifts", sell_probability: 81, merchability_score: 0.7, expandability_score: 0.68 },
    { topic: "Camping Dog Moms", sell_probability: 79, merchability_score: 0.69, expandability_score: 0.65 },
    { topic: "ER Nurse Night Shift", sell_probability: 77, merchability_score: 0.68, expandability_score: 0.63 },
    { topic: "HVAC Dad Weekend Fishermen", sell_probability: 75, merchability_score: 0.66, expandability_score: 0.62 },
    { topic: "Teacher Summer Wine", sell_probability: 73, merchability_score: 0.64, expandability_score: 0.6 },
    { topic: "Plant Dad Marathoners", sell_probability: 72, merchability_score: 0.63, expandability_score: 0.59 },
    { topic: "Quilting Grandmas With Cats", sell_probability: 71, merchability_score: 0.62, expandability_score: 0.58 },
  ] as any[];

  assert.equal(
    shouldRunLowResultTrendRescue({
      ranked: strongRanked,
      assessment: assessTrendBatch(strongRanked),
      remainingMs: 90000,
    }),
    false,
    "healthy strong batches should not burn another rescue pass"
  );
}

function testBroadScanRecoverableErrorsAreClassifiedForCircuitBreaker() {
  assert.equal(isRecoverableResearchError(new Error("Text generation failed: Key 2: model overloaded (503)")), true);
  assert.equal(isRecoverableResearchError(new Error("Text generation timed out after 150s")), true);
  assert.equal(isRecoverableResearchError(new Error("Invalid API key")), false);
}

// Phase 5.2 — validator tiers must be conservative.
// "block" only fires when topic is BOTH long (> 5 words) AND has a relative
// clause. Single-signal cases stay "warn".
function testValidateTopicGrammarBlocksOnlyClearSentences() {
  // Real production-broken topics (all 7-8 words + "who") -> block.
  const blockedCases = [
    "Elementary Teacher who runs on coffee and kindness",      // 8 words + "who"
    "Retired Nurse who prefers plants over people",            // 7 words + "who"
    "Retired Librarian who still shushes loud talkers",        // 7 words + "who"
    "Amateur Photographer who captures life's candid moments", // 7 words + "who"
    "Veterinarian that judges your pet's diet",                // 6 words + "that"
  ];
  for (const topic of blockedCases) {
    const verdict = validateTopicGrammar(topic);
    assert.equal(verdict.tier, "block", `expected "${topic}" -> block, got ${JSON.stringify(verdict)}`);
  }
  // Empty / null counts as block.
  assert.equal(validateTopicGrammar("").tier, "block");
  assert.equal(validateTopicGrammar(null).tier, "block");
  assert.equal(validateTopicGrammar(undefined).tier, "block");

  // 5-word + "who" must NOT block (one signal alone is too narrow):
  // "Nurses who really love plants" => warn, not block.
  const fiveWordWith = validateTopicGrammar("Nurses who really love plants");
  assert.equal(fiveWordWith.tier, "warn", `5-word + "who" should warn, got ${JSON.stringify(fiveWordWith)}`);
}

function testValidateTopicGrammarWarnsOnSloganShapesWithoutBlocking() {
  // Warn: slogan-shaped but salvageable. The validator checks block first,
  // then word_count, then relative pronoun, then trailing verb. So a topic
  // that triggers MULTIPLE warn conditions reports the first match.
  const warnCases: Array<[string, string]> = [
    // Trailing-verb only (5 words, no relative pronoun, no length-over-5).
    ["Boy Mom fueled by caffeine", "contains_trailing_verb"],
    // Length-only (6 words, no relative pronoun, no verb).
    ["Empty Nest Full Passport Identity Vibes", "word_count_over_5"],
    // Relative-pronoun only (3 words, has "who", no length, no verb).
    ["Nurses who care", "contains_relative_pronoun"],
  ];
  for (const [topic, expectedReason] of warnCases) {
    const verdict = validateTopicGrammar(topic);
    assert.equal(verdict.tier, "warn", `expected warn for "${topic}", got ${JSON.stringify(verdict)}`);
    if (verdict.tier === "warn") {
      assert.equal(verdict.reason, expectedReason, `for "${topic}"`);
    }
  }
}

function testValidateTopicGrammarAcceptsCleanNounPhrases() {
  const okCases = [
    "Retired Nurses",
    "Night Shift Nurses",
    "Home Bakers",
    "Boy Moms",
    "Pickleball Grandmas",
    "First-Time Homeowners",
    "Empty Nesters",
    "Urban Beekeepers",
    "Pacific Northwest Hikers",
  ];
  for (const topic of okCases) {
    const verdict = validateTopicGrammar(topic);
    assert.equal(verdict.tier, "ok", `expected ok for "${topic}", got ${JSON.stringify(verdict)}`);
  }
}

function testMerchBriefChunkingCapsBatchSize() {
  const chunks = chunkMerchBriefItems([0, 1, 2, 3, 4, 5, 6], MERCH_BRIEF_GENERATION_CHUNK_SIZE);

  assert.deepEqual(chunks, [[0, 1, 2], [3, 4, 5], [6]]);
  assert.equal(chunks.every((chunk) => chunk.length <= MERCH_BRIEF_GENERATION_CHUNK_SIZE), true);
}

function testKeywordExpansionReadinessPrefersBuyerWorldTopics() {
  const broad = computeKeywordExpansionReadiness(
    "Funny Pickleball Moms",
    "Strong gifting and identity buy for pickleball moms",
    "Moms who play pickleball and gift buyers shopping for them"
  );
  const narrow = computeKeywordExpansionReadiness(
    "Pickleball & Prosecco",
    "Cute lifestyle angle for wine-loving players",
    "Women who like pickleball and prosecco"
  );

  assert.ok(broad.readiness > narrow.readiness);
  assert.equal(narrow.narrowComboHit, true);
}

function testKeywordExpansionReadinessPenalizesPhraseShapedTopics() {
  const broad = computeKeywordExpansionReadiness(
    "Pickleball Moms Club",
    "Strong belonging and gifting buy for pickleball moms",
    "Weekend moms who play pickleball"
  );
  const phrasey = computeKeywordExpansionReadiness(
    "Dink Responsibly Mom",
    "Strong identity and gifting lane for pickleball moms",
    "Weekend moms who love pickleball"
  );

  assert.ok(broad.readiness > phrasey.readiness);
  assert.equal(phrasey.phraseLike, true);
  assert.ok((phrasey.phraseNoiseCount || 0) >= 1);
}

function testGenericInterestWorldPatternsStayMerchable() {
  const merchable = assessTopicQuality(
    "Weekend Crafting Club",
    "Strong gifting and identity buy for hobby makers",
    "Weekend makers and gift buyers"
  );
  const generic = assessTopicQuality(
    "Creative Enthusiasts",
    "Broad interest audience",
    "General supporters"
  );
  const legacy = computeLegacyTrendQualification({
    topic: "Weekend Crafting Club",
    evidence_quality: 0.58,
    source_count: 2,
  });

  assert.ok(merchable.overall > generic.overall);
  assert.ok(merchable.keywordExpansionReadiness >= 0.6);
  assert.ok(legacy.topic_strength_score >= 0.6);
}

function testLegacyTrendQualificationAndNormalization() {
  const legacy = normalizeTrendRecord({
    topic: "Urban Foraging Enthusiasts",
    source: "Mentioned in Reddit communities and YouTube clips.",
    buyer_persona: "[object Object]",
    signal_breakdown: JSON.stringify({
      google_trends: "Search volume is climbing",
      pinterest: "Pins are active",
    }),
    merchability_score: 0,
    expandability_score: 0,
    topic_strength_score: 0,
    risk_flags: null,
    evidence_quality: 0.58,
    source_count: 2,
  });

  const computed = computeLegacyTrendQualification({
    topic: "Urban Foraging Enthusiasts",
    evidence_quality: 0.58,
    source_count: 2,
  });

  assert.equal(legacy.buyer_persona, "");
  assert.equal(legacy.source, "Google Trends, Reddit, YouTube, Pinterest, Forums");
  assert.ok(legacy.merchability_score > 0);
  assert.ok(Array.isArray(legacy.risk_flags));
  assert.deepEqual(legacy.risk_flags, computed.risk_flags);
}

function testNormalizeFreeTextAndBrandRisk() {
  const text = normalizeFreeText({
    buyer: "Nurse mom",
    style: ["giftable", "funny"],
  });

  assert.match(text, /Nurse mom/);
  assert.match(text, /giftable/);
  assert.equal(containsBrandRisk("Kodak® film club"), true);
}

function testDiversifyKeywordOrderPrefersNewBranches() {
  const ordered = diversifyKeywordOrder([
    {
      phrase: "Retro Garden Club",
      niche_branch: "retro garden club",
      branch_family: "Aesthetic",
      commercial_angle: "aesthetic_lifestyle",
      opportunity_score: 0.82,
      branch_sellability_score: 0.82,
      gifting_potential: false,
    },
    {
      phrase: "Vintage Garden Club Shirt",
      niche_branch: "retro garden club",
      branch_family: "Aesthetic",
      commercial_angle: "aesthetic_lifestyle",
      opportunity_score: 0.8,
      branch_sellability_score: 0.8,
      gifting_potential: false,
    },
    {
      phrase: "Proud Hydroponic Builder",
      niche_branch: "hydroponic builder",
      branch_family: "Identity",
      commercial_angle: "pride_identity",
      opportunity_score: 0.7,
      branch_sellability_score: 0.72,
      gifting_potential: false,
    },
  ]);

  assert.equal(ordered[0].phrase, "Retro Garden Club");
  assert.equal(ordered[1].phrase, "Proud Hydroponic Builder");
}

function testNormalizeKeywordRecordBackfillsLegacyFields() {
  const normalized = normalizeKeywordRecord({
    phrase: "Retro Garden Club",
    niche_branch: "",
    commercial_angle: "humor",
    best_design_angle: "Vintage wink for gardeners",
    buyer_hook: "",
    branch_family: "",
    branch_sellability_score: 0,
    opportunity_score: 0.67,
    exploratory_flag: 0,
    buyer_persona: { segment: "gift buyers" },
  });

  assert.equal(normalized.branch_family, "Humor / Sarcasm");
  assert.equal(normalized.buyer_hook, "Vintage wink for gardeners");
  assert.equal(normalized.branch_sellability_score, 0.67);
  assert.equal(normalized.exploratory_flag, false);
  assert.match(normalized.buyer_persona, /gift buyers/);
}

function testNormalizeKeywordRecordCarriesTrendMerchBriefSnapshot() {
  const merchBrief = buildFallbackTrendMerchBrief({
    topic: "Lake Dad Life",
    sell_reason: "Clear dad identity with outdoor gifting potential.",
    buyer_persona: "Lake-loving dads and gift buyers shopping for them.",
    product_type: "t-shirt",
  });

  const normalized = normalizeKeywordRecord({
    phrase: "lake dad gift",
    niche_branch: "lake dads",
    commercial_angle: "gifting",
    trend_merch_brief_json: JSON.stringify(merchBrief),
  });

  assert.equal(normalized.trend_merch_brief_state, "fallback_brief");
  assert.equal(normalized.trend_merch_brief?.coreBuyerWorld, merchBrief.coreBuyerWorld);
}

function testAssessKeywordBatchRequestsRefillForThinBatch() {
  const thin = assessKeywordBatch([
    {
      phrase: "Retro Garden Club",
      niche_branch: "retro garden club",
      branch_family: "Aesthetic",
      commercial_angle: "aesthetic_lifestyle",
      opportunity_score: 0.61,
      branch_sellability_score: 0.62,
      exploratory_flag: false,
    },
    {
      phrase: "Vintage Garden Club Shirt",
      niche_branch: "retro garden club",
      branch_family: "Aesthetic",
      commercial_angle: "aesthetic_lifestyle",
      opportunity_score: 0.59,
      branch_sellability_score: 0.6,
      exploratory_flag: true,
    },
  ]);

  const strong = assessKeywordBatch([
    { phrase: "Funny Pickleball Moms", niche_branch: "funny pickleball moms", branch_family: "Humor", commercial_angle: "humor_sarcasm", opportunity_score: 0.78, branch_sellability_score: 0.79, exploratory_flag: false },
    { phrase: "Retired Pickleball Club", niche_branch: "retired pickleball club", branch_family: "Identity", commercial_angle: "pride_identity", opportunity_score: 0.74, branch_sellability_score: 0.75, exploratory_flag: false },
    { phrase: "Pickleball Gift for Mom", niche_branch: "pickleball gifts for moms", branch_family: "Gifting", commercial_angle: "gifting", opportunity_score: 0.71, branch_sellability_score: 0.72, exploratory_flag: false },
    { phrase: "Retro Pickleball Aesthetic", niche_branch: "retro pickleball aesthetic", branch_family: "Aesthetic", commercial_angle: "aesthetic_lifestyle", opportunity_score: 0.69, branch_sellability_score: 0.7, exploratory_flag: false },
    { phrase: "Pickleball Teacher Tribe", niche_branch: "pickleball teacher tribe", branch_family: "Profession", commercial_angle: "profession_tribe", opportunity_score: 0.68, branch_sellability_score: 0.69, exploratory_flag: false },
    { phrase: "Dog Mom Pickleball Crew", niche_branch: "dog mom pickleball crew", branch_family: "Identity", commercial_angle: "pride_identity", opportunity_score: 0.67, branch_sellability_score: 0.68, exploratory_flag: false },
    { phrase: "Weekend Pickleball Chaos", niche_branch: "weekend pickleball chaos", branch_family: "Humor", commercial_angle: "humor_sarcasm", opportunity_score: 0.7, branch_sellability_score: 0.71, exploratory_flag: false },
    { phrase: "Minimal Pickleball Club", niche_branch: "minimal pickleball club", branch_family: "Aesthetic", commercial_angle: "aesthetic_lifestyle", opportunity_score: 0.66, branch_sellability_score: 0.67, exploratory_flag: false },
    { phrase: "Pickleball Nana Era", niche_branch: "pickleball nana era", branch_family: "Identity", commercial_angle: "pride_identity", opportunity_score: 0.69, branch_sellability_score: 0.7, exploratory_flag: false },
    { phrase: "Giftable Pickleball Legend", niche_branch: "giftable pickleball legend", branch_family: "Gifting", commercial_angle: "gifting", opportunity_score: 0.72, branch_sellability_score: 0.73, exploratory_flag: false },
    { phrase: "Pickleball Nurse Humor", niche_branch: "pickleball nurse humor", branch_family: "Humor", commercial_angle: "humor_sarcasm", opportunity_score: 0.68, branch_sellability_score: 0.69, exploratory_flag: false },
    { phrase: "Vintage Paddle Social Club", niche_branch: "vintage paddle social club", branch_family: "Aesthetic", commercial_angle: "aesthetic_lifestyle", opportunity_score: 0.67, branch_sellability_score: 0.68, exploratory_flag: false },
  ]);

  assert.equal(thin.state, "thin");
  assert.equal(thin.shouldRefill, true);
  assert.equal(strong.state, "strong");
  assert.equal(strong.shouldRefill, false);
}

function testIdeaSortScorePenalizesRisk() {
  const lowRisk = getIdeaSortScore({
    critic_score: 0.8,
    originality_score: 0.8,
    brief_sellability_score: 0.8,
    trademark_risk: "Low",
  });
  const highRisk = getIdeaSortScore({
    critic_score: 0.8,
    originality_score: 0.8,
    brief_sellability_score: 0.8,
    trademark_risk: "High",
  });

  assert.ok(lowRisk > highRisk);
}

// Phase 6.1 — rank-weight rebalance.
// Construct two ideas that are identical EXCEPT for the three weights we
// shifted (relatability, humor_naturalness, buyer_truth). Idea A leans
// into humor + buyer-truth with moderate relatability. Idea B leans into
// pure relatability with weaker humor + buyer-truth.
//
// Under v1 weights (relatability 0.17, humor 0.12, truth 0.05), idea B
// won (relatability dominated). Under the v2 weights (relatability 0.14,
// humor 0.15, truth 0.08) the comparison flips and A must rank higher.
// This test asserts the intended direction with the live (v2) weights.
function testRankWeightsPreferHumorAndBuyerTruthOverGenericRelatability() {
  const baseFields = {
    critic_score: 0.7,
    originality_score: 0.5,
    brief_sellability_score: 0.6,
    wearability_score: 0.7,
    instant_clarity_score: 0.7,
    buyer_world_anchor_score: 0.6,
    best_seller_taste_score: 0.6,
    text_render_readiness_score: 0.7,
    commercial_signal_score: 0.6,
    style_fit_score: 0.6,
    trademark_risk: "Low",
    is_saturated: false,
    // Neutral humor potential -> no humor trend boost. Keeps the math
    // about the weight delta itself, not about the boost multiplier.
    trend_humor_potential: 0.5,
  };

  // Idea A — humor + buyer-truth strong, relatability moderate (above the
  // genericVoicePenalty floor at 0.5).
  const ideaHumorTruth = {
    ...baseFields,
    slogan: "Insider truth idea",
    relatability_score: 0.55,
    humor_naturalness_score: 0.9,
    buyer_truth_readiness_score: 0.85,
  };
  // Idea B — relatability strong, humor + buyer-truth merely passable.
  const ideaGenericRelatability = {
    ...baseFields,
    slogan: "Generic identity idea",
    relatability_score: 0.9,
    humor_naturalness_score: 0.55,
    buyer_truth_readiness_score: 0.55,
  };

  const scoreHumorTruth = getIdeaSortScore(ideaHumorTruth);
  const scoreGenericRelatability = getIdeaSortScore(ideaGenericRelatability);

  assert.ok(
    scoreHumorTruth > scoreGenericRelatability,
    `Phase 6.1 ordering check failed: humor+truth idea ${scoreHumorTruth.toFixed(4)} should outrank relatability-only idea ${scoreGenericRelatability.toFixed(4)}.`,
  );
}

// Phase 6.1 — also confirm the v2 originality bump (0.02 -> 0.04) actually
// shifts ordering. Two ideas identical except for originality_score.
function testRankWeightsRewardOriginalityMoreThanV1() {
  const baseFields = {
    critic_score: 0.65,
    brief_sellability_score: 0.6,
    relatability_score: 0.7,
    wearability_score: 0.7,
    humor_naturalness_score: 0.7,
    instant_clarity_score: 0.7,
    buyer_world_anchor_score: 0.6,
    best_seller_taste_score: 0.6,
    text_render_readiness_score: 0.7,
    commercial_signal_score: 0.6,
    buyer_truth_readiness_score: 0.65,
    style_fit_score: 0.6,
    trademark_risk: "Low",
    is_saturated: false,
    trend_humor_potential: 0.5,
  };

  const lowOrig = getIdeaSortScore({ ...baseFields, slogan: "low orig", originality_score: 0.3 });
  const highOrig = getIdeaSortScore({ ...baseFields, slogan: "high orig", originality_score: 0.9 });
  const delta = highOrig - lowOrig;

  // v1 delta would be (0.9 - 0.3) * 0.02 = 0.012.
  // v2 delta is        (0.9 - 0.3) * 0.04 = 0.024.
  // Asserting > 0.018 catches v1 weights but accepts small drift in v2.
  assert.ok(
    delta > 0.018,
    `Phase 6.1 originality delta should reflect v2 weight (~0.024); got ${delta.toFixed(4)} (v1 would be ~0.012).`,
  );
}

function testTextRenderReadinessPrefersCompactHooks() {
  const shortReadiness = computeTextRenderReadinessScore({
    slogan: "Chaos Coordinator",
    product_type: "t-shirt",
  });
  const longReadiness = computeTextRenderReadinessScore({
    slogan: "My Introvert Superpower Is Avoiding Small Talk Forever",
    product_type: "t-shirt",
    composition_layout: "Minimalist Left Pocket Crest",
  });

  const shortScore = getIdeaSortScore({
    slogan: "Chaos Coordinator",
    critic_score: 0.78,
    originality_score: 0.74,
    brief_sellability_score: 0.76,
    buyer_hook: "Moms juggling family chaos",
    niche_branch: "chaos coordinator moms",
    commercial_angle: "pride_identity",
    best_style: "Clean Typography",
    recommended_style: "Clean Typography",
    product_type: "t-shirt",
    trademark_risk: "Low",
  });
  const longScore = getIdeaSortScore({
    slogan: "My Introvert Superpower Is Avoiding Small Talk Forever",
    critic_score: 0.78,
    originality_score: 0.74,
    brief_sellability_score: 0.76,
    buyer_hook: "Sarcastic introverts who hate small talk",
    niche_branch: "introvert sarcasm",
    commercial_angle: "humor_sarcasm",
    best_style: "Line Art",
    recommended_style: "Clean Typography",
    product_type: "t-shirt",
    composition_layout: "Minimalist Left Pocket Crest",
    trademark_risk: "Low",
  });

  assert.ok(shortReadiness > longReadiness);
  assert.equal(getTextRenderRiskLevel({ slogan: "Chaos Coordinator", product_type: "t-shirt" }), "low");
  assert.ok(["moderate", "high"].includes(getTextRenderRiskLevel({
    slogan: "My Introvert Superpower Is Avoiding Small Talk Forever",
    product_type: "t-shirt",
    composition_layout: "Minimalist Left Pocket Crest",
  })));
  assert.ok(shortScore > longScore);
}

function testTextRenderReadinessPenalizesExplanationHooks() {
  const buyerClearReadiness = computeTextRenderReadinessScore({
    slogan: "Night Shift Nurse Club",
    product_type: "t-shirt",
  });
  const explanationHeavyReadiness = computeTextRenderReadinessScore({
    slogan: "If You Know You Know Nurse Edition",
    product_type: "t-shirt",
  });

  assert.ok(buyerClearReadiness > explanationHeavyReadiness);
}

function testRelatabilityAndWearabilityPreferBuyerClearIdeas() {
  const strongIdea = {
    slogan: "Proud Hydro Mom Club",
    niche_branch: "hydroponic moms",
    buyer_hook: "Moms who build and maintain home hydroponic systems",
    angle_reason: "Strong identity buy for hydroponic moms",
    commercial_angle: "pride_identity",
    creative_direction: "Clean badge-style apparel graphic",
  };
  const weakIdea = {
    slogan: "General niche concept for apparel buyer",
    niche_branch: "",
    buyer_hook: "",
    angle_reason: "",
    commercial_angle: "pride_identity",
    creative_direction: "",
  };

  assert.ok(computeRelatabilityScore(strongIdea) > computeRelatabilityScore(weakIdea));
  assert.ok(computeWearabilityScore(strongIdea) > computeWearabilityScore(weakIdea));
  assert.ok(computeHumorNaturalnessScore({ ...strongIdea, commercial_angle: "humor_sarcasm", slogan: "Weekend Hydro Chaos Club" }) >= 0.5);
}

function testNormalizeBriefAndFallbackBriefs() {
  const normalized = normalizeBrief(
    {
      commercial_angle: "gift",
      buyer_hook: "",
      commercial_mode: " buyer truth ",
      humor_mode: "self-own",
      humor_intensity: "strong",
      shirt_test: "Wear it to pickleball with pride",
      thumbnail_test: "The joke reads fast in search results",
      visual_metaphor: "one paddle badge",
      sellability_score: 0.81,
    },
    {
      niche: "pickleball moms",
      nicheBranch: "funny pickleball moms",
      branchFamily: "Giftable Pickleball",
      commercialAngle: "pride_identity",
      buyerPersona: "Moms who play pickleball",
      buyerHook: "Gift buyers shopping for fun pickleball moms",
      branchSellabilityScore: 0.74,
      exploratoryFlag: false,
    }
  );

  const briefs = buildFallbackBriefs({
    niche: "pickleball moms",
    nicheBranch: "funny pickleball moms",
    branchFamily: "Giftable Pickleball",
    commercialAngle: "pride_identity",
    buyerPersona: "Moms who play pickleball",
    buyerHook: "Gift buyers shopping for fun pickleball moms",
    branchSellabilityScore: 0.74,
    exploratoryFlag: false,
    isGiftable: true,
  });

  assert.equal(normalized.commercial_angle, "gifting");
  assert.equal(normalized.buyer_hook, "Gift buyers shopping for fun pickleball moms");
  assert.equal(normalized.commercial_mode, "buyer truth");
  assert.equal(normalized.humor_mode, "self-own");
  assert.equal(normalized.humor_intensity, "strong");
  assert.equal(normalized.shirt_test, "Wear it to pickleball with pride");
  assert.equal(normalized.thumbnail_test, "The joke reads fast in search results");
  assert.equal(normalized.visual_metaphor, "one paddle badge");
  assert.ok(briefs.length >= 2);
  assert.ok(briefs.some((brief) => brief.commercial_angle === "gifting"));
  assert.ok(briefs.some((brief) => Boolean(brief.commercial_mode)));
  assert.ok(briefs.some((brief) => Boolean(brief.shirt_test)));
  assert.ok(briefs.some((brief) => Boolean(brief.thumbnail_test)));
}

function testEnrichIdeaWithMatchedBriefCarriesCommercialSignals() {
  const enriched = enrichIdeaWithMatchedBrief(
    {
      slogan: "Retired Pickleball Chaos Club",
      niche_branch: "retired pickleball moms",
      branch_family: "Humor",
      commercial_angle: "humor_sarcasm",
    },
    [{
      niche_branch: "retired pickleball moms",
      branch_family: "Humor",
      commercial_angle: "humor_sarcasm",
      commercial_mode: "buyer-truth",
      humor_mode: "self-own",
      humor_intensity: "strong",
      shirt_test: "A real retired pickleball mom should proudly wear this in public.",
      thumbnail_test: "The hook should read in two seconds at thumbnail size.",
      visual_metaphor: "One clean paddle badge amplifies the line.",
    }],
  );

  assert.equal(enriched.commercial_mode, "buyer-truth");
  assert.equal(enriched.humor_mode, "self-own");
  assert.equal(enriched.humor_intensity, "strong");
  assert.equal(enriched.shirt_test, "A real retired pickleball mom should proudly wear this in public.");
  assert.equal(enriched.thumbnail_test, "The hook should read in two seconds at thumbnail size.");
  assert.equal(enriched.visual_metaphor, "One clean paddle badge amplifies the line.");
}

function testAssessIdeaBatchMarksThinSets() {
  const thin = assessIdeaBatch([
    { slogan: "General niche concept", critic_score: 0.42, brief_sellability_score: 0.44, originality_score: 0.41, commercial_angle: "pride_identity" },
    { slogan: "Another generic concept", critic_score: 0.45, brief_sellability_score: 0.46, originality_score: 0.4, commercial_angle: "pride_identity" },
  ]);
  const strong = assessIdeaBatch([
    { slogan: "Proud Hydro Mom Club", niche_branch: "hydroponic moms", buyer_hook: "Hydroponic moms", angle_reason: "identity", critic_score: 0.78, brief_sellability_score: 0.8, originality_score: 0.66, commercial_angle: "pride_identity" },
    { slogan: "Weekend Hydro Chaos Club", niche_branch: "hydroponic chaos", buyer_hook: "Funny hydroponic hobbyists", angle_reason: "humor", critic_score: 0.75, brief_sellability_score: 0.76, originality_score: 0.63, commercial_angle: "humor_sarcasm" },
    { slogan: "Gift for the Plant Lab Dad", niche_branch: "hydroponic dads", buyer_hook: "Gift buyers for hydro dads", angle_reason: "gift", critic_score: 0.73, brief_sellability_score: 0.75, originality_score: 0.6, commercial_angle: "gifting" },
    { slogan: "Minimal Hydro Social Club", niche_branch: "minimal hydro", buyer_hook: "Aesthetic hydro growers", angle_reason: "aesthetic", critic_score: 0.7, brief_sellability_score: 0.72, originality_score: 0.58, commercial_angle: "aesthetic_lifestyle" },
    { slogan: "Hydro Teacher Tribe", niche_branch: "hydro teachers", buyer_hook: "Teachers who love hydroponics", angle_reason: "profession", critic_score: 0.69, brief_sellability_score: 0.71, originality_score: 0.57, commercial_angle: "profession_tribe" },
  ]);

  assert.equal(thin.state, "thin");
  assert.equal(strong.state, "workable");
}

function testSearchTopicNormalizationAndTargetExpansion() {
  assert.equal(normalizeSearchTopic("   retro gaming   "), "retro gaming");
  assert.equal(normalizeSearchTopic(""), "");

  const generalTarget = buildBroadSearchTarget("", "t-shirt");
  const specificTarget = buildBroadSearchTarget("retro gaming", "t-shirt");
  const phoneCaseTarget = buildBroadSearchTarget("", "phone-case");

  assert.match(generalTarget, /emerging US t-shirts POD niches/i);
  assert.match(specificTarget, /retro gaming/i);
  assert.match(specificTarget, /buyer-ready sub-niches/i);
  assert.match(specificTarget, /adjacent angles/i);
  assert.match(phoneCaseTarget, /phone cases/i);
}

function testProductProfilesNormalizeAndExpandSafely() {
  assert.equal(normalizeProductType("Phone Case"), "phone-case");
  assert.equal(normalizeProductType("Kids T-Shirts"), "kids-t-shirt");
  assert.equal(normalizeProductType("Pullover Hoodie"), "hoodie");

  const hatProfile = getProductProfile("hat");
  const kidsProfile = getProductProfile("kids-t-shirt");

  assert.equal(hatProfile.singularLabel, "Hat");
  assert.match(hatProfile.visualGuidance, /embroidery|patch/i);
  assert.match(kidsProfile.copyGuidance, /age-appropriate|parent-approved/i);
}

function testProductAwarePromptsStaySharedButSpecific() {
  const prompt = buildPrompt(
    {
      slogan: "Lake Dad Energy",
      visualDescription: "bold lake-life badge",
      creative_direction: "Chunky front graphic",
      style_reason: "Keep it simple and hat friendly.",
      niche_branch: "lake life dads",
      commercial_angle: "pride_identity",
      product_type: "hat",
    },
    "Clean Typography",
    { niche: "lake life dad", productType: "hat" }
  );

  const imagePrompts = buildImagePromptVariants({
    prompt: "Create a strong outdoor dad graphic.",
    aspectRatio: "1:1",
    productType: "phone-case",
    slogan: "Coquette Cowgirl",
    niche: "coquette western",
    nicheBranch: "girly western phone cases",
    buyerPersona: "Young women who want a stylish phone accessory",
  });

  assert.match(prompt, /TARGET PRODUCT: Hat/i);
  assert.match(prompt, /patch|embroidery/i);
  assert.match(imagePrompts[0], /phone case/i);
  assert.match(imagePrompts[0], /camera cutout/i);
}

function testCommercialBriefPromptTightensDirectionAndVisualRules() {
  const prompt = buildCommercialBriefPrompt({
    niche: "night shift nurses",
    marketData: "Nurse humor sells when it feels fast, insider, and wearable.",
    trendContext: "TREND CONTEXT:\n* Target Buyer: night shift nurses",
    nicheBranch: "night shift nurses",
    branchFamily: "Humor",
    commercialAngle: "humor_sarcasm",
    secondaryCommercialAngle: "",
    buyerPersona: "Night shift nurses who want dry insider humor",
    buyerHook: "Overworked nurses who want to feel seen fast",
    branchSellabilityScore: 0.78,
    competitionReason: "Most listings are generic nurse life jokes.",
    isGiftable: true,
    bestDesignAngle: "Dry insider contradiction",
    productLabel: "T-Shirt",
    marketLabel: "Amazon Merch shirts",
    keywordFitGuidance: "Favor buyer-readable long-tail phrasing.",
    designGoal: "shirt-ready humor with instant readability",
    visualGuidance: "clean centered chest print",
  });

  assert.match(prompt, /VISUAL FOCUS RULES/i);
  assert.match(prompt, /if you know you know|let me explain|here's why/i);
  assert.match(prompt, /at least 1 brief should be a conservative, non-exploratory buyer-ready branch/i);
  assert.match(prompt, /include at least 1 clear recipient or gifting branch/i);
  assert.match(prompt, /must not explain the copy literally/i);
  assert.match(prompt, /coffee cup, battery icon, heart, lightning bolt, generic badge\/seal/i);
  assert.match(prompt, /contradiction meter|warning strip|role-specific object in a failing state/i);
  assert.match(prompt, /commercial_mode, humor_mode, humor_intensity, shirt_test, thumbnail_test, and visual_metaphor/i);
  assert.match(prompt, /HUMOR COVERAGE/i);
  assert.match(prompt, /Buyability and humor are not opposites/i);
  assert.match(prompt, /repeatable joke family/i);
}

function testImagePromptVariantsCarryMerchVisualContext() {
  const executionPlan = buildImageExecutionPlan({
    productType: "t-shirt",
    slogan: "My Patience Is On Backorder",
    style: "Clean Typography",
    nicheBranch: "night shift nurses",
    buyerHook: "Overworked nurses who want dry insider humor",
    commercialAngle: "humor_sarcasm",
    commercialAngleReason: "Dry insider humor sells because nurses want to feel seen fast.",
    merchBrief: {
      version: 1,
      productType: "t-shirt",
      coreBuyerWorld: "night shift nurses",
      buyerRoles: ["nurses"],
      emotionalHooks: [],
      identityHooks: ["night shift"],
      phraseLanes: ["dry nurse survival phrases"],
      visualLanes: ["bold medical badge"],
      keywordSeeds: [],
      giftAngles: [],
      humorAngles: ["dry professional self-deprecation"],
      buyerTensions: [],
      insiderJokes: [],
      giftMoments: [],
      purchaseTriggers: [],
      thumbnailHooks: [],
      copyGuardrails: ["keep the slogan natural and wearable"],
      avoidList: ["generic stethoscope clip art"],
      recommendedStyle: "Clean Typography",
      briefScore: 0.8,
      generatedAt: new Date().toISOString(),
      sourceMode: "fallback",
    },
  });
  const imagePrompts = buildImagePromptVariants({
    prompt: "Create a premium nurse humor graphic.",
    aspectRatio: "1:1",
    productType: "t-shirt",
    slogan: "My Patience Is On Backorder",
    niche: "nurse humor",
    nicheBranch: "night shift nurses",
    buyerPersona: "Overworked nurses who want dry insider humor",
    visualLanes: [
      "vintage medical badge with worn ink texture",
      "bold typography with a heartbeat underline",
    ],
    humorAngles: [
      "dry professional self-deprecation",
      "occupational hazard humor",
    ],
    emotionalHooks: [
      "feeling seen after a hard shift",
    ],
    commercialAngle: "humor_sarcasm",
    compositionLayout: "Bold Typographic Stack",
    usedStylesInRun: ["Clean Typography", "Retro Groovy"],
    executionPlan,
    commercialAngleReason: "Dry insider humor sells because nurses want to feel seen fast.",
  });

  assert.match(imagePrompts[0], /CLEAN FULL MODE/i);
  assert.match(imagePrompts[0], /Best visual lane/i);
  assert.match(imagePrompts[0], /Humor mechanism/i);
  assert.match(imagePrompts[0], /Run diversity/i);
  assert.match(imagePrompts[0], /outline-only/i);
  assert.match(imagePrompts[0], /solid-fill (visual weight|key words)/i);
  assert.match(imagePrompts[0], /garment silhouette|mockup/i);
  assert.match(imagePrompts[0], /repeat the slogan|repeated slogan text/i);
  assert.match(imagePrompts[0], /Purchase trigger/i);
  assert.match(imagePrompts[0], /Thumbnail\/readability goal/i);
  assert.match(imagePrompts[0], /Palette/i);
  assert.match(imagePrompts[0], /Composition/i);
  assert.ok(imagePrompts[0].length < 3200);
  assert.doesNotMatch(imagePrompts[0], /ANTI-AI AESTHETIC RULES/i);
  assert.doesNotMatch(imagePrompts[0], /UNIVERSAL QUALITY RULES/i);
  assert.doesNotMatch(imagePrompts[0], /background fill/i);
  assert.doesNotMatch(imagePrompts[0], /off-white as fill/i);
  assert.doesNotMatch(imagePrompts[0], /EMOTIONAL DIRECTION/i);
}

function testImagePromptVariantsCarryCommercialSignalBlocks() {
  const imagePrompts = buildImagePromptVariants({
    prompt: "Create a sharp nurse humor graphic.",
    aspectRatio: "1:1",
    productType: "t-shirt",
    slogan: "My Patience Is On Backorder",
    niche: "nurse humor",
    nicheBranch: "night shift nurses",
    buyerPersona: "Overworked nurses who want dry insider humor",
    commercialAngle: "humor_sarcasm",
    buyerTension: "Feeling fried but still wanting to look competent and funny",
    insiderTruth: "Only night shift nurses understand the 3 a.m. charting fog",
    giftTrigger: "nurse appreciation week gift",
    purchaseTrigger: "The joke should read instantly without explanation",
    thumbnailHook: "One bold badge shape with a heartbeat underline",
    commercialMode: "buyer-truth before pun",
    humorMode: "insider truth",
    humorIntensity: "strong",
    shirtTest: "A real nurse should wear it proudly on an off day",
    thumbnailTest: "The phrase lands in two seconds at thumbnail size",
    visualMetaphor: "heartbeat badge with one backorder cue",
    weirdnessCeiling: "Keep it playful, not surreal or cluttered.",
  });

  assert.match(imagePrompts[0], /Buyer truth to visualize/i);
  assert.match(imagePrompts[0], /Only night shift nurses understand/i);
  assert.match(imagePrompts[0], /Purchase trigger/i);
  assert.match(imagePrompts[0], /Thumbnail\/readability goal/i);
  assert.match(imagePrompts[0], /Commercial mode/i);
  assert.match(imagePrompts[0], /Humor mechanism/i);
  assert.match(imagePrompts[0], /intensity strong/i);
  assert.match(imagePrompts[0], /Shirt test/i);
  assert.match(imagePrompts[0], /Visual metaphor/i);
  assert.match(imagePrompts[0], /one clear focal hierarchy/i);
  assert.match(imagePrompts[0], /graphic amplifies|buyer truth/i);

  const doubleQuotedSloganPrompts = buildImagePromptVariants({
    prompt: 'Create a sharp nurse humor graphic with "My Patience Is On Backorder".',
    aspectRatio: "1:1",
    productType: "t-shirt",
    slogan: '"My Patience Is On Backorder"',
    niche: "nurse humor",
  });
  assert.match(doubleQuotedSloganPrompts[0], /'My Patience Is On Backorder'/);
  assert.match(doubleQuotedSloganPrompts[1], /exact slogan 'My Patience Is On Backorder'/);
  assert.doesNotMatch(doubleQuotedSloganPrompts[1], /exact slogan "My Patience Is On Backorder"/);
}

function testCompactImagePromptModeKeepsCoreRequirementsReadable() {
  const fullPrompts = buildImagePromptVariants({
    prompt: "Create a sharp nurse humor graphic with My Patience Is On Backorder.",
    aspectRatio: "1:1",
    productType: "t-shirt",
    slogan: "My Patience Is On Backorder",
    niche: "nurse humor",
    nicheBranch: "night shift nurses",
    buyerPersona: "Overworked nurses who want dry insider humor",
    commercialAngle: "humor_sarcasm",
    buyerTension: "Feeling fried but still wanting to look competent and funny",
    insiderTruth: "Only night shift nurses understand the 3 a.m. charting fog",
    giftTrigger: "nurse appreciation week gift",
    purchaseTrigger: "The joke should read instantly without explanation",
    thumbnailHook: "One bold badge shape with a heartbeat underline",
    commercialMode: "buyer-truth before pun",
    humorMode: "insider truth",
    humorIntensity: "strong",
    compositionLayout: "Bold Typographic Stack",
  });
  const compactPrompts = buildImagePromptVariants({
    prompt: "Create a sharp nurse humor graphic with My Patience Is On Backorder.",
    aspectRatio: "1:1",
    productType: "t-shirt",
    slogan: "My Patience Is On Backorder",
    niche: "nurse humor",
    nicheBranch: "night shift nurses",
    buyerPersona: "Overworked nurses who want dry insider humor",
    commercialAngle: "humor_sarcasm",
    buyerTension: "Feeling fried but still wanting to look competent and funny",
    insiderTruth: "Only night shift nurses understand the 3 a.m. charting fog",
    giftTrigger: "nurse appreciation week gift",
    purchaseTrigger: "The joke should read instantly without explanation",
    thumbnailHook: "One bold badge shape with a heartbeat underline",
    commercialMode: "buyer-truth before pun",
    humorMode: "insider truth",
    humorIntensity: "strong",
    compositionLayout: "Bold Typographic Stack",
    promptMode: "compact",
  });

  assert.ok(compactPrompts[0].length < fullPrompts[0].length);
  assert.ok(compactPrompts[0].length < 1800);
  assert.ok(fullPrompts[0].length < 3200);
  assert.match(compactPrompts[0], /'My Patience Is On Backorder'/);
  assert.match(compactPrompts[0], /pure white RGB\(255,255,255\)/i);
  assert.match(compactPrompts[0], /Buyer truth/i);
  assert.match(compactPrompts[0], /Humor mechanism/i);
  assert.match(compactPrompts[0], /Graphic role/i);
  assert.match(compactPrompts[0], /Layout/i);
  assert.match(compactPrompts[0], /Palette/i);
  assert.match(compactPrompts[0], /Render finish/i);
  assert.match(compactPrompts[0], /solid screen-print colors|solid-fill/i);
  assert.match(compactPrompts[0], /no .*mockup|mockup/i);
  assert.doesNotMatch(compactPrompts[0], /COMPACT HIGH-SIGNAL MODE/i);
  assert.doesNotMatch(compactPrompts[0], /Purchase reason/i);
  assert.doesNotMatch(compactPrompts[0], /CORE DESIGN: You are generating/i);
  assert.doesNotMatch(compactPrompts[0], /UNIVERSAL QUALITY RULES/i);
  assert.doesNotMatch(compactPrompts[0], /ANTI-AI AESTHETIC RULES/i);
}

function testCompactPromptSanitizesBuyerContextAndAvoidsClippedFragments() {
  const executionPlan = buildImageExecutionPlan({
    productType: "t-shirt",
    slogan: "Film Loaded. Mom Moved. Amateur Photographer Blunder.",
    style: "Gorpcore Utility",
    nicheBranch: "retro hobbyist photographers of",
    buyerHook: "hobbyist photographers of",
    commercialAngle: "aesthetic_lifestyle",
    compositionLayout: "Bold Typographic Stack",
  });

  const compactPrompts = buildImagePromptVariants({
    prompt: [
      "SLOGAN TEXT TO INCLUDE: \"Film Loaded. Mom Moved. Amateur Photographer Blunder.\"",
      "VISUAL CONCEPT: The slogan is presented in a bold, slightly playful retro font, with 'Film Loaded' on the top line and 'Mom Moved' directly below. A minimalist, horizontal banner design features a small, stylized shutter icon to the left, and a tiny.",
      "CREATIVE DIRECTION: Bold typography leads, with a graphic element symbolizing both readiness and disruption.",
    ].join("\n"),
    aspectRatio: "3:4",
    productType: "t-shirt",
    slogan: "Film Loaded. Mom Moved. Amateur Photographer Blunder.",
    niche: "retro hobbyist photographers of",
    nicheBranch: "retro hobbyist photographers of",
    buyerPersona: "hobbyist photographers of",
    commercialAngle: "aesthetic_lifestyle",
    compositionLayout: "Bold Typographic Stack",
    style: "Gorpcore Utility",
    promptMode: "compact",
    executionPlan,
  });

  assert.match(compactPrompts[0], /Buyer\/niche: retro hobbyist photographers/i);
  assert.doesNotMatch(compactPrompts[0], /retro hobbyist photographers of \| hobbyist photographers of/i);
  assert.doesNotMatch(compactPrompts[0], /indicating\./i);
  assert.doesNotMatch(compactPrompts[0], /and a tiny\./i);
  assert.doesNotMatch(compactPrompts[0], /\bif\.\s*$/im);
  assert.match(compactPrompts[0], /Graphic role/i);
  assert.match(compactPrompts[0], /Style: Gorpcore Utility; keep the utility cues analog-camera led, not outdoor-gear led/i);
}

function testCompactPromptAddsShortStyleCorrectionWithoutBloating() {
  const executionPlan = buildImageExecutionPlan({
    productType: "t-shirt",
    slogan: "Love You To The Moon Nana",
    style: "90s Bootleg",
    nicheBranch: "grandma gifting",
    buyerHook: "A sentimental grandma gift",
    commercialAngle: "gifting",
    compositionLayout: "Illustrated Scene With Text",
  });

  const compactPrompts = buildImagePromptVariants({
    prompt: "Create a sentimental grandma gift design with a warm illustrated scene.",
    aspectRatio: "3:4",
    productType: "t-shirt",
    slogan: "Love You To The Moon Nana",
    niche: "grandma gifting",
    nicheBranch: "grandma gifting",
    buyerPersona: "A sentimental grandma gift",
    commercialAngle: "gifting",
    compositionLayout: "Illustrated Scene With Text",
    style: "90s Bootleg",
    promptMode: "compact",
    executionPlan,
  });

  assert.match(compactPrompts[0], /Style: 90s Bootleg; keep collage detail secondary to warmth/i);
  assert.ok(compactPrompts[0].length < 1800);
}

function testCompactPromptNormalizesBuyerNoiseAndHumorTaxonomy() {
  const compactPrompts = buildImagePromptVariants({
    prompt: "Create a simple retired librarian shirt design.",
    aspectRatio: "3:4",
    productType: "t-shirt",
    slogan: "Quiet Please. (I'm Retired).",
    niche: "librarian still shushes retired humor",
    nicheBranch: "librarian still shushes retired humor",
    buyerPersona: "librarians or their retireds",
    commercialAngle: "humor_sarcasm",
    compositionLayout: "Simple Centered Text",
    style: "Vintage Hobby Badge",
    buyerTruthUsed: "The persistent urge to ask for quiet even after retirement.",
    humorMechanism: "cute_plus_adult_truth",
    promptMode: "compact",
  });

  assert.match(compactPrompts[0], /Buyer\/niche: librarian still shushes retired humor \| librarians/i);
  assert.doesNotMatch(compactPrompts[0], /retireds/i);
  assert.doesNotMatch(compactPrompts[0], /\bor their\b/i);
  assert.match(compactPrompts[0], /Humor mechanism: a friendly setup with a grown-up honest twist/i);
  assert.doesNotMatch(compactPrompts[0], /cute_plus_adult_truth/i);
  assert.match(compactPrompts[0], /Style: Vintage Hobby Badge; keep the hobby-badge flavor in the type treatment, not a literal crest frame/i);
}

function testIdeaGenerationPromptRejectsExplanationHeavyJokes() {
  const prompt = buildIdeaGenerationPrompt({
    niche: "night shift nurses",
    creativeAnchor: "night shift nurses",
    commercialSearchContext: "gift for night shift nurses",
    marketData: "Nurse humor sells when the line is fast and specific.",
    trendContext: "MERCH STRATEGY BRIEF:\n- Core buyer world: night shift nurses",
    productLabel: "T-Shirt",
    designGoal: "shirt-ready humor with instant readability",
    visualGuidance: "clean centered chest print",
    copyGuidance: "keep it short and wearable",
    briefSummary: "1. Branch: night shift nurses\nPrimary angle: Humor\nWhy it can sell: Feels instantly true.\nBuyer hook: Overworked nurses who want dry insider humor.\nBrief sellability: 0.82\nExploratory: no\nSlogan direction: Dry insider truth with one strong contradiction.\nVisual focus: One bold badge shape and a heartbeat underline",
    competitionReason: "Most current listings are generic nurse life phrases.",
  });

  assert.match(prompt, /if you know you know|let me explain|here's why/i);
  assert.match(prompt, /COMMERCIAL SEARCH CONTEXT/i);
  assert.match(prompt, /DO NOT turn it into a raw marketplace label/i);
  assert.match(prompt, /plain insider truth/i);
  assert.match(prompt, /Avoid slogans whose whole joke is "only X would understand this\."/i);
  assert.match(prompt, /Official X Trainer|Certified X Parent|Licensed X Chaos Manager|Registered X Club/i);
  assert.match(prompt, /X Mode: Activated|My Co-Pilot|survival squad|chaos coordinator/i);
  assert.match(prompt, /barking passion|pawsome|fur-ever/i);
  assert.match(prompt, /generic sticker-pack title, greeting card pun, or Canva quote badge/i);
  assert.match(prompt, /creative_direction and visualDescription must amplify the slogan/i);
  assert.match(prompt, /coffee cup|battery icon|heart|lightning bolt/i);
  assert.match(prompt, /must not explain the joke literally/i);
  assert.match(prompt, /BUYER-TRUTH HUMOR LAYER/i);
  assert.match(prompt, /buyer_truth_used, humor_mechanism, and purchase_reason/i);
  assert.match(prompt, /My Knees Retired Before I Did/i);
  assert.match(prompt, /humor_mechanism must be one of/i);
  assert.match(prompt, /MERCH MARKET SIGNALS/i);
  assert.match(prompt, /STYLE DIVERSITY/i);
  assert.match(prompt, /LAYOUT DIVERSITY/i);
  assert.ok(prompt.length < 15000, "idea prompt should stay compact enough for Gemini to prioritize the strongest instructions");

  const buyerTruthRules = buildBuyerTruthHumorBlock();
  assert.match(buyerTruthRules, /self_own/i);
  assert.match(buyerTruthRules, /daily_frustration/i);
  assert.match(buyerTruthRules, /giftable_identity/i);
  assert.ok(buyerTruthRules.length < 1600);

  const keywordRules = buildKeywordMerchRulesBlock({
    commercialAngleList: "- humor_sarcasm: humor\n- gifting: gift buyers",
    productLabel: "T-Shirt",
    exampleBuyerWorld: "gardeners",
  });
  assert.match(keywordRules, /KEYWORD GENERATION RULES/i);
  assert.match(keywordRules, /HUMOR COVERAGE/i);
  assert.match(keywordRules, /life is better with X|powered by X|funny X shirt/i);
  assert.match(keywordRules, /commercial_angle/i);
  assert.match(keywordRules, /idea-generation-ready/i);
  assert.match(keywordRules, /at least 3 distinct slogans or visual treatments/i);
  assert.match(keywordRules, /usable tension words for the idea generator/i);
  assert.ok(keywordRules.length < 4500);
}

function testResolveCreativeIdeaPromptContextPrefersHumanAnchorOverWeakSearchPhrase() {
  const resolved = resolveCreativeIdeaPromptContext({
    niche: "gift for toddler dads",
    keywordPhrase: "gift for toddler dads",
    keywordNicheBranch: "toddler dad burnout",
    trendTopic: "Toddler Dad Survival Squad",
    merchBrief: {
      coreBuyerWorld: "toddler dads",
      keywordSeeds: ["toddler dad burnout"],
      buyerTensions: ["Constantly outnumbered and visibly running on fumes"],
    },
  });

  assert.equal(resolved.commercialSearchContext, "gift for toddler dads");
  assert.equal(resolved.weakKeywordPhrase, true);
  assert.equal(resolved.creativeAnchor, "toddler dad burnout");

  const strong = resolveCreativeIdeaPromptContext({
    niche: "toddler dad burnout",
    keywordPhrase: "toddler dad burnout",
    keywordNicheBranch: "toddler dad burnout",
    trendTopic: "Toddler Dad Survival Squad",
    merchBrief: { coreBuyerWorld: "toddler dads" },
  });
  assert.equal(strong.weakKeywordPhrase, false);
  assert.equal(strong.creativeAnchor, "toddler dad burnout");
}

function testBuildPromptAddsAngleExecutionRules() {
  const prompt = buildPrompt(
    {
      slogan: "My Patience Is On Backorder",
      visualDescription: "bold medical badge with dry humor typography",
      creative_direction: "Clean layout with one strong focal decision",
      style_reason: "Keep the joke readable and wearable for overworked nurses.",
      niche_branch: "night shift nurses",
      commercial_angle: "humor_sarcasm",
      angle_reason: "Dry insider humor sells well for nurses who want to feel understood.",
      buyer_truth_used: "night shift nurses feel overworked but still want dry competent humor",
      humor_mechanism: "daily_frustration",
      purchase_reason: "night shift nurses recognize the frustration and would wear it as self-aware identity humor",
      product_type: "t-shirt",
    },
    "Clean Typography",
    { niche: "nurse humor", productType: "t-shirt" }
  );

  assert.match(prompt, /HUMOR EXECUTION RULES/i);
  assert.match(prompt, /BUYER TRUTH BEHIND THE DESIGN: night shift nurses/i);
  assert.match(prompt, /HUMOR MECHANISM: daily_frustration/i);
  assert.match(prompt, /PURCHASE REASON: night shift nurses recognize/i);
  assert.match(prompt, /gradient glow/i);
  assert.match(prompt, /metallic sheen/i);
}

function testBuildPromptSupportsTierOneStyles() {
  const prompt = buildPrompt(
    {
      slogan: "1.44 MB of Pure Nostalgia",
      visualDescription: "retro-tech collage with oversized dramatic headline",
      creative_direction: "Bootleg tech nostalgia with one dominant text block",
      style_reason: "Nostalgia has to feel dramatic but still readable at thumbnail size.",
      niche_branch: "retro tech nostalgia",
      commercial_angle: "pride_identity",
      angle_reason: "Tech nostalgia buyers want obvious identity and era cues.",
      product_type: "t-shirt",
    },
    "90s Bootleg",
    { niche: "retro tech nostalgia", productType: "t-shirt" }
  );

  assert.match(prompt, /STYLE: 90s Bootleg/i);
  assert.match(prompt, /collage/i);
}

function testImageExecutionPlanAddsMerchGuardrails() {
  const plan = buildImageExecutionPlan({
    productType: "t-shirt",
    slogan: "My Introvert Superpower Is Avoiding Small Talk",
    style: "Line Art",
    niche: "introvert humor",
    nicheBranch: "sarcastic introverts",
    buyerHook: "People who like dry social-avoidance humor",
    commercialAngle: "humor_sarcasm",
    usedStylesInRun: ["Clean Typography"],
    merchBrief: {
      version: 1,
      productType: "t-shirt",
      coreBuyerWorld: "introverts who protect their alone time",
      buyerRoles: ["introverts"],
      emotionalHooks: [],
      identityHooks: ["social battery"],
      phraseLanes: ["dry introvert survival phrases", "social battery humor"],
      visualLanes: ["bold typographic badge"],
      keywordSeeds: [],
      giftAngles: [],
      humorAngles: ["dry social avoidance humor"],
      commercialModes: ["buyer-truth before pun"],
      humorModes: ["self-own"],
      visualMetaphors: ["one low-battery icon only"],
      shirtTests: ["A real introvert should feel fine wearing this to brunch"],
      thumbnailTests: ["The phrase needs to land in two seconds"],
      humorIntensityDefault: "strong",
      buyerTensions: [],
      insiderJokes: [],
      giftMoments: [],
      purchaseTriggers: [],
      thumbnailHooks: [],
      copyGuardrails: ["keep the slogan wearable and natural"],
      avoidList: ["generic stock smiley faces"],
      recommendedStyle: "Clean Typography",
      briefScore: 0.8,
      generatedAt: new Date().toISOString(),
      sourceMode: "fallback",
    },
  });

  assert.equal(plan.recommendedStyle, "Clean Typography");
  assert.equal(plan.styleMismatchRisk, true);
  assert.ok(plan.textRenderReadiness > 0);
  assert.match(plan.heroTextStrategy, /solid-fill/i);
  assert.match(plan.buyerRoleFocus || "", /introverts who protect their alone time/i);
  assert.equal(plan.commercialModeFocus, "buyer-truth before pun");
  assert.equal(plan.humorModeFocus, "self-own");
  assert.equal(plan.humorIntensityFocus, "strong");
  assert.equal(plan.shirtTestFocus, "A real introvert should feel fine wearing this to brunch");
  assert.equal(plan.thumbnailTestFocus, "The phrase needs to land in two seconds");
  assert.equal(plan.visualMetaphorFocus, "one low-battery icon only");
  assert.ok(plan.copyGuardrailFocus.some((item) => /wearable and natural/i.test(item)));
  assert.ok(plan.disallowedPatterns.some((item) => /outline-only/i.test(item)));
}

function testImageExecutionPlanAddsTierOneGuardrails() {
  const bootlegPlan = buildImageExecutionPlan({
    productType: "t-shirt",
    slogan: "1.44 MB of Pure Nostalgia",
    style: "90s Bootleg",
    nicheBranch: "retro tech nostalgia",
    buyerHook: "Retro tech fans who want obvious era identity",
    commercialAngle: "pride_identity",
  });
  const tarotPlan = buildImageExecutionPlan({
    productType: "t-shirt",
    slogan: "Quietude Advocate",
    style: "Tarot Card",
    nicheBranch: "bookish introverts",
    buyerHook: "Bookish introverts who like celestial gifting aesthetics",
    commercialAngle: "gifting",
  });

  assert.ok(bootlegPlan.styleGuardrails.some((item) => /headline dominant/i.test(item)));
  assert.ok(tarotPlan.styleGuardrails.some((item) => /tarot-style frame merch-readable/i.test(item)));
}

function testImageExecutionPlanAddsLegacyStyleGuardrails() {
  const cleanTypePlan = buildImageExecutionPlan({
    productType: "t-shirt",
    slogan: "Coffee & Sarcasm",
    style: "Clean Typography",
    nicheBranch: "coffee sarcasm",
    commercialAngle: "humor_sarcasm",
  });
  const distressedPlan = buildImageExecutionPlan({
    productType: "t-shirt",
    slogan: "Weekend Camp Dad",
    style: "Vintage Distressed",
    nicheBranch: "camp dad",
    commercialAngle: "pride_identity",
  });

  assert.ok(cleanTypePlan.styleGuardrails.some((item) => /icon or accent secondary/i.test(item)));
  assert.ok(distressedPlan.styleGuardrails.some((item) => /hierarchy first, then distress/i.test(item)));
}

function testImageExecutionPlanUsesSpecificMismatchReasons() {
  const tarotMismatch = buildImageExecutionPlan({
    productType: "t-shirt",
    slogan: "My Introvert Superpower Is Avoiding Small Talk",
    style: "Tarot Card",
    nicheBranch: "introvert sarcasm",
    commercialAngle: "humor_sarcasm",
  });
  const bootlegMismatch = buildImageExecutionPlan({
    productType: "t-shirt",
    slogan: "Love You To The Moon Nana",
    style: "90s Bootleg",
    nicheBranch: "grandma gifting",
    commercialAngle: "gifting",
  });

  assert.equal(tarotMismatch.styleMismatchRisk, true);
  assert.match(tarotMismatch.styleMismatchReason || "", /mystical framed card treatment/i);
  assert.equal(bootlegMismatch.styleMismatchRisk, true);
  assert.match(bootlegMismatch.styleMismatchReason || "", /dramatic collage energy/i);
}

function testComputeStyleFitScorePrefersTierOneMatches() {
  const bootlegMatch = computeStyleFitScore({
    slogan: "1.44 MB of Pure Nostalgia",
    buyer_hook: "Retro tech fans who miss floppy disks and old internet culture",
    niche_branch: "retro tech nostalgia",
    commercial_angle: "pride_identity",
    recommended_style: "90s Bootleg",
    best_style: "90s Bootleg",
    product_type: "t-shirt",
  });
  const sentimentalBootleg = computeStyleFitScore({
    slogan: "Love You To The Moon Nana",
    buyer_hook: "A sentimental gift for grandmas",
    niche_branch: "grandma gifting",
    commercial_angle: "gifting",
    recommended_style: "Tarot Card",
    best_style: "90s Bootleg",
    product_type: "t-shirt",
  });
  const tarotMatch = computeStyleFitScore({
    slogan: "Quietude Advocate",
    buyer_hook: "Bookish introverts who like moon-and-stars gifts",
    niche_branch: "celestial introverts",
    commercial_angle: "gifting",
    recommended_style: "Tarot Card",
    best_style: "Tarot Card",
    product_type: "t-shirt",
  });
  const loudTarotMismatch = computeStyleFitScore({
    slogan: "My Introvert Superpower Is Avoiding Small Talk",
    buyer_hook: "Sarcastic introverts with dry humor",
    niche_branch: "introvert sarcasm",
    commercial_angle: "humor_sarcasm",
    recommended_style: "Clean Typography",
    best_style: "Tarot Card",
    product_type: "t-shirt",
  });
  const deadpanMatch = computeStyleFitScore({
    slogan: "My Patience Is On Backorder",
    buyer_hook: "Night shift nurses who like dry insider humor",
    niche_branch: "night shift nurse humor",
    commercial_angle: "humor_sarcasm",
    recommended_style: "Deadpan Bold Type",
    best_style: "Deadpan Bold Type",
    product_type: "t-shirt",
    composition_layout: "Bold Typographic Stack",
  });
  const deadpanGiftMismatch = computeStyleFitScore({
    slogan: "Love You To The Moon Nana",
    buyer_hook: "A sentimental grandma gift",
    niche_branch: "grandma gifting",
    commercial_angle: "gifting",
    recommended_style: "Tarot Card",
    best_style: "Deadpan Bold Type",
    product_type: "t-shirt",
  });
  const hobbyBadgeMatch = computeStyleFitScore({
    slogan: "Pickleball Moms Social Club",
    buyer_hook: "Pickleball moms who want proud club energy",
    niche_branch: "pickleball moms club",
    commercial_angle: "profession_tribe",
    recommended_style: "Vintage Hobby Badge",
    best_style: "Vintage Hobby Badge",
    product_type: "t-shirt",
    composition_layout: "Badge Crest",
  });
  const hobbyBadgeLifestyleMismatch = computeStyleFitScore({
    slogan: "Soft Morning Ritual",
    buyer_hook: "Aesthetic lifestyle buyers who want a clean elevated look",
    niche_branch: "soft neutral lifestyle",
    commercial_angle: "aesthetic_lifestyle",
    recommended_style: "Clean Typography",
    best_style: "Vintage Hobby Badge",
    product_type: "t-shirt",
  });

  assert.ok(bootlegMatch > sentimentalBootleg);
  assert.ok(tarotMatch > loudTarotMismatch);
  assert.ok(deadpanMatch > deadpanGiftMismatch);
  assert.ok(hobbyBadgeMatch > hobbyBadgeLifestyleMismatch);
}

async function testImageQualityReviewFlagsOutlineHeavyWeakMerch() {
  const tempPath = path.join(os.tmpdir(), `yerla-weak-${Date.now()}.png`);
  try {
    const svg = `
      <svg width="1000" height="1000" viewBox="0 0 1000 1000" xmlns="http://www.w3.org/2000/svg">
        <rect width="1000" height="1000" fill="transparent"/>
        <text x="500" y="360" text-anchor="middle" font-size="120" font-family="Arial" fill="none" stroke="#ffffff" stroke-width="6">INTROVERT</text>
        <text x="500" y="520" text-anchor="middle" font-size="120" font-family="Arial" fill="none" stroke="#ffffff" stroke-width="6">POWER</text>
        <text x="500" y="680" text-anchor="middle" font-size="120" font-family="Arial" fill="none" stroke="#ffffff" stroke-width="6">SMALL TALK</text>
      </svg>
    `;
    await sharp(Buffer.from(svg)).png().toFile(tempPath);

    const review = await reviewGeneratedImage({
      imagePath: tempPath,
      productType: "t-shirt",
      style: "Line Art",
      slogan: "My Introvert Superpower Is Avoiding Small Talk",
      executionPlan: buildImageExecutionPlan({
        productType: "t-shirt",
        slogan: "My Introvert Superpower Is Avoiding Small Talk",
        style: "Line Art",
        commercialAngle: "humor_sarcasm",
      }),
    });

    assert.equal(review.state, "weak_review");
    assert.ok(review.reasons.some((reason) => /outline|light|thin|merch/i.test(reason)));
  } finally {
    fs.existsSync(tempPath) && fs.unlinkSync(tempPath);
  }
}

async function testImageQualityReviewAcceptsBoldFilledMerch() {
  const tempPath = path.join(os.tmpdir(), `yerla-strong-${Date.now()}.png`);
  try {
    const svg = `
      <svg width="1000" height="1000" viewBox="0 0 1000 1000" xmlns="http://www.w3.org/2000/svg">
        <rect width="1000" height="1000" fill="transparent"/>
        <rect x="140" y="220" width="720" height="160" rx="18" fill="#f4f1ea"/>
        <rect x="140" y="410" width="720" height="160" rx="18" fill="#f4f1ea"/>
        <text x="500" y="330" text-anchor="middle" font-size="122" font-weight="900" font-family="Arial" fill="#1f2937">COFFEE</text>
        <text x="500" y="520" text-anchor="middle" font-size="122" font-weight="900" font-family="Arial" fill="#1f2937">SARCASM</text>
      </svg>
    `;
    await sharp(Buffer.from(svg)).png().toFile(tempPath);

    const review = await reviewGeneratedImage({
      imagePath: tempPath,
      productType: "t-shirt",
      style: "Clean Typography",
      slogan: "Coffee & Sarcasm",
      executionPlan: buildImageExecutionPlan({
        productType: "t-shirt",
        slogan: "Coffee & Sarcasm",
        style: "Clean Typography",
        commercialAngle: "humor_sarcasm",
      }),
    });

    assert.equal(review.state, "ready");
    assert.ok(review.overallScore >= 0.67);
  } finally {
    fs.existsSync(tempPath) && fs.unlinkSync(tempPath);
  }
}

async function testImageQualityReviewFlagsGarmentMockupLikeOutput() {
  const tempPath = path.join(os.tmpdir(), `yerla-mockup-${Date.now()}.png`);
  try {
    const svg = `
      <svg width="1000" height="1000" viewBox="0 0 1000 1000" xmlns="http://www.w3.org/2000/svg">
        <rect width="1000" height="1000" fill="transparent"/>
        <path d="M260 180 L380 130 L620 130 L740 180 L820 320 L720 370 L690 860 L310 860 L280 370 L180 320 Z" fill="#1f6b70"/>
        <rect x="420" y="170" width="160" height="60" rx="18" fill="#174c50"/>
        <rect x="360" y="430" width="280" height="60" rx="14" fill="#d9ecec" opacity="0.75"/>
      </svg>
    `;
    await sharp(Buffer.from(svg)).png().toFile(tempPath);

    const review = await reviewGeneratedImage({
      imagePath: tempPath,
      productType: "t-shirt",
      style: "Line Art",
      slogan: "Recharging My Introvert Aura",
      executionPlan: buildImageExecutionPlan({
        productType: "t-shirt",
        slogan: "Recharging My Introvert Aura",
        style: "Line Art",
        commercialAngle: "pride_identity",
      }),
    });

    assert.ok(review.state === "weak_review" || review.state === "broken");
    assert.ok(review.reasons.some((reason) => /garment mockup|product silhouette|isolated printable artwork/i.test(reason)));
  } finally {
    fs.existsSync(tempPath) && fs.unlinkSync(tempPath);
  }
}

async function testImageQualityReviewFlagsRepeatedCopyClutter() {
  const tempPath = path.join(os.tmpdir(), `yerla-repeat-${Date.now()}.png`);
  try {
    const svg = `
      <svg width="1000" height="1000" viewBox="0 0 1000 1000" xmlns="http://www.w3.org/2000/svg">
        <rect width="1000" height="1000" fill="transparent"/>
        <text x="500" y="150" text-anchor="middle" font-size="78" font-family="Arial" font-weight="700" fill="#f3efe5">COFFEE</text>
        <text x="500" y="250" text-anchor="middle" font-size="78" font-family="Arial" font-weight="700" fill="#f3efe5">RUNS ON</text>
        <text x="500" y="360" text-anchor="middle" font-size="118" font-family="Arial" font-weight="900" fill="#f3efe5">COFFEE</text>
        <text x="500" y="490" text-anchor="middle" font-size="118" font-family="Arial" font-weight="900" fill="#f3efe5">&amp; SARCASM</text>
        <text x="500" y="620" text-anchor="middle" font-size="76" font-family="Arial" font-weight="700" fill="#f3efe5">COFFEE</text>
        <text x="500" y="720" text-anchor="middle" font-size="76" font-family="Arial" font-weight="700" fill="#f3efe5">&amp; SARCASM</text>
      </svg>
    `;
    await sharp(Buffer.from(svg)).png().toFile(tempPath);

    const review = await reviewGeneratedImage({
      imagePath: tempPath,
      productType: "t-shirt",
      style: "Vintage Distressed",
      slogan: "Coffee & Sarcasm",
      executionPlan: buildImageExecutionPlan({
        productType: "t-shirt",
        slogan: "Coffee & Sarcasm",
        style: "Vintage Distressed",
        commercialAngle: "humor_sarcasm",
      }),
    });

    assert.ok(review.state === "weak_review" || review.state === "broken");
    assert.ok(review.reasons.some((reason) => /repeated|stacked copy|duplicated/i.test(reason)));
  } finally {
    fs.existsSync(tempPath) && fs.unlinkSync(tempPath);
  }
}

function testVisionGatePureVerdictHelpersStayNonDestructive() {
  const originalFlag = process.env.YERLA_IMAGE_VISION_GATE;
  const weakReview = {
    overallScore: 0.48,
    state: "weak_review" as const,
    reasons: ["Low visible ink area"],
    repairPrompt: "Make the artwork stronger.",
  };

  try {
    process.env.YERLA_IMAGE_VISION_GATE = "1";
    assert.equal(shouldConsultVisionGate(weakReview), true);
    assert.equal(shouldConsultVisionGate({ ...weakReview, state: "ready" }), false);

    process.env.YERLA_IMAGE_VISION_GATE = "0";
    assert.equal(shouldConsultVisionGate(weakReview), false);

    const unchanged = applyVisionVerdict(weakReview, null);
    assert.deepEqual(unchanged, weakReview);

    const rescued = applyVisionVerdict(weakReview, {
      verdict: "ready",
      reason: "Clean minimalist artwork; low fill is intentional.",
      raw: "{\"verdict\":\"ready\"}",
    });
    assert.equal(rescued.state, "ready");
    assert.ok(rescued.overallScore >= 0.7);
    assert.match(rescued.reasons[0], /LLM vision rescue/i);
    assert.equal(weakReview.state, "weak_review");

    const concurred = applyVisionVerdict(weakReview, {
      verdict: "weak",
      reason: "The slogan is too faint.",
      raw: "{\"verdict\":\"weak\"}",
    });
    assert.equal(concurred.state, "weak_review");
    assert.equal(concurred.overallScore, weakReview.overallScore);
    assert.match(concurred.reasons[0], /LLM vision concurred/i);
  } finally {
    if (originalFlag === undefined) {
      delete process.env.YERLA_IMAGE_VISION_GATE;
    } else {
      process.env.YERLA_IMAGE_VISION_GATE = originalFlag;
    }
  }
}

function testKeywordExpansionGuidanceBuildsBuyerWorldBranches() {
  const guidance = buildKeywordExpansionGuidance({
    topic: "Pickleball Mom Life",
    buyerPersona: "Busy moms who play pickleball on weekends",
    sellReason: "Strong gift and identity lane for pickleball moms",
  });

  assert.equal(guidance.buyerWorld, "pickleball moms");
  assert.ok(guidance.branchLanes.includes("funny pickleball moms"));
  assert.ok(guidance.branchLanes.includes("gift for pickleball moms"));
  assert.ok(guidance.coverageBuckets.some((bucket) => bucket.id === "lifestyle" && /pickleball mom life/i.test(bucket.anchor)));
}

function testKeywordExpansionGuidanceDropsNarrowPhraseNoise() {
  const guidance = buildKeywordExpansionGuidance({
    topic: "Pickleball Obsessed Mom",
    buyerPersona: "Weekend moms who love pickleball",
    sellReason: "Strong identity and gifting lane for pickleball moms",
  });

  assert.equal(guidance.buyerWorld, "pickleball moms");
  assert.ok(guidance.coverageBuckets.some((bucket) => bucket.id === "gifting" && /gift/i.test(bucket.anchor)));
}

function testKeywordExpansionGuidanceUsesBuyerWorldForPhraseTopics() {
  const guidance = buildKeywordExpansionGuidance({
    topic: "Dink Responsibly Mom",
    buyerPersona: "Weekend moms who love pickleball",
    sellReason: "Strong identity and gifting lane for pickleball moms",
  });

  assert.equal(guidance.buyerWorld, "pickleball moms");
  assert.equal(guidance.topicCore, "pickleball");
  assert.ok(guidance.branchLanes.includes("funny pickleball moms"));
}

function testKeywordExpansionGuidanceUsesMerchBriefSeedsAndLanes() {
  const merchBrief = buildFallbackTrendMerchBrief({
    topic: "Camping Dog Moms",
    sell_reason: "Camping plus dog identity gives humor and giftable lanes.",
    buyer_persona: "Dog moms who camp on weekends and buy lifestyle tees.",
    product_type: "t-shirt",
  });

  const guidance = buildKeywordExpansionGuidance({
    topic: "Camp More Worry Less Dog Mom",
    buyerPersona: "Dog moms who camp on weekends and buy lifestyle tees.",
    sellReason: "Camping plus dog identity gives humor and giftable lanes.",
    merchBrief,
  });

  assert.equal(guidance.buyerWorld, merchBrief.coreBuyerWorld);
  assert.ok(merchBrief.keywordSeeds.some((seed) => guidance.keywordSeeds.includes(seed)));
  assert.ok(merchBrief.phraseLanes.some((lane) => guidance.branchLanes.includes(lane)));
  assert.ok(merchBrief.copyGuardrails.every((guardrail) => guidance.copyGuardrails.includes(guardrail)));
}

function testKeywordExpansionGuidanceCarriesCommercialSignals() {
  const merchBrief = {
    ...buildFallbackTrendMerchBrief({
      topic: "Night Shift Nurse Humor",
      sell_reason: "Dry insider humor and wearable recognition convert well for nurses.",
      buyer_persona: "Night shift nurses who want funny but readable tees.",
      product_type: "t-shirt",
    }),
    buyerTensions: ["Feeling exhausted without wanting the design to look sloppy"],
    insiderJokes: ["Only night shift nurses understand the 3 a.m. charting fog"],
    giftMoments: ["nurse appreciation week gift"],
    purchaseTriggers: ["Dry insider humor that reads instantly"],
    thumbnailHooks: ["One big badge shape with bold readable wording"],
    commercialModes: ["buyer-truth before pun"],
    humorModes: ["self-own"],
    visualMetaphors: ["one backorder tag as the only secondary cue"],
    shirtTests: ["A nurse should proudly wear this on an off day"],
    thumbnailTests: ["The hook should be obvious in two seconds"],
  };

  const guidance = buildKeywordExpansionGuidance({
    topic: "My Patience Is On Backorder",
    buyerPersona: "Night shift nurses who want funny but readable tees.",
    sellReason: "Dry insider humor and wearable recognition convert well for nurses.",
    merchBrief,
  });

  assert.ok(guidance.buyerTensions.includes(merchBrief.buyerTensions[0]));
  assert.ok(guidance.insiderJokes.includes(merchBrief.insiderJokes[0]));
  assert.ok(guidance.giftMoments.includes(merchBrief.giftMoments[0]));
  assert.ok(guidance.purchaseTriggers.includes(merchBrief.purchaseTriggers[0]));
  assert.ok(guidance.thumbnailHooks.includes(merchBrief.thumbnailHooks[0]));
  assert.ok(guidance.commercialModes.includes(merchBrief.commercialModes[0]));
  assert.ok(guidance.humorModes.includes(merchBrief.humorModes[0]));
  assert.ok(guidance.visualMetaphors.includes(merchBrief.visualMetaphors[0]));
  assert.ok(guidance.shirtTests.includes(merchBrief.shirtTests[0]));
  assert.ok(guidance.thumbnailTests.includes(merchBrief.thumbnailTests[0]));
  assert.ok(guidance.coverageBuckets.some((bucket) => bucket.id === "insider_truth"));
  assert.ok(guidance.coverageBuckets.some((bucket) => bucket.id === "self_own"));
  assert.ok(!guidance.coverageBuckets.some((bucket) => bucket.id === "cute_adult_truth"));
}

function testSynthesizeCoverageKeywordFallbacksFillsMissingBranches() {
  const guidance = buildKeywordExpansionGuidance({
    topic: "Pickleball Obsessed Mom",
    buyerPersona: "Weekend moms who love pickleball",
    sellReason: "Strong identity and gifting lane for pickleball moms",
  });

  const fillers = synthesizeCoverageKeywordFallbacks(
    guidance,
    [
      {
        phrase: "pickleball moms",
        niche_branch: "pickleball moms",
        commercial_angle: "pride_identity",
        buyer_hook: "Buyers who identify with pickleball moms",
      },
      {
        phrase: "funny pickleball mom",
        niche_branch: "funny pickleball moms",
        commercial_angle: "humor_sarcasm",
        buyer_hook: "Shoppers looking for a funny pickleball moms search phrase",
      },
    ],
    6,
    { demand: 0.72, momentum: 0.66, opportunity: 0.74 }
  );

  const fillerAngles = new Set(fillers.map((item) => String(item.commercial_angle || "")));
  assert.ok(fillers.length >= 3);
  assert.ok(fillers.some((item) => item.commercial_angle === "gifting"));
  assert.ok(fillerAngles.size >= 2);
  assert.ok(fillers.some((item) => item.commercial_angle !== "pride_identity" && item.commercial_angle !== "humor_sarcasm"));
}

// Phase 2.1 — formatCoverageBucketsForPrompt must NOT echo the literal anchor
// strings that the AI was previously copying verbatim.
function testFormatCoverageBucketsForPromptOmitsAnchors() {
  const guidance = buildKeywordExpansionGuidance({
    topic: "Pickleball Obsessed Mom",
    buyerPersona: "Weekend moms who love pickleball",
    sellReason: "Strong identity and gifting lane for pickleball moms",
  });
  const rendered = formatCoverageBucketsForPrompt(guidance.coverageBuckets);
  // Each bucket must appear as "Label -> commercial_angle".
  for (const bucket of guidance.coverageBuckets) {
    assert.ok(
      rendered.includes(`${bucket.label} -> ${bucket.commercialAngle}`),
      `expected rendered to include "${bucket.label} -> ${bucket.commercialAngle}"`,
    );
    // The literal anchor string MUST NOT appear in the rendered prompt -
    // that was the leak path that taught the AI to echo template phrases.
    if (bucket.anchor && bucket.anchor.length > 0) {
      assert.equal(
        rendered.includes(bucket.anchor),
        false,
        `prompt must not echo literal anchor "${bucket.anchor}" for bucket ${bucket.id}`,
      );
    }
  }
  // Empty list -> caller-supplied fallback string.
  assert.equal(formatCoverageBucketsForPrompt([], "  - none missing"), "  - none missing");
  assert.equal(formatCoverageBucketsForPrompt([]), "  - Improve overall branch diversity");
}

// Phase 2.2/2.3 — isPoisonedKeywordPhrase rejects every broken-marker shape we
// saw in the live DB before Phase 1 cleaned up coreBuyerWorld.
function testIsPoisonedKeywordPhraseFlagsBrokenMarkers() {
  const poisoned = [
    "librarians or their retireds",
    "funny librarians or their retireds",
    "gift for librarians or their retireds",
    "individuals or their retireds",
    "individuals who actively hike",
    "hobbyist or professional lovers",
    "primarily likely women retireds",
    "of teenagers who moms",
    "retired nurses or",
    "weekend warriors of",
    "retireds club",
  ];
  for (const phrase of poisoned) {
    assert.equal(
      isPoisonedKeywordPhrase(phrase),
      true,
      `expected "${phrase}" to be poisoned`,
    );
  }
  // Empty / null are treated as poison so callers can't accidentally insert
  // a blank phrase.
  assert.equal(isPoisonedKeywordPhrase(""), true);
  assert.equal(isPoisonedKeywordPhrase(null), true);
}

function testIsPoisonedKeywordPhraseAcceptsCleanPhrases() {
  const clean = [
    "retired nurses",
    "funny retired nurses",
    "gift for retired nurses",
    "retired nurses club",
    "night shift nurses",
    "boy mom shirt",
    "empty nest empty wallet",
    "pickleball grandmas",
    "amateur photographer",
    "first time homeowner",
    // 'or' / 'of' inside a longer phrase, NOT in trailing/connector position
    "ranger of the redwoods", // contains "of the" - should this be flagged?
  ];
  for (const phrase of clean.slice(0, -1)) {
    assert.equal(
      isPoisonedKeywordPhrase(phrase),
      false,
      `expected "${phrase}" to be accepted, was rejected`,
    );
  }
  // Sanity: the regex catches any "of the" substring. Document this so
  // future changes know it's intentional.
  assert.equal(isPoisonedKeywordPhrase("ranger of the redwoods"), true);
}

// Phase 2.2 — synthetic fallback rows must carry the audit prefix on
// commercial_angle_reason so they're distinguishable from AI-led keywords
// without adding a schema column.
function testSynthesizeCoverageKeywordFallbacksTagsRowsAsSynthetic() {
  const guidance = buildKeywordExpansionGuidance({
    topic: "Retired Librarians",
    buyerPersona: "Retired librarians who still love quiet",
    sellReason: "Strong identity, humor, and gifting lane",
  });
  const fillers = synthesizeCoverageKeywordFallbacks(
    guidance,
    [],
    6,
    { demand: 0.7, momentum: 0.6, opportunity: 0.7 },
  );
  assert.ok(fillers.length >= 3, `expected at least 3 fallback rows, got ${fillers.length}`);
  for (const row of fillers) {
    const reason = String(row.commercial_angle_reason || "");
    assert.ok(
      reason.startsWith("[synthetic] "),
      `expected commercial_angle_reason to start with "[synthetic] ", got ${JSON.stringify(reason)}`,
    );
    // And the phrase itself must NOT carry the broken markers Phase 1 cleaned up.
    assert.equal(
      isPoisonedKeywordPhrase(row.phrase),
      false,
      `synthetic fallback emitted poisoned phrase ${JSON.stringify(row.phrase)}`,
    );
  }
}

function testWeakCreativeSeedKeywordFlagsSyntheticAndTemplateBranches() {
  assert.equal(
    isWeakCreativeSeedPhrase("gift for sandwich gen parent"),
    true,
  );
  assert.equal(
    isWeakCreativeSeedPhrase("sandwich gen parent club"),
    true,
  );
  assert.equal(
    isWeakCreativeSeedPhrase("weekend sandwich gen parent"),
    true,
  );
  assert.equal(
    isWeakCreativeSeedPhrase("sandwich generation burnout"),
    false,
  );

  assert.equal(
    isWeakCreativeSeedKeyword({
      phrase: "gift for toddler dads",
      commercial_angle_reason: "[synthetic] Recipient / gifting expands dads of toddlers into a stronger buyer-search branch.",
    }),
    true,
  );
  assert.equal(
    isWeakCreativeSeedKeyword({
      phrase: "toddler dad burnout",
      commercial_angle_reason: "Humor branch around visible exhaustion and tiny victories.",
    }),
    false,
  );
}

function testNormalizeKeywordRecordMarksWeakCreativeSeed() {
  const weak = normalizeKeywordRecord({
    phrase: "gift for toddler dads",
    niche_branch: "gift for toddler dads",
    commercial_angle: "gifting",
    commercial_angle_reason: "[synthetic] Recipient / gifting expands dads of toddlers into a stronger buyer-search branch.",
    opportunity_score: 0.8,
    branch_sellability_score: 0.82,
  });
  const strong = normalizeKeywordRecord({
    phrase: "toddler dad burnout",
    niche_branch: "toddler dad burnout",
    commercial_angle: "humor_sarcasm",
    commercial_angle_reason: "Humor angle for dads who feel visibly overcooked.",
    opportunity_score: 0.8,
    branch_sellability_score: 0.82,
  });

  assert.equal(weak.weak_creative_seed, true);
  assert.equal(strong.weak_creative_seed, false);
}

function testKeywordCardPresentationDemotesWeakCreativeSeed() {
  const presentation = getKeywordCardPresentation({
    id: 1,
    trend_id: 1,
    phrase: "gift for toddler dads",
    niche_branch: "gift for toddler dads",
    commercial_angle: "gifting",
    commercial_angle_reason: "[synthetic] Recipient / gifting expands dads of toddlers into a stronger buyer-search branch.",
    competition_level: "Medium",
    demand_score: 0.8,
    momentum_score: 0.8,
    competition_score: 0.45,
    opportunity_score: 0.82,
    branch_sellability_score: 0.86,
    originality_score: 0,
    trademark_risk: "Low",
    weak_creative_seed: true,
  });

  assert.equal(presentation.branchState.label, "Coverage Branch");
  assert.equal(presentation.actionLabel, "Generate Carefully");
}

// Phase 2.4 — deriveShopperSearchRoot must:
//   1. Return short clean buyerWorld values verbatim (no over-eager truncation)
//   2. Strip a trailing period so "X life" / "X club" don't become "X. life"
//   3. Substitute a short topicCore + role combo when buyerWorld is a long
//      sentence-shaped persona description
//   4. Last-resort truncate to N words instead of returning the long sentence
function testDeriveShopperSearchRootKeepsShortBuyerWorldsAndShortensLongOnes() {
  // (1) short, clean buyerWorld → returned verbatim
  assert.equal(
    deriveShopperSearchRoot("retired nurses", "", "nurse", "nurses"),
    "retired nurses",
  );
  // (2) trailing period stripped so concatenation stays clean
  assert.equal(
    deriveShopperSearchRoot("home barista.", "home barista", "", ""),
    "home barista",
  );
  // (3) long sentence-shaped buyerWorld + short topicCore → topicCore + role
  // (this is the #1592 "sandwich gen parent" failure mode)
  assert.equal(
    deriveShopperSearchRoot(
      "adults simultaneously caring for aging parents and raising their own children.",
      "sandwich gen parent",
      "",
      "",
    ),
    "sandwich gen parent",
  );
  // (4) long buyerWorld with no usable topicCore + no role → truncate, never
  // emit the full sentence
  const truncated = deriveShopperSearchRoot(
    "people who really love sourdough bread baking on weekends",
    "",
    "",
    "",
  );
  assert.ok(
    truncated.split(/\s+/).filter(Boolean).length <= 4,
    `expected last-resort truncation to <=4 words, got "${truncated}"`,
  );
  assert.ok(
    !/[.!?,;:]\s*$/.test(truncated),
    `expected no trailing punctuation in truncated root, got "${truncated}"`,
  );
}

// Phase 2.4 — when buyerWorld is a long descriptive coreBuyerWorld string,
// the bucket constructor must NOT concatenate it into shopper templates like
// "gift for X" / "X club" / "weekend X" / "retro X". This is the live #1592
// "Sandwich Gen Parent Juggling Life" failure mode.
function testBuildKeywordCoverageBucketsAvoidsLongBuyerWorldInTemplates() {
  const longBuyerWorld =
    "adults simultaneously caring for aging parents and raising their own children.";
  const guidance = buildKeywordExpansionGuidance({
    topic: "Sandwich Gen Parent Juggling Life",
    buyerPersona: "Adults aged 35-55 caring for both parents and children",
    sellReason: "Common identity, broad appeal, strong emotional resonance",
    merchBrief: { coreBuyerWorld: longBuyerWorld },
  });
  // Sanity: the long form is what the brief carried.
  assert.equal(
    guidance.buyerWorld,
    longBuyerWorld.toLowerCase(),
    "guidance.buyerWorld must still carry the full descriptive form for AI guidance",
  );

  // For every bucket, every phraseTemplate AND the anchor + nicheBranch must:
  //   (a) NOT contain the full long sentence
  //   (b) NOT contain a mid-string period (the "X. life" glitch)
  //   (c) be reasonably short (<= 7 words — leaves room for "weekend X" etc.)
  const longSentenceFragment = "raising their own children";
  for (const bucket of guidance.coverageBuckets) {
    const stringsToCheck: string[] = [
      bucket.anchor,
      bucket.nicheBranch,
      ...bucket.phraseTemplates,
    ];
    for (const value of stringsToCheck) {
      assert.equal(
        value.includes(longSentenceFragment),
        false,
        `bucket "${bucket.id}" leaked long buyerWorld into "${value}"`,
      );
      assert.equal(
        /\.\s+\S/.test(value),
        false,
        `bucket "${bucket.id}" produced mid-string period in "${value}"`,
      );
      assert.ok(
        value.split(/\s+/).filter(Boolean).length <= 7,
        `bucket "${bucket.id}" produced over-long template "${value}"`,
      );
    }
  }
}

// Phase 2.4 — end-to-end: synthesizeCoverageKeywordFallbacks called on a
// trend with a long sentence-shaped coreBuyerWorld must produce phrases that
// (a) are short and search-friendly, (b) don't contain the long sentence,
// (c) STILL carry the [synthetic] audit prefix on commercial_angle_reason
// (the Phase 2.2 invariant must survive the Phase 2.4 root-derivation fix).
function testSyntheticFallbackOnLongBuyerWorldIsCleanAndTagged() {
  const longBuyerWorld =
    "adults simultaneously caring for aging parents and raising their own children.";
  const guidance = buildKeywordExpansionGuidance({
    topic: "Sandwich Gen Parent Juggling Life",
    buyerPersona: "Adults aged 35-55 caring for both parents and children",
    sellReason: "Common identity, broad appeal, strong emotional resonance",
    merchBrief: { coreBuyerWorld: longBuyerWorld },
  });
  const fillers = synthesizeCoverageKeywordFallbacks(
    guidance,
    [],
    10,
    { demand: 0.7, momentum: 0.6, opportunity: 0.7 },
  );
  assert.ok(fillers.length >= 6, `expected at least 6 fallback rows, got ${fillers.length}`);

  for (const row of fillers) {
    const phrase = String(row.phrase || "");
    const reason = String(row.commercial_angle_reason || "");

    // (a) audit tag still present
    assert.ok(
      reason.startsWith("[synthetic] "),
      `expected commercial_angle_reason to start with "[synthetic] ", got ${JSON.stringify(reason)}`,
    );
    // (b) phrase short and search-friendly
    assert.ok(
      phrase.split(/\s+/).filter(Boolean).length <= 7,
      `synthetic phrase too long: "${phrase}"`,
    );
    // (c) phrase does NOT echo the long sentence
    assert.equal(
      phrase.includes("raising their own children"),
      false,
      `synthetic phrase leaked long buyerWorld: "${phrase}"`,
    );
    // (d) phrase has no mid-string period (rules out "X. life" / "X. club")
    assert.equal(
      /\.\s+\S/.test(phrase),
      false,
      `synthetic phrase contains mid-string period: "${phrase}"`,
    );
  }
}

// Phase 2.3 — normalizeKeywordCandidates rejects phrases that match the
// broken markers, even if Gemini somehow emits them. The clean phrases in
// the same batch must still flow through.
function testNormalizeKeywordCandidatesRejectsPoisonedPhrases() {
  const deduped = new Map<string, any>();
  const incoming = [
    {
      phrase: "retired librarians",
      niche_branch: "retired librarians",
      branch_family: "Identity",
      primary_commercial_angle: "pride_identity",
      buyer_hook: "Buyers who identify with retired librarians",
      best_design_angle: "Pride angle for retired librarians",
      competition_level: "Medium",
      demand_score: 0.7,
      momentum_score: 0.6,
      competition_score: 0.5,
      opportunity_score: 0.7,
      branch_sellability_score: 0.7,
    },
    {
      // Poisoned phrase — must be skipped.
      phrase: "librarians or their retireds",
      niche_branch: "librarians or their retireds",
      branch_family: "Identity",
      primary_commercial_angle: "pride_identity",
      buyer_hook: "Buyers who identify with librarians or their retireds",
      best_design_angle: "Pride angle for librarians or their retireds",
      competition_level: "Medium",
      demand_score: 0.7,
      momentum_score: 0.6,
      competition_score: 0.5,
      opportunity_score: 0.7,
      branch_sellability_score: 0.7,
    },
    {
      // Poisoned niche_branch only — must also be skipped.
      phrase: "retired librarian humor",
      niche_branch: "primarily likely retired librarians",
      branch_family: "Humor",
      primary_commercial_angle: "humor_sarcasm",
      buyer_hook: "Buyers who want humor",
      best_design_angle: "Humor angle",
      competition_level: "Medium",
      demand_score: 0.7,
      momentum_score: 0.6,
      competition_score: 0.5,
      opportunity_score: 0.7,
      branch_sellability_score: 0.7,
    },
    {
      phrase: "funny retired librarians",
      niche_branch: "funny retired librarians",
      branch_family: "Humor",
      primary_commercial_angle: "humor_sarcasm",
      buyer_hook: "Humor buyers",
      best_design_angle: "Humor angle for retired librarians",
      competition_level: "Medium",
      demand_score: 0.65,
      momentum_score: 0.55,
      competition_score: 0.5,
      opportunity_score: 0.66,
      branch_sellability_score: 0.66,
    },
  ];
  normalizeKeywordCandidates(incoming, ["retired librarians"], deduped);
  const phrases = Array.from(deduped.values()).map((entry: any) => entry.phrase);
  assert.deepEqual(
    phrases.sort(),
    ["funny retired librarians", "retired librarians"].sort(),
    `expected only the two clean phrases to survive normalize, got ${JSON.stringify(phrases)}`,
  );
}

function testRecoverableKeywordFallbackBuildsUsableBatch() {
  const guidance = buildKeywordExpansionGuidance({
    topic: "Teacher Off Duty",
    buyerPersona: "Teachers who want funny off-duty apparel",
    sellReason: "Giftable identity and humor lane for teachers",
  });

  const result = buildRecoverableKeywordFallbackResult(guidance, 8, {
    demand: 0.7,
    momentum: 0.62,
    opportunity: 0.74,
  });

  assert.equal(result.mode, "recovery_planner");
  assert.ok(Array.isArray(result.phrases));
  assert.ok(result.phrases.length >= 6, `expected fallback planner to create at least 6 phrases, got ${result.phrases.length}`);
  assert.notEqual(result.assessment.state, "thin");
  assert.ok(
    result.phrases.some((item: any) => /gift|funny|retro|club|life/i.test(String(item?.phrase || ""))),
    "expected fallback planner phrases to cover multiple buyer branches"
  );
}

function testCurateKeywordBatchForQualityPrioritizesCoverage() {
  const guidance = buildKeywordExpansionGuidance({
    topic: "Pickleball Moms Club",
    buyerPersona: "Weekend moms who love pickleball",
    sellReason: "Strong identity and gifting lane for pickleball moms",
  });

  const curated = curateKeywordBatchForQuality(
    guidance,
    [
      { phrase: "pickleball moms", niche_branch: "pickleball moms", branch_family: "Identity", commercial_angle: "pride_identity", opportunity_score: 0.78, branch_sellability_score: 0.79, exploratory_flag: false, gifting_potential: false, buyer_hook: "Identity buyers" },
      { phrase: "funny pickleball mom", niche_branch: "funny pickleball moms", branch_family: "Humor", commercial_angle: "humor_sarcasm", opportunity_score: 0.75, branch_sellability_score: 0.76, exploratory_flag: false, gifting_potential: false, buyer_hook: "Humor buyers" },
      { phrase: "gift for pickleball mom", niche_branch: "pickleball gifts for moms", branch_family: "Gift", commercial_angle: "gifting", opportunity_score: 0.73, branch_sellability_score: 0.74, exploratory_flag: false, gifting_potential: true, buyer_hook: "Gift buyers" },
      { phrase: "retro pickleball mom", niche_branch: "retro pickleball moms", branch_family: "Lifestyle", commercial_angle: "aesthetic_lifestyle", opportunity_score: 0.7, branch_sellability_score: 0.71, exploratory_flag: false, gifting_potential: false, buyer_hook: "Retro buyers" },
      { phrase: "pickleball mom crew", niche_branch: "pickleball moms crew", branch_family: "Tribe", commercial_angle: "profession_tribe", opportunity_score: 0.69, branch_sellability_score: 0.7, exploratory_flag: false, gifting_potential: false, buyer_hook: "Belonging buyers" },
      { phrase: "weekend pickleball mom", niche_branch: "pickleball mom life", branch_family: "Lifestyle", commercial_angle: "aesthetic_lifestyle", opportunity_score: 0.67, branch_sellability_score: 0.68, exploratory_flag: true, gifting_potential: false, buyer_hook: "Lifestyle buyers" },
      { phrase: "pickleball mom quote", niche_branch: "pickleball quotes", branch_family: "Lifestyle", commercial_angle: "aesthetic_lifestyle", opportunity_score: 0.61, branch_sellability_score: 0.6, exploratory_flag: true, gifting_potential: false, buyer_hook: "Quote shoppers" },
    ],
    6
  );

  assert.equal(curated.length, 6);
  assert.ok(curated.slice(0, 5).some((item) => item.commercial_angle === "pride_identity"));
  assert.ok(curated.slice(0, 5).some((item) => item.commercial_angle === "humor_sarcasm"));
  assert.ok(curated.slice(0, 5).some((item) => item.commercial_angle === "gifting"));
  assert.ok(curated.slice(0, 5).some((item) => item.commercial_angle === "aesthetic_lifestyle" || item.commercial_angle === "profession_tribe"));
}

function testCurateKeywordBatchForQualityPrioritizesSupportedHumorBranches() {
  const merchBrief = {
    ...buildFallbackTrendMerchBrief({
      topic: "Cute Cat Mom Humor",
      sell_reason: "Cute self-aware cat humor converts when it stays giftable and wearable.",
      buyer_persona: "Cat moms who want cute but funny giftable tees.",
      product_type: "t-shirt",
    }),
    coreBuyerWorld: "cat moms",
    humorModes: ["cute plus adult truth", "self-own"],
    commercialModes: ["giftable without losing wearability", "buyer-truth"],
    buyerTensions: ["Wants the joke to feel cute but still adult and self-aware"],
    insiderJokes: ["Cat moms know the house belongs to the cat"],
    shirtTests: ["A real cat mom should proudly wear this in public."],
    thumbnailTests: ["The cat-mom hook should read in two seconds at thumbnail size."],
    visualLanes: ["Cute mascot support for a self-aware buyer truth"],
  };

  const guidance = buildKeywordExpansionGuidance({
    topic: "Cute Cat Mom",
    buyerPersona: "Cat moms who want cute but funny giftable tees.",
    sellReason: "Cute self-aware cat humor converts when it stays giftable and wearable.",
    merchBrief,
  });

  const curated = curateKeywordBatchForQuality(
    guidance,
    [
      { phrase: "funny cat mom", niche_branch: "funny cat moms", branch_family: "Humor", commercial_angle: "humor_sarcasm", opportunity_score: 0.78, branch_sellability_score: 0.79, exploratory_flag: false, gifting_potential: false, buyer_hook: "Generic humor buyers" },
      { phrase: "cat mom self aware", niche_branch: "funny cat moms", branch_family: "Self-own", commercial_angle: "humor_sarcasm", opportunity_score: 0.77, branch_sellability_score: 0.78, exploratory_flag: false, gifting_potential: false, buyer_hook: "Self-aware cat mom buyers" },
      { phrase: "cute funny cat mom gift", niche_branch: "cute funny cat moms", branch_family: "Cute truth", commercial_angle: "humor_sarcasm", opportunity_score: 0.76, branch_sellability_score: 0.78, exploratory_flag: false, gifting_potential: true, buyer_hook: "Gift buyers who want cute funny cat mom designs" },
    ],
    1
  );

  assert.equal(curated.length, 1);
  assert.notEqual(curated[0]?.phrase, "funny cat mom");
  assert.ok(/self aware|cute/i.test(`${curated[0]?.phrase || ""} ${curated[0]?.niche_branch || ""}`));
}

function testDedupeTopicListRemovesDuplicatesAndCaps() {
  const deduped = dedupeTopicList([
    " Retro Gaming ",
    "retro gaming",
    "Pickleball Moms",
    "Pickleball Moms!",
    "Hydro Club",
    "Garden Tribe",
    "Drone Pilots",
    "Vintage Campers",
    "Nurse Humor",
    "Teacher Club",
    "Plant Moms",
    "Dog Dads",
    "Cat Mugs",
    "Sticker Geeks",
    "Craft Moms",
    "Camping Grandpas",
    "Book Club Humor",
    "Baker Tribe",
  ]);

  assert.equal(deduped[0], "Retro Gaming");
  assert.equal(deduped.length, 16);
  assert.equal(deduped.filter((item) => item.toLowerCase().includes("pickleball moms")).length, 1);
}

function testTopicFreshnessProfilePenalizesOverusedBuyerWorlds() {
  const profile = buildTopicFreshnessProfile([
    "North Ridge Makers who fix weekend trailers",
    "North Ridge Bakers who sell out before noon",
    "North Ridge Gardeners who fight rocky soil",
    "Desk Plant Collector who names every leaf",
  ]);

  assert.ok(profile.overusedTokens.some((item) => item.token === "ridge" && item.count === 3));
  assert.ok(
    scoreTopicFreshnessPenalty("North Ridge Cyclist who climbs before sunrise", profile) >
      scoreTopicFreshnessPenalty("Urban Beekeeper battling rooftop weather", profile)
  );

  const guidance = buildTopicFreshnessGuidance(profile);
  assert.match(guidance, /overusing these buyer-world words/i);
  assert.match(guidance, /ridge \(3\)/i);
}

function testSelectBestTrendResultsKeepsStrongestTen() {
  const ranked = selectBestTrendResults([
    { topic: "A", sell_probability: 76, evidence_quality: 0.71, source_count: 5, merchability_score: 0.69, expandability_score: 0.68, topic_strength_score: 0.67 } as any,
    { topic: "B", sell_probability: 82, evidence_quality: 0.78, source_count: 6, merchability_score: 0.75, expandability_score: 0.72, topic_strength_score: 0.74 } as any,
    { topic: "C", sell_probability: 79, evidence_quality: 0.7, source_count: 4, merchability_score: 0.66, expandability_score: 0.69, topic_strength_score: 0.68 } as any,
    { topic: "D", sell_probability: 61, evidence_quality: 0.55, source_count: 3, merchability_score: 0.52, expandability_score: 0.5, topic_strength_score: 0.51 } as any,
    { topic: "E", sell_probability: 84, evidence_quality: 0.8, source_count: 6, merchability_score: 0.77, expandability_score: 0.75, topic_strength_score: 0.76 } as any,
    { topic: "F", sell_probability: 73, evidence_quality: 0.66, source_count: 5, merchability_score: 0.64, expandability_score: 0.61, topic_strength_score: 0.62 } as any,
    { topic: "G", sell_probability: 68, evidence_quality: 0.6, source_count: 4, merchability_score: 0.58, expandability_score: 0.57, topic_strength_score: 0.57 } as any,
    { topic: "H", sell_probability: 81, evidence_quality: 0.79, source_count: 6, merchability_score: 0.73, expandability_score: 0.71, topic_strength_score: 0.73 } as any,
    { topic: "I", sell_probability: 77, evidence_quality: 0.74, source_count: 5, merchability_score: 0.68, expandability_score: 0.67, topic_strength_score: 0.69 } as any,
    { topic: "J", sell_probability: 80, evidence_quality: 0.76, source_count: 6, merchability_score: 0.72, expandability_score: 0.7, topic_strength_score: 0.71 } as any,
    { topic: "K", sell_probability: 74, evidence_quality: 0.68, source_count: 4, merchability_score: 0.65, expandability_score: 0.63, topic_strength_score: 0.64 } as any,
    { topic: "L", sell_probability: 57, evidence_quality: 0.49, source_count: 2, merchability_score: 0.47, expandability_score: 0.44, topic_strength_score: 0.46 } as any,
  ]);

  assert.equal(ranked.length, 10);
  assert.equal(ranked[0].topic, "E");
  assert.ok(!ranked.some((trend) => trend.topic === "L"));
}

function testSelectBestTrendResultsPrefersBranchableBuyerWorlds() {
  const ranked = selectBestTrendResults([
    {
      topic: "Dink Responsibly Mom",
      sell_reason: "Strong identity and gifting lane for pickleball moms",
      buyer_persona: "Weekend moms who love pickleball",
      sell_probability: 84,
      evidence_quality: 0.8,
      source_count: 6,
      merchability_score: 0.77,
      expandability_score: 0.75,
      topic_strength_score: 0.76,
    } as any,
    {
      topic: "Pickleball Moms Club",
      sell_reason: "Strong belonging and gifting lane for pickleball moms",
      buyer_persona: "Weekend moms who love pickleball",
      sell_probability: 83,
      evidence_quality: 0.79,
      source_count: 6,
      merchability_score: 0.76,
      expandability_score: 0.75,
      topic_strength_score: 0.76,
    } as any,
  ], 2);

  assert.equal(ranked[0].topic, "Pickleball Moms Club");
}

function testMarketUiNormalizersAndPresentation() {
  assert.equal(normalizePercentLike(0.82), 82);
  assert.equal(normalizePercentLike(8.2), 82);
  assert.equal(normalizeFractionLike(82), 0.82);
  assert.equal(normalizeFractionLike(8.2), 0.82);

  const trendBatch = assessTrendBatchUi([
    { sell_probability: 84, merchability_score: 0.76, expandability_score: 0.72 },
    { sell_probability: 81, merchability_score: 0.71, expandability_score: 0.69 },
    { sell_probability: 78, merchability_score: 0.69, expandability_score: 0.66 },
    { sell_probability: 76, merchability_score: 0.67, expandability_score: 0.63 },
    { sell_probability: 74, merchability_score: 0.65, expandability_score: 0.61 },
    { sell_probability: 72, merchability_score: 0.64, expandability_score: 0.6 },
    { sell_probability: 70, merchability_score: 0.62, expandability_score: 0.59 },
    { sell_probability: 69, merchability_score: 0.61, expandability_score: 0.58 },
  ]);
  const keywordBatch = assessKeywordBatchUi([
    { phrase: "Retro Garden Club", niche_branch: "retro garden", commercial_angle: "aesthetic_lifestyle", opportunity_score: 0.78, branch_sellability_score: 0.77, exploratory_flag: false },
    { phrase: "Funny Garden Mom", niche_branch: "garden moms", commercial_angle: "humor_sarcasm", opportunity_score: 0.74, branch_sellability_score: 0.72, exploratory_flag: false },
    { phrase: "Proud Plant Teacher", niche_branch: "plant teachers", commercial_angle: "profession_tribe", opportunity_score: 0.71, branch_sellability_score: 0.7, exploratory_flag: false },
    { phrase: "Gift for Hydro Dad", niche_branch: "hydro dads", commercial_angle: "gifting", opportunity_score: 0.73, branch_sellability_score: 0.71, exploratory_flag: false },
    { phrase: "Minimal Greenhouse Club", niche_branch: "greenhouse", commercial_angle: "pride_identity", opportunity_score: 0.7, branch_sellability_score: 0.69, exploratory_flag: false },
    { phrase: "Weekend Hydro Chaos", niche_branch: "hydro humor", commercial_angle: "humor_sarcasm", opportunity_score: 0.69, branch_sellability_score: 0.68, exploratory_flag: true },
    { phrase: "Garden Social Club", niche_branch: "garden club", commercial_angle: "aesthetic_lifestyle", opportunity_score: 0.72, branch_sellability_score: 0.71, exploratory_flag: false },
    { phrase: "Plant Lab Crew", niche_branch: "plant lab", commercial_angle: "pride_identity", opportunity_score: 0.7, branch_sellability_score: 0.69, exploratory_flag: false },
    { phrase: "Hydro Mom Era", niche_branch: "hydro moms", commercial_angle: "pride_identity", opportunity_score: 0.74, branch_sellability_score: 0.72, exploratory_flag: false },
    { phrase: "Funny Compost Dad", niche_branch: "compost dads", commercial_angle: "humor_sarcasm", opportunity_score: 0.68, branch_sellability_score: 0.67, exploratory_flag: false },
    { phrase: "Giftable Garden Grandma", niche_branch: "garden grandmas", commercial_angle: "gifting", opportunity_score: 0.69, branch_sellability_score: 0.68, exploratory_flag: false },
    { phrase: "Vintage Plant Club", niche_branch: "plant vintage", commercial_angle: "aesthetic_lifestyle", opportunity_score: 0.7, branch_sellability_score: 0.69, exploratory_flag: false },
  ]);

  assert.equal(trendBatch.state, "strong");
  assert.equal(keywordBatch.state, "strong");
  assert.equal(getBatchStatePresentation("strong", "trend").label, "High-Confidence Batch");
  assert.equal(getBranchPresentation(80, 0.74, false).label, "Strong Branch");
  assert.equal(getTrendQualification(82, 78, 80, []).label, "Strong Fit");
  assert.equal(getConceptPresentation(0.78, "Low").label, "Strong Concept");
}

function testSafeJsonParseRecoversStructuredResponses() {
  const markdown = safeJsonParse("```json\n{\"topic\":\"retro gaming\"}\n```", null);
  const trailingComma = safeJsonParse("{\"topic\":\"retro gaming\",\"buyer\":\"arcade dads\",}", null);

  assert.deepEqual(markdown, { topic: "retro gaming" });
  assert.equal(trailingComma?.topic, "retro gaming");
  assert.equal(trailingComma?.buyer, "arcade dads");
}

async function testWithRetryCustomDelayOnlyRunsOncePerAttempt() {
  let attempts = 0;
  let delayCalls = 0;

  const result = await withRetry(
    async () => {
      attempts++;
      if (attempts === 1) {
        const error: any = new Error("429");
        error.response = { status: 429 };
        throw error;
      }
      return "ok";
    },
    2,
    "retry-check",
    {
      delayMs: 0,
      getDelayMs: () => {
        delayCalls++;
        return 0;
      },
    }
  );

  assert.equal(result, "ok");
  assert.equal(attempts, 2);
  assert.equal(delayCalls, 1);
}

async function testWithRetryDoesNotRetryClient4xx() {
  let attempts = 0;
  let thrown: any = null;

  try {
    await withRetry(
      async () => {
        attempts++;
        const error: any = new Error("404");
        error.response = { status: 404 };
        throw error;
      },
      3,
      "client-error",
      0
    );
  } catch (error: any) {
    thrown = error;
  }

  assert.equal(attempts, 1);
  assert.equal(thrown?.response?.status, 404);
}

async function testFetchWithRetryWaitsForAiStudioBootPlaceholder() {
  const originalFetch = globalThis.fetch;
  let attempts = 0;

  globalThis.fetch = (async () => {
    attempts++;
    if (attempts === 1) {
      return new Response(
        "<!doctype html><html><head><title>Starting Server...</title></head><body>Starting Server...</body></html>",
        {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        }
      );
    }

    return new Response(JSON.stringify({ status: "ok" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const response = await fetchWithRetry("/api/health", {}, 1, 0);
    const body = await response.json();

    assert.equal(attempts, 2);
    assert.equal((body as any)?.status, "ok");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function testPrintifyRouteJsonHelpers() {
  assert.deepEqual(parseStoredJson(JSON.stringify(JSON.stringify([1, 2])), []), [1, 2]);
  assert.deepEqual(parseStoredJson("not-json", [9]), [9]);

  assert.equal(serializeJsonField({ a: 1 }, "{}"), "{\"a\":1}");
  assert.equal(serializeJsonField("[1,2]", "[]"), "[1,2]");
  assert.equal(serializeJsonField("hello", "\"\""), "\"hello\"");

  assert.equal(maskApiKey("abcd1234wxyz5678"), "abcd********5678");
  assert.deepEqual(toArray({ data: [1, 2] }, ["data"]), [1, 2]);
  assert.deepEqual(extractPrintAreas({ print_areas: [{ position: "front" }] }), [{ position: "front" }]);
  assert.deepEqual(extractMockupViews({ images: [{ id: 1 }] }), [{ id: 1 }]);

  const fallbackMockups = buildBlueprintImageFallbackMockups(
    ["https://example.com/1.png", "https://example.com/2.png"],
    [101, 102]
  );
  assert.equal(fallbackMockups.length, 2);
  assert.equal(fallbackMockups[0]?.files?.[0]?.variant_ids?.[0], 101);
  assert.equal(fallbackMockups[0]?.source, "blueprint_image_fallback");
  assert.deepEqual(normalizeStoredMockupIds("[\"blueprint-image-1\",\"blueprint-image-2\"]"), []);
  assert.deepEqual(normalizeStoredMockupIds("[\"11\",\"12\"]"), ["11", "12"]);
}

async function testSubmitImageBatchJobUsesSelectedModelResource() {
  const originalFetch = globalThis.fetch;
  const keyValue = `batch-key-${Date.now()}`;
  const label = `batch-image-model-${Date.now()}`;
  const keyId = Number(db.prepare(`
    INSERT INTO api_keys (key, label, key_type, status, is_verified)
    VALUES (?, ?, 'image', 'active', 1)
  `).run(keyValue, label).lastInsertRowid);
  const requests: Array<{ url: string; body: any }> = [];

  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    requests.push({
      url: String(url),
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    return new Response(JSON.stringify({ name: `batches/test-${requests.length}` }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const nbJob = await submitImageBatchJob({
      prompt: "Prompt A",
      aspectRatio: "3:4",
      imageModel: "gemini-2.5-flash-image",
    });
    const nb2Job = await submitImageBatchJob({
      prompt: "Prompt B",
      aspectRatio: "1:1",
      imageModel: "gemini-3.1-flash-image-preview",
    });

    assert.equal(nbJob, "batches/test-1");
    assert.equal(nb2Job, "batches/test-2");
    assert.match(requests[0]?.url || "", /models\/gemini-2\.5-flash-image:batchGenerateContent/);
    assert.match(requests[1]?.url || "", /models\/gemini-3\.1-flash-image-preview:batchGenerateContent/);
    assert.equal(requests[0]?.body?.batch?.input_config?.requests?.requests?.[0]?.request?.contents?.[0]?.parts?.[0]?.text, "Prompt A");
    assert.equal(requests[1]?.body?.batch?.input_config?.requests?.requests?.[0]?.request?.contents?.[0]?.parts?.[0]?.text, "Prompt B");
    assert.equal(
      requests[0]?.body?.batch?.input_config?.requests?.requests?.[0]?.request?.generationConfig?.imageConfig?.aspectRatio,
      "3:4",
    );
    assert.equal(
      requests[1]?.body?.batch?.input_config?.requests?.requests?.[0]?.request?.generationConfig?.imageConfig?.aspectRatio,
      "1:1",
    );
    assert.equal("requests" in (requests[0]?.body || {}), false);
  } finally {
    globalThis.fetch = originalFetch;
    db.prepare("DELETE FROM api_keys WHERE id = ?").run(keyId);
  }
}

async function testSubmitImageBatchJobFallsBackToLegacyEnvelopeWhenOfficialRejected() {
  const originalFetch = globalThis.fetch;
  const keyValue = `batch-legacy-key-${Date.now()}`;
  const label = `batch-legacy-${Date.now()}`;
  const keyId = Number(db.prepare(`
    INSERT INTO api_keys (key, label, key_type, status, is_verified)
    VALUES (?, ?, 'image', 'active', 1)
  `).run(keyValue, label).lastInsertRowid);
  const requests: any[] = [];

  globalThis.fetch = (async (_url: string | URL, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    requests.push(body);
    if (requests.length === 1) {
      return new Response(JSON.stringify({
        error: {
          message: "Unknown field batch",
        },
      }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ name: "batches/legacy-success" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const batchJobId = await submitImageBatchJob({
      prompt: "Legacy fallback prompt",
      aspectRatio: "4:5",
      imageModel: "gemini-2.5-flash-image",
    });

    assert.equal(batchJobId, "batches/legacy-success");
    assert.equal(Array.isArray(requests[0]?.batch?.input_config?.requests?.requests), true);
    assert.equal(Array.isArray(requests[1]?.requests), true);
    assert.equal(requests[1]?.requests?.[0]?.model, "models/gemini-2.5-flash-image");
    assert.equal(requests[1]?.requests?.[0]?.generationConfig?.imageConfig?.aspectRatio, "4:5");
  } finally {
    globalThis.fetch = originalFetch;
    db.prepare("DELETE FROM api_keys WHERE id = ?").run(keyId);
  }
}

async function testPollBatchJobParsesInlineResponses() {
  const originalFetch = globalThis.fetch;
  const keyValue = `batch-inline-key-${Date.now()}`;
  const label = `batch-inline-${Date.now()}`;
  const keyId = Number(db.prepare(`
    INSERT INTO api_keys (key, label, key_type, status, is_verified)
    VALUES (?, ?, 'image', 'active', 1)
  `).run(keyValue, label).lastInsertRowid);

  globalThis.fetch = (async () => new Response(JSON.stringify({
    state: "JOB_STATE_SUCCEEDED",
    response: {
      inlinedResponses: [
        {
          response: {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: "image/png",
                        data: "aGVsbG8=",
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    },
  }), {
    status: 200,
    headers: { "content-type": "application/json" },
  })) as typeof fetch;

  try {
    const result = await pollBatchJob("batches/inline-test");
    assert.equal(result.done, true);
    assert.equal(result.error, undefined);
    assert.equal(result.mimeType, "image/png");
    assert.equal(result.imageBase64, "aGVsbG8=");
  } finally {
    globalThis.fetch = originalFetch;
    db.prepare("DELETE FROM api_keys WHERE id = ?").run(keyId);
  }
}

async function testPollBatchJobDownloadsFileBackedResults() {
  const originalFetch = globalThis.fetch;
  const keyValue = `batch-file-key-${Date.now()}`;
  const label = `batch-file-${Date.now()}`;
  const keyId = Number(db.prepare(`
    INSERT INTO api_keys (key, label, key_type, status, is_verified)
    VALUES (?, ?, 'image', 'active', 1)
  `).run(keyValue, label).lastInsertRowid);
  const fetchUrls: string[] = [];

  globalThis.fetch = (async (url: string | URL) => {
    const currentUrl = String(url);
    fetchUrls.push(currentUrl);
    if (currentUrl.includes(":download?alt=media")) {
      return new Response(
        JSON.stringify({
          response: {
            candidates: [
              {
                content: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: "image/jpeg",
                        data: "d29ybGQ=",
                      },
                    },
                  ],
                },
              },
            ],
          },
        }) + "\n",
        {
          status: 200,
          headers: { "content-type": "application/jsonl" },
        }
      );
    }

    return new Response(JSON.stringify({
      state: "JOB_STATE_SUCCEEDED",
      dest: {
        fileName: "files/batch-result-123",
      },
    }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const result = await pollBatchJob("batches/file-test");
    assert.equal(result.done, true);
    assert.equal(result.error, undefined);
    assert.equal(result.mimeType, "image/jpeg");
    assert.equal(result.imageBase64, "d29ybGQ=");
    assert.equal(fetchUrls.some((url) => url.includes("files/batch-result-123:download?alt=media")), true);
  } finally {
    globalThis.fetch = originalFetch;
    db.prepare("DELETE FROM api_keys WHERE id = ?").run(keyId);
  }
}

function testThumbnailHelpersResolveGeneratedAndApprovedFiles() {
  const generatedName = `test-generated-${Date.now()}.png`;
  const approvedName = `test-approved-${Date.now()}.png`;
  const generatedPath = path.join(uploadsDir, generatedName);
  const approvedPath = path.join(approvedDesignsDir, approvedName);

  try {
    fs.writeFileSync(generatedPath, Buffer.from([1, 2, 3]));
    fs.writeFileSync(approvedPath, Buffer.from([4, 5, 6]));

    assert.equal(buildThumbnailSourcePath(`/generated/${generatedName}`), path.resolve(generatedPath));
    assert.equal(buildThumbnailSourcePath(`/approved/${approvedName}`), path.resolve(approvedPath));
    assert.equal(buildThumbnailSourcePath(undefined, generatedName), generatedPath);

    const targetA = buildThumbnailTargetPath(`/generated/${generatedName}`, generatedName);
    const targetB = buildThumbnailTargetPath(`/generated/${generatedName}`, generatedName);
    const targetC = buildThumbnailTargetPath(`/approved/${approvedName}`, approvedName);

    assert.equal(path.extname(targetA), ".webp");
    assert.equal(targetA, targetB);
    assert.notEqual(targetA, targetC);
  } finally {
    if (fs.existsSync(generatedPath)) fs.unlinkSync(generatedPath);
    if (fs.existsSync(approvedPath)) fs.unlinkSync(approvedPath);
  }
}

function testBackupHelpersSupportLegacyCompatibility() {
  assert.equal(BACKUP_APP_NAME, "YERLA AI");
  assert.deepEqual(LEGACY_BACKUP_APPS, ["NANA POD APP"]);
  assert.equal(isAcceptedBackupApp("YERLA AI"), true);
  assert.equal(isAcceptedBackupApp("NANA POD APP"), true);
  assert.equal(isAcceptedBackupApp("OTHER APP"), false);
  assert.equal(serializeSystemJsonField({ a: 1 }, "{}"), "{\"a\":1}");
  assert.equal(serializeSystemJsonField("", "{}"), "{}");
}

function testBackupHelpersIncludeExternalApiKeys() {
  const label = `External Backup Key ${Date.now()}`;
  const created = createApiKey({ label, scopes: "admin", rate_limit_per_min: 77 });

  try {
    const backup = buildBackupPayload();
    const externalKey = (backup.external_api_keys as any[]).find((entry) => entry.label === label);

    assert.ok(externalKey);
    assert.equal(externalKey?.key_prefix, created.key_prefix);
    assert.equal(externalKey?.scopes, "admin");
    assert.equal(externalKey?.rate_limit_per_min, 77);

    db.prepare("DELETE FROM yerla_api_keys WHERE label = ?").run(label);

    const restored = restoreBackupPayload({ external_api_keys: [externalKey] });
    assert.equal(restored.external_api_keys_restored, 1);

    const restoredRow = db.prepare(`
      SELECT key_prefix, scopes, rate_limit_per_min
      FROM yerla_api_keys
      WHERE label = ?
    `).get(label) as any;

    assert.equal(restoredRow?.key_prefix, created.key_prefix);
    assert.equal(restoredRow?.scopes, "admin");
    assert.equal(restoredRow?.rate_limit_per_min, 77);
  } finally {
    db.prepare("DELETE FROM yerla_api_keys WHERE label = ?").run(label);
  }
}

async function testFullResetPreviewHelpersStaySafe() {
  const preview = await buildFullResetPreview();

  assert.equal(preview.confirmationText, FULL_RESET_CONFIRMATION);
  assert.equal(typeof preview.canRunNow, "boolean");
  assert.equal(typeof preview.runtimeFiles, "number");
  assert.equal(typeof preview.runtimeFolders, "number");
  assert.ok(Array.isArray(preview.willClear));
  assert.ok(Array.isArray(preview.willKeep));
  assert.ok(Array.isArray(preview.baselineAfterReset));
  assert.deepEqual(Object.keys(preview.tableCounts).sort(), [...FULL_RESET_TABLES].sort());
  assert.equal(isPathWithinDataRoot(uploadsDir), true);
  assert.equal(isPathWithinDataRoot(approvedDesignsDir), true);
  assert.equal(isPathWithinDataRoot(path.resolve(process.cwd(), "..")), false);
}

function testInspireHelpersNormalizeAndScoreSafely() {
  const analysis = {
    emotional_angle: "warm nostalgic humor",
    style_match: "retro camp badge",
    typography_feel: "chunky serif",
    color_palette: ["forest green", "cream"],
    composition_layout: "circular badge",
    buyer_persona: "gift buyers for outdoorsy dads",
    niche: "camping dads",
    sell_reason: "identity + gifting pull",
  };

  const idea = normalizeInspiredIdea({
    slogan: "Weekend Camp Dad",
    niche_branch: "camp dad club",
    commercial_angle: "gift",
    commercial_angle_reason: "Giftable and identity-driven",
    buyer_hook: "Outdoorsy dads who love camping",
    visual_description: "retro lantern and pine trees",
    creative_direction: "distressed camp badge",
    style: "Boho Wildflower",
    originality_score: 0.74,
  }, analysis);

  const confidence = getInspireAnalysisConfidence(analysis);
  const gifting = estimateGiftingPotential(analysis, idea);
  const scores = buildInspireKeywordScores(analysis, idea);
  const guide = JSON.parse(buildInspireVisualStyleGuide(analysis));

  assert.equal(canonicalizeTopic("  Camp Dad Club!! "), "camp dad club");
  assert.equal(getRiskRank("High"), 2);
  assert.equal(idea.commercial_angle, "gifting");
  assert.match(idea.buyer_hook, /Outdoorsy dads/i);
  assert.ok(confidence >= 0.6);
  assert.equal(gifting, 1);
  assert.ok(scores.opportunity_score > 0.5);
  assert.equal(guide.typography, "chunky serif");
}

function testImageGenerationContextBackfillsKeywordMetadata() {
  const marker = `context-${Date.now()}`;
  let trendId: number | null = null;
  let keywordId: number | null = null;
  let designId: number | null = null;

  try {
    trendId = Number(db.prepare(`
      INSERT INTO trends (
        topic, canonical_topic, source, buyer_persona, product_type, visual_style_guide, status
      ) VALUES (?, ?, ?, ?, ?, ?, 'approved')
    `).run(
      `Camp Dad Gifts ${marker}`,
      `camp dad gifts ${marker}`.toLowerCase(),
      "Test",
      "Broad outdoorsy gift shoppers",
      "hoodie",
      JSON.stringify({ overall_vibe: "outdoors badge", composition: "center chest" })
    ).lastInsertRowid);

    keywordId = Number(db.prepare(`
      INSERT INTO keywords (
        trend_id, phrase, niche_branch, commercial_angle, buyer_hook, branch_family, branch_sellability_score, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', CURRENT_TIMESTAMP)
    `).run(
      trendId,
      `camp dad gift ${marker}`,
      `camp dad club ${marker}`,
      "gifting",
      `Gift buyers for camp dads ${marker}`,
      "Gifting",
      0.73
    ).lastInsertRowid);

    designId = Number(db.prepare(`
      INSERT INTO designs (keyword_id, idea, prompt, status)
      VALUES (?, ?, ?, 'pending')
    `).run(
      keywordId,
      `Camp Dad Graphic ${marker}`,
      "Create a strong camping dad design"
    ).lastInsertRowid);

    const context = (DesignService as any).resolveImageGenerationContext({ designId });

    assert.equal(context.targetKeywordId, keywordId);
    assert.equal(context.displayNiche, `camp dad gift ${marker}`);
    assert.equal(context.displayNicheBranch, `camp dad club ${marker}`);
    assert.equal(context.displayBuyerPersona, `Gift buyers for camp dads ${marker}`);
    assert.equal(context.displayProductType, "hoodie");
    assert.match(String(context.promptVariants?.[0] || ""), /camp dad club/i);
    assert.match(String(context.promptVariants?.[0] || ""), /gift buyers for camp dads/i);
  } finally {
    if (designId) db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    if (keywordId) db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordId);
    if (trendId) db.prepare("DELETE FROM trends WHERE id = ?").run(trendId);
  }
}

function testCompactPromptPreviewCarriesStoredMerchBriefSignal() {
  const marker = `prompt-preview-${Date.now()}`;
  let trendId = 0;
  let keywordId = 0;
  let designId = 0;

  try {
    trendId = Number(db.prepare(`
      INSERT INTO trends (
        topic, product_type, buyer_persona, merch_brief_json, created_at
      ) VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
    `).run(
      `retired librarian humor ${marker}`,
      "t-shirt",
      `retired librarians ${marker}`,
      JSON.stringify({
        version: 1,
        productType: "t-shirt",
        coreBuyerWorld: `retired librarians ${marker}`,
        buyerRoles: ["retired librarians"],
        phraseLanes: ["dry librarian retirement lines"],
        visualLanes: ["small badge typography"],
        humorAngles: ["insider truth"],
        recommendedStyle: "Vintage Hobby Badge",
        commercialModes: ["buyer-truth before pun"],
        humorModes: ["insider truth"],
        copyGuardrails: ["keep the slogan wearable and natural"],
        avoidList: ["generic library clip art"],
        briefScore: 0.82,
        generatedAt: new Date().toISOString(),
        sourceMode: "scan",
      }),
    ).lastInsertRowid);

    keywordId = Number(db.prepare(`
      INSERT INTO keywords (
        trend_id, phrase, niche_branch, commercial_angle, commercial_angle_reason, buyer_hook, trend_merch_brief_json, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', CURRENT_TIMESTAMP)
    `).run(
      trendId,
      `librarian still shushes retired humor ${marker}`,
      `Shushing Instinct Never Retires ${marker}`,
      "humor_sarcasm",
      "Dry insider humor sells because retired librarians want to feel seen fast.",
      `retired librarians ${marker}`,
      JSON.stringify({
        version: 1,
        productType: "t-shirt",
        coreBuyerWorld: `retired librarians ${marker}`,
        buyerRoles: ["retired librarians"],
        phraseLanes: ["dry librarian retirement lines"],
        visualLanes: ["small badge typography"],
        humorAngles: ["insider truth"],
        thumbnailHooks: ["one strong headline and one tiny badge cue"],
        copyGuardrails: ["keep the slogan wearable and natural"],
        avoidList: ["generic library clip art"],
        recommendedStyle: "Vintage Hobby Badge",
        briefScore: 0.8,
        generatedAt: new Date().toISOString(),
        sourceMode: "deep_dive",
      }),
    ).lastInsertRowid);

    designId = Number(db.prepare(`
      INSERT INTO designs (
        keyword_id, idea, prompt, style, creative_direction, composition_layout, buyer_truth_used, humor_mechanism, purchase_reason, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(
      keywordId,
      `Quiet Please. (I'm Retired). ${marker}`,
      [
        `SLOGAN TEXT TO INCLUDE: "Quiet Please. (I'm Retired). ${marker}"`,
        "VISUAL CONCEPT: A simple, almost instructional design with a touch of irony.",
        "CREATIVE DIRECTION: A simple, almost instructional design with a touch of irony.",
      ].join("\n"),
      "Vintage Hobby Badge",
      "A simple, almost instructional design with a touch of irony.",
      "Simple Centered Text",
      "The persistent, almost automatic urge to ask for quiet, combined with the ironic context of being retired.",
      "insider_truth",
      "A gentle, humorous way to assert a need for quiet while acknowledging retired status.",
    ).lastInsertRowid);

    const preview = (DesignService as any).buildFinalImagePromptPreview({
      designId,
      promptMode: "compact",
      aspectRatio: "3:4",
    });
    const context = (DesignService as any).resolveImageGenerationContext({
      designId,
      promptMode: "compact",
      aspectRatio: "3:4",
    });

    assert.match(String(preview.finalPrompt || ""), /Graphic role/i);
    assert.match(String(preview.finalPrompt || ""), /pure white RGB\(255,255,255\)/i);
    assert.match(String(preview.finalPrompt || ""), /Layout:/i);
    assert.match(String(preview.finalPrompt || ""), /Buyer truth:/i);
    assert.match(String(preview.finalPrompt || ""), /'Quiet Please\. \(I'm Retired\)\./i);
    assert.doesNotMatch(String(preview.finalPrompt || ""), /COMPACT HIGH-SIGNAL MODE/i);
    assert.equal(String(preview.finalPrompt || ""), String(context.promptVariants?.[0] || ""));
    assert.equal(String(preview.promptMode || ""), "compact");
  } finally {
    if (designId) db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    if (keywordId) db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordId);
    if (trendId) db.prepare("DELETE FROM trends WHERE id = ?").run(trendId);
  }
}

function testEnsureInspireKeywordContextPersistsBranchMetadata() {
  const marker = `inspire-${Date.now()}`;
  const analysis = {
    emotional_angle: "playful outdoor humor",
    style_match: "retro badge",
    typography_feel: "chunky serif",
    color_palette: ["forest green", "cream"],
    composition_layout: "circular badge",
    buyer_persona: `gift buyers for camp dads ${marker}`,
    niche: `camp dad gifts ${marker}`,
    sell_reason: "identity plus gifting pull",
  };
  const idea = normalizeInspiredIdea({
    slogan: `Weekend Camp Dad ${marker}`,
    niche_branch: `camp dad club ${marker}`,
    commercial_angle: "gift",
    commercial_angle_reason: "Giftable and outdoorsy",
    buyer_hook: `Gift buyers for camp dads ${marker}`,
    visual_description: "retro lantern and pine trees",
    creative_direction: "distressed camp badge",
    style: "Boho Wildflower",
    originality_score: 0.74,
  }, analysis);

  const keywordId = ensureInspireKeywordContext(analysis, idea);
  const keyword = db.prepare(`
    SELECT trend_id, branch_family, buyer_hook, branch_sellability_score, commercial_angle
    FROM keywords
    WHERE id = ?
    LIMIT 1
  `).get(keywordId) as any;

  try {
    assert.equal(keyword.commercial_angle, "gifting");
    assert.equal(keyword.branch_family, "Gifting");
    assert.match(String(keyword.buyer_hook || ""), /gift buyers for camp dads/i);
    assert.ok(Number(keyword.branch_sellability_score || 0) > 0);
  } finally {
    if (keyword?.trend_id) {
      db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordId);
      db.prepare("DELETE FROM trends WHERE id = ?").run(keyword.trend_id);
    }
  }
}

function testResolveInspireApprovedPathsRespectsGeneratedAndApprovedSources() {
  const generated = resolveInspireApprovedPaths("/generated/test_art.png");
  assert.equal(generated.fileName, "test_art.png");
  assert.equal(generated.sourcePath, path.join(uploadsDir, "test_art.png"));
  assert.equal(generated.destPath, path.join(approvedDesignsDir, "test_art.png"));

  const approved = resolveInspireApprovedPaths("/approved/test_art.png");
  assert.equal(approved.fileName, "test_art.png");
  assert.equal(approved.sourcePath, path.join(approvedDesignsDir, "test_art.png"));
  assert.equal(approved.destPath, path.join(approvedDesignsDir, "test_art.png"));
}

function testGeminiKeyHelpersClassifySafely() {
  assert.equal(isPlaceholderGeminiKey("MY_GEMINI_API_KEY"), true);
  assert.equal(isPlaceholderGeminiKey("AIza-real-key"), false);
  assert.equal(classifyGeminiKeyErrorMessage("API_KEY_INVALID: api key not valid"), "invalid");
  assert.equal(classifyGeminiKeyErrorMessage("429 RESOURCE_EXHAUSTED"), "rate_limited");
  assert.equal(classifyGeminiKeyErrorMessage("fetch failed ENOTFOUND"), "network");
  assert.equal(classifyGeminiKeyErrorMessage("something unexpected"), "unknown");
}

function testStoreSortersFavorCommerciallyStrongerRecords() {
  const sortedTrends = sortTrendsByChance([
    { topic: "Weak", sell_probability: 71, evidence_quality: 0.58, opportunity_score: 0.61 },
    { topic: "Strong", sell_probability: 84, evidence_quality: 0.76, opportunity_score: 0.78 },
    { topic: "Middle", sell_probability: 79, evidence_quality: 0.66, opportunity_score: 0.71 },
  ]);
  const sortedKeywords = sortKeywordsByChance([
    { phrase: "Weak phrase", branch_sellability_score: 0.58, opportunity_score: 0.61, demand_score: 0.55, momentum_score: 0.51 },
    { phrase: "Strong phrase", branch_sellability_score: 0.79, opportunity_score: 0.76, demand_score: 0.73, momentum_score: 0.71 },
    { phrase: "Middle phrase", branch_sellability_score: 0.69, opportunity_score: 0.68, demand_score: 0.66, momentum_score: 0.6 },
  ]);

  assert.equal(sortedTrends[0]?.topic, "Strong");
  assert.equal(sortedKeywords[0]?.phrase, "Strong phrase");
}

function testRankIdeaCandidatesUsesSharedArchitectureScoring() {
  const ranked = rankIdeaCandidates([
    {
      slogan: "Generic Apparel Design Direction",
      buyer_hook: "",
      originality_score: 0.72,
      critic_score: 0.7,
      brief_sellability_score: 0.67,
      trademark_risk: "Low",
    },
    {
      slogan: "Retired Pickleball Chaos Club",
      buyer_hook: "Funny gift for retired pickleball moms and dads",
      originality_score: 0.63,
      critic_score: 0.68,
      brief_sellability_score: 0.71,
      commercial_angle: "humor_sarcasm",
      trademark_risk: "Low",
    },
    {
      slogan: "Kodak Film Club",
      buyer_hook: "Film photography club buyers",
      originality_score: 0.74,
      critic_score: 0.73,
      brief_sellability_score: 0.72,
      trademark_risk: "High",
    },
    {
      slogan: "Dink Responsibly, Mimi",
      niche_branch: "pickleball grandmas",
      buyer_hook: "Gift buyers shopping for pickleball grandmas",
      originality_score: 0.71,
      critic_score: 0.74,
      brief_sellability_score: 0.75,
      commercial_angle: "humor_sarcasm",
      trademark_risk: "Low",
    },
    {
      slogan: "Pickleball Grandma Club",
      niche_branch: "pickleball grandmas",
      buyer_hook: "Gift buyers shopping for pickleball grandmas",
      originality_score: 0.67,
      critic_score: 0.72,
      brief_sellability_score: 0.76,
      commercial_angle: "pride_identity",
      trademark_risk: "Low",
    },
  ]);

  assert.equal(ranked[0]?.slogan, "Pickleball Grandma Club");
  assert.ok(
    ranked.findIndex((idea) => idea.slogan === "Retired Pickleball Chaos Club") <
    ranked.findIndex((idea) => idea.slogan === "Generic Apparel Design Direction")
  );
  assert.equal(ranked[ranked.length - 1]?.trademark_risk, "High");
  assert.ok(
    ranked.findIndex((idea) => idea.slogan === "Pickleball Grandma Club") <
    ranked.findIndex((idea) => idea.slogan === "Dink Responsibly, Mimi")
  );
  assert.ok(normalizeIdeaCandidate({ slogan: "Weekend Camp Dad" }).wearability_score > 0);
}

function testRankIdeaCandidatesPenalizesObservedMerchTemplates() {
  const ranked = rankIdeaCandidates([
    {
      slogan: "My Dinking Partner Has Four Paws",
      niche_branch: "pickleball dog owners",
      buyer_hook: "Pickleball players who bring dog-owner identity into what they wear",
      angle_reason: "Clear buyer identity with a true dog-owner angle",
      originality_score: 0.7,
      critic_score: 0.74,
      brief_sellability_score: 0.76,
      commercial_angle: "pride_identity",
      trademark_risk: "Low",
    },
    {
      slogan: "Official Dinking Dog Trainer",
      niche_branch: "pickleball dog owners",
      buyer_hook: "Pickleball players who love dogs",
      angle_reason: "Supposed to be a funny faux badge",
      originality_score: 0.76,
      critic_score: 0.78,
      brief_sellability_score: 0.77,
      commercial_angle: "humor_sarcasm",
      trademark_risk: "Low",
    },
    {
      slogan: "Born to Dinker, Forced to Walk Dog",
      niche_branch: "pickleball dog owners",
      buyer_hook: "Pickleball players who love dogs",
      angle_reason: "Supposed to be a niche joke",
      originality_score: 0.77,
      critic_score: 0.79,
      brief_sellability_score: 0.78,
      commercial_angle: "humor_sarcasm",
      trademark_risk: "Low",
    },
  ]);

  assert.equal(ranked[0]?.slogan, "My Dinking Partner Has Four Paws");
  assert.ok(
    ranked.findIndex((idea) => idea.slogan === "Official Dinking Dog Trainer") >
    ranked.findIndex((idea) => idea.slogan === "My Dinking Partner Has Four Paws")
  );
  assert.ok(
    ranked.findIndex((idea) => idea.slogan === "Born to Dinker, Forced to Walk Dog") >
    ranked.findIndex((idea) => idea.slogan === "My Dinking Partner Has Four Paws")
  );
}

function testRankIdeaCandidatesPenalizesSearchBranchLabelsAndVisualFiller() {
  const ranked = rankIdeaCandidates([
    {
      slogan: "My Calendar Has More Appointments Than I Do",
      niche_branch: "sandwich generation burnout",
      buyer_hook: "Adults caring for both kids and parents who feel constantly overbooked",
      buyer_truth_used: "they spend every day juggling parents, children, and logistics with no real off-switch",
      purchase_reason: "the wearer feels instantly seen by the joke and would gift it to another overwhelmed caregiver",
      humor_mechanism: "self_own",
      creative_direction: "Clean warning-strip stack with one overloaded planner visual.",
      visualDescription: "A single calendar strip with crossed-out time blocks amplifies the joke.",
      originality_score: 0.68,
      critic_score: 0.72,
      brief_sellability_score: 0.75,
      commercial_angle: "humor_sarcasm",
      trademark_risk: "Low",
    },
    {
      slogan: "Gift for Sandwich Gen Parent",
      niche_branch: "gift for sandwich gen parent",
      buyer_hook: "Gift buyers shopping for sandwich generation parents",
      buyer_truth_used: "caregiver identity",
      purchase_reason: "gift buyers can tell who it is for",
      humor_mechanism: "giftable_identity",
      creative_direction: "Simple centered text with a coffee cup and battery icon.",
      visualDescription: "A coffee cup beside a battery icon keeps the concept easy to understand.",
      originality_score: 0.72,
      critic_score: 0.76,
      brief_sellability_score: 0.78,
      commercial_angle: "gifting",
      trademark_risk: "Low",
    },
    {
      slogan: "CEO of Tantrum Management",
      niche_branch: "toddler dad burnout",
      buyer_hook: "Toddler dads who spend all day negotiating with tiny dictators",
      buyer_truth_used: "they are constantly mediating irrational meltdowns over snacks, socks, and naps",
      purchase_reason: "it nods at the daily negotiation work but still reads like a generic executive-title tee",
      humor_mechanism: "profession_hobby_burnout",
      creative_direction: "Centered executive-title text in a clean badge with no extra twist.",
      visualDescription: "Plain badge layout that treats the title like a novelty office shirt.",
      originality_score: 0.73,
      critic_score: 0.77,
      brief_sellability_score: 0.79,
      commercial_angle: "humor_sarcasm",
      trademark_risk: "Low",
    },
  ]);

  assert.equal(ranked[0]?.slogan, "My Calendar Has More Appointments Than I Do");
  assert.ok(
    ranked.findIndex((idea) => idea.slogan === "CEO of Tantrum Management") >
    ranked.findIndex((idea) => idea.slogan === "My Calendar Has More Appointments Than I Do")
  );
}

function testCommercialSignalScoreRewardsBriefBackedIdeas() {
  const base = normalizeIdeaCandidate({
    slogan: "Retired Pickleball Chaos Club",
    niche_branch: "retired pickleball moms",
    buyer_hook: "Gift buyers shopping for retired pickleball moms",
    commercial_angle: "humor_sarcasm",
  });

  const guided = normalizeIdeaCandidate({
    slogan: "Retired Pickleball Chaos Club",
    niche_branch: "retired pickleball moms",
    buyer_hook: "Gift buyers shopping for retired pickleball moms",
    commercial_angle: "humor_sarcasm",
    commercial_mode: "buyer-truth and giftable without losing wearability",
    humor_mode: "cute plus adult truth",
    shirt_test: "A real retired pickleball mom should proudly wear this in public.",
    thumbnail_test: "The hook should read in two seconds at thumbnail size.",
    visual_metaphor: "One clean paddle mascot supports the line.",
  });

  assert.ok(computeCommercialSignalScore(guided) > computeCommercialSignalScore(base));
  assert.ok(getIdeaSortScore(guided) > getIdeaSortScore(base));
}

function testBuyerTruthReadinessRewardsGroundedHumor() {
  const grounded = normalizeIdeaCandidate({
    slogan: "My Knees Retired Before I Did",
    niche_branch: "retired gardeners",
    buyer_hook: "Retired gardeners who still do physical garden work",
    buyer_truth_used: "retired gardeners still pull weeds even when their knees hurt",
    humor_mechanism: "self_own",
    purchase_reason: "retired gardeners recognize the truth and would wear it as self-aware identity humor",
    commercial_angle: "humor_sarcasm",
  });
  const vague = normalizeIdeaCandidate({
    slogan: "Gardening Giggle Squad",
    niche_branch: "retired gardeners",
    buyer_hook: "Retired gardeners",
    buyer_truth_used: "funny joke about gardening",
    humor_mechanism: "clever_pun",
    purchase_reason: "people who like gardening may think it is funny",
    commercial_angle: "humor_sarcasm",
  });

  assert.ok(computeBuyerTruthReadinessScore(grounded) > computeBuyerTruthReadinessScore(vague));
  assert.ok(grounded.buyer_truth_readiness_score >= 0.65);
  assert.ok(vague.buyer_truth_readiness_score < grounded.buyer_truth_readiness_score);
}

function testRankIdeaCandidatesPenalizesMissingBuyerTruthOnHumor() {
  const ranked = rankIdeaCandidates([
    {
      slogan: "Retired Gardener Giggle Squad",
      niche_branch: "retired gardeners",
      buyer_hook: "Retired gardeners who buy funny hobby shirts",
      commercial_angle: "humor_sarcasm",
      critic_score: 0.82,
      brief_sellability_score: 0.82,
      originality_score: 0.7,
      trademark_risk: "Low",
    },
    {
      slogan: "Retired, Still Pulling Weeds",
      niche_branch: "retired gardeners",
      buyer_hook: "Retired gardeners who still do real garden work",
      buyer_truth_used: "retired gardeners keep working in the garden after retiring from work",
      humor_mechanism: "deadpan_identity",
      purchase_reason: "retired gardeners and gift buyers recognize the line as true wearable identity humor",
      commercial_angle: "humor_sarcasm",
      critic_score: 0.82,
      brief_sellability_score: 0.82,
      originality_score: 0.7,
      trademark_risk: "Low",
    },
  ]);

  assert.equal(ranked[0]?.slogan, "Retired, Still Pulling Weeds");
}

function testAssessIdeaBatchRetriesLowBuyerTruthFullBatch() {
  const weakHumorIdeas = Array.from({ length: 8 }, (_, index) => ({
    slogan: `Funny Garden Joke ${index + 1}`,
    niche_branch: `retired gardener branch ${index + 1}`,
    buyer_hook: "Retired gardeners who buy funny shirts",
    commercial_angle: "humor_sarcasm",
    critic_score: 0.82,
    brief_sellability_score: 0.82,
    originality_score: 0.7,
    trademark_risk: "Low",
  }));
  const assessment = assessIdeaBatch(weakHumorIdeas);

  assert.equal(assessment.state, "thin");
  assert.ok(assessment.buyerTruthStrongCount < 4);
  assert.ok(assessment.reasons.includes("low_buyer_truth_grounding"));
}

function testRankIdeaCandidatesPenalizesSaturatedCriticSignals() {
  const open = normalizeIdeaCandidate({
    slogan: "Retired Pickleball Chaos Club",
    niche_branch: "retired pickleball moms",
    buyer_hook: "Gift buyers shopping for retired pickleball moms",
    commercial_angle: "humor_sarcasm",
    critic_score: 0.74,
    brief_sellability_score: 0.76,
    originality_score: 0.63,
    is_saturated: false,
    competition_summary: "Moderate competition with room for a stronger wearable angle.",
  });

  const saturated = normalizeIdeaCandidate({
    slogan: "Retired Pickleball Chaos Club",
    niche_branch: "retired pickleball moms",
    buyer_hook: "Gift buyers shopping for retired pickleball moms",
    commercial_angle: "humor_sarcasm",
    critic_score: 0.74,
    brief_sellability_score: 0.76,
    originality_score: 0.63,
    is_saturated: true,
    competition_summary: "Crowded saturated results with many similar listings.",
  });

  assert.ok(getIdeaSortScore(open) > getIdeaSortScore(saturated));
}

// Phase 4.3 — direct test for the in-memory saturation filter.
// Confirms three contracts:
//   1. Ideas with `is_saturated === true` are filtered out.
//   2. Ideas with `false` / missing flag are kept.
//   3. The kept set is what assessIdeaBatch should be recomputed on
//      (drives the existing route-level retry when filter pushes the
//      batch under the "thin" threshold).
//   4. The helper never returns an HTTP error / never throws on bad input;
//      non-array inputs return an empty result.
function testFilterSaturatedIdeasDropsAndRecomputesAssessment() {
  // Mixed batch — 3 saturated, 4 kept.
  const ideas = [
    { slogan: "kept 1 humor", is_saturated: false, niche_branch: "n1" },
    { slogan: "saturated 1", is_saturated: true, niche_branch: "n2" },
    { slogan: "kept 2 humor", is_saturated: false, niche_branch: "n3" },
    { slogan: "saturated 2", is_saturated: true, niche_branch: "n4" },
    { slogan: "kept 3 default", niche_branch: "n5" },             // missing flag -> keep
    { slogan: "saturated 3", is_saturated: true, niche_branch: "n6" },
    { slogan: "kept 4 truthy-but-not-true", is_saturated: 1, niche_branch: "n7" }, // strict-equal -> keep
  ];
  const result = filterSaturatedIdeas(ideas);
  assert.equal(result.droppedCount, 3);
  assert.equal(result.kept.length, 4);
  for (const idea of result.kept) {
    assert.notEqual(idea.is_saturated, true, `kept idea must not have is_saturated === true: ${JSON.stringify(idea)}`);
  }

  // Recomputed batch assessment must run on the FILTERED set, so the
  // actualCount it reports matches the filter output. assessIdeaBatch is
  // the canonical aggregate the route reads — we compute it on both inputs
  // here and assert the filtered count is the smaller one.
  const beforeAssessment = assessIdeaBatch(ideas);
  const afterAssessment = assessIdeaBatch(result.kept);
  assert.equal(beforeAssessment.actualCount, ideas.length);
  assert.equal(afterAssessment.actualCount, result.kept.length);
  assert.ok(afterAssessment.actualCount < beforeAssessment.actualCount);

  // No-op on a clean batch.
  const cleanResult = filterSaturatedIdeas([{ slogan: "a" }, { slogan: "b" }]);
  assert.equal(cleanResult.droppedCount, 0);
  assert.equal(cleanResult.kept.length, 2);

  // Defensive: non-array input must NOT throw.
  assert.deepEqual(filterSaturatedIdeas(null), { kept: [], droppedCount: 0 });
  assert.deepEqual(filterSaturatedIdeas(undefined as any), { kept: [], droppedCount: 0 });
  assert.deepEqual(filterSaturatedIdeas("not an array" as any), { kept: [], droppedCount: 0 });
}

function testFilterGenericMerchFillerIdeasDropsHardBannedFormulas() {
  const ideas = [
    { slogan: "Powered By Coffee And Pure Will" },
    { slogan: "Fueled By Chaos & Cold Coffee" },
    { slogan: "My Battery Is Always Low" },
    { slogan: "Toddler Dad: Snack Stealth Expert" },
    { slogan: "Gift for Sandwich Gen Parent" },
    { slogan: "Nurse Club" },
    { slogan: "Floor Is Lava. Also Crumbs." },
  ];
  const result = filterGenericMerchFillerIdeas(ideas);
  assert.equal(result.droppedCount, 5);
  assert.deepEqual(
    result.kept.map((idea) => idea.slogan),
    ["Toddler Dad: Snack Stealth Expert", "Floor Is Lava. Also Crumbs."],
  );
}

function testParsePersistedStorageValueHandlesCorruptJson() {
  assert.deepEqual(parsePersistedStorageValue('{"themeConfig":{"mode":"dark"}}'), { themeConfig: { mode: "dark" } });
  assert.equal(parsePersistedStorageValue(null), null);
  assert.equal(parsePersistedStorageValue("{not-json"), null);
}

function testInspectMerchBriefHealthDistinguishesCorruptionFromHonestFallbackPadding() {
  const scanPoisoned = inspectMerchBriefHealth({
    version: 1,
    productType: "t-shirt",
    coreBuyerWorld: "retired nurses",
    buyerRoles: [],
    emotionalHooks: [],
    identityHooks: [],
    phraseLanes: [],
    visualLanes: [],
    keywordSeeds: [],
    giftAngles: [],
    humorAngles: ["insider truth only retired nurses would text a friend about"],
    buyerTensions: [],
    copyGuardrails: [],
    avoidList: [],
    briefScore: 0.8,
    generatedAt: new Date().toISOString(),
    sourceMode: "scan",
  } as any);
  assert.deepEqual(scanPoisoned.corruptionReasons.sort(), [
    "empty_buyer_tensions_with_scan_label",
    "fallback_template_humor_angles",
  ]);
  assert.deepEqual(scanPoisoned.advisoryReasons, []);

  const fallbackPadded = inspectMerchBriefHealth({
    version: 1,
    productType: "t-shirt",
    coreBuyerWorld: "retired nurses",
    buyerRoles: [],
    emotionalHooks: [],
    identityHooks: [],
    phraseLanes: [],
    visualLanes: [],
    keywordSeeds: [],
    giftAngles: [],
    humorAngles: [
      "Owning the habit of grading everything, even after retirement",
      "Highlighting the teacher instinct that never quite switches off",
      "insider truth only retired teachers would text a friend about",
    ],
    buyerTensions: ["Still notices every typo in the wild."],
    copyGuardrails: [],
    avoidList: [],
    briefScore: 0.62,
    generatedAt: new Date().toISOString(),
    sourceMode: "fallback",
  } as any);
  assert.deepEqual(fallbackPadded.corruptionReasons, []);
  assert.deepEqual(fallbackPadded.advisoryReasons, ["honest_fallback_padding"]);
}

function testGalleryDetailImageStateHandlesBrokenAndMissingPreviewSafely() {
  const brokenMissing = getGalleryDetailImageState({
    id: 1,
    keyword_id: 1,
    idea: "Broken design",
    prompt: "",
    image_url: null,
    status: "approved",
    niche: "n",
    originality_score: 0.5,
    trademark_risk: "Low",
    created_at: "",
    image_quality_state: "broken",
    image_quality_review: { overallScore: 0.2, reasons: ["Gemini timed out."] },
  } as any);
  assert.equal(brokenMissing.showImage, false);
  assert.equal(brokenMissing.canDownload, false);
  assert.equal(brokenMissing.canOpenBackgroundEditor, false);
  assert.equal(brokenMissing.canPublish, false);
  assert.match(brokenMissing.detail, /timed out/i);

  const previewFailed = getGalleryDetailImageState({
    id: 2,
    keyword_id: 1,
    idea: "Preview failed design",
    prompt: "",
    image_url: "/generated/example.png",
    status: "approved",
    niche: "n",
    originality_score: 0.5,
    trademark_risk: "Low",
    created_at: "",
    image_quality_state: "ready",
  } as any, true);
  assert.equal(previewFailed.showImage, false);
  assert.equal(previewFailed.canDownload, true);
  assert.equal(previewFailed.canOpenBackgroundEditor, true);
  assert.equal(previewFailed.canPublish, true);
  assert.match(previewFailed.title, /preview unavailable/i);

  const healthy = getGalleryDetailImageState({
    id: 3,
    keyword_id: 1,
    idea: "Healthy design",
    prompt: "",
    image_url: "/generated/healthy.png",
    status: "approved",
    niche: "n",
    originality_score: 0.5,
    trademark_risk: "Low",
    created_at: "",
    image_quality_state: "ready",
  } as any);
  assert.equal(healthy.showImage, true);
  assert.equal(healthy.canDownload, true);
  assert.equal(healthy.canOpenBackgroundEditor, true);
  assert.equal(healthy.canPublish, true);
}

function testNormalizeIdeaCandidatePrefersCleanerCriticSlogan() {
  const normalized = normalizeIdeaCandidate({
    slogan: "Pickleball Mama Wildflower - [Custom Name]",
    critic_improved_slogan: "Pickleball Mama Wildflower Club",
    buyer_hook: "Gift buyers for pickleball moms",
    niche_branch: "pickleball moms",
    commercial_angle: "pride_identity",
    critic_score: 0.71,
    brief_sellability_score: 0.74,
    originality_score: 0.63,
  });

  assert.equal(normalized.slogan, "Pickleball Mama Wildflower Club");
  assert.ok(normalized.instant_clarity_score >= 0.55);
  assert.ok(normalized.wearability_score >= 0.5);
  assert.ok(normalized.buyer_world_anchor_score >= 0.6);
  assert.ok(normalized.best_seller_taste_score >= 0.5);
}

function testAutomationSelectedIdeaUsesSharedSloganChooser() {
  const improvedWins = {
    slogan: "Pickleball Mama Wildflower - [Custom Name]",
    critic_improved_slogan: "Pickleball Mama Wildflower Club",
    buyer_hook: "Gift buyers for pickleball moms",
    niche_branch: "pickleball moms",
    commercial_angle: "pride_identity",
    critic_score: 0.71,
    brief_sellability_score: 0.74,
    originality_score: 0.63,
  };
  const improvedShared = normalizeIdeaCandidate(improvedWins);
  const improvedAutomation = selectAutomationIdea(improvedWins);

  assert.equal(improvedAutomation.slogan, "Pickleball Mama Wildflower Club");
  assert.equal(improvedAutomation.slogan, improvedShared.slogan);

  const originalWins = {
    slogan: "Less Housework, More Pickleball Therapy",
    critic_improved_slogan: "Perfect Gift For Pickleball Mom",
    buyer_hook: "Gift buyers shopping for busy pickleball moms",
    niche_branch: "busy pickleball moms",
    commercial_angle: "humor_sarcasm",
    critic_score: 0.76,
    brief_sellability_score: 0.72,
    originality_score: 0.58,
  };
  const originalShared = normalizeIdeaCandidate(originalWins);
  const originalAutomation = selectAutomationIdea(originalWins);

  assert.equal(originalAutomation.slogan, "Less Housework, More Pickleball Therapy");
  assert.equal(originalAutomation.slogan, originalShared.slogan);
}

function testAutomationSelectedIdeaIsIdempotentForNormalizedPayload() {
  const once = selectAutomationIdea({
    slogan: "Pickleball Mama Wildflower - [Custom Name]",
    critic_improved_slogan: "Pickleball Mama Wildflower Club",
    buyer_hook: "Gift buyers for pickleball moms",
    niche_branch: "pickleball moms",
    commercial_angle: "pride_identity",
    critic_score: 0.71,
    brief_sellability_score: 0.74,
    originality_score: 0.63,
  });
  const twice = selectAutomationIdea(once);

  assert.equal(twice.slogan, once.slogan);
  assert.equal(twice.critic_score, once.critic_score);
}

function testBuyerWorldAnchorRewardsNicheLinkedSlogans() {
  const anchored = normalizeIdeaCandidate({
    slogan: "Pickleball Grandma Social Club",
    niche_branch: "pickleball grandmas",
    buyer_hook: "Gift buyers for pickleball grandmas",
    commercial_angle: "profession_tribe",
  });
  const detached = normalizeIdeaCandidate({
    slogan: "Dink Responsibly, Mimi",
    niche_branch: "pickleball grandmas",
    buyer_hook: "Gift buyers for pickleball grandmas",
    commercial_angle: "humor_sarcasm",
  });

  assert.ok(anchored.buyer_world_anchor_score > detached.buyer_world_anchor_score);
  assert.ok(anchored.instant_clarity_score > detached.instant_clarity_score);
  assert.ok(anchored.relatability_score > detached.relatability_score);
}

function testBestSellerTastePrefersWearableOverLiteralGiftCopy() {
  const wearable = normalizeIdeaCandidate({
    slogan: "Less Housework, More Pickleball Therapy",
    niche_branch: "busy pickleball moms",
    buyer_hook: "Gift buyers shopping for busy pickleball moms",
    commercial_angle: "humor_sarcasm",
  });
  const literal = normalizeIdeaCandidate({
    slogan: "Gift for Pickleball Mom",
    niche_branch: "busy pickleball moms",
    buyer_hook: "Gift buyers shopping for busy pickleball moms",
    commercial_angle: "gifting",
  });

  assert.ok(wearable.best_seller_taste_score > literal.best_seller_taste_score);
  assert.ok(wearable.wearability_score > literal.wearability_score);
}

function testInstantClarityRewardsBuyerReadableIdeas() {
  const clear = computeInstantClarityScore({
    slogan: "Retired Pickleball Mom Club",
    buyer_hook: "Funny gift for retired pickleball moms",
    niche_branch: "retired pickleball moms",
  });
  const vague = computeInstantClarityScore({
    slogan: "Aesthetic Trend Vibes Graphic",
    buyer_hook: "",
    niche_branch: "",
  });

  assert.ok(clear > vague);
  assert.ok(clear >= 0.6);
}

function testInspectPrintifyTokenParsesJwtScopesAndExpiry() {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = [
    encode({ alg: "RS256", typ: "JWT" }),
    encode({
      sub: "21662652",
      exp: Math.floor(Date.now() / 1000) + 3600,
      scopes: ["shops.read", "catalog.read", "products.write", "uploads.write"],
    }),
    "signature",
  ].join(".");

  const inspected = inspectPrintifyToken(token);

  assert.equal(inspected.format, "jwt");
  assert.equal(inspected.expired, false);
  assert.equal(inspected.hasShopsReadScope, true);
  assert.equal(inspected.hasCatalogReadScope, true);
  assert.deepEqual(inspected.missingCoreScopes, []);
  assert.equal(inspected.subjectSuffix, "2652");
}

function testPreviewSmokeScriptDoesNotImportPrintifyService() {
  const filePath = path.join(process.cwd(), "scripts", "printify-preview-smoke.mjs");
  if (!fs.existsSync(filePath)) {
    return;
  }
  const source = fs.readFileSync(filePath, "utf8");

  assert.equal(source.includes("services/printifyService"), false);
  assert.equal(source.includes("inspectPrintifyToken"), false);
}

function testResolvePreviewSmokeOptionsUsesBoundedDefaults() {
  const options = resolvePreviewSmokeOptions({});

  assert.match(options.dbPath.replace(/\\/g, "/"), /data\/pod_system\.db$/);
  assert.deepEqual(options.requestedStoreIds, []);
  assert.deepEqual(options.requestedTemplateIds, []);
  assert.equal(options.maxJobs, 5);
  assert.equal(options.fetchTimeoutMs, 10000);
  assert.equal(options.maxResults, 3);
  assert.equal(options.dbOnly, false);
}

function testResolveIdeaReviewOptionsUsesSafeOverrides() {
  const options = resolveIdeaReviewOptions({
    IDEA_REVIEW_KEYWORD_ID: "42",
    IDEA_REVIEW_NICHE: "night shift nurses",
    IDEA_REVIEW_PRODUCT_TYPE: "t-shirt",
    IDEA_REVIEW_IS_GIFTABLE: "1",
    IDEA_REVIEW_OUT_DIR: "C:\\temp\\idea-review",
    IDEA_REVIEW_BRIEF_TIMEOUT_MS: "30000",
    IDEA_REVIEW_IDEA_TIMEOUT_MS: "55000",
    IDEA_REVIEW_RESEARCH_TIMEOUT_MS: "25000",
    IDEA_REVIEW_SKIP_RESEARCH: "1",
  });

  assert.equal(options.keywordId, 42);
  assert.equal(options.niche, "night shift nurses");
  assert.equal(options.productType, "t-shirt");
  assert.equal(options.isGiftable, true);
  assert.equal(options.outDir, "C:\\temp\\idea-review");
  assert.equal(options.briefTimeoutMs, 30000);
  assert.equal(options.ideaTimeoutMs, 55000);
  assert.equal(options.researchTimeoutMs, 25000);
  assert.equal(options.skipResearch, true);
}

function testIdeaReviewMarkdownIncludesKeySections() {
  const markdown = buildIdeaReviewMarkdown({
    metadata: {
      capturedAt: "2026-04-22T00:00:00.000Z",
      niche: "night shift nurses",
      productType: "t-shirt",
      keywordId: 12,
      trendId: 34,
      recommendedStyleFromBrief: "Clean Typography",
    },
    briefs: [
      { niche_branch: "night shift nurses", commercial_angle: "humor_sarcasm", slogan_direction: "Dry insider contradiction" },
    ],
    parsedRawIdeas: [
      { slogan: "My Patience Is On Backorder" },
    ],
    normalizedIdeas: [
      { slogan: "My Patience Is On Backorder", commercial_angle: "humor_sarcasm", best_style: "Clean Typography", composition_layout: "Bold Typographic Stack" },
    ],
    rawResponseText: "[{\"slogan\":\"My Patience Is On Backorder\"}]",
    summary: {
      angleCounts: { humor_sarcasm: 1 },
      styleCounts: { "Clean Typography": 1 },
      layoutCounts: { "Bold Typographic Stack": 1 },
    },
  });

  assert.match(markdown, /# Idea Review Snapshot/i);
  assert.match(markdown, /## Summary/i);
  assert.match(markdown, /## Briefs/i);
  assert.match(markdown, /## Normalized Ideas/i);
  assert.match(markdown, /My Patience Is On Backorder/i);
}

function testResolveStoreIdForResultFallsBackToTemplateAndSingleStore() {
  const templates = [{ id: 81, store_id: 9 }];
  const selectedStores = [{ id: 9 }];

  assert.equal(resolveStoreIdForResult({ template_id: 81 }, templates, selectedStores), 9);
  assert.equal(resolveStoreIdForResult({ template_id: 999 }, templates, selectedStores), 9);
  assert.equal(resolveStoreIdForResult({ store_id: 14, template_id: 81 }, templates, selectedStores), 14);
}

function testResolveScopedResultsUsesRequestedStoreAndTemplateScope() {
  const job = {
    template_results: JSON.stringify([
      { status: "success", template_id: 10, seo_title: "Etsy Adult", product_id: "prod-1" },
      { status: "success", template_id: 11, seo_title: "Amazon Kid", product_id: "prod-2" },
      { status: "error", template_id: 10, seo_title: "ignored" },
    ]),
  };
  const templates = [
    { id: 10, store_id: 1 },
    { id: 11, store_id: 2 },
  ];
  const selectedStores = [{ id: 1 }, { id: 2 }];

  const scoped = resolveScopedResults(job, templates, selectedStores, [2], [11], 5);

  assert.equal(scoped.length, 1);
  assert.equal(Number(scoped[0]?.template_id || 0), 11);
  assert.equal(String(scoped[0]?.seo_title || ""), "Amazon Kid");
}

function testBuildPreviewSmokeCandidatesPrefersResolvableRecentJobs() {
  const stores = [{ id: 1, name: "Store 1" }];
  const templates = [{ id: 10, store_id: 1 }];
  const recentJobs = [
    {
      id: 20,
      printify_product_id: "",
      template_results: JSON.stringify([
        { status: "success", template_id: 10, seo_title: "Unresolvable job" },
      ]),
    },
    {
      id: 19,
      printify_product_id: "product-19",
      template_results: JSON.stringify([
        { status: "success", template_id: 10, seo_title: "Resolvable older job" },
      ]),
    },
  ];

  const candidates = buildPreviewSmokeCandidates(recentJobs, templates, stores, [], [], 5, 3);

  assert.equal(candidates.length, 2);
  assert.equal(Number(candidates[0]?.job?.id || 0), 19);
  assert.equal(Number(candidates[0]?.resolvableCount || 0), 1);
  assert.equal(Number(candidates[1]?.job?.id || 0), 20);
}

function testResolveFullSmokeModeDefaultsToDeterministicCore() {
  const mode = resolveFullSmokeMode({});

  assert.equal(mode.livePrintify, false);
  assert.equal(mode.liveAi, false);
  assert.equal(mode.fetchTimeoutMs, 30000);
  assert.equal(mode.livePrintifyTimeoutMs, 120000);
  assert.equal(mode.liveAiTimeoutMs, 120000);
}

function testResolveFullSmokeModeEnablesOnlyRequestedLiveFlags() {
  const livePrintify = resolveFullSmokeMode({ SMOKE_ENABLE_LIVE_PRINTIFY: "1" });
  const liveAi = resolveFullSmokeMode({ SMOKE_ENABLE_LIVE_AI: "1" });

  assert.equal(livePrintify.livePrintify, true);
  assert.equal(livePrintify.liveAi, false);
  assert.equal(liveAi.livePrintify, false);
  assert.equal(liveAi.liveAi, true);
}

function testSeoNormalizationRepairsThinAiOutput() {
  const seo = normalizeSeoContentForListing(
    {
      title: "retro gaming shirt retro gaming shirt",
      description: "fun gift for gamers",
      bullet_points: ["great for gamers"],
      tags: ["retro gaming shirt", "retro gaming shirt", "nintendo vibe"],
    },
    {
      niche: "retro gaming",
      nicheBranch: "retro gaming dads",
      productType: "Unisex T-Shirt",
      slogan: "Weekend Gamer Dad Club",
      style: "Clean Typography",
      buyerPersona: "gift buyers for gamer dads",
      emotionalHook: "Nostalgic gamer identity",
      giftingIntent: "strong gifting potential",
      primaryAngle: "gifting",
    }
  );

  assert.match(seo.title.toLowerCase(), /weekend gamer dad club|retro gaming/);
  assert.match(seo.title.toLowerCase(), /\b(?:t-shirt|shirt|tee)\b/);
  assert.equal((seo.title.toLowerCase().match(/\bretro\b/g) || []).length <= 2, true);
  assert.equal(/[!$?_{}^¬¦]/.test(seo.title), false);
  assert.equal(seo.description, "");
  assert.equal(seo.bullet_points.length <= 5, true);
  assert.equal(seo.tags.length <= 10, true);
  assert.equal(new Set(seo.tags).size, seo.tags.length);
  assert.equal(seo.tags.some((tag) => tag.includes("nintendo")), false);
}

function testSeoIntentPackPrefersImageFactsAndCatalogMemory() {
  const intentPack = buildSeoIntentPack({
    designData: {
      id: 91,
      idea: "give me similar type of 20260512rr0807 (1)",
      keyword_phrase: "manual upload test design",
      niche_branch: "manual upload",
      buyer_hook: "general product buyer",
      buyer_persona: "general product buyer",
      style: "Retro Badge",
      creative_direction: "Vintage varsity chest graphic",
      commercial_angle: "gifting",
      commercial_angle_reason: "Giftable mom identity",
    },
    productTypeLabel: "Unisex T-Shirt",
    designFacts: {
      visibleText: "Our Lives Are So Fucking Blessed And Wonderful",
      visionVisibleText: "Our Lives Are So Fucking Blessed And Wonderful",
      visualDescription: "storybook fox and rabbits at a tea table in a floral garden",
      compositionLayout: "large stacked slogan over centered scene illustration",
      style: "dark cottagecore storybook graphic",
      visionStyle: "dark cottagecore storybook graphic",
      visionBuyerSignal: "cottagecore women and woodland animal lovers",
      visionAudience: "cottagecore humor fans",
      visionGiftRecipient: "gift for cottagecore friend",
      visionToneHook: "whimsical dark humor",
      visionSearchPhrases: ["cottagecore humor shirt", "woodland tea party shirt", "whimsical animal graphic"],
      buyerTruth: "buyers want an unhinged but beautiful positive statement piece",
      purchaseReason: "giftable cottagecore statement design for people who like whimsical dark humor",
      niche: "cottagecore women and woodland animal lovers",
      buyerPersona: "cottagecore women and woodland animal lovers",
      buyerHook: "whimsical dark humor statement piece",
    },
    recentMemory: {
      publishedRows: [{
        title: "cottagecore women unisex t-shirt - whimsical statement piece",
        tags: JSON.stringify(["cottagecore women shirt", "woodland animal shirt"]),
        slogan: "Our Lives Are So Fucking Blessed And Wonderful",
      }],
      approvedRows: [{ slogan: "Our Lives Are So Fucking Blessed And Wonderful" }],
    },
  });

  assert.match(intentPack.primaryPhrase.toLowerCase(), /cottagecore|woodland|whimsical/);
  assert.ok(intentPack.secondaryPhrases.length >= 2);
  assert.equal(intentPack.primaryPhrase.toLowerCase().includes("give me similar type"), false);
  assert.equal(intentPack.secondaryPhrases.some((phrase) => /manual upload|similar type/i.test(phrase)), false);
  assert.ok(intentPack.stylePhrases.some((phrase) => /cottagecore|storybook/i.test(phrase)));
  assert.equal(/general product buyer|giftable mom identity/i.test(intentPack.buyerIntentSummary), false);
  assert.ok(intentPack.buyerIntentPhrases.some((phrase) => /cottagecore humor|woodland tea party/i.test(phrase)));
  assert.ok(intentPack.duplicateSignals.titleSignatures.length >= 1);
  assert.ok(intentPack.duplicateSignals.recentSlogans.length >= 1);
}

function testResolveSeoProductContextPrefersTemplateProduct() {
  const mugContext = resolveSeoProductContext(
    { id: 7, name: "Ceramic Mug Template" },
    "t-shirt"
  );
  const fallbackContext = resolveSeoProductContext(null, "phone-case");

  assert.equal(mugContext.productTypeKey, "mug");
  assert.equal(mugContext.productTypeLabel, "Ceramic Mug");
  assert.equal(mugContext.templateId, 7);
  assert.equal(mugContext.templateName, "Ceramic Mug Template");
  assert.equal(fallbackContext.productTypeKey, "phone-case");
  assert.equal(fallbackContext.productTypeLabel, "Phone Case");
}

function testSeoDesignFactsStayImageLedAndKeepTemplateAngle() {
  const facts = buildSeoDesignFacts({
    designData: {
      id: 101,
      idea: "My Knees Retired Before I Did",
      prompt: "VISUAL CONCEPT: retired gardener kneeling by a tiny shovel with bold readable type",
      style: "70s Wavy Retro",
      buyer_truth_used: "retired gardeners still pull weeds even when their knees complain",
      humor_mechanism: "self_own",
      purchase_reason: "retired gardeners recognize this as a wearable insider joke",
      niche_branch: "retired gardener humor",
      buyer_persona: "retired gardeners and family gift buyers",
    },
    template: {
      id: 44,
      name: "Ceramic Mug Template",
    },
    store: {
      name: "Etsy Store",
    },
    marketplace: "etsy",
    productTypeLabel: "Ceramic Mug",
    productTypeKey: "mug",
    productSeoGuidance: "Coffee gift copy should mention desk and mug use.",
    visionFacts: {
      visibleText: "My Knees Retired Before I Did",
      mainMotif: "retired gardener with a tiny shovel",
      style: "retro gardener humor graphic",
      colors: ["olive", "cream", "brown"],
      composition: "centered text with small shovel motif",
      buyerSignal: "retired gardener humor",
      sourceModel: "test-model",
    },
  });

  assert.equal(facts.visibleText, "My Knees Retired Before I Did");
  assert.match(facts.visualDescription.toLowerCase(), /retired gardener/);
  assert.equal(facts.buyerTruth, "");
  assert.equal(facts.purchaseReason, "");
  assert.match(facts.buyerPersona.toLowerCase(), /retired gardener/);
  assert.equal(facts.differentiationRole, "coffee desk gift angle");
  assert.ok(facts.differentiationPhrases.some((phrase) => /coffee|desk/i.test(phrase)));
}

function testSeoDesignFactsPreferVisionFactsWhenAvailable() {
  const facts = buildSeoDesignFacts({
    designData: {
      id: 102,
      idea: "Still Grading",
      visual_description: "generic classroom graphic",
      style: "70s Wavy Retro",
      niche_branch: "retired teacher humor",
      buyer_persona: "retired teachers",
    },
    template: {
      id: 45,
      name: "Teacher Tee",
    },
    store: {
      name: "Amazon Store",
    },
    marketplace: "amazon",
    productTypeLabel: "Unisex T-Shirt",
    productTypeKey: "t-shirt",
    productSeoGuidance: "Use readable shirt copy.",
    visionFacts: {
      visibleText: "Still Grading",
      mainMotif: "red checkmark mascot pointing at bold retired teacher typography",
      style: "playful retro classroom graphic",
      colors: ["red", "chalkboard green", "black"],
      composition: "centered text with small mascot",
      buyerSignal: "retired teacher identity joke",
      audience: "retired teachers",
      giftRecipient: "teacher retirement gift",
      toneHook: "still grading joke",
      searchPhrases: ["retired teacher shirt", "teacher retirement gift", "still grading joke"],
      sourceModel: "test-model",
    },
  });

  assert.match(facts.visualDescription.toLowerCase(), /checkmark mascot/);
  assert.match(facts.compositionLayout.toLowerCase(), /centered text/);
  assert.deepEqual(facts.visionColors, ["red", "chalkboard green", "black"]);
  assert.match(facts.visionBuyerSignal.toLowerCase(), /retired teacher/);
  assert.match(String(facts.visionAudience || "").toLowerCase(), /retired teachers/);
  assert.match(String(facts.visionGiftRecipient || "").toLowerCase(), /teacher retirement gift/);
  assert.equal(/generic classroom graphic|retired teacher humor/i.test(`${facts.visualDescription} ${facts.niche}`), false);
}

function testSeoDesignFactsIgnoreFilenameAndManualUploadNoise() {
  const facts = buildSeoDesignFacts({
    designData: {
      id: 103,
      idea: "give me similar type of 20260512rr0807 (1).jpeg",
      visual_description: "generic uploaded design",
      style: "Manual Upload",
      niche_branch: "manual upload",
      buyer_persona: "general product buyer",
      buyer_hook: "wearable niche identity",
    },
    template: {
      id: 46,
      name: "Unisex T-Shirt Template",
    },
    store: {
      name: "Etsy Store",
    },
    marketplace: "etsy",
    productTypeLabel: "Unisex T-Shirt",
    productTypeKey: "t-shirt",
    productSeoGuidance: "Use readable shirt copy.",
    visionFacts: {
      visibleText: "Our Lives Are So Fucking Blessed And Wonderful",
      mainMotif: "storybook fox rabbits and tea party in a floral garden",
      style: "dark cottagecore storybook graphic",
      colors: ["navy", "cream", "sage green"],
      composition: "large slogan over centered illustrated scene",
      buyerSignal: "cottagecore women and woodland animal lovers",
      sourceModel: "test-model",
    },
  });

  assert.equal(facts.visibleText, "Our Lives Are So Fucking Blessed And Wonderful");
  assert.equal(/give me similar type|manual upload|general product buyer/i.test(`${facts.visibleText} ${facts.niche} ${facts.buyerPersona} ${facts.buyerHook}`), false);
  assert.match(facts.visualDescription.toLowerCase(), /storybook fox|tea party/);
  assert.match(facts.buyerPersona.toLowerCase(), /cottagecore|woodland/);
}

function testCollectTemplateScopedPublishedSeoRowsUsesTemplateResults() {
  const mugRows = collectTemplateScopedPublishedSeoRows([
    {
      template_results: JSON.stringify([
        {
          template_id: 1,
          template_name: "Mug Template",
          product_type: "Ceramic Mug",
          seo_title: "pickleball mom ceramic mug",
          seo_tags: ["pickleball mom mug", "gift for pickleball mom"],
        },
        {
          template_id: 2,
          template_name: "Shirt Template",
          product_type: "Unisex T-Shirt",
          seo_title: "pickleball mom unisex t-shirt",
          seo_tags: ["pickleball mom shirt"],
        },
      ]),
      slogan: "Weekend Pickleball Mom Era",
      design_product_type: "t-shirt",
      seo_title: "legacy shirt title",
      seo_tags: JSON.stringify(["legacy shirt tag"]),
    },
  ], "mug");

  const shirtRows = collectTemplateScopedPublishedSeoRows([
    {
      template_results: "[]",
      slogan: "Weekend Pickleball Mom Era",
      design_product_type: "t-shirt",
      seo_title: "legacy shirt title",
      seo_tags: JSON.stringify(["legacy shirt tag"]),
    },
  ], "t-shirt");

  const aliasedFallbackRows = collectTemplateScopedPublishedSeoRows([
    {
      template_results: "[]",
      slogan: "Weekend Pickleball Mom Era",
      design_product_type: "Unisex T-Shirt",
      title: "aliased legacy shirt title",
      tags: JSON.stringify(["aliased legacy shirt tag"]),
    },
  ], "t-shirt");

  assert.equal(mugRows.length, 1);
  assert.equal(mugRows[0]?.title, "pickleball mom ceramic mug");
  assert.deepEqual(mugRows[0]?.tags, ["pickleball mom mug", "gift for pickleball mom"]);
  assert.equal(shirtRows.length, 1);
  assert.equal(shirtRows[0]?.title, "legacy shirt title");
  assert.equal(aliasedFallbackRows.length, 1);
  assert.equal(aliasedFallbackRows[0]?.title, "aliased legacy shirt title");
}

function testSeoNormalizationRewritesCatalogDuplicateTitle() {
  const seo = normalizeSeoContentForListing(
    {
      title: "pickleball mom shirt unisex t-shirt - retro club",
      description: "",
      bullet_points: [],
      tags: ["pickleball mom shirt", "retro mom shirt"],
    },
    {
      niche: "pickleball mom",
      nicheBranch: "funny pickleball mom",
      productType: "Unisex T-Shirt",
      slogan: "Weekend Pickleball Mom Era",
      style: "Retro Badge",
      buyerPersona: "gift buyers for pickleball moms",
      emotionalHook: "Weekend pickleball identity with giftable humor",
      giftingIntent: "strong gifting potential",
      primaryAngle: "gifting",
      secondaryPhrases: ["funny pickleball mom gift", "pickleball mom club shirt"],
      recipientPhrases: ["gift for pickleball mom"],
      stylePhrases: ["retro badge"],
      buyerIntentSummary: "Gift buyers want a readable funny pickleball mom shirt with mom identity appeal",
      duplicateSignals: {
        titleSignatures: ["pickleball mom shirt unisex t-shirt retro club"],
        tagSignatures: ["pickleball mom shirt"],
      },
    }
  );

  assert.equal(seo.title, "");
  assert.equal(seo.tags.includes("pickleball mom shirt"), false);
  assert.equal(seo.tags.length >= 1, true);
  assert.equal(seo.tags.length <= 10, true);
}

function testSeoNormalizationKeepsTemplateSpecificProductLanguage() {
  const seo = normalizeSeoContentForListing(
    {
      title: "pickleball mom shirt funny gift",
      description: "",
      bullet_points: [],
      tags: ["pickleball mom shirt", "funny pickleball mom tee", "gift for pickleball mom"],
    },
    {
      niche: "pickleball mom",
      nicheBranch: "funny pickleball mom",
      productType: "Ceramic Mug",
      slogan: "Weekend Pickleball Mom Era",
      style: "Retro Badge",
      buyerPersona: "gift buyers for pickleball moms",
      emotionalHook: "Giftable pickleball mom identity",
      giftingIntent: "strong gifting potential",
      primaryAngle: "gifting",
      buyerIntentPhrases: ["gift for pickleball mom", "funny pickleball mom"],
      secondaryPhrases: ["pickleball mom coffee gift", "retro pickleball mom mug"],
      recipientPhrases: ["gift for pickleball mom"],
      stylePhrases: ["retro badge"],
    }
  );

  assert.equal(seo.title, "");
  assert.equal(seo.tags.some((tag) => /\b(?:shirt|tee|hoodie)\b/i.test(tag)), false);
  assert.equal(seo.tags.every((tag) => !/\b(?:shirt|tee|hoodie)\b/i.test(tag)), true);
  assert.equal(seo.bullet_points.length <= 5, true);
  assert.equal(seo.tags.length >= 1, true);
  assert.equal(seo.tags.length <= 10, true);
}

function testSeoNormalizationRejectsShirtTermsForHoodies() {
  const seo = normalizeSeoContentForListing(
    {
      title: "Retired Teacher Still Grading T-Shirt, Funny Retirement Gift",
      description: "A funny retired teacher shirt for anyone who still grades everything.",
      bullet_points: ["Retired teacher shirt design"],
      tags: ["retired teacher shirt", "teacher tee", "still grading"],
    },
    {
      niche: "retired teacher",
      nicheBranch: "retired teacher humor",
      productType: "Hoodie",
      marketplace: "amazon",
      tagCap: 10,
      slogan: "Still Grading. My Retirement Rules.",
      style: "70s Wavy Retro",
      buyerPersona: "retired teachers and retirement gift buyers",
      emotionalHook: "funny retired teacher identity",
      giftingIntent: "strong gifting potential",
      primaryAngle: "humor",
      buyerIntentPhrases: ["teacher retirement hoodie"],
      recipientPhrases: ["retired teacher gift"],
      differentiationRole: "cozy gift and everyday layer angle",
      differentiationTitleAngle: "cozy hoodie gift",
      differentiationPhrases: ["cozy gift", "hoodie gift"],
    }
  );

  assert.equal(seo.title, "");
  assert.equal(seo.tags.some((tag) => /\b(?:t-shirt|shirt|tee)\b/i.test(tag)), false);
  assert.equal(seo.tags.length <= 10, true);
}

function testSeoNormalizationSupportsMarketplacePolicies() {
  const etsySeo = normalizeSeoContentForListing(
    {
      title: 'Currently Out of Office "Leafing Through Life" T-Shirt',
      description: "A lightweight literary shirt for plant-loving retired librarians who enjoy quiet humor and soft weekend outfits.",
      bullet_points: [
        "Soft ring-spun cotton feel",
        "Literary plant-club graphic",
        "Giftable for retired librarians",
        "Easy weekend styling",
        "Print-on-demand ready",
      ],
      tags: [
        "retired librarian gift",
        "librarian plant shirt",
        "book lover tee",
        "plant mom shirt",
        "reading life shirt",
        "leafing through life",
        "retirement gift women",
        "cozy bookstore outfit",
        "garden club tee",
        "literary humor shirt",
        "soft casual tee",
        "gift for librarian",
        "plant club member",
        "extra tag should trim",
      ],
    },
    {
      niche: "retired librarian",
      nicheBranch: "retired librarian plant club",
      productType: "Unisex T-Shirt",
      slogan: "Currently Out of Office",
      style: "Vintage Badge",
      buyerPersona: "retired librarians and gift buyers",
      emotionalHook: "quiet pride and gentle humor",
      giftingIntent: "strong retirement gifting potential",
      primaryAngle: "gifting",
      marketplace: "etsy",
      tagCap: 13,
    }
  );

  const amazonSeo = normalizeSeoContentForListing(
    {
      title: "Weekend Pickleball Mom Era Mug",
      description: "Coffee mug for pickleball moms.",
      bullet_points: ["ceramic mug", "dishwasher safe", "gift ready"],
      tags: [
        "pickleball mom mug",
        "gift for pickleball mom",
        "pickleball coffee mug",
        "pickleball mom cup",
        "funny pickleball mug",
        "weekend pickleball mom",
        "pickleball gift",
        "mom sports mug",
        "retro pickleball mug",
        "mug for mom",
        "should trim",
      ],
    },
    {
      niche: "pickleball mom",
      nicheBranch: "funny pickleball mom",
      productType: "Ceramic Mug",
      slogan: "Weekend Pickleball Mom Era",
      style: "Retro Badge",
      buyerPersona: "gift buyers for pickleball moms",
      emotionalHook: "giftable sports-mom identity",
      giftingIntent: "strong gifting potential",
      primaryAngle: "gifting",
      marketplace: "amazon",
      tagCap: 10,
    }
  );

  assert.match(etsySeo.title.toLowerCase(), /currently out of office|leafing through life/);
  assert.equal(etsySeo.title.toLowerCase().startsWith("retired librarian unisex t-shirt"), false);
  assert.equal(etsySeo.tags.length, 13);
  assert.equal(etsySeo.tags.every((tag) => tag.length <= 20), true);

  assert.match(amazonSeo.title.toLowerCase(), /pickleball mom/);
  assert.match(amazonSeo.title.toLowerCase(), /\bmug\b/);
  assert.equal(amazonSeo.tags.length <= 10, true);
}

function testSeoNormalizationCompactsRepetitiveAmazonTitle() {
  const seo = normalizeSeoContentForListing(
    {
      title: "Retired Teacher Still Grading Unisex T-Shirt - Retired Teacher Still Grading T-Shirt Funny Retirement Gift 70s Wavy Retro Typography",
      description: "Retired teacher gift shirt.",
      bullet_points: [],
      tags: [
        "retired teacher gift",
        "funny teacher retirement",
        "still grading",
        "70s retro t-shirt",
        "teacher humor",
        "retirement present",
        "wavy typography",
        "educator gift",
        "vintage teacher style",
        "sarcastic retirement",
      ],
    },
    {
      niche: "Retired Teacher Still Grading",
      nicheBranch: "Retired Teacher Humor",
      productType: "Unisex T-Shirt",
      marketplace: "amazon",
      tagCap: 10,
      slogan: "Still Grading. My Retirement Rules.",
      style: "70s Wavy Retro",
      buyerPersona: "retired teachers and retirement gift buyers",
      emotionalHook: "funny retired teacher identity",
      giftingIntent: "strong gifting potential",
      primaryAngle: "humor",
      buyerTruth: "retired teachers still notice mistakes and grade everything",
      purchaseReason: "retired teachers recognize the joke as wearable insider humor",
      recipientPhrases: ["retired teacher gift", "teacher retirement gift"],
      buyerIntentPhrases: ["funny teacher retirement", "teacher humor"],
      stylePhrases: ["70s retro typography"],
    }
  );

  assert.equal(seo.title.length <= 110, true);
  assert.match(seo.title.toLowerCase(), /retired teacher/);
  assert.match(seo.title.toLowerCase(), /\bt-shirt\b/);
  assert.equal((seo.title.toLowerCase().match(/retired teacher still grading/g) || []).length <= 1, true);
  assert.equal(seo.tags.length <= 10, true);
}

function testSeoNormalizationRejectsRoboticAmazonSeoFallbacks() {
  const seo = normalizeSeoContentForListing(
    {
      title: "Unisex T-Shirt for Retired Teacher Still Grading - gift shirt",
      description: "This hilarious shirt is the perfect gift with comfortable high-quality fabric for anyone.",
      bullet_points: [
        "Crafted from comfortable high-quality fabric",
        "Search-ready listing for merch buyers",
      ],
      tags: ["gift shirt unisex t-shirt", "trendy design", "retired teacher gift"],
    },
    {
      niche: "Retired Teacher Still Grading",
      nicheBranch: "Retired Teacher Humor Grading",
      productType: "Unisex T-Shirt",
      marketplace: "amazon",
      tagCap: 10,
      slogan: "Still Grading. My Retirement Rules.",
      style: "70s Wavy Retro",
      buyerPersona: "retired teachers and teacher retirement gift buyers",
      emotionalHook: "funny retired teacher identity",
      giftingIntent: "strong gifting potential",
      primaryAngle: "humor",
      visualDescription: "bold wavy teacher typography with a small red checkmark mascot",
      buyerTruth: "retired teachers still notice mistakes and grade everything",
      purchaseReason: "teacher retirement buyers recognize the insider joke",
      recipientPhrases: ["teacher retirement gift"],
      buyerIntentPhrases: ["funny retired teacher"],
      stylePhrases: ["70s retro typography"],
    }
  );

  assert.equal(seo.title, "");
  assert.equal(seo.description, "");
  assert.equal(seo.tags.some((tag) => /gift shirt|trendy design/i.test(tag)), false);
  assert.equal(seo.tags.length <= 10, true);
}

function testSeoNormalizationKeepsEtsyPhraseLedAndNonRepetitive() {
  const seo = normalizeSeoContentForListing(
    {
      title: "Still Grading Retired Teacher Gift - Still Grading Retired Teacher Gift Funny Shirt",
      description: "",
      bullet_points: [],
      tags: [
        "retired teacher gift",
        "teacher retirement",
        "still grading",
        "funny educator",
        "retired teacher",
        "grading papers",
        "teacher humor",
        "retirement party",
        "educator gift",
        "school nostalgia",
        "teacher life",
        "retired educator",
        "gift for teacher",
      ],
    },
    {
      niche: "retired teacher",
      nicheBranch: "retired teacher humor",
      productType: "Unisex T-Shirt",
      marketplace: "etsy",
      tagCap: 13,
      slogan: "Still Grading. My Retirement Rules.",
      style: "70s Wavy Retro",
      buyerPersona: "retired teachers and retirement gift buyers",
      emotionalHook: "funny retired teacher identity",
      giftingIntent: "strong gifting potential",
      primaryAngle: "humor",
      buyerIntentPhrases: ["still grading teacher gift"],
      recipientPhrases: ["gift for retired teacher"],
      stylePhrases: ["retro teacher shirt"],
    }
  );

  assert.equal(seo.title.toLowerCase().startsWith("retired teacher unisex t-shirt"), false);
  assert.equal((seo.title.toLowerCase().match(/still grading retired teacher gift/g) || []).length <= 1, true);
  assert.equal(seo.tags.length <= 13, true);
  assert.equal(seo.tags.every((tag) => tag.length <= 20), true);
}

function testEditableSeoOverridesValidateMarketplaceAndProductRules() {
  const templates = [{
    id: 44,
    store_id: 7,
    name: "Retired Teacher Etsy Tee",
    marketplace: "etsy",
    blueprint_id: 12,
    print_provider_id: 39,
  }];

  const valid = normalizeSeoOverridesForTemplates({
    "7:44": {
      title: "Still Grading Retired Teacher Gift",
      description: "A funny retired teacher gift with readable classroom humor.",
      bullet_points: ["Made for retired teachers", "Readable classroom joke"],
      tags: ["teacher gift", "still grading", "retired teacher"],
    },
  }, templates);

  assert.equal(valid.errors.length, 0);
  assert.equal(valid.overrides["7:44"]?.title, "Still Grading Retired Teacher Gift");
  assert.deepEqual(valid.overrides["7:44"]?.tags, ["teacher gift", "still grading", "retired teacher"]);

  const invalid = normalizeSeoOverridesForTemplates({
    "7:44": {
      title: "Still Grading Retired Teacher Mug",
      description: "A funny retired teacher mug with Disney classroom humor.",
      tags: ["this etsy tag is way too long", "bad/tag"],
    },
  }, templates);

  assert.ok(invalid.errors.some((error) => /different product type/i.test(error)));
  assert.ok(invalid.errors.some((error) => /protected brand/i.test(error)));
  assert.ok(invalid.errors.some((error) => /20 characters/i.test(error)));
  assert.ok(invalid.errors.some((error) => /unsupported characters/i.test(error)));
}

function testSeoNormalizationDifferentiatesSiblingProducts() {
  const seo = normalizeSeoContentForListing(
    {
      title: "retired gardener unisex t-shirt - my knees retired before i did",
      description: "",
      bullet_points: [],
      tags: ["retired gardener shirt", "gardener gift shirt"],
    },
    {
      niche: "retired gardener",
      nicheBranch: "retired gardener humor",
      productType: "Ceramic Mug",
      marketplace: "amazon",
      tagCap: 10,
      slogan: "My Knees Retired Before I Did",
      style: "70s Wavy Retro",
      buyerPersona: "retired gardeners and family gift buyers",
      emotionalHook: "self-aware gardening retirement humor",
      giftingIntent: "strong gifting potential",
      primaryAngle: "humor",
      visualDescription: "retro shovel and garden gloves around bold readable text",
      buyerTruth: "retired gardeners still pull weeds even when their knees complain",
      purchaseReason: "gift buyers recognize this as an insider retired gardener joke",
      differentiationRole: "coffee desk gift angle",
      differentiationTitleAngle: "coffee mug gift",
      differentiationPhrases: ["coffee mug", "desk gift", "morning coffee"],
      siblingTitleSignatures: ["retired gardener unisex t shirt my knees retired before i did"],
      siblingTagSignatures: ["retired gardener shirt"],
    }
  );

  assert.equal(seo.title, "");
  assert.equal(seo.tags.includes("retired gardener shirt"), false);
  assert.equal(seo.tags.length <= 10, true);
}

function testSeoNormalizationKeepsPhraseLedFallbackOffAmazon() {
  const etsySeo = normalizeSeoContentForListing(
    {
      title: "retired librarian plant club member unisex t-shirt retired librarian plant club member unisex t-shirt",
      description: "",
      bullet_points: [],
      tags: [],
    },
    {
      niche: "retired librarian",
      nicheBranch: "retired librarian plant club",
      productType: "Unisex T-Shirt",
      marketplace: "etsy",
      tagCap: 13,
      slogan: 'Currently Out of Office "Leafing Through Life"',
      style: "Vintage Distressed",
      buyerPersona: "retired librarian plant lover",
      emotionalHook: "quiet literary humor for slow days",
      giftingIntent: "strong retirement gifting potential",
      primaryAngle: "identity",
      buyerIntentPhrases: ["leafing through life gift"],
      secondaryPhrases: ["currently out of office"],
      recipientPhrases: ["gift for retired librarian"],
      stylePhrases: ["vintage distressed"],
    }
  );

  const genericSeo = normalizeSeoContentForListing(
    {
      title: "",
      description: "",
      bullet_points: [],
      tags: [],
    },
    {
      niche: "retired librarian",
      nicheBranch: "retired librarian plant club",
      productType: "Unisex T-Shirt",
      marketplace: "generic",
      tagCap: 10,
      slogan: 'Currently Out of Office "Leafing Through Life"',
      style: "Vintage Distressed",
      buyerPersona: "retired librarian plant lover",
      emotionalHook: "quiet literary humor for slow days",
      giftingIntent: "strong retirement gifting potential",
      primaryAngle: "identity",
      buyerIntentPhrases: ["leafing through life gift"],
      secondaryPhrases: ["currently out of office"],
      recipientPhrases: ["gift for retired librarian"],
      stylePhrases: ["vintage distressed"],
    }
  );

  assert.equal(etsySeo.title, "");
  assert.equal(genericSeo.title, "");
}

function testBuildProductDescriptionEscapesHtmlAndUsesLists() {
  const description = buildProductDescription({
    description: `Calm <script>alert("x")</script> copy for readers.`,
    bullet_points: [
      "Soft cotton <b>feel</b>",
      "Gift-ready for book lovers",
      "",
    ],
  });

  assert.match(description, /<p>/);
  assert.match(description, /<ul>/);
  assert.match(description, /&lt;script&gt;/);
  assert.equal(description.includes("<script>"), false);
  assert.equal(description.includes("<b>feel</b>"), false);
  assert.match(description, /Soft cotton &lt;b&gt;feel&lt;\/b&gt;/);
}

async function testApiPrintifyConfigAndTestExposeAuthDiagnostics() {
  const storeId = createPrintifyTestStore({
    name: `Auth Diagnostic Store ${Date.now()}`,
    marketplace: "etsy",
    apiKey: "diagnostic-token",
    shopId: "26562759",
    shopName: "Diagnostic Shop",
  });
  const originalValidateConnection = PrintifyService.validateConnection;

  try {
    (PrintifyService.validateConnection as any) = async () => ({
      keyValid: false,
      connected: false,
      shopName: "",
      shops: [],
      shopFound: false,
      accessibleShops: [{ id: "111", title: "Wrong Shop" }],
      connectionError: "Printify returned 401 Unauthorized while validating this token.",
      authFailureCode: "unauthorized_token",
      authFailureHint: "Printify rejected the Bearer token during shop lookup.",
      failureStage: "shops_lookup",
      baseUrl: "https://api.printify.com/v1",
      authHeaderFormat: "Bearer",
      requestTimeoutMs: 30000,
      tokenInfo: {
        format: "jwt",
        expired: false,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        scopeCount: 4,
        hasShopsReadScope: true,
        hasCatalogReadScope: true,
        missingCoreScopes: [],
        subjectSuffix: "2652",
      },
    });

    await withTestServer(async (baseUrl) => {
      const config = await fetchJson(baseUrl, "/api/printify/config");
      const tested = await fetchJson(baseUrl, `/api/printify/test?storeId=${storeId}`);

      const configStore = Array.isArray(config.json?.stores)
        ? config.json.stores.find((store: any) => Number(store.id) === storeId)
        : null;

      assert.equal(config.response.status, 200);
      assert.equal(configStore?.authFailureCode, "unauthorized_token");
      assert.match(String(configStore?.authFailureHint || ""), /bearer token/i);
      assert.equal(Array.isArray(configStore?.accessibleShops), true);
      assert.equal(configStore?.tokenInfo?.format, "jwt");

      assert.equal(tested.response.status, 400);
      assert.equal(tested.json?.authFailureCode, "unauthorized_token");
      assert.equal(tested.json?.failureStage, "shops_lookup");
      assert.equal(Array.isArray(tested.json?.accessibleShops), true);
      assert.equal(tested.json?.tokenInfo?.subjectSuffix, "2652");
    });
  } finally {
    (PrintifyService.validateConnection as any) = originalValidateConnection;
    db.prepare("DELETE FROM printify_stores WHERE id = ?").run(storeId);
  }
}

async function testApiPrintifyDiagnosticsExposeAuthDiagnostics() {
  const storeId = createPrintifyTestStore({
    name: `Diagnostics Route Store ${Date.now()}`,
    marketplace: "amazon",
    apiKey: "diagnostic-token",
    shopId: "26562759",
    shopName: "Diagnostic Shop",
  });
  const originalValidateConnection = PrintifyService.validateConnection;

  try {
    (PrintifyService.validateConnection as any) = async () => ({
      keyValid: false,
      connected: false,
      shopName: "",
      shops: [],
      shopFound: false,
      accessibleShops: [],
      connectionError: "Printify shop lookup timed out after 30 seconds.",
      authFailureCode: "request_timeout",
      authFailureHint: "The request timed out before Printify responded.",
      failureStage: "shops_lookup",
      baseUrl: "https://api.printify.com/v1",
      authHeaderFormat: "Bearer",
      requestTimeoutMs: 30000,
      tokenInfo: {
        format: "jwt",
        expired: false,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        scopeCount: 4,
        hasShopsReadScope: true,
        hasCatalogReadScope: true,
        missingCoreScopes: [],
        subjectSuffix: "2652",
      },
    });

    await withTestServer(async (baseUrl) => {
      const diagnostics = await fetchJson(baseUrl, `/api/printify/diagnostics?storeId=${storeId}`);

      assert.equal(diagnostics.response.status, 200);
      assert.equal(diagnostics.json?.printify?.connected, false);
      assert.equal(diagnostics.json?.printify?.storeId, storeId);
      assert.equal(diagnostics.json?.printify?.marketplace, "amazon");
      assert.equal(diagnostics.json?.printify?.authFailureCode, "request_timeout");
      assert.equal(diagnostics.json?.printify?.failureStage, "shops_lookup");
      assert.equal(diagnostics.json?.printify?.requestTimeoutMs, 30000);
      assert.equal(diagnostics.json?.printify?.tokenInfo?.format, "jwt");
    });
  } finally {
    (PrintifyService.validateConnection as any) = originalValidateConnection;
    db.prepare("DELETE FROM printify_stores WHERE id = ?").run(storeId);
  }
}

async function testApiPrintifyVariantsRouteUsesRequestedStoreAuthForEnrichment() {
  const defaultStoreId = createPrintifyTestStore({
    name: `Default Variant Store ${Date.now()}`,
    marketplace: "generic",
    apiKey: "default-variant-token",
    shopId: "default-variant-shop",
    isDefault: true,
  });
  const requestedStoreId = createPrintifyTestStore({
    name: `Requested Variant Store ${Date.now()}`,
    marketplace: "etsy",
    apiKey: "requested-variant-token",
    shopId: "requested-variant-shop",
  });
  const originalAxiosGet = axios.get;
  const seenAuthHeaders: string[] = [];

  try {
    (axios.get as any) = async (url: string, options: any) => {
      seenAuthHeaders.push(String(options?.headers?.Authorization || ""));
      if (url.includes("/catalog/blueprints/12/print_providers/39/variants")) {
        return {
          data: {
            variants: [{ id: 101, title: "White / S", cost: 1200 }],
            print_areas: [{ title: "front" }],
          },
        };
      }
      if (url.includes("/catalog/blueprints/12.json")) {
        return {
          data: {
            blueprint: {
              options: [],
            },
          },
        };
      }
      throw new Error(`Unexpected axios.get call: ${url}`);
    };

    await withTestServer(async (baseUrl) => {
      const response = await fetchJson(baseUrl, `/api/printify/blueprints/12/providers/39/variants?storeId=${requestedStoreId}`);
      assert.equal(response.response.status, 200);
      assert.equal(Array.isArray(response.json?.variants), true);
      assert.equal(Array.isArray(response.json?.printAreas), true);
    });

    assert.ok(seenAuthHeaders.length >= 3);
    assert.equal(seenAuthHeaders.every((header) => header === "Bearer requested-variant-token"), true);
    assert.equal(seenAuthHeaders.some((header) => header === "Bearer default-variant-token"), false);
  } finally {
    (axios.get as any) = originalAxiosGet;
    db.prepare("DELETE FROM printify_stores WHERE id IN (?, ?)").run(defaultStoreId, requestedStoreId);
  }
}

async function testApiPrintifyMockupsRouteUsesRequestedStoreAuthForEnrichment() {
  const defaultStoreId = createPrintifyTestStore({
    name: `Default Mockup Store ${Date.now()}`,
    marketplace: "generic",
    apiKey: "default-mockup-token",
    shopId: "default-mockup-shop",
    isDefault: true,
  });
  const requestedStoreId = createPrintifyTestStore({
    name: `Requested Mockup Store ${Date.now()}`,
    marketplace: "amazon",
    apiKey: "requested-mockup-token",
    shopId: "requested-mockup-shop",
  });
  const originalAxiosGet = axios.get;
  const seenAuthHeaders: string[] = [];

  try {
    (axios.get as any) = async (url: string, options: any) => {
      seenAuthHeaders.push(String(options?.headers?.Authorization || ""));
      if (url.includes("/catalog/blueprints/12/print_providers/39/variants")) {
        return {
          data: {
            variants: [{ id: 101, title: "White / S", cost: 1200 }],
          },
        };
      }
      if (url.includes("/catalog/blueprints/12/print_providers/39/mockups")) {
        return {
          data: {
            images: [
              {
                id: "front-default",
                label: "Front",
                position: "front",
                files: [{ src: "https://example.test/front.png", variant_ids: [101] }],
              },
            ],
          },
        };
      }
      if (url.includes("/catalog/blueprints/12.json")) {
        return {
          data: {
            blueprint: {
              options: [],
            },
          },
        };
      }
      throw new Error(`Unexpected axios.get call: ${url}`);
    };

    await withTestServer(async (baseUrl) => {
      const response = await fetchJson(baseUrl, `/api/printify/blueprints/12/providers/39/mockups?storeId=${requestedStoreId}`);
      assert.equal(response.response.status, 200);
      assert.equal(Array.isArray(response.json?.images), true);
      assert.equal(response.json?.images?.[0]?.id, "front-default");
    });

    assert.ok(seenAuthHeaders.length >= 3);
    assert.equal(seenAuthHeaders.every((header) => header === "Bearer requested-mockup-token"), true);
    assert.equal(seenAuthHeaders.some((header) => header === "Bearer default-mockup-token"), false);
  } finally {
    (axios.get as any) = originalAxiosGet;
    db.prepare("DELETE FROM printify_stores WHERE id IN (?, ?)").run(defaultStoreId, requestedStoreId);
  }
}

async function testBuildConfigResponseValidatesStoresInParallel() {
  const storeIds = [
    createPrintifyTestStore({ name: `Parallel Config Store A ${Date.now()}`, apiKey: "parallel-a", shopId: "parallel-a" }),
    createPrintifyTestStore({ name: `Parallel Config Store B ${Date.now()}`, apiKey: "parallel-b", shopId: "parallel-b" }),
    createPrintifyTestStore({ name: `Parallel Config Store C ${Date.now()}`, apiKey: "parallel-c", shopId: "parallel-c" }),
  ];
  const originalValidateConnection = PrintifyService.validateConnection;
  let activeCalls = 0;
  let maxConcurrentCalls = 0;

  try {
    (PrintifyService.validateConnection as any) = async (_apiKey: string, shopId: string, timeoutMs?: number) => {
      activeCalls += 1;
      maxConcurrentCalls = Math.max(maxConcurrentCalls, activeCalls);
      await new Promise((resolve) => setTimeout(resolve, 40));
      activeCalls -= 1;
      return {
        keyValid: true,
        connected: true,
        shopName: `${shopId} title`,
        shops: [{ id: shopId, title: `${shopId} title` }],
        shopFound: true,
        accessibleShops: [{ id: shopId, title: `${shopId} title` }],
        authFailureCode: "",
        authFailureHint: "",
        failureStage: "shop_match",
        baseUrl: "https://api.printify.com/v1",
        authHeaderFormat: "Bearer",
        requestTimeoutMs: timeoutMs || 0,
        tokenInfo: null,
      };
    };

    const config = await buildConfigResponse();
    assert.equal(Array.isArray(config.stores), true);
    assert.ok(maxConcurrentCalls > 1, `Expected config validation to run in parallel, saw max concurrency ${maxConcurrentCalls}`);
  } finally {
    (PrintifyService.validateConnection as any) = originalValidateConnection;
    db.prepare(`DELETE FROM printify_stores WHERE id IN (${storeIds.map(() => "?").join(",")})`).run(...storeIds);
  }
}

async function testApiPrintifyPreflightHonorsScopedStoreAndTemplateSelection() {
  const image = writePrintifyTestImage(`printify-preflight-${Date.now()}.png`);
  const designId = createPrintifyTestDesign({
    idea: "Grandpa Bod Disc Golf Dreamin'",
    imageUrl: image.imageUrl,
  });
  const storeA = createPrintifyTestStore({
    name: `Scoped Etsy Store ${Date.now()}`,
    marketplace: "etsy",
    apiKey: "store-a-token",
    shopId: "store-a-shop",
  });
  const storeB = createPrintifyTestStore({
    name: `Scoped Amazon Store ${Date.now()}`,
    marketplace: "amazon",
    apiKey: "store-b-token",
    shopId: "store-b-shop",
  });
  const templateA1 = createPrintifyTestTemplate({
    storeId: storeA,
    name: "Adult Tee Template",
    blueprintId: 12,
    providerId: 39,
  });
  const templateA2 = createPrintifyTestTemplate({
    storeId: storeA,
    name: "Kids Tee Template",
    blueprintId: 6,
    providerId: 39,
  });
  const templateB1 = createPrintifyTestTemplate({
    storeId: storeB,
    name: "Amazon Tee Template",
    blueprintId: 12,
    providerId: 39,
  });
  const priorJobId = Number(db.prepare(`
    INSERT INTO printify_jobs (design_id, status, template_results, printify_product_id, updated_at, completed_at)
    VALUES (?, 'complete', ?, 'product-preflight-old', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  `).run(
    designId,
    JSON.stringify([{
      store_id: storeA,
      store_name: "Scoped Etsy Store",
      template_id: templateA1,
      template_name: "Adult Tee Template",
      status: "success",
      product_id: "product-preflight-old",
    }]),
  ).lastInsertRowid);
  const originalValidateConnection = PrintifyService.validateConnection;
  const originalFetchVariants = PrintifyService.fetchVariants;
  const originalFetchMockups = PrintifyService.fetchMockups;

  try {
    (PrintifyService.validateConnection as any) = async (apiKey: string, shopId: string) => ({
      keyValid: true,
      connected: true,
      shopName: `${shopId} title`,
      shops: [{ id: shopId, title: `${shopId} title` }],
      shopFound: true,
      accessibleShops: [{ id: shopId, title: `${shopId} title` }],
      authFailureCode: "",
      authFailureHint: "",
      failureStage: "shop_match",
      baseUrl: "https://api.printify.com/v1",
      authHeaderFormat: "Bearer",
      requestTimeoutMs: 30000,
      tokenInfo: inspectPrintifyToken(apiKey),
    });
    (PrintifyService.fetchVariants as any) = async () => ({
      variants: [
        { id: 101, options: { size: "S", color: "White" }, cost: 1200 },
        { id: 102, options: { size: "M", color: "White" }, cost: 1300 },
      ],
      printAreas: [{ title: "front" }],
    });
    (PrintifyService.fetchMockups as any) = async () => ([
      { id: "mock-front", source: "catalog_view", files: [{ variant_ids: [101, 102] }] },
      { id: "mock-flat", source: "catalog_view", files: [{ variant_ids: [101] }] },
    ]);

    await withTestServer(async (baseUrl) => {
      const preflight = await fetchJson(
        baseUrl,
        `/api/printify/preflight/${designId}?storeIds=${storeA}&templateIds=${templateA1},${templateA2}`,
      );
      const templates = Array.isArray(preflight.json?.templates) ? preflight.json.templates : [];
      const templateIds = templates.map((template: any) => Number(template.id));

      assert.equal(preflight.response.status, 200);
      assert.equal(preflight.json?.summary?.activeTemplates, 2);
      assert.deepEqual(templateIds.sort((a: number, b: number) => a - b), [templateA1, templateA2]);
      assert.equal(templates.every((template: any) => Number(template.storeId) === storeA), true);
      assert.equal(templates.every((template: any) => template.marketplace === "etsy"), true);
      assert.equal(templates.some((template: any) => Number(template.id) === templateB1), false);
      const publishedTemplate = templates.find((template: any) => Number(template.id) === templateA1);
      const publishableTemplate = templates.find((template: any) => Number(template.id) === templateA2);
      assert.equal(publishedTemplate?.alreadyPublished, true);
      assert.equal(publishedTemplate?.publishable, false);
      assert.equal(publishedTemplate?.publishedProductId, "product-preflight-old");
      assert.equal(publishableTemplate?.publishable, true);
    });
  } finally {
    (PrintifyService.validateConnection as any) = originalValidateConnection;
    (PrintifyService.fetchVariants as any) = originalFetchVariants;
    (PrintifyService.fetchMockups as any) = originalFetchMockups;
    db.prepare("DELETE FROM printify_jobs WHERE id = ?").run(priorJobId);
    db.prepare("DELETE FROM printify_templates WHERE id IN (?, ?, ?)").run(templateA1, templateA2, templateB1);
    db.prepare("DELETE FROM printify_stores WHERE id IN (?, ?)").run(storeA, storeB);
    db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    if (fs.existsSync(image.fullPath)) fs.unlinkSync(image.fullPath);
  }
}

async function testApiPrintifyPublishRouteCarriesScopedSelections() {
  const designId = createPrintifyTestDesign({
    idea: `Publish Queue Design ${Date.now()}`,
    imageUrl: "/generated/missing-queue-image.png",
  });
  const storeA = createPrintifyTestStore({
    name: `Publish Scope Store A ${Date.now()}`,
    marketplace: "etsy",
  });
  const storeB = createPrintifyTestStore({
    name: `Publish Scope Store B ${Date.now()}`,
    marketplace: "amazon",
  });
  const templateA = createPrintifyTestTemplate({
    storeId: storeA,
    name: "Publish Scope Etsy Tee",
    blueprintId: 12,
    providerId: 39,
  });
  const templateB = createPrintifyTestTemplate({
    storeId: storeB,
    name: "Publish Scope Amazon Tee",
    blueprintId: 12,
    providerId: 39,
  });
  const originalAddJob = JobQueue.addJob;
  let captured: { designId: number; templateIds?: number[]; storeIds?: number[]; seoOverrides?: any } | null = null;

  try {
    (JobQueue.addJob as any) = async (queuedDesignId: number, templateIds?: number[], storeIds?: number[], seoOverrides?: any) => {
      captured = { designId: queuedDesignId, templateIds, storeIds, seoOverrides };
      return 4321;
    };

    await withTestServer(async (baseUrl) => {
      const queued = await fetchJson(baseUrl, `/api/printify/publish/${designId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeIds: [storeA, storeB],
          templateIds: [templateA, templateB],
          seoOverrides: {
            [`${storeA}:${templateA}`]: {
              title: "Edited Etsy Teacher Gift",
              description: "A clean edited SEO description for this exact Etsy template.",
              bullet_points: ["Edited bullet one", "Edited bullet two"],
              tags: ["teacher gift", "still grading"],
            },
          },
        }),
      });

      assert.equal(queued.response.status, 200);
      assert.equal(queued.json?.jobId, 4321);
      assert.equal(captured?.designId, designId);
      assert.deepEqual([...(captured?.templateIds || [])].sort((a, b) => a - b), [templateA, templateB].sort((a, b) => a - b));
      assert.deepEqual([...(captured?.storeIds || [])].sort((a, b) => a - b), [storeA, storeB].sort((a, b) => a - b));
      assert.equal(captured?.seoOverrides?.[`${storeA}:${templateA}`]?.title, "Edited Etsy Teacher Gift");
      assert.deepEqual(captured?.seoOverrides?.[`${storeA}:${templateA}`]?.tags, ["teacher gift", "still grading"]);
      assert.deepEqual([...(queued.json?.templateIds || [])].sort((a: number, b: number) => a - b), [templateA, templateB].sort((a, b) => a - b));
      assert.deepEqual([...(queued.json?.storeIds || [])].sort((a: number, b: number) => a - b), [storeA, storeB].sort((a, b) => a - b));
    });
  } finally {
    (JobQueue.addJob as any) = originalAddJob;
    db.prepare("DELETE FROM printify_templates WHERE id IN (?, ?)").run(templateA, templateB);
    db.prepare("DELETE FROM printify_stores WHERE id IN (?, ?)").run(storeA, storeB);
    db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
  }
}

async function testApiPrintifyPublishSkipsAlreadySuccessfulTargets() {
  const designId = createPrintifyTestDesign({
    idea: `Republish Target Design ${Date.now()}`,
    imageUrl: "/generated/missing-republish-image.png",
  });
  const storeId = createPrintifyTestStore({
    name: `Republish Store ${Date.now()}`,
    marketplace: "amazon",
  });
  const alreadyTemplate = createPrintifyTestTemplate({
    storeId,
    name: "Already Published Tee",
    blueprintId: 12,
    providerId: 39,
  });
  const retryTemplate = createPrintifyTestTemplate({
    storeId,
    name: "Retry New Hoodie",
    blueprintId: 12,
    providerId: 39,
  });
  const priorJobId = Number(db.prepare(`
    INSERT INTO printify_jobs (design_id, status, template_results, printify_product_id, updated_at, completed_at)
    VALUES (?, 'complete', ?, 'product-old', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  `).run(
    designId,
    JSON.stringify([{
      store_id: storeId,
      template_id: alreadyTemplate,
      template_name: "Already Published Tee",
      status: "success",
      product_id: "product-old",
      seo_title: "Already Published Title",
      seo_tags: ["already published"],
    }]),
  ).lastInsertRowid);
  const originalAddJob = JobQueue.addJob;
  let captured: { designId: number; templateIds?: number[]; storeIds?: number[] } | null = null;

  try {
    (JobQueue.addJob as any) = async (queuedDesignId: number, templateIds?: number[], storeIds?: number[]) => {
      captured = { designId: queuedDesignId, templateIds, storeIds };
      return 9876;
    };

    await withTestServer(async (baseUrl) => {
      const queued = await fetchJson(baseUrl, `/api/printify/publish/${designId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeIds: [storeId],
          templateIds: [alreadyTemplate, retryTemplate],
        }),
      });

      assert.equal(queued.response.status, 200);
      assert.equal(queued.json?.skippedAlreadyPublished, 1);
      assert.deepEqual(captured, {
        designId,
        templateIds: [retryTemplate],
        storeIds: [storeId],
      });
    });
  } finally {
    (JobQueue.addJob as any) = originalAddJob;
    db.prepare("DELETE FROM printify_jobs WHERE id = ?").run(priorJobId);
    db.prepare("DELETE FROM printify_templates WHERE id IN (?, ?)").run(alreadyTemplate, retryTemplate);
    db.prepare("DELETE FROM printify_stores WHERE id = ?").run(storeId);
    db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
  }
}

async function testProcessPublishJobPersistsFanOutTemplateResults() {
  const marker = Date.now();
  const image = writePrintifyTestImage(`printify-process-${marker}.png`);
  const designId = createPrintifyTestDesign({
    idea: "Currently Out of Office",
    imageUrl: image.imageUrl,
  });
  const storeEtsy = createPrintifyTestStore({
    name: `Smoke Etsy ${marker}`,
    marketplace: "etsy",
    apiKey: "etsy-token",
    shopId: "shared-shop",
  });
  const storeAmazon = createPrintifyTestStore({
    name: `Smoke Amazon ${marker}`,
    marketplace: "amazon",
    apiKey: "amazon-token",
    shopId: "shared-shop",
  });
  const templateIds = [
    createPrintifyTestTemplate({ storeId: storeEtsy, name: "Adult Etsy Tee", blueprintId: 12, providerId: 39 }),
    createPrintifyTestTemplate({ storeId: storeEtsy, name: "Kids Etsy Tee", blueprintId: 6, providerId: 39 }),
    createPrintifyTestTemplate({ storeId: storeAmazon, name: "Adult Amazon Tee", blueprintId: 12, providerId: 39 }),
    createPrintifyTestTemplate({ storeId: storeAmazon, name: "Kids Amazon Tee", blueprintId: 6, providerId: 39 }),
  ];
  const storeIds = [storeEtsy, storeAmazon];
  const jobInsert = db.prepare(`
    INSERT INTO printify_jobs (design_id, template_filter_ids, store_filter_ids, status, updated_at)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
  `).run(
    designId,
    JSON.stringify(templateIds),
    JSON.stringify(storeIds),
    JobStatus.PENDING,
  );
  const jobId = Number(jobInsert.lastInsertRowid);
  const originalFetchVariants = PrintifyService.fetchVariants;
  const originalFetchMockups = PrintifyService.fetchMockups;
  const originalGetHeadersForStore = PrintifyService.getHeadersForStore;
  const originalGenerateSeo = (PrintifyService as any).generateSeo;
  const originalAxiosPost = axios.post;
  let uploadCounter = 0;
  let productCounter = 0;

  try {
    (PrintifyService.fetchVariants as any) = async () => ({
      variants: [
        { id: 201, options: { size: "S", color: "White" }, cost: 1200 },
        { id: 202, options: { size: "M", color: "White" }, cost: 1300 },
      ],
      printAreas: [{ title: "front" }],
    });
    (PrintifyService.fetchMockups as any) = async () => ([
      {
        id: "front-default",
        label: "Front",
        position: "front",
        src: "https://example.test/front.png",
        variant_ids: [201, 202],
        is_default: true,
        available_variant_count: 2,
        source: "catalog_view",
      },
    ]);
    (PrintifyService.getHeadersForStore as any) = () => ({ headers: {}, timeout: 30000 });
    (PrintifyService as any).generateSeo = async (_designData: any, template: any, _signalBreakdown: any, options?: any) => {
      const store = options?.store;
      const marketplace = store?.marketplace || "generic";
      return {
        seo: {
          title: `${store?.name || "Store"} ${template.name} ${marketplace} listing`,
          description: `Human-sounding ${marketplace} copy for ${template.name}.`,
          bullet_points: [
            `${template.name} feature one`,
            `${template.name} feature two`,
            `${template.name} feature three`,
            `${template.name} feature four`,
            `${template.name} feature five`,
          ],
          tags: Array.from({ length: marketplace === "etsy" ? 13 : 10 }, (_, index) => `${marketplace}-${template.id}-tag-${index + 1}`),
        },
        marketplace,
      };
    };
    (axios.post as any) = async (url: string) => {
      if (url.endsWith("/uploads/images.json")) {
        uploadCounter += 1;
        return { data: { id: `upload-${uploadCounter}` } };
      }
      if (url.includes("/products.json")) {
        productCounter += 1;
        return { data: { id: `product-${productCounter}` } };
      }
      throw new Error(`Unexpected axios.post call: ${url}`);
    };

    await PrintifyService.processPublishJob({
      id: jobId,
      design_id: designId,
      template_filter_ids: JSON.stringify(templateIds),
      store_filter_ids: JSON.stringify(storeIds),
      status: JobStatus.PENDING,
    } as any);

    const persistedJob = db.prepare("SELECT * FROM printify_jobs WHERE id = ?").get(jobId) as any;
    const templateResults = safeJsonParse(persistedJob?.template_results || "[]", []) as any[];

    assert.equal(persistedJob?.status, JobStatus.COMPLETE);
    assert.equal(String(persistedJob?.printify_product_id || "").split(",").filter(Boolean).length, 4);
    assert.equal(templateResults.length, 4);
    assert.equal(templateResults.every((result) => result.status === "success"), true);
    assert.equal(templateResults.every((result) => Number(result.store_id) > 0), true);
    assert.equal(templateResults.every((result) => Number(result.template_id) > 0), true);
    assert.equal(templateResults.every((result) => typeof result.marketplace === "string" && result.marketplace.length > 0), true);
    assert.equal(templateResults.every((result) => typeof result.seo_title === "string" && result.seo_title.length > 0), true);
    assert.equal(new Set(templateResults.map((result) => result.seo_title)).size, 4);
    assert.equal(templateResults.filter((result) => result.marketplace === "etsy").every((result) => result.seo_tags.length === 13), true);
    assert.equal(templateResults.filter((result) => result.marketplace === "amazon").every((result) => result.seo_tags.length === 10), true);
  } finally {
    (PrintifyService.fetchVariants as any) = originalFetchVariants;
    (PrintifyService.fetchMockups as any) = originalFetchMockups;
    (PrintifyService.getHeadersForStore as any) = originalGetHeadersForStore;
    (PrintifyService as any).generateSeo = originalGenerateSeo;
    (axios.post as any) = originalAxiosPost;
    db.prepare("DELETE FROM printify_jobs WHERE id = ?").run(jobId);
    db.prepare(`DELETE FROM printify_templates WHERE id IN (${templateIds.map(() => "?").join(",")})`).run(...templateIds);
    db.prepare("DELETE FROM printify_stores WHERE id IN (?, ?)").run(storeEtsy, storeAmazon);
    db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    if (fs.existsSync(image.fullPath)) fs.unlinkSync(image.fullPath);
  }
}

async function testProcessPublishJobSkipsPreviouslySuccessfulTemplateTargets() {
  const marker = Date.now();
  const image = writePrintifyTestImage(`printify-skip-${marker}.png`);
  const designId = createPrintifyTestDesign({
    idea: "Still Grading Everything",
    imageUrl: image.imageUrl,
  });
  const storeId = createPrintifyTestStore({
    name: `Skip Store ${marker}`,
    marketplace: "amazon",
    apiKey: "skip-token",
    shopId: "skip-shop",
  });
  const skippedTemplate = createPrintifyTestTemplate({ storeId, name: "Already Done Tee", blueprintId: 12, providerId: 39 });
  const newTemplate = createPrintifyTestTemplate({ storeId, name: "New Tee", blueprintId: 12, providerId: 39 });
  const priorJobId = Number(db.prepare(`
    INSERT INTO printify_jobs (design_id, status, template_results, printify_product_id, updated_at, completed_at)
    VALUES (?, 'complete', ?, 'product-existing', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
  `).run(
    designId,
    JSON.stringify([{
      store_id: storeId,
      template_id: skippedTemplate,
      template_name: "Already Done Tee",
      status: "success",
      product_id: "product-existing",
      seo_title: "Already Done Title",
      seo_tags: ["already done"],
    }]),
  ).lastInsertRowid);
  const jobId = Number(db.prepare(`
    INSERT INTO printify_jobs (design_id, template_filter_ids, store_filter_ids, status, updated_at)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
  `).run(
    designId,
    JSON.stringify([skippedTemplate, newTemplate]),
    JSON.stringify([storeId]),
    JobStatus.PENDING,
  ).lastInsertRowid);
  const originalFetchVariants = PrintifyService.fetchVariants;
  const originalFetchMockups = PrintifyService.fetchMockups;
  const originalGetHeadersForStore = PrintifyService.getHeadersForStore;
  const originalGenerateSeo = (PrintifyService as any).generateSeo;
  const originalAxiosPost = axios.post;
  let productCounter = 0;

  try {
    (PrintifyService.fetchVariants as any) = async () => ({
      variants: [{ id: 301, options: { size: "S", color: "White" }, cost: 1200 }],
      printAreas: [{ title: "front" }],
    });
    (PrintifyService.fetchMockups as any) = async () => ([{
      id: "front",
      label: "Front",
      position: "front",
      src: "https://example.test/front.png",
      variant_ids: [301],
      is_default: true,
      available_variant_count: 1,
      source: "catalog_view",
    }]);
    (PrintifyService.getHeadersForStore as any) = () => ({ headers: {}, timeout: 30000 });
    (PrintifyService as any).generateSeo = async () => ({
      seo: {
        title: "New Template Amazon Listing",
        description: "New template listing copy.",
        bullet_points: ["one", "two", "three", "four", "five"],
        tags: Array.from({ length: 10 }, (_, index) => `tag-${index + 1}`),
      },
      marketplace: "amazon",
    });
    (axios.post as any) = async (url: string) => {
      if (url.endsWith("/uploads/images.json")) return { data: { id: "upload-skip" } };
      if (url.includes("/products.json")) {
        productCounter += 1;
        return { data: { id: `new-product-${productCounter}` } };
      }
      throw new Error(`Unexpected axios.post call: ${url}`);
    };

    await PrintifyService.processPublishJob({
      id: jobId,
      design_id: designId,
      template_filter_ids: JSON.stringify([skippedTemplate, newTemplate]),
      store_filter_ids: JSON.stringify([storeId]),
      status: JobStatus.PENDING,
    } as any);

    const persistedJob = db.prepare("SELECT * FROM printify_jobs WHERE id = ?").get(jobId) as any;
    const templateResults = safeJsonParse(persistedJob?.template_results || "[]", []) as any[];

    assert.equal(persistedJob?.status, JobStatus.COMPLETE);
    assert.equal(productCounter, 1);
    assert.equal(templateResults.some((result) => Number(result.template_id) === skippedTemplate && result.status === "skipped"), true);
    assert.equal(templateResults.some((result) => Number(result.template_id) === newTemplate && result.status === "success"), true);
  } finally {
    (PrintifyService.fetchVariants as any) = originalFetchVariants;
    (PrintifyService.fetchMockups as any) = originalFetchMockups;
    (PrintifyService.getHeadersForStore as any) = originalGetHeadersForStore;
    (PrintifyService as any).generateSeo = originalGenerateSeo;
    (axios.post as any) = originalAxiosPost;
    db.prepare("DELETE FROM printify_jobs WHERE id IN (?, ?)").run(priorJobId, jobId);
    db.prepare("DELETE FROM printify_templates WHERE id IN (?, ?)").run(skippedTemplate, newTemplate);
    db.prepare("DELETE FROM printify_stores WHERE id = ?").run(storeId);
    db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    if (fs.existsSync(image.fullPath)) fs.unlinkSync(image.fullPath);
  }
}

async function testProcessPublishJobUsesQueuedSeoOverrideExactly() {
  const marker = Date.now();
  const image = writePrintifyTestImage(`printify-seo-override-${marker}.png`);
  const designId = createPrintifyTestDesign({
    idea: "Still Grading",
    imageUrl: image.imageUrl,
  });
  const storeId = createPrintifyTestStore({
    name: `SEO Override Store ${marker}`,
    marketplace: "amazon",
    apiKey: "override-token",
    shopId: "override-shop",
  });
  const templateId = createPrintifyTestTemplate({
    storeId,
    name: "Override Amazon Tee",
    blueprintId: 12,
    providerId: 39,
  });
  const overrideSeo = {
    title: "Exact Edited Retired Teacher Unisex T-Shirt",
    description: "Exact edited description for the retired teacher listing.",
    bullet_points: ["Exact edited bullet one", "Exact edited bullet two"],
    tags: ["retired teacher shirt", "still grading"],
  };
  const jobId = Number(db.prepare(`
    INSERT INTO printify_jobs (design_id, template_filter_ids, store_filter_ids, seo_overrides_json, status, updated_at)
    VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
  `).run(
    designId,
    JSON.stringify([templateId]),
    JSON.stringify([storeId]),
    JSON.stringify({ [`${storeId}:${templateId}`]: overrideSeo }),
    JobStatus.PENDING,
  ).lastInsertRowid);
  const originalFetchVariants = PrintifyService.fetchVariants;
  const originalFetchMockups = PrintifyService.fetchMockups;
  const originalGetHeadersForStore = PrintifyService.getHeadersForStore;
  const originalGenerateSeo = (PrintifyService as any).generateSeo;
  const originalAxiosPost = axios.post;
  let createdPayload: any = null;

  try {
    (PrintifyService.fetchVariants as any) = async () => ({
      variants: [{ id: 401, options: { size: "S", color: "White" }, cost: 1200 }],
      printAreas: [{ title: "front" }],
    });
    (PrintifyService.fetchMockups as any) = async () => ([{
      id: "front",
      label: "Front",
      position: "front",
      src: "https://example.test/front.png",
      variant_ids: [401],
      is_default: true,
      available_variant_count: 1,
      source: "catalog_view",
    }]);
    (PrintifyService.getHeadersForStore as any) = () => ({ headers: {}, timeout: 30000 });
    (PrintifyService as any).generateSeo = async () => {
      throw new Error("SEO generation should not run when a queued override exists.");
    };
    (axios.post as any) = async (url: string, payload: any) => {
      if (url.endsWith("/uploads/images.json")) return { data: { id: "upload-override" } };
      if (url.includes("/products.json")) {
        createdPayload = payload;
        return { data: { id: "product-seo-override" } };
      }
      throw new Error(`Unexpected axios.post call: ${url}`);
    };

    await PrintifyService.processPublishJob({
      id: jobId,
      design_id: designId,
      template_filter_ids: JSON.stringify([templateId]),
      store_filter_ids: JSON.stringify([storeId]),
      seo_overrides_json: JSON.stringify({ [`${storeId}:${templateId}`]: overrideSeo }),
      status: JobStatus.PENDING,
    } as any);

    const persistedJob = db.prepare("SELECT * FROM printify_jobs WHERE id = ?").get(jobId) as any;
    const templateResults = safeJsonParse(persistedJob?.template_results || "[]", []) as any[];
    assert.equal(persistedJob?.status, JobStatus.COMPLETE);
    assert.equal(templateResults[0]?.seo_title, overrideSeo.title);
    assert.deepEqual(templateResults[0]?.seo_tags, overrideSeo.tags);
    assert.equal(createdPayload?.title, overrideSeo.title);
    assert.deepEqual(createdPayload?.tags, overrideSeo.tags);
    assert.match(createdPayload?.description || "", /Exact edited description/);
    assert.match(createdPayload?.description || "", /Exact edited bullet one/);
  } finally {
    (PrintifyService.fetchVariants as any) = originalFetchVariants;
    (PrintifyService.fetchMockups as any) = originalFetchMockups;
    (PrintifyService.getHeadersForStore as any) = originalGetHeadersForStore;
    (PrintifyService as any).generateSeo = originalGenerateSeo;
    (axios.post as any) = originalAxiosPost;
    db.prepare("DELETE FROM printify_jobs WHERE id = ?").run(jobId);
    db.prepare("DELETE FROM printify_templates WHERE id = ?").run(templateId);
    db.prepare("DELETE FROM printify_stores WHERE id = ?").run(storeId);
    db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    if (fs.existsSync(image.fullPath)) fs.unlinkSync(image.fullPath);
  }
}

async function withTestServer<T>(callback: (baseUrl: string) => Promise<T>) {
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  const started = await startYerlaServer({ port: 0, host: "127.0.0.1", enableProcessHooks: false });
  const baseUrl = `http://127.0.0.1:${started.port}`;
  try {
    return await callback(baseUrl);
  } finally {
    await started.close();
    process.env.NODE_ENV = originalNodeEnv;
  }
}

async function fetchJson(baseUrl: string, input: string, init?: RequestInit) {
  const response = await fetch(`${baseUrl}${input}`, init);
  const text = await response.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { response, json, text };
}

async function buildManualUploadTestImageBase64() {
  const width = 160;
  const height = 160;
  const channels = 4;
  const data = Buffer.alloc(width * height * channels);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * channels;
      data[index] = (x * 13 + y * 3) % 256;
      data[index + 1] = (x * 7 + y * 11) % 256;
      data[index + 2] = (x * 5 + y * 17) % 256;
      data[index + 3] = 255;
    }
  }
  const png = await sharp(data, { raw: { width, height, channels } }).png().toBuffer();
  assert.ok(png.length > 5000, `expected manual upload test image >5KB, got ${png.length}`);
  return png.toString("base64");
}

async function testApiSystemRoutesRespondSafely() {
  resetPipelineTelemetryForTests();
  incrementPipelineMetric("merch_brief_attempt", 4);
  incrementPipelineMetric("merch_brief_ai_success", 3);
  incrementPipelineMetric("merch_brief_fallback", 1);
  incrementPipelineMetric("merch_brief_fallback_timeout", 1);

  await withTestServer(async (baseUrl) => {
    const health = await fetchJson(baseUrl, "/api/health");
    const stats = await fetchJson(baseUrl, "/api/stats");
    const diagnostics = await fetchJson(baseUrl, "/api/diagnostics/gemini");
    const missing = await fetchJson(baseUrl, "/api/does-not-exist");

    assert.equal(health.response.status, 200);
    assert.equal(health.json?.status, "ok");
    assert.equal(stats.response.status, 200);
    assert.equal(typeof stats.json?.trendsCount, "number");
    assert.equal(typeof stats.json?.pipelineTelemetry?.merchBriefAttemptCount, "number");
    assert.equal(typeof stats.json?.pipelineTelemetry?.merchBriefFallbackRate, "number");
    assert.equal(diagnostics.response.status, 200);
    assert.equal(typeof diagnostics.json?.speedMode, "string");
    assert.equal(typeof diagnostics.json?.pipelineTelemetry?.merchBriefFallbackCount, "number");
    assert.equal(typeof diagnostics.json?.pipelineTelemetry?.merchBriefFallbackTimeoutCount, "number");
    assert.equal(missing.response.status, 404);
    assert.match(String(missing.json?.error || ""), /API route not found/i);
  });

  resetPipelineTelemetryForTests();
}

// Regression test for the SEO preview cache invalidation fix. The fix lives
// in routes/system.ts: when the user saves a new SEO text or vision model
// list, the in-memory preview cache must be cleared so the next preview
// regenerates against the new model order instead of serving a stale draft
// from before the change. Without this, the "tune models → preview" loop is
// broken for up to 5 minutes (cache TTL) every time the user reorders.
async function testSeoPreviewCacheClearsOnSeoModelSave() {
  // Snapshot current model lists so the test is self-cleaning.
  const originalText = String(
    (db.prepare("SELECT value FROM settings WHERE key = 'seo_generation_models'").get() as any)?.value || "",
  );
  const originalVision = String(
    (db.prepare("SELECT value FROM settings WHERE key = 'seo_vision_models'").get() as any)?.value || "",
  );

  // Start from a clean cache so we know any leftover entries are ours.
  invalidateSeoPreviewCache();

  // Plant a sentinel entry. designId 999999 won't collide with real designs.
  const sentinelKey = buildSeoPreviewCacheKey(999999, null, null, "amazon");
  const sentinelValue = { designId: 999999, marker: "cache-invalidation-test" };
  setCachedSeoPreview(sentinelKey, sentinelValue);

  // Sanity check: the sentinel must actually be readable from the cache.
  // If this fails the test framework itself or the cache store is broken,
  // not the route under test.
  const beforeSave = getCachedSeoPreview(sentinelKey);
  assert.deepEqual(beforeSave, sentinelValue, "sentinel should be retrievable before save");

  try {
    await withTestServer(async (baseUrl) => {
      // Fetch the current text list so we can post a real reorder. Using the
      // existing list reversed guarantees a value-level change without
      // depending on knowing model ids ahead of time.
      const current = await fetchJson(baseUrl, "/api/settings/seo-models");
      assert.equal(current.response.status, 200);
      const currentText: string[] = Array.isArray(current.json?.text) ? current.json.text : [];
      assert.ok(currentText.length >= 1, "expected at least one text model in current settings");

      const reordered = currentText.length > 1 ? [...currentText].reverse() : [...currentText];
      const updated = await fetchJson(baseUrl, "/api/settings/seo-models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: reordered }),
      });
      assert.equal(updated.response.status, 200);

      // The fix should have wiped the in-memory cache. Reading the sentinel
      // back must now return null. This is the actual regression assertion.
      const afterSave = getCachedSeoPreview(sentinelKey);
      assert.equal(afterSave, null, "SEO model save should clear the preview cache");

      // Negative control: a POST that doesn't change either list should NOT
      // wipe the cache. Plant a new sentinel and confirm it survives a no-op
      // save (i.e. body that omits both `text` and `vision` is a 400, so the
      // negative check is: don't even reach invalidation when nothing valid
      // is submitted).
      setCachedSeoPreview(sentinelKey, sentinelValue);
      const noopResponse = await fetchJson(baseUrl, "/api/settings/seo-models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(noopResponse.response.status, 400);
      const afterNoop = getCachedSeoPreview(sentinelKey);
      assert.deepEqual(
        afterNoop,
        sentinelValue,
        "rejected (400) save with no text/vision should not invalidate the cache",
      );
    });
  } finally {
    // Restore the original lists exactly as we found them so this test never
    // affects whatever environment the suite runs in next.
    invalidateSeoPreviewCache();
    if (originalText) {
      db.prepare(`
        INSERT INTO settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run("seo_generation_models", originalText);
    } else {
      db.prepare("DELETE FROM settings WHERE key = 'seo_generation_models'").run();
    }
    if (originalVision) {
      db.prepare(`
        INSERT INTO settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run("seo_vision_models", originalVision);
    } else {
      db.prepare("DELETE FROM settings WHERE key = 'seo_vision_models'").run();
    }
  }
}

async function testApiSettingsModeRoundTrip() {
  const original = String((db.prepare("SELECT value FROM settings WHERE key = 'speed_mode'").get() as any)?.value || "free");

  await withTestServer(async (baseUrl) => {
    const current = await fetchJson(baseUrl, "/api/settings/mode");
    assert.equal(current.response.status, 200);
    assert.ok(["free", "batch", "paid"].includes(String(current.json?.mode)));

    for (const target of ["free", "batch", "paid"] as const) {
      const updated = await fetchJson(baseUrl, "/api/settings/mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: target }),
      });
      assert.equal(updated.response.status, 200);
      assert.equal(updated.json?.mode, target);
    }

    const restored = await fetchJson(baseUrl, "/api/settings/mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: original }),
    });
    assert.equal(restored.response.status, 200);
    assert.equal(restored.json?.mode, original);
  });
}

async function testApiPromptModeRoundTrip() {
  const original = String((db.prepare("SELECT value FROM settings WHERE key = 'image_prompt_mode'").get() as any)?.value || "full");

  await withTestServer(async (baseUrl) => {
    const current = await fetchJson(baseUrl, "/api/settings/prompt-mode");
    assert.equal(current.response.status, 200);
    assert.ok(["full", "compact"].includes(String(current.json?.mode)));

    const compact = await fetchJson(baseUrl, "/api/settings/prompt-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "compact" }),
    });
    assert.equal(compact.response.status, 200);
    assert.equal(compact.json?.mode, "compact");

    const invalid = await fetchJson(baseUrl, "/api/settings/prompt-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "tiny" }),
    });
    assert.equal(invalid.response.status, 400);

    const restored = await fetchJson(baseUrl, "/api/settings/prompt-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: original === "compact" ? "compact" : "full" }),
    });
    assert.equal(restored.response.status, 200);
    assert.equal(restored.json?.mode, original === "compact" ? "compact" : "full");
  });
}

async function testApiPrintifySafeModeRoundTripAndConfig() {
  const original = String((db.prepare("SELECT value FROM settings WHERE key = 'printify_safe_mode'").get() as any)?.value || "1") !== "0";

  await withTestServer(async (baseUrl) => {
    const config = await fetchJson(baseUrl, "/api/printify/config");
    assert.equal(config.response.status, 200);
    assert.equal(typeof config.json?.safeMode, "boolean");
    assert.ok(Array.isArray(config.json?.stores));
    assert.ok(Array.isArray(config.json?.templates));

    const toggled = await fetchJson(baseUrl, "/api/printify/safe-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !original }),
    });
    assert.equal(toggled.response.status, 200);
    assert.equal(toggled.json?.enabled, !original);

    const reverted = await fetchJson(baseUrl, "/api/printify/safe-mode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: original }),
    });
    assert.equal(reverted.response.status, 200);
    assert.equal(reverted.json?.enabled, original);
  });
}

async function testApiCollectionRoutesReturnJson() {
  await withTestServer(async (baseUrl) => {
    const trends = await fetchJson(baseUrl, "/api/trends");
    const keywords = await fetchJson(baseUrl, "/api/keywords");
    const designs = await fetchJson(baseUrl, "/api/designs");
    const published = await fetchJson(baseUrl, "/api/designs/published");
    const jobs = await fetchJson(baseUrl, "/api/printify/jobs");

    assert.equal(trends.response.status, 200);
    assert.ok(Array.isArray(trends.json));
    assert.equal(keywords.response.status, 200);
    assert.ok(Array.isArray(keywords.json));
    assert.equal(designs.response.status, 200);
    assert.ok(Array.isArray(designs.json));
    assert.equal(published.response.status, 200);
    assert.ok(Array.isArray(published.json?.designs));
    assert.equal(jobs.response.status, 200);
    assert.ok(Array.isArray(jobs.json));
  });
}

async function testApiPrintifySeoPreviewRejectsBadTemplateId() {
  await withTestServer(async (baseUrl) => {
    const preview = await fetchJson(baseUrl, "/api/printify/seo-preview/1?templateId=abc");

    assert.equal(preview.response.status, 400);
    assert.match(String(preview.json?.error || ""), /invalid template id/i);
  });
}

async function testApiAutomationStatusAndSettingsRoundTrip() {
  const original = String((db.prepare("SELECT value FROM settings WHERE key = 'automation_settings'").get() as any)?.value || "");
  try {
    await withTestServer(async (baseUrl) => {
      const status = await fetchJson(baseUrl, "/api/automation/status");
      assert.equal(status.response.status, 200);
      assert.equal(typeof status.json?.settings?.productType, "string");
      assert.ok(Array.isArray(status.json?.templates));
      assert.ok(Array.isArray(status.json?.history));
      assert.ok(Array.isArray(status.json?.approvalQueue));
      assert.equal(typeof status.json?.dailySummary?.runsToday, "number");
      assert.ok(Array.isArray(status.json?.recentTopics));

      const updated = await fetchJson(baseUrl, "/api/automation/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productType: "hoodie",
          seedTopic: "cozy teacher off duty",
          trendSourceMode: "hybrid",
          selectedTrendTopics: ["Teacher Off Duty"],
          completionMode: "quality_target",
          maxImages: 2,
          targetReadyImages: 3,
          maxAttempts: 5,
          maxTrendsToExplore: 2,
          maxKeywordsPerTrend: 1,
          autoPublishOnApproval: false,
          selectedTemplateIds: [],
          cooldownSeconds: 3,
          dailyImageCap: 5,
          skipRecentTopics: true,
          stopOnThinKeywordBatch: true,
          imageAspectRatio: "4:5",
        }),
      });
      assert.equal(updated.response.status, 200);
      assert.equal(updated.json?.settings?.productType, "hoodie");
      assert.equal(updated.json?.settings?.trendSourceMode, "hybrid");
      assert.deepEqual(updated.json?.settings?.selectedTrendTopics, ["Teacher Off Duty"]);
      assert.equal(updated.json?.settings?.completionMode, "quality_target");
      assert.equal(updated.json?.settings?.maxImages, 2);
      assert.equal(updated.json?.settings?.targetReadyImages, 3);
      assert.equal(updated.json?.settings?.maxAttempts, 5);
      assert.equal(updated.json?.settings?.cooldownSeconds, 3);
      assert.equal(updated.json?.settings?.dailyImageCap, 5);
      assert.equal(updated.json?.settings?.skipRecentTopics, true);
      assert.equal(updated.json?.settings?.stopOnThinKeywordBatch, true);
      assert.equal(updated.json?.settings?.imageAspectRatio, "4:5");

      const aspectRatioUpdate = await fetchJson(baseUrl, "/api/automation/settings/aspect-ratio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageAspectRatio: "16:9" }),
      });
      assert.equal(aspectRatioUpdate.response.status, 200);
      assert.equal(aspectRatioUpdate.json?.settings?.imageAspectRatio, "16:9");

      const refreshed = await fetchJson(baseUrl, "/api/automation/status");
      assert.equal(refreshed.response.status, 200);
      assert.equal(refreshed.json?.run?.completionMode, "quality_target");
      assert.equal(refreshed.json?.settings?.completionMode, "quality_target");
      assert.equal(refreshed.json?.settings?.imageAspectRatio, "16:9");
    });
  } finally {
    if (original) {
      db.prepare(`
        INSERT INTO settings (key, value) VALUES ('automation_settings', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(original);
    } else {
      db.prepare("DELETE FROM settings WHERE key = 'automation_settings'").run();
    }
  }
}

async function testApiAutomationAllowsBlankSeedTopic() {
  const original = String((db.prepare("SELECT value FROM settings WHERE key = 'automation_settings'").get() as any)?.value || "");
  try {
    await withTestServer(async (baseUrl) => {
      const updated = await fetchJson(baseUrl, "/api/automation/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productType: "t-shirt",
          seedTopic: "",
          trendSourceMode: "fresh",
          selectedTrendTopics: [],
          completionMode: "attempt_target",
          maxImages: 1,
          maxTrendsToExplore: 1,
          maxKeywordsPerTrend: 1,
          autoPublishOnApproval: false,
          selectedTemplateIds: [],
          cooldownSeconds: 0,
          dailyImageCap: 1,
          skipRecentTopics: true,
          stopOnThinKeywordBatch: false,
        }),
      });
      assert.equal(updated.response.status, 200);
      assert.equal(updated.json?.settings?.seedTopic, "");
    });
  } finally {
    if (original) {
      db.prepare(`
        INSERT INTO settings (key, value) VALUES ('automation_settings', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(original);
    } else {
      db.prepare("DELETE FROM settings WHERE key = 'automation_settings'").run();
    }
  }
}

async function testApiAutomationUseSelectedTrendsArmsSettings() {
  const original = String((db.prepare("SELECT value FROM settings WHERE key = 'automation_settings'").get() as any)?.value || "");
  try {
    await withTestServer(async (baseUrl) => {
      const response = await fetchJson(baseUrl, "/api/automation/use-selected-trends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productType: "t-shirt",
          selectedTrendTopics: ["Pickleball Grandmas", "Teacher Off Duty"],
        }),
      });
      assert.equal(response.response.status, 200);
      assert.equal(response.json?.selectedTrendCount, 2);
      assert.equal(response.json?.settings?.productType, "t-shirt");
      assert.deepEqual(response.json?.settings?.selectedTrendTopics, ["Pickleball Grandmas", "Teacher Off Duty"]);
      assert.equal(response.json?.settings?.trendSourceMode, "selected");
    });
  } finally {
    if (original) {
      db.prepare(`
        INSERT INTO settings (key, value) VALUES ('automation_settings', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(original);
    } else {
      db.prepare("DELETE FROM settings WHERE key = 'automation_settings'").run();
    }
  }
}

async function testApiAutomationRejectsIncompleteQualityTargetSettings() {
  const original = String((db.prepare("SELECT value FROM settings WHERE key = 'automation_settings'").get() as any)?.value || "");
  try {
    await withTestServer(async (baseUrl) => {
      const response = await fetchJson(baseUrl, "/api/automation/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productType: "t-shirt",
          seedTopic: "retro tech",
          trendSourceMode: "fresh",
          selectedTrendTopics: [],
          completionMode: "quality_target",
          targetReadyImages: 4,
          maxImages: 4,
          maxTrendsToExplore: 2,
          maxKeywordsPerTrend: 1,
          autoPublishOnApproval: false,
          selectedTemplateIds: [],
          cooldownSeconds: 0,
          dailyImageCap: 8,
          skipRecentTopics: true,
          stopOnThinKeywordBatch: false,
        }),
      });

      assert.equal(response.response.status, 400);
      assert.match(String(response.json?.error || ""), /maxAttempts/i);
    });
  } finally {
    if (original) {
      db.prepare(`
        INSERT INTO settings (key, value) VALUES ('automation_settings', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(original);
    } else {
      db.prepare("DELETE FROM settings WHERE key = 'automation_settings'").run();
    }
  }
}

async function testApiBackupAndGuardRoutes() {
  await withTestServer(async (baseUrl) => {
    const backup = await fetch(`${baseUrl}/api/backup`);
    const backupJson = await backup.json();
    const thumbnail = await fetch(`${baseUrl}/api/thumbnails?url=${encodeURIComponent("/generated/missing-test.png")}`);
    const deniedDownload = await fetchJson(baseUrl, `/api/download?url=${encodeURIComponent("/private/secret.png")}`);

    assert.equal(backup.status, 200);
    assert.equal(backupJson?.app, "YERLA AI");
    assert.equal(backup.headers.get("content-type")?.includes("application/json"), true);
    assert.equal(thumbnail.status, 404);
    assert.equal(deniedDownload.response.status, 403);
  });
}

async function testApiAiAccessRoutes() {
  const settingKey = "ai_access_public_base_url";
  const original = db.prepare("SELECT value FROM settings WHERE key = ?").get(settingKey) as { value?: string } | undefined;
  const label = `AI Access ${Date.now()}`;
  let createdId: number | null = null;

  try {
    db.prepare("DELETE FROM settings WHERE key = ?").run(settingKey);

    await withTestServer(async (baseUrl) => {
      const overview = await fetchJson(baseUrl, "/api/settings/ai-access");
      assert.equal(overview.response.status, 200);
      assert.equal(typeof overview.json?.local?.preferred?.baseUrl, "string");
      assert.match(String(overview.json?.local?.preferred?.schemaUrl || ""), /\/api\/external\/openapi\.json$/);
      assert.equal(Array.isArray(overview.json?.externalApiKeys), true);

      const saved = await fetchJson(baseUrl, "/api/settings/ai-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publicBaseUrl: "https://example.test/yerla/api/external" }),
      });
      assert.equal(saved.response.status, 200);
      assert.equal(saved.json?.configuredPublicBaseUrl, "https://example.test/yerla");
      assert.equal(saved.json?.public?.apiBaseUrl, "https://example.test/yerla/api/external");

      const created = await fetchJson(baseUrl, "/api/settings/ai-access/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, scopes: "admin", rate_limit_per_min: 77 }),
      });
      assert.equal(created.response.status, 201);
      assert.match(String(created.json?.key?.key || ""), /^yerla_/);
      assert.equal(created.json?.key?.label, label);
      assert.match(String(created.json?.packs?.local?.configText || ""), /Authorization: Bearer yerla_/);
      assert.match(String(created.json?.packs?.combinedPrompt || ""), /OpenAPI Schema:/);
      createdId = Number(created.json?.key?.id || 0);

      const revoked = await fetchJson(baseUrl, `/api/settings/ai-access/keys/${createdId}/revoke`, {
        method: "POST",
      });
      assert.equal(revoked.response.status, 200);
      assert.ok(revoked.json?.overview?.externalApiKeys?.some((row: any) => row.id === createdId && row.is_active === 0));

      const deleted = await fetchJson(baseUrl, `/api/settings/ai-access/keys/${createdId}`, {
        method: "DELETE",
      });
      assert.equal(deleted.response.status, 200);
      assert.ok(!deleted.json?.overview?.externalApiKeys?.some((row: any) => row.id === createdId));
      createdId = null;
    });
  } finally {
    if (createdId) {
      db.prepare("DELETE FROM yerla_api_keys WHERE id = ?").run(createdId);
    }
    db.prepare("DELETE FROM yerla_api_keys WHERE label = ?").run(label);
    if (original?.value) {
      db.prepare(`
        INSERT INTO settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `).run(settingKey, original.value);
    } else {
      db.prepare("DELETE FROM settings WHERE key = ?").run(settingKey);
    }
  }
}

async function testExternalApiRoutesProtectAndSeparateKeySurfaces() {
  const adminKey = createApiKey({ label: `Admin External ${Date.now()}`, scopes: "admin" });
  const readKey = createApiKey({ label: `Read External ${Date.now()}`, scopes: "read" });

  try {
    await withTestServer(async (baseUrl) => {
      const publicHealth = await fetchJson(baseUrl, "/api/external/health");
      const openApi = await fetchJson(baseUrl, "/api/external/openapi.json");
      const preflight = await fetch(`${baseUrl}/api/external/automation/status`, {
        method: "OPTIONS",
        headers: {
          Origin: "http://localhost:4317",
          "Access-Control-Request-Method": "GET",
          "Access-Control-Request-Headers": "Authorization",
        },
      });
      const geminiKeys = await fetchJson(baseUrl, "/api/external/keys", {
        headers: { Authorization: `Bearer ${adminKey.key}` },
      });
      const endpointIndex = await fetchJson(baseUrl, "/api/external/endpoints", {
        headers: { Authorization: `Bearer ${adminKey.key}` },
      });
      const externalKeys = await fetchJson(baseUrl, "/api/external/access-keys", {
        headers: { Authorization: `Bearer ${adminKey.key}` },
      });
      const externalThumb = await fetch(`${baseUrl}/api/external/thumbnails?url=${encodeURIComponent("/generated/missing-test.png")}`, {
        headers: { Authorization: `Bearer ${adminKey.key}` },
      });
      const blockedWrite = await fetchJson(baseUrl, "/api/external/access-keys", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${readKey.key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ label: "Should Fail" }),
      });

      assert.equal(publicHealth.response.status, 200);
      assert.equal(openApi.response.status, 200);
      assert.equal(openApi.json?.openapi, "3.1.0");
      assert.equal(typeof openApi.json?.paths?.["/api/external/automation/status"]?.get?.summary, "string");
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get("access-control-allow-origin"), "http://localhost:4317");
      assert.match(String(preflight.headers.get("access-control-allow-methods") || ""), /GET/);
      assert.equal(geminiKeys.response.status, 200);
      assert.ok(Array.isArray(geminiKeys.json));
      assert.equal(endpointIndex.response.status, 200);
      assert.equal(typeof endpointIndex.json?.machine_schema, "string");
      assert.equal(typeof endpointIndex.json?.endpoints?.meta?.["GET /api/external/openapi.json"], "string");
      assert.equal(typeof endpointIndex.json?.endpoints?.meta?.["GET /api/external/events"], "string");
      assert.equal(typeof endpointIndex.json?.endpoints?.meta?.["GET /api/external/thumbnails"], "string");
      assert.equal(typeof endpointIndex.json?.endpoints?.gemini_keys?.["DELETE /api/external/keys"], "string");
      assert.equal(typeof endpointIndex.json?.endpoints?.system?.["POST /api/external/quota/increment"], "string");
      assert.equal(externalKeys.response.status, 200);
      assert.ok(Array.isArray(externalKeys.json?.keys));
      assert.equal(externalThumb.status, 404);
      assert.equal(blockedWrite.response.status, 403);
      assert.match(String(blockedWrite.json?.error || ""), /scope/i);
    });
  } finally {
    db.prepare("DELETE FROM yerla_api_keys WHERE id = ?").run(adminKey.id);
    db.prepare("DELETE FROM yerla_api_keys WHERE id = ?").run(readKey.id);
  }
}

async function testApiFullResetPreviewAndGuard() {
  await withTestServer(async (baseUrl) => {
    const preview = await fetchJson(baseUrl, "/api/system/full-reset/preview");
    const denied = await fetchJson(baseUrl, "/api/system/full-reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmation: "NOT IT" }),
    });

    assert.equal(preview.response.status, 200);
    assert.equal(preview.json?.confirmationText, FULL_RESET_CONFIRMATION);
    assert.equal(typeof preview.json?.runtimeFiles, "number");
    assert.equal(denied.response.status, 400);
    assert.match(String(denied.json?.error || ""), /FULL RESET/i);
  });
}

async function testApiDesignSaveCarriesCompositionLayout() {
  const marker = `layout-${Date.now()}`;
  let trendId: number | null = null;
  let keywordId: number | null = null;
  let designId: number | null = null;
  let variantId: number | null = null;

  try {
    trendId = Number(db.prepare(`
      INSERT INTO trends (topic, canonical_topic, source, product_type, status)
      VALUES (?, ?, ?, 't-shirt', 'approved')
    `).run(
      `Layout Trend ${marker}`,
      `layout trend ${marker}`,
      "Unit Test"
    ).lastInsertRowid);

    keywordId = Number(db.prepare(`
      INSERT INTO keywords (
        trend_id, phrase, niche_branch, competition_level, demand_score, momentum_score,
        competition_score, opportunity_score, originality_score, trademark_risk, status
      ) VALUES (?, ?, ?, 'Low', 0.7, 0.7, 0.2, 0.8, 0.6, 'Low', 'approved')
    `).run(
      trendId,
      `Layout Phrase ${marker}`,
      `layout niche ${marker}`
    ).lastInsertRowid);

    await withTestServer(async (baseUrl) => {
      const saved = await fetchJson(baseUrl, "/api/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywordId,
          idea: `Layout Design ${marker}`,
          prompt: "Create a premium stacked typographic shirt graphic",
          style: "Clean Typography",
          composition_layout: "Stacked Typography Crest",
          buyer_truth_used: "layout buyers want the text hierarchy to feel intentional",
          humor_mechanism: "insider_truth",
          purchase_reason: "buyers would choose it because the readable hierarchy makes the niche feel specific",
        }),
      });

      assert.equal(saved.response.status, 200);
      assert.equal(saved.json?.composition_layout, "Stacked Typography Crest");
      assert.equal(saved.json?.buyer_truth_used, "layout buyers want the text hierarchy to feel intentional");
      assert.equal(saved.json?.humor_mechanism, "insider_truth");
      assert.match(String(saved.json?.purchase_reason || ""), /readable hierarchy/i);
      designId = Number(saved.json?.id || 0);

      const promptPreview = await fetchJson(baseUrl, `/api/designs/${designId}/final-image-prompt?promptMode=compact&aspectRatio=4%3A5`);
      assert.equal(promptPreview.response.status, 200);
      assert.equal(promptPreview.json?.promptMode, "compact");
      assert.equal(promptPreview.json?.aspectRatio, "4:5");
      assert.match(String(promptPreview.json?.basePrompt || ""), /stacked typographic shirt/i);
      assert.doesNotMatch(String(promptPreview.json?.finalPrompt || ""), /COMPACT HIGH-SIGNAL MODE/i);
      assert.match(String(promptPreview.json?.finalPrompt || ""), /layout buyers want the text hierarchy/i);
      assert.match(String(promptPreview.json?.finalPrompt || ""), /insider truth/i);
      assert.match(String(promptPreview.json?.finalPrompt || ""), /Graphic role:/i);
      assert.doesNotMatch(String(promptPreview.json?.finalPrompt || ""), /readable hierarchy/i);
      assert.doesNotMatch(String(promptPreview.json?.finalPrompt || ""), /UNIVERSAL QUALITY RULES|ANTI-AI AESTHETIC RULES/i);
      assert.ok(Number(promptPreview.json?.promptLengths?.finalPrompt || 0) > Number(promptPreview.json?.promptLengths?.basePrompt || 0));

      const variant = await fetchJson(baseUrl, "/api/designs/variant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentId: designId }),
      });
      assert.equal(variant.response.status, 200);
      variantId = Number(variant.json?.id || 0);
      assert.equal(variant.json?.buyer_truth_used, saved.json?.buyer_truth_used);
      assert.equal(variant.json?.humor_mechanism, saved.json?.humor_mechanism);
      assert.equal(variant.json?.purchase_reason, saved.json?.purchase_reason);
      assert.notEqual(String(variant.json?.style || ""), String(saved.json?.style || ""));
      assert.notEqual(String(variant.json?.prompt || ""), String(saved.json?.prompt || ""));

      const variantPromptPreview = await fetchJson(baseUrl, `/api/designs/${variantId}/final-image-prompt`, {
        method: "GET",
      });
      assert.equal(variantPromptPreview.response.status, 200);
      assert.notEqual(
        String(variantPromptPreview.json?.finalPrompt || ""),
        String(promptPreview.json?.finalPrompt || ""),
      );
    });

    const design = db.prepare("SELECT composition_layout, buyer_truth_used, humor_mechanism, purchase_reason FROM designs WHERE id = ?").get(designId) as any;
    assert.equal(design?.composition_layout, "Stacked Typography Crest");
    assert.match(String(design?.buyer_truth_used || ""), /text hierarchy/i);
    assert.equal(design?.humor_mechanism, "insider_truth");
    assert.match(String(design?.purchase_reason || ""), /readable hierarchy/i);
  } finally {
    if (variantId) db.prepare("DELETE FROM designs WHERE id = ?").run(variantId);
    if (designId) db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    if (keywordId) db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordId);
    if (trendId) db.prepare("DELETE FROM trends WHERE id = ?").run(trendId);
  }
}

async function testApiManualUploadCreatesPendingDesign() {
  let designId: number | null = null;
  let storedImageUrl: string | null = null;
  let storedExportPath: string | null = null;

  try {
    const imageBase64 = await buildManualUploadTestImageBase64();

    await withTestServer(async (baseUrl) => {
      const uploaded = await fetchJson(baseUrl, "/api/designs/manual-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: "manual_upload_test_design.png",
          imageBase64,
        }),
      });

      assert.equal(uploaded.response.status, 200);
      assert.equal(uploaded.json?.status, "pending");
      assert.equal(uploaded.json?.style, "Manual Upload");
      assert.equal(uploaded.json?.keyword_id, null);
      assert.match(String(uploaded.json?.idea || ""), /manual upload test design/i);
      assert.match(String(uploaded.json?.niche_branch || ""), /manual upload test design/i);
      assert.match(String(uploaded.json?.image_url || ""), /^\/generated\/manual_upload_/i);
      assert.equal(uploaded.json?.image_quality_state, "ready");
      assert.match(String(uploaded.json?.buyer_hook || ""), /waiting for optional cleanup and approval/i);

      designId = Number(uploaded.json?.id || 0);
      storedImageUrl = String(uploaded.json?.image_url || "");

      const fromList = await fetchJson(baseUrl, "/api/designs");
      assert.equal(fromList.response.status, 200);
      const found = Array.isArray(fromList.json)
        ? fromList.json.find((entry: any) => Number(entry?.id || 0) === designId)
        : null;
      assert.ok(found, "manual upload should appear in /api/designs");
      assert.equal(found?.status, "pending");
      assert.equal(found?.keyword_id, null);
    });

    const row = db.prepare("SELECT image_url, exported_path, status FROM designs WHERE id = ?").get(designId) as any;
    assert.equal(row?.status, "pending");
    assert.equal(row?.exported_path ?? null, null);
    assert.equal(row?.image_url, storedImageUrl);
    if (storedImageUrl) {
      const fileName = path.basename(storedImageUrl);
      assert.ok(fs.existsSync(path.join(uploadsDir, fileName)), `expected uploaded file ${fileName} to exist`);
    }
  } finally {
    if (designId) {
      const row = db.prepare("SELECT image_url, exported_path FROM designs WHERE id = ?").get(designId) as any;
      storedImageUrl = row?.image_url || storedImageUrl;
      storedExportPath = row?.exported_path || storedExportPath;
      db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    }
    if (storedImageUrl) {
      const generatedPath = path.join(uploadsDir, path.basename(storedImageUrl));
      if (fs.existsSync(generatedPath)) fs.unlinkSync(generatedPath);
    }
    if (storedExportPath && fs.existsSync(storedExportPath)) {
      fs.unlinkSync(storedExportPath);
    }
  }
}

async function testApiManualUploadApprovalFlowsIntoPublishedDesigns() {
  let designId: number | null = null;
  let generatedImageUrl: string | null = null;
  let approvedImageUrl: string | null = null;
  let exportedPath: string | null = null;

  try {
    const imageBase64 = await buildManualUploadTestImageBase64();

    await withTestServer(async (baseUrl) => {
      const uploaded = await fetchJson(baseUrl, "/api/designs/manual-upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: "manual_approve_test_design.png",
          imageBase64,
        }),
      });
      assert.equal(uploaded.response.status, 200);
      designId = Number(uploaded.json?.id || 0);
      generatedImageUrl = String(uploaded.json?.image_url || "");

      const approved = await fetchJson(baseUrl, `/api/designs/${designId}/approve`, {
        method: "POST",
      });
      assert.equal(approved.response.status, 200);
      assert.equal(approved.json?.success, true);

      // /api/designs/published is the "actually published to Printify" history list now.
      // To verify an approved manual upload is in the gallery (without a Printify job),
      // query the broader /api/designs list — that's the correct contract for "this
      // design is visible in the gallery as approved".
      const galleryDesigns = await fetchJson(baseUrl, "/api/designs");
      assert.equal(galleryDesigns.response.status, 200);
      const found = Array.isArray(galleryDesigns.json)
        ? galleryDesigns.json.find((entry: any) => Number(entry?.id || 0) === designId)
        : null;
      assert.ok(found, "approved manual upload should appear in the designs gallery");
      assert.match(String(found?.image_url || ""), /^\/approved\//i);
      approvedImageUrl = String(found?.image_url || "");

      // The new /api/designs/published endpoint should NOT return designs that have
      // never been published to Printify. A freshly-approved manual upload has no
      // printify_jobs row, so it must not appear here.
      const published = await fetchJson(baseUrl, "/api/designs/published");
      assert.equal(published.response.status, 200);
      const publishedFound = Array.isArray(published.json?.designs)
        ? published.json.designs.find((entry: any) => Number(entry?.id || 0) === designId)
        : null;
      assert.equal(publishedFound, undefined, "approved-but-unpublished manual upload must NOT appear in /designs/published");
    });

    const row = db.prepare("SELECT status, exported_path, image_url FROM designs WHERE id = ?").get(designId) as any;
    assert.equal(row?.status, "approved");
    assert.ok(String(row?.exported_path || "").trim().length > 0, "approved manual upload should persist exported_path");
    assert.match(String(row?.image_url || ""), /^\/approved\//i);
    exportedPath = row?.exported_path || null;
  } finally {
    if (designId) {
      const row = db.prepare("SELECT image_url, exported_path FROM designs WHERE id = ?").get(designId) as any;
      approvedImageUrl = row?.image_url || approvedImageUrl;
      exportedPath = row?.exported_path || exportedPath;
      db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    }
    if (generatedImageUrl) {
      const generatedPath = path.join(uploadsDir, path.basename(generatedImageUrl));
      if (fs.existsSync(generatedPath)) fs.unlinkSync(generatedPath);
    }
    if (approvedImageUrl) {
      const approvedPath = path.join(approvedDesignsDir, path.basename(approvedImageUrl));
      if (fs.existsSync(approvedPath)) fs.unlinkSync(approvedPath);
    }
    if (exportedPath && fs.existsSync(exportedPath)) {
      fs.unlinkSync(exportedPath);
    }
  }
}

// Phase 3.1 — canonicalizeSloganForDedupe is the contract that schema
// migration, POST /designs, and generateIdeas all share. It must be
// deterministic and unicode-safe, and must return "" for empty inputs so
// callers can opt out of dedupe.
function testCanonicalizeSloganForDedupeIsStable() {
  // Lowercase + punctuation stripped + whitespace collapsed.
  assert.equal(canonicalizeSloganForDedupe("Empty Nest. Full Passport."), "empty nest full passport");
  assert.equal(canonicalizeSloganForDedupe("Empty Nest!  Full Passport!"), "empty nest full passport");
  assert.equal(canonicalizeSloganForDedupe("EMPTY  NEST   FULL\tPASSPORT"), "empty nest full passport");
  // Apostrophes / quotes stripped, but identity preserved.
  assert.equal(canonicalizeSloganForDedupe("Quiet Please. (I'm Retired)."), "quiet please i m retired");
  // Same canonical for two slight wording differences.
  assert.equal(
    canonicalizeSloganForDedupe("Warning: Retired Librarian. May Shush."),
    canonicalizeSloganForDedupe("warning retired librarian may shush"),
  );
  // Empty / null inputs return empty string so callers can skip dedupe.
  assert.equal(canonicalizeSloganForDedupe(""), "");
  assert.equal(canonicalizeSloganForDedupe(null), "");
  assert.equal(canonicalizeSloganForDedupe(undefined), "");
  // Non-ASCII letters preserved (unicode-aware).
  assert.equal(canonicalizeSloganForDedupe("Café Crémé!"), "café crémé");
}

// Phase 3.2 — POST /designs blocks duplicate slogans inside the same trend
// and returns a structured success-skipped response (NOT a 4xx error).
async function testApiDesignSaveDedupesWithinTrend() {
  const marker = `dedupe-trend-${Date.now()}`;
  let trendId: number | null = null;
  let keywordA: number | null = null;
  let keywordB: number | null = null;
  let firstDesignId: number | null = null;

  try {
    trendId = Number(db.prepare(`
      INSERT INTO trends (topic, canonical_topic, source, product_type, status)
      VALUES (?, ?, 'Unit Test', 't-shirt', 'approved')
    `).run(`Dedupe Trend ${marker}`, `dedupe trend ${marker}`).lastInsertRowid);

    keywordA = Number(db.prepare(`
      INSERT INTO keywords (
        trend_id, phrase, niche_branch, competition_level, demand_score, momentum_score,
        competition_score, opportunity_score, originality_score, trademark_risk, status
      ) VALUES (?, ?, ?, 'Low', 0.7, 0.7, 0.2, 0.8, 0.6, 'Low', 'approved')
    `).run(trendId, `keyword A ${marker}`, `branch a ${marker}`).lastInsertRowid);

    keywordB = Number(db.prepare(`
      INSERT INTO keywords (
        trend_id, phrase, niche_branch, competition_level, demand_score, momentum_score,
        competition_score, opportunity_score, originality_score, trademark_risk, status
      ) VALUES (?, ?, ?, 'Low', 0.7, 0.7, 0.2, 0.8, 0.6, 'Low', 'approved')
    `).run(trendId, `keyword B ${marker}`, `branch b ${marker}`).lastInsertRowid);

    await withTestServer(async (baseUrl) => {
      const slogan = `Empty Nest. Full Passport. ${marker}`;
      const firstSave = await fetchJson(baseUrl, "/api/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywordId: keywordA,
          idea: slogan,
          prompt: "Create a fresh design",
        }),
      });
      assert.equal(firstSave.response.status, 200);
      assert.ok(Number(firstSave.json?.id), "first save should return a design id");
      assert.notEqual(firstSave.json?.duplicate, true, "first save must not be flagged duplicate");
      firstDesignId = Number(firstSave.json?.id);

      // Second save: SAME canonical (same slogan with different punctuation),
      // DIFFERENT keyword inside the SAME trend. Must be deduped.
      const secondSave = await fetchJson(baseUrl, "/api/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywordId: keywordB,
          idea: `Empty Nest! Full Passport! ${marker}`,
          prompt: "Create a fresh design",
        }),
      });
      assert.equal(secondSave.response.status, 200, "duplicate must NOT be a 4xx error");
      assert.equal(secondSave.json?.success, true);
      assert.equal(secondSave.json?.duplicate, true);
      assert.equal(secondSave.json?.skipped, true);
      assert.equal(Number(secondSave.json?.existingId), firstDesignId);

      // Confirm only ONE row was actually inserted for this trend.
      const inserted = db.prepare(`
        SELECT d.id FROM designs d
        JOIN keywords k ON k.id = d.keyword_id
        WHERE k.trend_id = ? AND d.idea LIKE ?
      `).all(trendId, `%${marker}%`) as Array<{ id: number }>;
      assert.equal(inserted.length, 1, `expected 1 row for trend ${trendId}, got ${inserted.length}`);
    });
  } finally {
    if (firstDesignId) db.prepare("DELETE FROM designs WHERE id = ?").run(firstDesignId);
    if (keywordA) db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordA);
    if (keywordB) db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordB);
    if (trendId) db.prepare("DELETE FROM trends WHERE id = ?").run(trendId);
  }
}

// Phase 3.2 — across DIFFERENT trends, the same canonical must NOT dedupe.
// Two trends genuinely could land on a similar slogan; only within-trend
// duplicates indicate the bug we're fixing.
async function testApiDesignSaveDoesNotDedupeAcrossTrends() {
  const marker = `dedupe-cross-${Date.now()}`;
  let trendA: number | null = null;
  let trendB: number | null = null;
  let keywordA: number | null = null;
  let keywordB: number | null = null;
  let designA: number | null = null;
  let designB: number | null = null;

  try {
    trendA = Number(db.prepare(`
      INSERT INTO trends (topic, canonical_topic, source, product_type, status)
      VALUES (?, ?, 'Unit Test', 't-shirt', 'approved')
    `).run(`Cross Trend A ${marker}`, `cross trend a ${marker}`).lastInsertRowid);
    trendB = Number(db.prepare(`
      INSERT INTO trends (topic, canonical_topic, source, product_type, status)
      VALUES (?, ?, 'Unit Test', 't-shirt', 'approved')
    `).run(`Cross Trend B ${marker}`, `cross trend b ${marker}`).lastInsertRowid);

    keywordA = Number(db.prepare(`
      INSERT INTO keywords (
        trend_id, phrase, niche_branch, competition_level, demand_score, momentum_score,
        competition_score, opportunity_score, originality_score, trademark_risk, status
      ) VALUES (?, ?, ?, 'Low', 0.7, 0.7, 0.2, 0.8, 0.6, 'Low', 'approved')
    `).run(trendA, `kw A ${marker}`, `branch a ${marker}`).lastInsertRowid);
    keywordB = Number(db.prepare(`
      INSERT INTO keywords (
        trend_id, phrase, niche_branch, competition_level, demand_score, momentum_score,
        competition_score, opportunity_score, originality_score, trademark_risk, status
      ) VALUES (?, ?, ?, 'Low', 0.7, 0.7, 0.2, 0.8, 0.6, 'Low', 'approved')
    `).run(trendB, `kw B ${marker}`, `branch b ${marker}`).lastInsertRowid);

    await withTestServer(async (baseUrl) => {
      const slogan = `Cross Trend Slogan ${marker}`;
      const saveA = await fetchJson(baseUrl, "/api/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keywordId: keywordA, idea: slogan, prompt: "p" }),
      });
      assert.equal(saveA.response.status, 200);
      designA = Number(saveA.json?.id);

      const saveB = await fetchJson(baseUrl, "/api/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keywordId: keywordB, idea: slogan, prompt: "p" }),
      });
      assert.equal(saveB.response.status, 200);
      assert.notEqual(saveB.json?.duplicate, true, "different trend should NOT trigger dedupe");
      designB = Number(saveB.json?.id);
      assert.notEqual(designA, designB);
    });
  } finally {
    if (designA) db.prepare("DELETE FROM designs WHERE id = ?").run(designA);
    if (designB) db.prepare("DELETE FROM designs WHERE id = ?").run(designB);
    if (keywordA) db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordA);
    if (keywordB) db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordB);
    if (trendA) db.prepare("DELETE FROM trends WHERE id = ?").run(trendA);
    if (trendB) db.prepare("DELETE FROM trends WHERE id = ?").run(trendB);
  }
}

// Phase 4.4 — the critic prompt's blacklist text must be derived from the
// same source as the server-side AIISH_SLOGAN_PATTERNS regex list. If the
// rendered text drops a known pattern the systems are no longer aligned.
function testCriticBlacklistMatchesRankerSignals() {
  const text = getAiishSloganBlacklistPromptText();
  // Each rule should produce one bullet line.
  const bulletCount = text.split("\n").filter((line) => line.startsWith("- ")).length;
  assert.ok(bulletCount >= 14, `expected at least 14 blacklist bullets, got ${bulletCount}`);
  // A few load-bearing rules from production must show up by name.
  for (const phrase of [
    "Powered by",
    "Life is better with",
    "Born to",
    "Fueled by",
    "Warning:",
  ]) {
    assert.ok(
      text.toLowerCase().includes(phrase.toLowerCase()),
      `expected critic blacklist to mention "${phrase}", got:\n${text}`,
    );
  }
}

// Phase 4.2 — POST /designs accepts the new critic fields and persists them.
// Older callers that omit the fields keep working (everything stays null/0).
async function testApiDesignSaveCarriesCriticVerdictFields() {
  const marker = `critic-fields-${Date.now()}`;
  let trendId: number | null = null;
  let keywordId: number | null = null;
  let designId: number | null = null;

  try {
    trendId = Number(db.prepare(`
      INSERT INTO trends (topic, canonical_topic, source, product_type, status)
      VALUES (?, ?, 'Unit Test', 't-shirt', 'approved')
    `).run(`Critic Trend ${marker}`, `critic trend ${marker}`).lastInsertRowid);
    keywordId = Number(db.prepare(`
      INSERT INTO keywords (
        trend_id, phrase, niche_branch, competition_level, demand_score, momentum_score,
        competition_score, opportunity_score, originality_score, trademark_risk, status
      ) VALUES (?, ?, ?, 'Low', 0.7, 0.7, 0.2, 0.8, 0.6, 'Low', 'approved')
    `).run(trendId, `kw ${marker}`, `branch ${marker}`).lastInsertRowid);

    await withTestServer(async (baseUrl) => {
      const saved = await fetchJson(baseUrl, "/api/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywordId,
          idea: `Critic Verdict ${marker}`,
          prompt: "test prompt",
          // New Phase 4.2 fields:
          is_saturated: true,
          critic_improved_slogan: "A sharper slogan version",
          relatability_score: 0.82,
          wearability_score: 0.74,
          humor_naturalness_score: 0.66,
          instant_clarity_score: 0.91,
          competition_summary: "Crowded space, mostly low-review",
          selection_note: "Strong insider voice but saturated",
        }),
      });
      assert.equal(saved.response.status, 200);
      designId = Number(saved.json?.id);
    });

    const row = db.prepare(`
      SELECT is_saturated, critic_improved_slogan, relatability_score, wearability_score,
             humor_naturalness_score, instant_clarity_score, competition_summary, selection_note
      FROM designs WHERE id = ?
    `).get(designId) as any;

    assert.equal(Number(row?.is_saturated), 1);
    assert.equal(row?.critic_improved_slogan, "A sharper slogan version");
    assert.ok(Math.abs(Number(row?.relatability_score) - 0.82) < 1e-6);
    assert.ok(Math.abs(Number(row?.wearability_score) - 0.74) < 1e-6);
    assert.ok(Math.abs(Number(row?.humor_naturalness_score) - 0.66) < 1e-6);
    assert.ok(Math.abs(Number(row?.instant_clarity_score) - 0.91) < 1e-6);
    assert.match(String(row?.competition_summary || ""), /low-review/i);
    assert.match(String(row?.selection_note || ""), /saturated/i);
  } finally {
    if (designId) db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    if (keywordId) db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordId);
    if (trendId) db.prepare("DELETE FROM trends WHERE id = ?").run(trendId);
  }
}

// Phase 4.2 — older callers that omit the new fields must still work.
// Defaults: is_saturated -> 0, all other new fields -> NULL.
async function testApiDesignSaveDefaultsCriticFieldsToNullOrZero() {
  const marker = `critic-defaults-${Date.now()}`;
  let trendId: number | null = null;
  let keywordId: number | null = null;
  let designId: number | null = null;

  try {
    trendId = Number(db.prepare(`
      INSERT INTO trends (topic, canonical_topic, source, product_type, status)
      VALUES (?, ?, 'Unit Test', 't-shirt', 'approved')
    `).run(`Critic Default Trend ${marker}`, `critic default trend ${marker}`).lastInsertRowid);
    keywordId = Number(db.prepare(`
      INSERT INTO keywords (
        trend_id, phrase, niche_branch, competition_level, demand_score, momentum_score,
        competition_score, opportunity_score, originality_score, trademark_risk, status
      ) VALUES (?, ?, ?, 'Low', 0.7, 0.7, 0.2, 0.8, 0.6, 'Low', 'approved')
    `).run(trendId, `kw ${marker}`, `branch ${marker}`).lastInsertRowid);

    await withTestServer(async (baseUrl) => {
      const saved = await fetchJson(baseUrl, "/api/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywordId,
          idea: `Default Verdict ${marker}`,
          prompt: "test prompt",
          // No critic fields supplied at all (older API shape).
        }),
      });
      assert.equal(saved.response.status, 200);
      designId = Number(saved.json?.id);
    });

    const row = db.prepare(`
      SELECT is_saturated, critic_improved_slogan, relatability_score, wearability_score,
             humor_naturalness_score, instant_clarity_score, competition_summary, selection_note
      FROM designs WHERE id = ?
    `).get(designId) as any;

    assert.equal(Number(row?.is_saturated), 0, "is_saturated must default to 0");
    assert.equal(row?.critic_improved_slogan, null);
    assert.equal(row?.relatability_score, null);
    assert.equal(row?.wearability_score, null);
    assert.equal(row?.humor_naturalness_score, null);
    assert.equal(row?.instant_clarity_score, null);
    assert.equal(row?.competition_summary, null);
    assert.equal(row?.selection_note, null);
  } finally {
    if (designId) db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    if (keywordId) db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordId);
    if (trendId) db.prepare("DELETE FROM trends WHERE id = ?").run(trendId);
  }
}

// Phase 4.2 — the manual variant flow must carry the parent's critic verdict
// onto the new variant row so the verdict is consistent across the (slogan,
// style) pair. NOTE: this also confirms variant flow keeps working AT ALL,
// guarding against regressions to the variant route from earlier phases.
async function testApiDesignVariantCarriesParentCriticVerdict() {
  const marker = `variant-critic-${Date.now()}`;
  let trendId: number | null = null;
  let keywordId: number | null = null;
  let parentId: number | null = null;
  let variantId: number | null = null;

  try {
    trendId = Number(db.prepare(`
      INSERT INTO trends (topic, canonical_topic, source, product_type, status)
      VALUES (?, ?, 'Unit Test', 't-shirt', 'approved')
    `).run(`Variant Critic Trend ${marker}`, `variant critic trend ${marker}`).lastInsertRowid);
    keywordId = Number(db.prepare(`
      INSERT INTO keywords (
        trend_id, phrase, niche_branch, competition_level, demand_score, momentum_score,
        competition_score, opportunity_score, originality_score, trademark_risk, status
      ) VALUES (?, ?, ?, 'Low', 0.7, 0.7, 0.2, 0.8, 0.6, 'Low', 'approved')
    `).run(trendId, `kw ${marker}`, `branch ${marker}`).lastInsertRowid);

    await withTestServer(async (baseUrl) => {
      const parent = await fetchJson(baseUrl, "/api/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywordId,
          idea: `Variant Parent ${marker}`,
          prompt: "Parent design prompt for variant test",
          style: "Clean Typography",
          relatability_score: 0.71,
          wearability_score: 0.65,
          humor_naturalness_score: 0.5,
          instant_clarity_score: 0.8,
          competition_summary: "competition note",
          selection_note: "selection note",
          critic_improved_slogan: "improved slogan",
        }),
      });
      assert.equal(parent.response.status, 200);
      parentId = Number(parent.json?.id);

      const variant = await fetchJson(baseUrl, "/api/designs/variant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentId }),
      });
      assert.equal(variant.response.status, 200);
      variantId = Number(variant.json?.id);
      assert.ok(variantId && variantId !== parentId);
    });

    const variantRow = db.prepare(`
      SELECT is_saturated, critic_improved_slogan, relatability_score, wearability_score,
             humor_naturalness_score, instant_clarity_score, competition_summary, selection_note
      FROM designs WHERE id = ?
    `).get(variantId) as any;
    assert.ok(Math.abs(Number(variantRow?.relatability_score) - 0.71) < 1e-6, "variant should carry parent.relatability_score");
    assert.ok(Math.abs(Number(variantRow?.wearability_score) - 0.65) < 1e-6);
    assert.ok(Math.abs(Number(variantRow?.humor_naturalness_score) - 0.5) < 1e-6);
    assert.ok(Math.abs(Number(variantRow?.instant_clarity_score) - 0.8) < 1e-6);
    assert.equal(variantRow?.critic_improved_slogan, "improved slogan");
    assert.equal(variantRow?.competition_summary, "competition note");
    assert.equal(variantRow?.selection_note, "selection note");
  } finally {
    if (variantId) db.prepare("DELETE FROM designs WHERE id = ?").run(variantId);
    if (parentId) db.prepare("DELETE FROM designs WHERE id = ?").run(parentId);
    if (keywordId) db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordId);
    if (trendId) db.prepare("DELETE FROM trends WHERE id = ?").run(trendId);
  }
}

// Phase 3.2 — manual variant flow MUST keep working: a variant deliberately
// re-uses the parent slogan with a different style, and dedupe must not
// block that.
async function testApiDesignVariantStillCreatedDespiteSloganMatch() {
  const marker = `variant-${Date.now()}`;
  let trendId: number | null = null;
  let keywordId: number | null = null;
  let parentId: number | null = null;
  let variantId: number | null = null;

  try {
    trendId = Number(db.prepare(`
      INSERT INTO trends (topic, canonical_topic, source, product_type, status)
      VALUES (?, ?, 'Unit Test', 't-shirt', 'approved')
    `).run(`Variant Trend ${marker}`, `variant trend ${marker}`).lastInsertRowid);
    keywordId = Number(db.prepare(`
      INSERT INTO keywords (
        trend_id, phrase, niche_branch, competition_level, demand_score, momentum_score,
        competition_score, opportunity_score, originality_score, trademark_risk, status
      ) VALUES (?, ?, ?, 'Low', 0.7, 0.7, 0.2, 0.8, 0.6, 'Low', 'approved')
    `).run(trendId, `kw ${marker}`, `branch ${marker}`).lastInsertRowid);

    await withTestServer(async (baseUrl) => {
      const slogan = `Variant Slogan ${marker}`;
      const parent = await fetchJson(baseUrl, "/api/designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keywordId,
          idea: slogan,
          prompt: "Parent design prompt for variant test",
          style: "Clean Typography",
        }),
      });
      assert.equal(parent.response.status, 200);
      parentId = Number(parent.json?.id);
      assert.ok(parentId, "parent should be created");

      // Variant intentionally uses parent's slogan (canonical match!) but the
      // /designs/variant route MUST NOT trigger dedupe — variants are allowed
      // to share slogans across styles.
      const variant = await fetchJson(baseUrl, "/api/designs/variant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parentId }),
      });
      assert.equal(variant.response.status, 200, "variant route must succeed");
      assert.notEqual(variant.json?.duplicate, true, "variant must NOT be flagged duplicate");
      variantId = Number(variant.json?.id);
      assert.ok(variantId && variantId !== parentId, "variant should be a new row");

      // Both rows are in the DB and share canonical.
      const rows = db.prepare("SELECT id, slogan_canonical FROM designs WHERE id IN (?, ?)").all(parentId, variantId) as Array<{ id: number; slogan_canonical: string | null }>;
      assert.equal(rows.length, 2);
      assert.equal(rows[0].slogan_canonical, rows[1].slogan_canonical, "both rows should share canonical");
    });
  } finally {
    if (variantId) db.prepare("DELETE FROM designs WHERE id = ?").run(variantId);
    if (parentId) db.prepare("DELETE FROM designs WHERE id = ?").run(parentId);
    if (keywordId) db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordId);
    if (trendId) db.prepare("DELETE FROM trends WHERE id = ?").run(trendId);
  }
}

function testDbPersistenceRoundTripForTrendKeywordDesign() {
  const marker = `test-${Date.now()}`;
  let trendId: number | null = null;
  let keywordId: number | null = null;
  let designId: number | null = null;

  try {
    trendId = Number(db.prepare(`
      INSERT INTO trends (
        topic, canonical_topic, source, sell_reason, buyer_persona, sell_probability,
        signal_breakdown, demand_score, competition_score, momentum_score, opportunity_score,
        evidence_quality, source_count, merchability_score, expandability_score, topic_strength_score, risk_flags
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      `Route Test Topic ${marker}`,
      `route test topic ${marker}`,
      "Etsy, Google Trends",
      "Good micro-niche traction",
      "Gift buyers for hobbyists",
      81,
      JSON.stringify({ etsy_presence: "active" }),
      0.75,
      0.34,
      0.72,
      0.77,
      0.73,
      3,
      0.78,
      0.74,
      0.76,
      JSON.stringify(["low_ip_risk"])
    ).lastInsertRowid);

    keywordId = Number(db.prepare(`
      INSERT INTO keywords (
        trend_id, phrase, niche_branch, branch_family, commercial_angle, commercial_angle_reason,
        buyer_hook, competition_level, competition_reason, demand_score, momentum_score, competition_score,
        opportunity_score, branch_sellability_score, exploratory_flag, gifting_potential, best_design_angle, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved')
    `).run(
      trendId,
      `Route Test Phrase ${marker}`,
      "route test branch",
      "Gift Branch",
      "gifting",
      "Gift angle is strongest",
      "Gift buyers for niche hobbyists",
      "Low",
      "Few polished competitors",
      0.72,
      0.68,
      0.33,
      0.75,
      0.74,
      0,
      1,
      "Giftable pride angle"
    ).lastInsertRowid);

    designId = Number(db.prepare(`
      INSERT INTO designs (
        keyword_id, idea, niche_branch, commercial_angle, style, creative_direction,
        style_reason, prompt, status, originality_score, trademark_risk, critic_score,
        branch_family, buyer_hook, buyer_truth_used, humor_mechanism, purchase_reason, brief_score
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      keywordId,
      `Route Test Design ${marker}`,
      "route test branch",
      "gifting",
      "Clean Typography",
      "simple centered badge",
      "minimal and giftable",
      "Create a clean centered shirt graphic",
      0.61,
      "Low",
      0.66,
      "Gift Branch",
      "Gift buyers for niche hobbyists",
      "niche hobbyists want gifts that name their specific hobby identity",
      "giftable_identity",
      "gift buyers recognize this as a specific wearable hobby gift",
      0.74
    ).lastInsertRowid);

    const trend = db.prepare("SELECT topic, merchability_score, risk_flags FROM trends WHERE id = ?").get(trendId) as any;
    const keyword = db.prepare("SELECT phrase, branch_family, buyer_hook FROM keywords WHERE id = ?").get(keywordId) as any;
    const design = db.prepare("SELECT idea, branch_family, buyer_hook, buyer_truth_used, humor_mechanism, purchase_reason, brief_score FROM designs WHERE id = ?").get(designId) as any;

    assert.match(String(trend?.topic || ""), /Route Test Topic/);
    assert.equal(Number(trend?.merchability_score), 0.78);
    assert.match(String(keyword?.branch_family || ""), /Gift Branch/);
    assert.match(String(design?.buyer_hook || ""), /Gift buyers/i);
    assert.match(String(design?.buyer_truth_used || ""), /specific hobby identity/i);
    assert.equal(design?.humor_mechanism, "giftable_identity");
    assert.match(String(design?.purchase_reason || ""), /wearable hobby gift/i);
    assert.equal(Number(design?.brief_score), 0.74);
  } finally {
    if (designId) db.prepare("DELETE FROM designs WHERE id = ?").run(designId);
    if (keywordId) db.prepare("DELETE FROM keywords WHERE id = ?").run(keywordId);
    if (trendId) db.prepare("DELETE FROM trends WHERE id = ?").run(trendId);
  }
}

async function testApiValidationRejectsBadInput() {
  await withTestServer(async (baseUrl) => {
    const badKeywords = await fetchJson(baseUrl, "/api/generate/keywords", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const badDesign = await fetchJson(baseUrl, "/api/designs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keywordId: 1, idea: "Missing prompt" }),
    });

    assert.equal(badKeywords.response.status, 400);
    assert.match(String(badKeywords.json?.error || ""), /topic or topics is required/i);
    assert.equal(badDesign.response.status, 400);
    assert.match(String(badDesign.json?.error || ""), /keywordId, idea, and prompt are required/i);
  });
}

async function testLiveKeywordExpansionSmoke() {
  if (!runLiveKeywordSmoke) return;

  const marker = `live-smoke-${Date.now()}`;
  let trendId: number | null = null;

  try {
    trendId = Number(db.prepare(`
      INSERT INTO trends (
        topic, canonical_topic, source, sell_reason, buyer_persona, sell_probability,
        demand_score, competition_score, momentum_score, opportunity_score,
        signal_breakdown, deep_dive_evidence, visual_style_guide,
        evidence_quality, source_count, merchability_score, expandability_score,
        topic_strength_score, risk_flags
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "Pickleball Obsessed Mom",
      "pickleball obsessed mom",
      "Amazon, Etsy, Google Trends",
      "Strong identity and gifting lane for pickleball moms that can branch into humor, retro, gift, and club ideas.",
      "Weekend moms who love pickleball and gift buyers shopping for them",
      84,
      0.81,
      0.34,
      0.72,
      0.78,
      JSON.stringify({
        amazon_demand: "Search demand is visible across Amazon apparel suggestions for pickleball moms and funny player gifts.",
        etsy_presence: "Etsy shows multiple gift and mom-life variations in apparel.",
        google_trends: "Pickleball interest remains elevated and stable.",
        social_velocity: "Mom-focused pickleball humor and lifestyle clips keep appearing on short-form social.",
      }),
      JSON.stringify({
        amazon: "Buyer phrasing often includes pickleball mom, funny pickleball mom, and gift for pickleball player mom.",
        etsy: "Gift-led and retro-style pickleball mom phrases are common.",
        social: "Humor and belonging messaging both show up.",
        google_trends: "Interest stays commercially useful.",
      }),
      JSON.stringify({
        typography: "clean retro varsity mix",
        colors: ["green", "cream", "pink"],
        composition: "center chest typography with optional icon",
        graphics: "paddle, ball, spark, smile accents",
        overall_vibe: "wearable and giftable",
      }),
      0.82,
      4,
      0.79,
      0.73,
      0.77,
      JSON.stringify(["low_ip_risk"])
    ).lastInsertRowid);

    await withTestServer(async (baseUrl) => {
      const keywordGen = await fetchJson(baseUrl, "/api/generate/keywords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: "Pickleball Obsessed Mom",
          trendId,
        }),
        signal: AbortSignal.timeout(240000),
      });

      const phrases = Array.isArray(keywordGen.json?.phrases) ? keywordGen.json.phrases : [];
      const assessment = String(keywordGen.json?.assessment?.state || "");

      assert.equal(keywordGen.response.status, 200);
      assert.ok(phrases.length >= 8, `expected at least 8 live keyword phrases, got ${phrases.length}`);
      assert.notEqual(assessment, "thin");
      assert.ok(
        phrases.some((item: any) => /gift/i.test(String(item?.phrase || ""))) &&
        phrases.some((item: any) => /funny|retro|club|life/i.test(String(item?.phrase || ""))),
        "expected live keyword batch to cover multiple shopper branches"
      );
    });
  } finally {
    if (trendId) {
      db.prepare("DELETE FROM keywords WHERE trend_id = ?").run(trendId);
      db.prepare("DELETE FROM trends WHERE id = ?").run(trendId);
    }
  }
}

type TestFn = () => void | Promise<void>;

const tests: Array<[string, TestFn]> = [
  ["clearBrightBackgroundThreshold", testClearBrightBackgroundThreshold],
  ["generationCleanupRemovesWhiteButKeepsInteriorLightDetail", testGenerationCleanupRemovesWhiteButKeepsInteriorLightDetail],
  ["generatedJpegNormalizesToPng", testGeneratedJpegNormalizesToPng],
  ["solidWhiteGenerationModeKeepsOpaqueBackground", testSolidWhiteGenerationModeKeepsOpaqueBackground],
  ["backgroundEditorUtils", testBackgroundEditorUtils],
  ["backgroundEditorAlgorithmsRefineAndHalo", testBackgroundEditorAlgorithmsRefineAndHalo],
  ["backgroundEditorAlgorithmsProtectionTools", testBackgroundEditorAlgorithmsProtectionTools],
  ["backgroundEditorExportScale", testBackgroundEditorExportScale],
  ["clearEdgeConnectedBackground", testClearEdgeConnectedBackground],
  ["protectedBackgroundMask", testProtectedBackgroundMask],
  ["resolveTemplateCost", testResolveTemplateCost],
  ["calculateVariantPrice", testCalculateVariantPrice],
  ["automationSettingsNormalizeSafely", testAutomationSettingsNormalizeSafely],
  ["automationTargetHelpersRespectQualityMode", testAutomationTargetHelpersRespectQualityMode],
  ["automationImageHeadroomUsesReadyImagesInQualityMode", testAutomationImageHeadroomUsesReadyImagesInQualityMode],
  ["automationImageTimeoutCoversQualityGateWindow", testAutomationImageTimeoutCoversQualityGateWindow],
  ["bulkImageGenerationQueueCancelsBeforeNextChunk", testBulkImageGenerationQueueCancelsBeforeNextChunk],
  ["bulkImageGenerationQueueFinishesStartedChunk", testBulkImageGenerationQueueFinishesStartedChunk],
  ["bulkImageGenerationSelectionSummaryAndConcurrency", testBulkImageGenerationSelectionSummaryAndConcurrency],
  ["automationTrendRankingPrefersBuyerWorldOverMetaTopic", testAutomationTrendRankingPrefersBuyerWorldOverMetaTopic],
  ["trendMerchBriefFallbackStaysStructured", testTrendMerchBriefFallbackStaysStructured],
  ["trendMerchBriefFallbackIsRetryable", testTrendMerchBriefFallbackIsRetryable],
  ["trendMerchBriefParseAndPromptBlock", testTrendMerchBriefParseAndPromptBlock],
  ["trendMerchBriefInvalidRecommendedStyleIsDropped", testTrendMerchBriefInvalidRecommendedStyleIsDropped],
  ["trendMerchBriefRecommendsTierOneStyles", testTrendMerchBriefRecommendsTierOneStyles],
  ["validateCoreBuyerWorldRejectsBrokenShapes", testValidateCoreBuyerWorldRejectsBrokenShapes],
  ["validateCoreBuyerWorldAcceptsCleanShapes", testValidateCoreBuyerWorldAcceptsCleanShapes],
  ["validateCoreBuyerWorldHandlesBoundaryInputs", testValidateCoreBuyerWorldHandlesBoundaryInputs],
  ["fallbackBriefProducesCleanCoreBuyerWorldForBrokenInputs", testFallbackBriefProducesCleanCoreBuyerWorldForBrokenInputs],
  ["fallbackBriefPreservesCoreBuyerWorldOnGoodTopics", testFallbackBriefPreservesCoreBuyerWorldOnGoodTopics],
  ["topicSimilarityHandlesCommonShapes", testTopicSimilarityHandlesCommonShapes],
  ["topicSimilarityCatchesShortenedHeadRephrasings", testTopicSimilarityCatchesShortenedHeadRephrasings],
  ["matchAiBriefItemsToInputsClaimsBestExactlyOnce", testMatchAiBriefItemsToInputsClaimsBestExactlyOnce],
  ["matchAiBriefItemsToInputsReturnsNullBelowThreshold", testMatchAiBriefItemsToInputsReturnsNullBelowThreshold],
  ["matchAiBriefItemsToInputsCatchesShortenedHeadRephrases", testMatchAiBriefItemsToInputsCatchesShortenedHeadRephrases],
  ["matchAiBriefItemsToInputsHandlesFewerOrEmptyAiResponses", testMatchAiBriefItemsToInputsHandlesFewerOrEmptyAiResponses],
  ["detectPoisonedBriefContentFlagsKnownTemplates", testDetectPoisonedBriefContentFlagsKnownTemplates],
  ["detectPoisonedBriefContentAcceptsRealOutput", testDetectPoisonedBriefContentAcceptsRealOutput],
  ["detectPoisonedBriefContentHandlesEmptyAndMissingFields", testDetectPoisonedBriefContentHandlesEmptyAndMissingFields],
  ["pipelineTelemetrySummaryTracksFallbackRate", testPipelineTelemetrySummaryTracksFallbackRate],
  ["printifyDesignDataBackfillsTrendProductType", testPrintifyDesignDataBackfillsTrendProductType],
  ["normalizePrintifyMockups", testNormalizePrintifyMockups],
  ["selectDefaultVariantIdFromMockups", testSelectDefaultVariantIdFromMockups],
  ["automationTrendPlanPreservesManualUploadStatus", testAutomationTrendPlanPreservesManualUploadStatus],
  ["resolvePublishPlacementConfigUsesCompositionIntent", testResolvePublishPlacementConfigUsesCompositionIntent],
  ["commercialAngleNormalization", testCommercialAngleNormalization],
  ["normalizeBuyerPersonaStructured", testNormalizeBuyerPersonaStructured],
  ["normalizeTrendRecordCarriesMerchBrief", testNormalizeTrendRecordCarriesMerchBrief],
  ["normalizeResearchSourceLabel", testNormalizeResearchSourceLabel],
  ["assessTopicQualityPrefersMerchableTopics", testAssessTopicQualityPrefersMerchableTopics],
  ["computeEvidenceQualityRewardsCoverage", testComputeEvidenceQualityRewardsCoverage],
  ["broadScanSellProbabilitySeparatesStrongAndWeak", testBroadScanSellProbabilitySeparatesStrongAndWeak],
  ["assessTrendBatchRequestsRefillForThinBatch", testAssessTrendBatchRequestsRefillForThinBatch],
  ["lowResultTrendRescueDecision", testLowResultTrendRescueDecision],
  ["broadScanRecoverableErrorsAreClassifiedForCircuitBreaker", testBroadScanRecoverableErrorsAreClassifiedForCircuitBreaker],
  ["validateTopicGrammarBlocksOnlyClearSentences", testValidateTopicGrammarBlocksOnlyClearSentences],
  ["validateTopicGrammarWarnsOnSloganShapesWithoutBlocking", testValidateTopicGrammarWarnsOnSloganShapesWithoutBlocking],
  ["validateTopicGrammarAcceptsCleanNounPhrases", testValidateTopicGrammarAcceptsCleanNounPhrases],
  ["merchBriefChunkingCapsBatchSize", testMerchBriefChunkingCapsBatchSize],
  ["topicFreshnessProfilePenalizesOverusedBuyerWorlds", testTopicFreshnessProfilePenalizesOverusedBuyerWorlds],
  ["keywordExpansionReadinessPrefersBuyerWorldTopics", testKeywordExpansionReadinessPrefersBuyerWorldTopics],
  ["keywordExpansionReadinessPenalizesPhraseShapedTopics", testKeywordExpansionReadinessPenalizesPhraseShapedTopics],
  ["genericInterestWorldPatternsStayMerchable", testGenericInterestWorldPatternsStayMerchable],
  ["legacyTrendQualificationAndNormalization", testLegacyTrendQualificationAndNormalization],
  ["normalizeFreeTextAndBrandRisk", testNormalizeFreeTextAndBrandRisk],
  ["diversifyKeywordOrderPrefersNewBranches", testDiversifyKeywordOrderPrefersNewBranches],
  ["normalizeKeywordRecordBackfillsLegacyFields", testNormalizeKeywordRecordBackfillsLegacyFields],
  ["normalizeKeywordRecordCarriesTrendMerchBriefSnapshot", testNormalizeKeywordRecordCarriesTrendMerchBriefSnapshot],
  ["assessKeywordBatchRequestsRefillForThinBatch", testAssessKeywordBatchRequestsRefillForThinBatch],
  ["ideaSortScorePenalizesRisk", testIdeaSortScorePenalizesRisk],
  ["rankWeightsPreferHumorAndBuyerTruthOverGenericRelatability", testRankWeightsPreferHumorAndBuyerTruthOverGenericRelatability],
  ["rankWeightsRewardOriginalityMoreThanV1", testRankWeightsRewardOriginalityMoreThanV1],
  ["textRenderReadinessPrefersCompactHooks", testTextRenderReadinessPrefersCompactHooks],
  ["textRenderReadinessPenalizesExplanationHooks", testTextRenderReadinessPenalizesExplanationHooks],
  ["relatabilityAndWearabilityPreferBuyerClearIdeas", testRelatabilityAndWearabilityPreferBuyerClearIdeas],
  ["normalizeBriefAndFallbackBriefs", testNormalizeBriefAndFallbackBriefs],
  ["enrichIdeaWithMatchedBriefCarriesCommercialSignals", testEnrichIdeaWithMatchedBriefCarriesCommercialSignals],
  ["assessIdeaBatchMarksThinSets", testAssessIdeaBatchMarksThinSets],
  ["searchTopicNormalizationAndTargetExpansion", testSearchTopicNormalizationAndTargetExpansion],
  ["productProfilesNormalizeAndExpandSafely", testProductProfilesNormalizeAndExpandSafely],
  ["productAwarePromptsStaySharedButSpecific", testProductAwarePromptsStaySharedButSpecific],
  ["commercialBriefPromptTightensDirectionAndVisualRules", testCommercialBriefPromptTightensDirectionAndVisualRules],
  ["imagePromptVariantsCarryMerchVisualContext", testImagePromptVariantsCarryMerchVisualContext],
  ["imagePromptVariantsCarryCommercialSignalBlocks", testImagePromptVariantsCarryCommercialSignalBlocks],
  ["compactImagePromptModeKeepsCoreRequirementsReadable", testCompactImagePromptModeKeepsCoreRequirementsReadable],
  ["compactPromptSanitizesBuyerContextAndAvoidsClippedFragments", testCompactPromptSanitizesBuyerContextAndAvoidsClippedFragments],
  ["compactPromptAddsShortStyleCorrectionWithoutBloating", testCompactPromptAddsShortStyleCorrectionWithoutBloating],
  ["compactPromptNormalizesBuyerNoiseAndHumorTaxonomy", testCompactPromptNormalizesBuyerNoiseAndHumorTaxonomy],
  ["ideaGenerationPromptRejectsExplanationHeavyJokes", testIdeaGenerationPromptRejectsExplanationHeavyJokes],
  ["resolveCreativeIdeaPromptContextPrefersHumanAnchorOverWeakSearchPhrase", testResolveCreativeIdeaPromptContextPrefersHumanAnchorOverWeakSearchPhrase],
  ["buildPromptAddsAngleExecutionRules", testBuildPromptAddsAngleExecutionRules],
  ["buildPromptSupportsTierOneStyles", testBuildPromptSupportsTierOneStyles],
  ["imageExecutionPlanAddsMerchGuardrails", testImageExecutionPlanAddsMerchGuardrails],
  ["imageExecutionPlanAddsTierOneGuardrails", testImageExecutionPlanAddsTierOneGuardrails],
  ["imageExecutionPlanAddsLegacyStyleGuardrails", testImageExecutionPlanAddsLegacyStyleGuardrails],
  ["imageExecutionPlanUsesSpecificMismatchReasons", testImageExecutionPlanUsesSpecificMismatchReasons],
  ["computeStyleFitScorePrefersTierOneMatches", testComputeStyleFitScorePrefersTierOneMatches],
  ["imageQualityReviewFlagsOutlineHeavyWeakMerch", testImageQualityReviewFlagsOutlineHeavyWeakMerch],
  ["imageQualityReviewAcceptsBoldFilledMerch", testImageQualityReviewAcceptsBoldFilledMerch],
  ["imageQualityReviewFlagsGarmentMockupLikeOutput", testImageQualityReviewFlagsGarmentMockupLikeOutput],
  ["imageQualityReviewFlagsRepeatedCopyClutter", testImageQualityReviewFlagsRepeatedCopyClutter],
  ["visionGatePureVerdictHelpersStayNonDestructive", testVisionGatePureVerdictHelpersStayNonDestructive],
  ["keywordExpansionGuidanceBuildsBuyerWorldBranches", testKeywordExpansionGuidanceBuildsBuyerWorldBranches],
  ["keywordExpansionGuidanceDropsNarrowPhraseNoise", testKeywordExpansionGuidanceDropsNarrowPhraseNoise],
  ["keywordExpansionGuidanceUsesBuyerWorldForPhraseTopics", testKeywordExpansionGuidanceUsesBuyerWorldForPhraseTopics],
  ["keywordExpansionGuidanceUsesMerchBriefSeedsAndLanes", testKeywordExpansionGuidanceUsesMerchBriefSeedsAndLanes],
  ["keywordExpansionGuidanceCarriesCommercialSignals", testKeywordExpansionGuidanceCarriesCommercialSignals],
  ["synthesizeCoverageKeywordFallbacksFillsMissingBranches", testSynthesizeCoverageKeywordFallbacksFillsMissingBranches],
  ["formatCoverageBucketsForPromptOmitsAnchors", testFormatCoverageBucketsForPromptOmitsAnchors],
  ["isPoisonedKeywordPhraseFlagsBrokenMarkers", testIsPoisonedKeywordPhraseFlagsBrokenMarkers],
  ["isPoisonedKeywordPhraseAcceptsCleanPhrases", testIsPoisonedKeywordPhraseAcceptsCleanPhrases],
  ["synthesizeCoverageKeywordFallbacksTagsRowsAsSynthetic", testSynthesizeCoverageKeywordFallbacksTagsRowsAsSynthetic],
  ["weakCreativeSeedKeywordFlagsSyntheticAndTemplateBranches", testWeakCreativeSeedKeywordFlagsSyntheticAndTemplateBranches],
  ["normalizeKeywordRecordMarksWeakCreativeSeed", testNormalizeKeywordRecordMarksWeakCreativeSeed],
  ["keywordCardPresentationDemotesWeakCreativeSeed", testKeywordCardPresentationDemotesWeakCreativeSeed],
  ["deriveShopperSearchRootKeepsShortBuyerWorldsAndShortensLongOnes", testDeriveShopperSearchRootKeepsShortBuyerWorldsAndShortensLongOnes],
  ["buildKeywordCoverageBucketsAvoidsLongBuyerWorldInTemplates", testBuildKeywordCoverageBucketsAvoidsLongBuyerWorldInTemplates],
  ["syntheticFallbackOnLongBuyerWorldIsCleanAndTagged", testSyntheticFallbackOnLongBuyerWorldIsCleanAndTagged],
  ["normalizeKeywordCandidatesRejectsPoisonedPhrases", testNormalizeKeywordCandidatesRejectsPoisonedPhrases],
  ["recoverableKeywordFallbackBuildsUsableBatch", testRecoverableKeywordFallbackBuildsUsableBatch],
  ["curateKeywordBatchForQualityPrioritizesCoverage", testCurateKeywordBatchForQualityPrioritizesCoverage],
  ["curateKeywordBatchForQualityPrioritizesSupportedHumorBranches", testCurateKeywordBatchForQualityPrioritizesSupportedHumorBranches],
  ["dedupeTopicListRemovesDuplicatesAndCaps", testDedupeTopicListRemovesDuplicatesAndCaps],
  ["selectBestTrendResultsKeepsStrongestTen", testSelectBestTrendResultsKeepsStrongestTen],
  ["selectBestTrendResultsPrefersBranchableBuyerWorlds", testSelectBestTrendResultsPrefersBranchableBuyerWorlds],
  ["marketUiNormalizersAndPresentation", testMarketUiNormalizersAndPresentation],
  ["safeJsonParseRecoversStructuredResponses", testSafeJsonParseRecoversStructuredResponses],
  ["withRetryCustomDelayOnlyRunsOncePerAttempt", testWithRetryCustomDelayOnlyRunsOncePerAttempt],
  ["withRetryDoesNotRetryClient4xx", testWithRetryDoesNotRetryClient4xx],
  ["fetchWithRetryWaitsForAiStudioBootPlaceholder", testFetchWithRetryWaitsForAiStudioBootPlaceholder],
  ["printifyRouteJsonHelpers", testPrintifyRouteJsonHelpers],
  ["submitImageBatchJobUsesSelectedModelResource", testSubmitImageBatchJobUsesSelectedModelResource],
  ["submitImageBatchJobFallsBackToLegacyEnvelopeWhenOfficialRejected", testSubmitImageBatchJobFallsBackToLegacyEnvelopeWhenOfficialRejected],
  ["pollBatchJobParsesInlineResponses", testPollBatchJobParsesInlineResponses],
  ["pollBatchJobDownloadsFileBackedResults", testPollBatchJobDownloadsFileBackedResults],
  ["thumbnailHelpersResolveGeneratedAndApprovedFiles", testThumbnailHelpersResolveGeneratedAndApprovedFiles],
  ["backupHelpersSupportLegacyCompatibility", testBackupHelpersSupportLegacyCompatibility],
  ["backupHelpersIncludeExternalApiKeys", testBackupHelpersIncludeExternalApiKeys],
  ["fullResetPreviewHelpersStaySafe", testFullResetPreviewHelpersStaySafe],
  ["inspireHelpersNormalizeAndScoreSafely", testInspireHelpersNormalizeAndScoreSafely],
  ["reconcileInspireIdeasWithCompletedBatchDesigns", testReconcileInspireIdeasWithCompletedBatchDesigns],
  ["imageGenerationContextBackfillsKeywordMetadata", testImageGenerationContextBackfillsKeywordMetadata],
  ["compactPromptPreviewCarriesStoredMerchBriefSignal", testCompactPromptPreviewCarriesStoredMerchBriefSignal],
  ["ensureInspireKeywordContextPersistsBranchMetadata", testEnsureInspireKeywordContextPersistsBranchMetadata],
  ["resolveInspireApprovedPathsRespectsGeneratedAndApprovedSources", testResolveInspireApprovedPathsRespectsGeneratedAndApprovedSources],
  ["geminiKeyHelpersClassifySafely", testGeminiKeyHelpersClassifySafely],
  ["storeSortersFavorCommerciallyStrongerRecords", testStoreSortersFavorCommerciallyStrongerRecords],
  ["rankIdeaCandidatesUsesSharedArchitectureScoring", testRankIdeaCandidatesUsesSharedArchitectureScoring],
  ["rankIdeaCandidatesPenalizesObservedMerchTemplates", testRankIdeaCandidatesPenalizesObservedMerchTemplates],
  ["rankIdeaCandidatesPenalizesSearchBranchLabelsAndVisualFiller", testRankIdeaCandidatesPenalizesSearchBranchLabelsAndVisualFiller],
  ["commercialSignalScoreRewardsBriefBackedIdeas", testCommercialSignalScoreRewardsBriefBackedIdeas],
  ["buyerTruthReadinessRewardsGroundedHumor", testBuyerTruthReadinessRewardsGroundedHumor],
  ["rankIdeaCandidatesPenalizesMissingBuyerTruthOnHumor", testRankIdeaCandidatesPenalizesMissingBuyerTruthOnHumor],
  ["assessIdeaBatchRetriesLowBuyerTruthFullBatch", testAssessIdeaBatchRetriesLowBuyerTruthFullBatch],
  ["rankIdeaCandidatesPenalizesSaturatedCriticSignals", testRankIdeaCandidatesPenalizesSaturatedCriticSignals],
  ["filterSaturatedIdeasDropsAndRecomputesAssessment", testFilterSaturatedIdeasDropsAndRecomputesAssessment],
  ["filterGenericMerchFillerIdeasDropsHardBannedFormulas", testFilterGenericMerchFillerIdeasDropsHardBannedFormulas],
  ["parsePersistedStorageValueHandlesCorruptJson", testParsePersistedStorageValueHandlesCorruptJson],
  ["inspectMerchBriefHealthDistinguishesCorruptionFromHonestFallbackPadding", testInspectMerchBriefHealthDistinguishesCorruptionFromHonestFallbackPadding],
  ["galleryDetailImageStateHandlesBrokenAndMissingPreviewSafely", testGalleryDetailImageStateHandlesBrokenAndMissingPreviewSafely],
  ["normalizeIdeaCandidatePrefersCleanerCriticSlogan", testNormalizeIdeaCandidatePrefersCleanerCriticSlogan],
  ["automationSelectedIdeaUsesSharedSloganChooser", testAutomationSelectedIdeaUsesSharedSloganChooser],
  ["automationSelectedIdeaIsIdempotentForNormalizedPayload", testAutomationSelectedIdeaIsIdempotentForNormalizedPayload],
  ["buyerWorldAnchorRewardsNicheLinkedSlogans", testBuyerWorldAnchorRewardsNicheLinkedSlogans],
  ["bestSellerTastePrefersWearableOverLiteralGiftCopy", testBestSellerTastePrefersWearableOverLiteralGiftCopy],
  ["instantClarityRewardsBuyerReadableIdeas", testInstantClarityRewardsBuyerReadableIdeas],
  ["inspectPrintifyTokenParsesJwtScopesAndExpiry", testInspectPrintifyTokenParsesJwtScopesAndExpiry],
  ["previewSmokeScriptDoesNotImportPrintifyService", testPreviewSmokeScriptDoesNotImportPrintifyService],
  ["resolvePreviewSmokeOptionsUsesBoundedDefaults", testResolvePreviewSmokeOptionsUsesBoundedDefaults],
  ["resolveIdeaReviewOptionsUsesSafeOverrides", testResolveIdeaReviewOptionsUsesSafeOverrides],
  ["ideaReviewMarkdownIncludesKeySections", testIdeaReviewMarkdownIncludesKeySections],
  ["resolveStoreIdForResultFallsBackToTemplateAndSingleStore", testResolveStoreIdForResultFallsBackToTemplateAndSingleStore],
  ["resolveScopedResultsUsesRequestedStoreAndTemplateScope", testResolveScopedResultsUsesRequestedStoreAndTemplateScope],
  ["buildPreviewSmokeCandidatesPrefersResolvableRecentJobs", testBuildPreviewSmokeCandidatesPrefersResolvableRecentJobs],
  ["resolveFullSmokeModeDefaultsToDeterministicCore", testResolveFullSmokeModeDefaultsToDeterministicCore],
  ["resolveFullSmokeModeEnablesOnlyRequestedLiveFlags", testResolveFullSmokeModeEnablesOnlyRequestedLiveFlags],
  ["seoIntentPackPrefersImageFactsAndCatalogMemory", testSeoIntentPackPrefersImageFactsAndCatalogMemory],
  ["resolveSeoProductContextPrefersTemplateProduct", testResolveSeoProductContextPrefersTemplateProduct],
  ["seoDesignFactsStayImageLedAndKeepTemplateAngle", testSeoDesignFactsStayImageLedAndKeepTemplateAngle],
  ["seoDesignFactsPreferVisionFactsWhenAvailable", testSeoDesignFactsPreferVisionFactsWhenAvailable],
  ["seoDesignFactsIgnoreFilenameAndManualUploadNoise", testSeoDesignFactsIgnoreFilenameAndManualUploadNoise],
  ["collectTemplateScopedPublishedSeoRowsUsesTemplateResults", testCollectTemplateScopedPublishedSeoRowsUsesTemplateResults],
  ["seoNormalizationRewritesCatalogDuplicateTitle", testSeoNormalizationRewritesCatalogDuplicateTitle],
  ["seoNormalizationKeepsTemplateSpecificProductLanguage", testSeoNormalizationKeepsTemplateSpecificProductLanguage],
  ["seoNormalizationRejectsShirtTermsForHoodies", testSeoNormalizationRejectsShirtTermsForHoodies],
  ["seoNormalizationSupportsMarketplacePolicies", testSeoNormalizationSupportsMarketplacePolicies],
  ["seoNormalizationCompactsRepetitiveAmazonTitle", testSeoNormalizationCompactsRepetitiveAmazonTitle],
  ["seoNormalizationRejectsRoboticAmazonSeoFallbacks", testSeoNormalizationRejectsRoboticAmazonSeoFallbacks],
  ["seoNormalizationKeepsEtsyPhraseLedAndNonRepetitive", testSeoNormalizationKeepsEtsyPhraseLedAndNonRepetitive],
  ["editableSeoOverridesValidateMarketplaceAndProductRules", testEditableSeoOverridesValidateMarketplaceAndProductRules],
  ["seoNormalizationDifferentiatesSiblingProducts", testSeoNormalizationDifferentiatesSiblingProducts],
  ["seoNormalizationKeepsPhraseLedFallbackOffAmazon", testSeoNormalizationKeepsPhraseLedFallbackOffAmazon],
  ["buildProductDescriptionEscapesHtmlAndUsesLists", testBuildProductDescriptionEscapesHtmlAndUsesLists],
  ["seoNormalizationRepairsThinAiOutput", testSeoNormalizationRepairsThinAiOutput],
  ["apiSystemRoutesRespondSafely", testApiSystemRoutesRespondSafely],
  ["apiSettingsModeRoundTrip", testApiSettingsModeRoundTrip],
  ["seoPreviewCacheClearsOnSeoModelSave", testSeoPreviewCacheClearsOnSeoModelSave],
  ["apiPromptModeRoundTrip", testApiPromptModeRoundTrip],
  ["apiPrintifySafeModeRoundTripAndConfig", testApiPrintifySafeModeRoundTripAndConfig],
  ["apiPrintifyConfigAndTestExposeAuthDiagnostics", testApiPrintifyConfigAndTestExposeAuthDiagnostics],
  ["apiPrintifyDiagnosticsExposeAuthDiagnostics", testApiPrintifyDiagnosticsExposeAuthDiagnostics],
  ["apiPrintifyVariantsRouteUsesRequestedStoreAuthForEnrichment", testApiPrintifyVariantsRouteUsesRequestedStoreAuthForEnrichment],
  ["apiPrintifyMockupsRouteUsesRequestedStoreAuthForEnrichment", testApiPrintifyMockupsRouteUsesRequestedStoreAuthForEnrichment],
  ["buildConfigResponseValidatesStoresInParallel", testBuildConfigResponseValidatesStoresInParallel],
  ["apiCollectionRoutesReturnJson", testApiCollectionRoutesReturnJson],
  ["apiPrintifySeoPreviewRejectsBadTemplateId", testApiPrintifySeoPreviewRejectsBadTemplateId],
  ["apiPrintifyPreflightHonorsScopedStoreAndTemplateSelection", testApiPrintifyPreflightHonorsScopedStoreAndTemplateSelection],
  ["apiPrintifyPublishRouteCarriesScopedSelections", testApiPrintifyPublishRouteCarriesScopedSelections],
  ["apiPrintifyPublishSkipsAlreadySuccessfulTargets", testApiPrintifyPublishSkipsAlreadySuccessfulTargets],
  ["processPublishJobPersistsFanOutTemplateResults", testProcessPublishJobPersistsFanOutTemplateResults],
  ["processPublishJobSkipsPreviouslySuccessfulTemplateTargets", testProcessPublishJobSkipsPreviouslySuccessfulTemplateTargets],
  ["processPublishJobUsesQueuedSeoOverrideExactly", testProcessPublishJobUsesQueuedSeoOverrideExactly],
  ["apiAutomationStatusAndSettingsRoundTrip", testApiAutomationStatusAndSettingsRoundTrip],
  ["apiAutomationAllowsBlankSeedTopic", testApiAutomationAllowsBlankSeedTopic],
  ["apiAutomationRejectsIncompleteQualityTargetSettings", testApiAutomationRejectsIncompleteQualityTargetSettings],
  ["apiAutomationUseSelectedTrendsArmsSettings", testApiAutomationUseSelectedTrendsArmsSettings],
  ["apiBackupAndGuardRoutes", testApiBackupAndGuardRoutes],
  ["apiAiAccessRoutes", testApiAiAccessRoutes],
  ["externalApiRoutesProtectAndSeparateKeySurfaces", testExternalApiRoutesProtectAndSeparateKeySurfaces],
  ["apiFullResetPreviewAndGuard", testApiFullResetPreviewAndGuard],
  ["apiDesignSaveCarriesCompositionLayout", testApiDesignSaveCarriesCompositionLayout],
  ["apiManualUploadCreatesPendingDesign", testApiManualUploadCreatesPendingDesign],
  ["apiManualUploadApprovalFlowsIntoPublishedDesigns", testApiManualUploadApprovalFlowsIntoPublishedDesigns],
  ["canonicalizeSloganForDedupeIsStable", testCanonicalizeSloganForDedupeIsStable],
  ["apiDesignSaveDedupesWithinTrend", testApiDesignSaveDedupesWithinTrend],
  ["apiDesignSaveDoesNotDedupeAcrossTrends", testApiDesignSaveDoesNotDedupeAcrossTrends],
  ["apiDesignVariantStillCreatedDespiteSloganMatch", testApiDesignVariantStillCreatedDespiteSloganMatch],
  ["criticBlacklistMatchesRankerSignals", testCriticBlacklistMatchesRankerSignals],
  ["apiDesignSaveCarriesCriticVerdictFields", testApiDesignSaveCarriesCriticVerdictFields],
  ["apiDesignSaveDefaultsCriticFieldsToNullOrZero", testApiDesignSaveDefaultsCriticFieldsToNullOrZero],
  ["apiDesignVariantCarriesParentCriticVerdict", testApiDesignVariantCarriesParentCriticVerdict],
  ["dbPersistenceRoundTripForTrendKeywordDesign", testDbPersistenceRoundTripForTrendKeywordDesign],
  ["apiValidationRejectsBadInput", testApiValidationRejectsBadInput],
];

if (runLiveKeywordSmoke) {
  tests.push(["liveKeywordExpansionSmoke", testLiveKeywordExpansionSmoke]);
}

async function run() {
  let passed = 0;

  for (const [name, fn] of tests) {
    await fn();
    passed++;
    console.log(`PASS ${name}`);
  }

  console.log(`\n${passed}/${tests.length} tests passed`);
  process.exit(0);
}

run().catch((error) => {
  console.error("TEST FAILURE", error);
  process.exit(1);
});
