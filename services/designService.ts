import type { CommercialBrief } from "./designHelpers.ts";
import {
  buildCommercialBriefs as buildCommercialBriefsSupport,
  buildFallbackBriefs as buildFallbackBriefsSupport,
  normalizeBrief as normalizeBriefSupport,
} from "./design/briefBuilder.ts";
import { generateIdeas as generateIdeasSupport } from "./design/ideaGeneration.ts";
import { buildImagePromptVariants as buildImagePromptVariantsSupport } from "./design/imagePromptBuilder.ts";
import {
  appendRepairPrompt as appendRepairPromptSupport,
  buildFinalImagePromptPreview as buildFinalImagePromptPreviewSupport,
  deepCleanImage as deepCleanImageSupport,
  deepCleanImageByUrl as deepCleanImageByUrlSupport,
  exportApprovedDesign as exportApprovedDesignSupport,
  finalizeBatchImage as finalizeBatchImageSupport,
  generateImage as generateImageSupport,
  persistDesignImageOutcome as persistDesignImageOutcomeSupport,
  removeFileIfExists as removeFileIfExistsSupport,
  renderReviewedImageAttempt as renderReviewedImageAttemptSupport,
  resolveImageGenerationContext as resolveImageGenerationContextSupport,
  requestImagePng as requestImagePngSupport,
  serializeImageQualityReview as serializeImageQualityReviewSupport,
  submitImageBatch as submitImageBatchSupport,
} from "./design/imageWorkflow.ts";
import { getIdeaSortScore as getIdeaSortScoreHelper } from "./designHelpers.ts";
import { loadImageBufferFromUrl as loadImageBufferFromUrlSupport } from "./design/imageSupport.ts";
import type { ImageExecutionPlan, ImageQualityReview } from "./design/imageQuality.ts";
import type { PromptMode } from "../src/constants/promptModes.ts";

export class DesignService {
  static getIdeaSortScore(idea: any): number {
    return getIdeaSortScoreHelper(idea);
  }

  static buildImagePromptVariants(params: {
    prompt: string;
    styleGuide?: string;
    aspectRatio: string;
    productType?: string;
    slogan?: string;
    style?: string;
    niche?: string;
    nicheBranch?: string;
    buyerPersona?: string;
    creativeDirection?: string;
    compositionLayout?: string;
    refinementText?: string;
    visualLanes?: string[];
    humorAngles?: string[];
    emotionalHooks?: string[];
    commercialAngle?: string;
    usedStylesInRun?: string[];
    executionPlan?: ImageExecutionPlan;
    recommendedStyle?: string;
    primaryPhraseLane?: string;
    buyerRoleFocus?: string;
    copyGuardrails?: string[];
    visualAvoids?: string[];
    commercialAngleReason?: string;
    commercialMode?: string;
    humorMode?: string;
    humorIntensity?: "safe" | "strong" | "weird";
    buyerTension?: string;
    insiderTruth?: string;
    giftTrigger?: string;
    purchaseTrigger?: string;
    thumbnailHook?: string;
    shirtTest?: string;
    thumbnailTest?: string;
    visualMetaphor?: string;
    weirdnessCeiling?: string;
    buyerTruthUsed?: string;
    humorMechanism?: string;
    purchaseReason?: string;
    promptMode?: PromptMode;
  }) {
    return buildImagePromptVariantsSupport(params);
  }

  static normalizeBrief(brief: any, fallback: {
    niche: string;
    nicheBranch?: string | null;
    branchFamily?: string | null;
    commercialAngle?: string | null;
    secondaryCommercialAngle?: string | null;
    bestDesignAngle?: string | null;
    buyerPersona?: string | null;
    buyerHook?: string | null;
    branchSellabilityScore?: number | null;
    exploratoryFlag?: boolean | null;
  }): CommercialBrief {
    return normalizeBriefSupport(brief, fallback);
  }

  static buildFallbackBriefs(params: {
    niche: string;
    nicheBranch?: string | null;
    branchFamily?: string | null;
    commercialAngle?: string | null;
    secondaryCommercialAngle?: string | null;
    bestDesignAngle?: string | null;
    buyerPersona?: string | null;
    buyerHook?: string | null;
    branchSellabilityScore?: number | null;
    exploratoryFlag?: boolean | null;
    isGiftable?: boolean;
  }): CommercialBrief[] {
    return buildFallbackBriefsSupport(params);
  }

  static async buildCommercialBriefs(params: {
    ai: any;
    niche: string;
    productType?: string | null;
    nicheBranch?: string | null;
    branchFamily?: string | null;
    commercialAngle?: string | null;
    secondaryCommercialAngle?: string | null;
    bestDesignAngle?: string | null;
    buyerPersona?: string | null;
    buyerHook?: string | null;
    branchSellabilityScore?: number | null;
    exploratoryFlag?: boolean | null;
    competitionReason?: string | null;
    isGiftable?: boolean;
    marketData: string;
    trendContext: string;
  }) {
    return buildCommercialBriefsSupport(params);
  }

  static loadImageBufferFromUrl(imageUrl: string): Buffer | null {
    return loadImageBufferFromUrlSupport(imageUrl);
  }

  static serializeImageQualityReview(review: ImageQualityReview | null) {
    return serializeImageQualityReviewSupport(review);
  }

  static appendRepairPrompt(promptVariants: string[], rawPrompt: string, repairPrompt: string) {
    return appendRepairPromptSupport(promptVariants, rawPrompt, repairPrompt);
  }

  static async removeFileIfExists(filePath: string) {
    return removeFileIfExistsSupport(filePath);
  }

  static async requestImagePng(promptVariants: string[], rawPrompt: string, aspectRatio: string) {
    return requestImagePngSupport(promptVariants, rawPrompt, aspectRatio);
  }

  static async renderReviewedImageAttempt(context: any, promptVariants: string[], rawPrompt: string) {
    return renderReviewedImageAttemptSupport(context, promptVariants, rawPrompt);
  }

  static persistDesignImageOutcome(params: {
    designId: number;
    imageUrl: string | null;
    aspectRatio: string;
    review: ImageQualityReview | null;
    retryCount: number;
    status?: string;
    backgroundEditorApplied?: boolean;
  }) {
    return persistDesignImageOutcomeSupport(params);
  }

  static async exportApprovedDesign(designId: number) {
    return exportApprovedDesignSupport(designId);
  }

  static async generateIdeas(params: {
    keywordId?: number;
    niche: string;
    productType?: string;
    nicheBranch?: string;
    branchFamily?: string;
    buyerPersona?: string;
    buyerHook?: string;
    commercialAngle?: string;
    secondaryCommercialAngle?: string;
    commercialAngleReason?: string;
    bestDesignAngle?: string;
    branchSellabilityScore?: number;
    exploratoryFlag?: boolean;
    competitionReason?: string;
    isGiftable?: boolean;
    skipCriticResearch?: boolean;
    requestId?: string;
  }) {
    return generateIdeasSupport(params);
  }

  static resolveImageGenerationContext(params: any) {
    return resolveImageGenerationContextSupport(params);
  }

  static buildFinalImagePromptPreview(params: any) {
    return buildFinalImagePromptPreviewSupport(params);
  }

  static async generateImage(params: any) {
    return generateImageSupport(params);
  }

  static async submitImageBatch(params: any) {
    return submitImageBatchSupport(params);
  }

  static async finalizeBatchImage(
    batchJobDbId: number,
    designId: number,
    imageBase64: string,
    aspectRatio: string,
    displayNiche: string,
  ) {
    return finalizeBatchImageSupport(batchJobDbId, designId, imageBase64, aspectRatio, displayNiche);
  }

  static async deepCleanImage(designId: number) {
    return deepCleanImageSupport(designId);
  }

  static async deepCleanImageByUrl(imageUrl: string) {
    return deepCleanImageByUrlSupport(imageUrl);
  }
}
