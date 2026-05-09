import { Type } from "@google/genai";
import { canonicalizeSloganForDedupe, safeJsonParse } from "../utils.ts";
import { db } from "../db.ts";
import { log } from "../logger.ts";
import { callTextGemini } from "../gemini.ts";
import { normalizeUnitScore as normalizeScore } from "../normalize.ts";
import { styleNames } from "../../src/constants/styleGuide.ts";
import { getProductProfile } from "../../src/constants/productProfiles.ts";
import {
  getCommercialAngleLabel,
  inferCommercialAngleFromContext,
  normalizeCommercialAngle,
} from "../../src/constants/commercialAngles.ts";
import {
  buildPhraseFormulaMenuBlock,
  PHRASE_FORMULA_VARIETY_RULE,
} from "../../src/constants/phraseFormulas.ts";
import {
  BUYER_TRUTH_HUMOR_MECHANISM_IDS,
  buildIdeaMerchRulesBlock,
} from "../../src/constants/merchPromptRules.ts";
import {
  assessIdeaBatch as assessIdeaBatchHelper,
  computeHumorNaturalnessScore,
  computeInstantClarityScore,
  computeRelatabilityScore,
  computeWearabilityScore,
  getAiishSloganBlacklistPromptText,
  getIdeaSortScore as getIdeaSortScoreHelper,
  normalizeIdeaCandidate,
  rankIdeaCandidates,
} from "../designHelpers.ts";
import { buildCommercialBriefs as buildCommercialBriefsSupport } from "./briefBuilder.ts";
import { buildMerchBriefPromptBlock, parseTrendMerchBrief } from "../merchBrief.ts";
import { isWeakCreativeSeedKeyword, normalizeFreeText as normalizeKeywordFreeText } from "../keywordHelpers.ts";

const IDEA_CRITIC_TIMEOUT_MS = 45000;
const IDEA_GENERATION_TIMEOUT_MS = 210000;
const IDEA_CRITIC_BATCH_SIZE = 3;
const IDEA_CRITIC_BATCH_COOLDOWN_MS = 1200;

export function buildIdeaGenerationPrompt(params: {
  niche: string;
  creativeAnchor?: string;
  commercialSearchContext?: string;
  marketData: string;
  trendContext: string;
  productLabel: string;
  designGoal: string;
  visualGuidance: string;
  copyGuidance: string;
  briefSummary: string;
  competitionReason?: string | null;
  sloganShape?: string;
  briefAngleHint?: string;
  recentNicheStyles?: string[];
}) {
  const creativeAnchor = String(params.creativeAnchor || params.niche || "").trim() || params.niche;
  const commercialSearchContext = String(params.commercialSearchContext || params.niche || "").trim() || params.niche;
  return `Generate 10 design ideas for the buyer-world anchor "${creativeAnchor}".

COMMERCIAL SEARCH CONTEXT:
- Search phrase / branch context: ${commercialSearchContext}
- Keep the buyer and shopper intent from that search context, but DO NOT turn it into a raw marketplace label, recipient-search phrase, or coverage-bucket title.

MARKET RESEARCH:
${params.marketData}

${params.trendContext}

PRODUCT FIT:
- Product: ${params.productLabel}
- Design goal: ${params.designGoal}
- Visual guidance: ${params.visualGuidance}
- Copy guidance: ${params.copyGuidance}
${params.sloganShape ? `- Slogan shape for THIS product: ${params.sloganShape}` : ""}
${params.briefAngleHint ? `- Best-converting formula angles for ${params.productLabel.toLowerCase()}: ${params.briefAngleHint}` : ""}

PRODUCT-SPECIFIC SLOGAN ADAPTATION (mandatory):
This idea batch is for ${params.productLabel.toLowerCase()}, NOT a generic apparel canvas. Every slogan must honor the slogan shape above. Where the product wants short visual-led concepts (mugs, hats, stickers, phone cases), do not produce long identity statements. Where the product wants identity statements (t-shirts, hoodies), do not produce 1-word labels.

${(params.recentNicheStyles && params.recentNicheStyles.length > 0)
  ? `RECENT STYLES IN THIS NICHE (soft rotation hint, NOT a hard rule):\nThe last designs in "${params.niche}" used these styles: ${params.recentNicheStyles.slice(0, 6).join(", ")}.\nPrefer rotating to fresh styles when they fit. BUT — if a recent style genuinely is the right pick for an idea (e.g. vintage badge crests truly fit a profession-pride idea), use it. We want variety, not forced novelty. Do not pick a worse style just to avoid repetition.`
  : ""}

COMMERCIAL BRIEFS (MANDATORY - every idea must follow one brief):
${params.briefSummary}

COMPETITION GAP:
${params.competitionReason || ""}

PHRASE FORMULA MENU (each idea must anchor to ONE formula from this menu — different ideas should use different formulas):
${buildPhraseFormulaMenuBlock()}

${PHRASE_FORMULA_VARIETY_RULE}

${buildIdeaMerchRulesBlock(params.productLabel)}`;
}

function normalizeBriefMatchValue(value: any) {
  return String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizeIdeaAnchorText(value: any, maxWords = 7) {
  const normalized = String(value || "")
    .replace(/\b(?:who|that|which)\b.*$/i, "")
    .replace(/[.!?,;:]+\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return "";
  return normalized.split(/\s+/).slice(0, maxWords).join(" ").trim();
}

function pickFirstNonWeakAnchor(candidates: any[]) {
  for (const candidate of candidates) {
    const normalized = normalizeIdeaAnchorText(candidate);
    if (!normalized) continue;
    if (!isWeakCreativeSeedKeyword({ phrase: normalized })) return normalized;
  }
  return "";
}

export function resolveCreativeIdeaPromptContext(params: {
  niche: string;
  keywordPhrase?: string | null;
  keywordNicheBranch?: string | null;
  trendTopic?: string | null;
  merchBrief?: any;
}) {
  const merchBrief = parseTrendMerchBrief(params.merchBrief);
  const commercialSearchContext = normalizeKeywordFreeText(
    params.keywordPhrase || params.niche || params.keywordNicheBranch || params.trendTopic || "",
  ) || normalizeIdeaAnchorText(params.niche);
  const keywordPhrase = normalizeIdeaAnchorText(params.keywordPhrase || params.niche);
  const keywordNicheBranch = normalizeIdeaAnchorText(params.keywordNicheBranch);
  const coreBuyerWorld = normalizeIdeaAnchorText(merchBrief?.coreBuyerWorld);
  const topicHead = normalizeIdeaAnchorText(params.trendTopic);
  const keywordSeed = normalizeIdeaAnchorText(Array.isArray(merchBrief?.keywordSeeds) ? merchBrief.keywordSeeds[0] : "");
  const buyerTruthSeed = normalizeIdeaAnchorText(
    Array.isArray(merchBrief?.buyerTensions) ? merchBrief.buyerTensions[0] :
    Array.isArray(merchBrief?.insiderJokes) ? merchBrief.insiderJokes[0] :
    Array.isArray(merchBrief?.humorAngles) ? merchBrief.humorAngles[0] :
    "",
  );
  const weakKeywordPhrase = isWeakCreativeSeedKeyword({
    phrase: keywordPhrase,
    niche_branch: keywordNicheBranch,
    commercial_angle_reason: "",
  });

  const creativeAnchor = weakKeywordPhrase
    ? pickFirstNonWeakAnchor([keywordNicheBranch, coreBuyerWorld, topicHead, keywordSeed, buyerTruthSeed]) || commercialSearchContext
    : pickFirstNonWeakAnchor([keywordPhrase, keywordNicheBranch, coreBuyerWorld, topicHead]) || commercialSearchContext;

  return {
    creativeAnchor: creativeAnchor || normalizeIdeaAnchorText(commercialSearchContext) || params.niche,
    commercialSearchContext,
    weakKeywordPhrase,
  };
}

function normalizeOptionalIdeaText(value: any) {
  const normalized = String(value || "").replace(/\s+/g, " ").trim();
  return normalized || null;
}

function findMatchingBrief(idea: any, briefs: any[]) {
  const targetBranch = normalizeBriefMatchValue(idea?.niche_branch);
  const targetAngle = normalizeCommercialAngle(idea?.commercial_angle || "pride_identity");
  const targetFamily = normalizeBriefMatchValue(idea?.branch_family);

  return briefs.find((brief: any) =>
    normalizeBriefMatchValue(brief?.niche_branch) === targetBranch &&
    normalizeCommercialAngle(brief?.commercial_angle || targetAngle) === targetAngle &&
    normalizeBriefMatchValue(brief?.branch_family) === targetFamily
  ) || briefs.find((brief: any) =>
    normalizeBriefMatchValue(brief?.niche_branch) === targetBranch &&
    normalizeCommercialAngle(brief?.commercial_angle || targetAngle) === targetAngle
  ) || briefs.find((brief: any) =>
    normalizeCommercialAngle(brief?.commercial_angle || targetAngle) === targetAngle &&
    normalizeBriefMatchValue(brief?.branch_family) === targetFamily
  ) || briefs.find((brief: any) =>
    normalizeCommercialAngle(brief?.commercial_angle || targetAngle) === targetAngle
  ) || null;
}

export function enrichIdeaWithMatchedBrief(idea: any, briefs: any[]) {
  const matchedBrief = findMatchingBrief(idea, briefs);
  const resolvedHumorIntensity = String(
    idea?.humor_intensity || matchedBrief?.humor_intensity || ""
  ).toLowerCase();

  return {
    ...idea,
    secondary_commercial_angle: normalizeOptionalIdeaText(
      idea?.secondary_commercial_angle || matchedBrief?.secondary_commercial_angle
    ),
    commercial_mode: normalizeOptionalIdeaText(
      idea?.commercial_mode || matchedBrief?.commercial_mode
    ),
    humor_mode: normalizeOptionalIdeaText(
      idea?.humor_mode || matchedBrief?.humor_mode
    ),
    humor_intensity: ["safe", "strong", "weird"].includes(resolvedHumorIntensity)
      ? (resolvedHumorIntensity as "safe" | "strong" | "weird")
      : null,
    shirt_test: normalizeOptionalIdeaText(
      idea?.shirt_test || matchedBrief?.shirt_test
    ),
    thumbnail_test: normalizeOptionalIdeaText(
      idea?.thumbnail_test || matchedBrief?.thumbnail_test
    ),
    visual_metaphor: normalizeOptionalIdeaText(
      idea?.visual_metaphor || matchedBrief?.visual_metaphor
    ),
  };
}

/**
 * Phase 4.3 — pure helper extracted from generateIdeas() so the saturation
 * filter can be unit-tested without calling Gemini. Returns the kept ideas
 * and how many were dropped. An idea is dropped only if it carries an
 * explicit `is_saturated === true` flag from the critic; missing or false
 * flags pass through. Non-array inputs return {kept:[], droppedCount:0}.
 */
export function filterSaturatedIdeas(ideas: any): { kept: any[]; droppedCount: number } {
  if (!Array.isArray(ideas)) return { kept: [], droppedCount: 0 };
  let droppedCount = 0;
  const kept = ideas.filter((idea: any) => {
    if (idea?.is_saturated === true) {
      droppedCount += 1;
      return false;
    }
    return true;
  });
  return { kept, droppedCount };
}

const HARD_GENERIC_FILLER_PATTERNS = [
  /^(?:gift for|present for)\b/i,
  /\bpowered by\b/i,
  /\bfueled by\b.{0,32}\b(?:coffee|caffeine|cold coffee)\b/i,
  /\blife is better with\b/i,
  /\bmode:\s*activated\b/i,
  /:\s*my co-?pilot\b/i,
  /\bmy battery is (?:always )?low\b/i,
  /^\s*(?:official|certified|licensed|registered)\b/i,
] as const;

function isHardRejectedGenericMerchIdea(idea: any): boolean {
  const slogan = normalizeKeywordFreeText(idea?.slogan || idea?.idea || "");
  if (!slogan) return false;
  if (HARD_GENERIC_FILLER_PATTERNS.some((pattern) => pattern.test(slogan))) return true;
  const wordCount = slogan.split(/\s+/).filter(Boolean).length;
  if (wordCount <= 4 && /\b(?:club|crew|life)\b$/i.test(slogan)) return true;
  return false;
}

export function filterGenericMerchFillerIdeas(ideas: any): { kept: any[]; droppedCount: number } {
  if (!Array.isArray(ideas)) return { kept: [], droppedCount: 0 };
  let droppedCount = 0;
  const kept = ideas.filter((idea: any) => {
    if (isHardRejectedGenericMerchIdea(idea)) {
      droppedCount += 1;
      return false;
    }
    return true;
  });
  return { kept, droppedCount };
}

export async function generateIdeas(params: {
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
  const {
    keywordId,
    niche,
    nicheBranch,
    branchFamily,
    buyerPersona,
    buyerHook,
    commercialAngle,
    secondaryCommercialAngle,
    commercialAngleReason,
    bestDesignAngle,
    branchSellabilityScore,
    exploratoryFlag,
    competitionReason,
    isGiftable,
  } = params;

  let trendContext = "";
  let resolvedProductType = params.productType || "t-shirt";
  let recommendedStyleFromBrief = "";
  let resolvedCreativeAnchor = normalizeIdeaAnchorText(niche) || niche;
  let resolvedCommercialSearchContext = normalizeKeywordFreeText(niche) || niche;
  // Captured from the trend row so we can stamp it onto each idea before
  // ranking. getIdeaSortScore uses it to give humor_naturalness a slightly
  // heavier weight on humor-rich trends (>= 0.65). Default 0.6 = the neutral
  // lean-into-humor fallback used elsewhere in the pipeline.
  let trendHumorPotential = 0.6;
  // SOFT style rotation — fetch the 8 most recent styles used by approved or
  // pending designs in the SAME niche, so the prompt can NUDGE variety. We
  // do NOT force a switch: if a recent style genuinely fits this idea, it
  // can still win. The downstream ranking adds a tiny tiebreaker preference
  // for less-recent styles, never blocks repetition outright.
  let recentNicheStyles: string[] = [];
  try {
    const recentStyleRows = db.prepare(`
      SELECT DISTINCT d.style
      FROM designs d
      LEFT JOIN keywords k ON k.id = d.keyword_id
      WHERE (k.phrase = ? OR d.idea LIKE ?)
        AND d.style IS NOT NULL
        AND d.style != ''
        AND d.created_at > datetime('now', '-30 days')
      ORDER BY d.created_at DESC
      LIMIT 8
    `).all(niche, `%${niche}%`) as Array<{ style: string }>;
    recentNicheStyles = recentStyleRows
      .map((row) => String(row?.style || "").trim())
      .filter(Boolean);
  } catch {
    // Best-effort lookup — never block idea generation on a missing index.
    recentNicheStyles = [];
  }
  try {
    const trend = db.prepare(`
      SELECT t.*, k.phrase as keyword_phrase, k.niche_branch as keyword_niche_branch, k.commercial_angle, k.secondary_commercial_angle, k.commercial_angle_reason, k.best_design_angle as keyword_best_design_angle,
             k.trend_merch_brief_json
      FROM trends t
      JOIN keywords k ON k.trend_id = t.id
      WHERE ${keywordId ? "k.id = ?" : "k.phrase = ?"}
      LIMIT 1
    `).get(keywordId || niche) as any;

    if (trend) {
      resolvedProductType = trend.product_type || resolvedProductType;
      const rawHumorPotential = Number((trend as any).humor_potential);
      if (Number.isFinite(rawHumorPotential)) {
        trendHumorPotential = Math.max(0, Math.min(1, rawHumorPotential));
      }
      const trendProductProfile = getProductProfile(trend.product_type || params.productType || "t-shirt");
      let styleDirection = "General POD style.";
      const merchBrief = parseTrendMerchBrief(trend.trend_merch_brief_json);
      const promptContext = resolveCreativeIdeaPromptContext({
        niche,
        keywordPhrase: trend.keyword_phrase || niche,
        keywordNicheBranch: trend.keyword_niche_branch,
        trendTopic: trend.topic,
        merchBrief,
      });
      resolvedCreativeAnchor = promptContext.creativeAnchor || resolvedCreativeAnchor;
      resolvedCommercialSearchContext = promptContext.commercialSearchContext || resolvedCommercialSearchContext;
      recommendedStyleFromBrief = merchBrief?.recommendedStyle || recommendedStyleFromBrief;
      try {
        const vsg = typeof trend.visual_style_guide === "string"
          ? safeJsonParse(trend.visual_style_guide)
          : trend.visual_style_guide;
        if (vsg && typeof vsg === "object") {
          styleDirection = [
            vsg.overall_vibe ? `Overall vibe: ${vsg.overall_vibe}` : "",
            vsg.typography ? `Typography: ${vsg.typography}` : "",
            vsg.colors ? `Colors: ${Array.isArray(vsg.colors) ? vsg.colors.join(", ") : vsg.colors}` : "",
            vsg.composition ? `Composition: ${vsg.composition}` : "",
            vsg.graphics ? `Graphics: ${vsg.graphics}` : "",
          ].filter(Boolean).join(" | ");
        }
      } catch {
        styleDirection = trend.visual_style_guide || "General POD style.";
      }

      const merchBriefBlock = buildMerchBriefPromptBlock(merchBrief);
      trendContext = `
TREND CONTEXT:
* Market Evidence: ${trend.deep_dive_evidence || "No deep dive evidence yet."}
* Winning Visual Style: ${styleDirection}
* Target Buyer: ${merchBrief?.coreBuyerWorld || trend.buyer_persona || buyerPersona || `General ${trendProductProfile.singularLabel} buyer.`}
* Preferred Niche Branch: ${nicheBranch || trend.keyword_niche_branch || niche}
* Preferred Commercial Angle: ${commercialAngle ? getCommercialAngleLabel(commercialAngle) : trend.commercial_angle ? getCommercialAngleLabel(trend.commercial_angle) : "None yet"}
* Target Product: ${trendProductProfile.singularLabel}
${merchBriefBlock ? `\n${merchBriefBlock}` : ""}
      `.trim();

      if (!params.nicheBranch && trend.keyword_niche_branch) params.nicheBranch = trend.keyword_niche_branch;
      if (!params.commercialAngle && trend.commercial_angle) params.commercialAngle = trend.commercial_angle;
      if (!params.secondaryCommercialAngle && trend.secondary_commercial_angle) params.secondaryCommercialAngle = trend.secondary_commercial_angle;
      if (!params.commercialAngleReason && trend.commercial_angle_reason) params.commercialAngleReason = trend.commercial_angle_reason;
      if (!params.bestDesignAngle && trend.keyword_best_design_angle) params.bestDesignAngle = trend.keyword_best_design_angle;
    }
  } catch (error) {
    console.error("Failed to fetch trend context:", error);
  }

  const productProfile = getProductProfile(resolvedProductType);
  if (!resolvedCreativeAnchor || resolvedCreativeAnchor === niche) {
    const fallbackPromptContext = resolveCreativeIdeaPromptContext({ niche });
    resolvedCreativeAnchor = fallbackPromptContext.creativeAnchor || resolvedCreativeAnchor || niche;
    resolvedCommercialSearchContext = fallbackPromptContext.commercialSearchContext || resolvedCommercialSearchContext || niche;
  }

  const result = await callTextGemini(async (ai) => {
    let marketData = trendContext;
    if (!marketData || marketData.length < 100) {
      const researchResponse = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: `Research the current top-selling ${productProfile.marketLabel} for the niche: "${niche}" in the US market. Focus on ${productProfile.trendResearchFocus}.`,
        tools: [{ googleSearch: {} }],
      });
      marketData = researchResponse.text;
    }

    const briefs = await buildCommercialBriefsSupport({
      ai,
      niche,
      productType: productProfile.id,
      nicheBranch: params.nicheBranch,
      branchFamily: params.branchFamily,
      commercialAngle: params.commercialAngle,
      secondaryCommercialAngle: params.secondaryCommercialAngle,
      bestDesignAngle: params.bestDesignAngle || commercialAngleReason || bestDesignAngle,
      buyerPersona,
      buyerHook,
      branchSellabilityScore,
      exploratoryFlag,
      competitionReason,
      isGiftable,
      marketData,
      trendContext,
    });

    const briefSummary = briefs.map((brief, index) => (
      `${index + 1}. Branch: ${brief.niche_branch}
Branch family: ${brief.branch_family}
Primary angle: ${getCommercialAngleLabel(brief.commercial_angle)}
${brief.secondary_commercial_angle ? `Secondary angle: ${getCommercialAngleLabel(brief.secondary_commercial_angle)}` : ""}
${brief.commercial_mode ? `Commercial mode: ${brief.commercial_mode}` : ""}
${brief.humor_mode ? `Humor mode: ${brief.humor_mode}` : ""}
${brief.humor_intensity ? `Humor intensity: ${brief.humor_intensity}` : ""}
Why it can sell: ${brief.angle_reason}
Buyer hook: ${brief.buyer_hook}
Brief sellability: ${brief.sellability_score.toFixed(2)}
Exploratory: ${brief.exploratory_flag ? "yes" : "no"}
Slogan direction: ${brief.slogan_direction}
Visual focus: ${brief.visual_focus}
${brief.shirt_test ? `Shirt test: ${brief.shirt_test}` : ""}
${brief.thumbnail_test ? `Thumbnail test: ${brief.thumbnail_test}` : ""}
${brief.visual_metaphor ? `Visual metaphor: ${brief.visual_metaphor}` : ""}`.trim()
    )).join("\n\n");

    const ideasResponse = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ role: "user", parts: [{ text: buildIdeaGenerationPrompt({
        niche,
        creativeAnchor: resolvedCreativeAnchor,
        commercialSearchContext: resolvedCommercialSearchContext,
        marketData,
        trendContext,
        productLabel: productProfile.singularLabel,
        designGoal: productProfile.designGoal,
        visualGuidance: productProfile.visualGuidance,
        copyGuidance: productProfile.copyGuidance,
        briefSummary,
        competitionReason,
        sloganShape: productProfile.sloganShape,
        briefAngleHint: productProfile.briefAngleHint,
        recentNicheStyles,
      }) }] }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              slogan: { type: Type.STRING },
              niche_branch: { type: Type.STRING },
              branch_family: { type: Type.STRING },
              commercial_angle: { type: Type.STRING },
              angle_reason: { type: Type.STRING },
              buyer_hook: { type: Type.STRING },
              buyer_truth_used: { type: Type.STRING },
              humor_mechanism: { type: Type.STRING, enum: BUYER_TRUTH_HUMOR_MECHANISM_IDS },
              purchase_reason: { type: Type.STRING },
              creative_direction: { type: Type.STRING },
              visualDescription: { type: Type.STRING },
              best_style: { type: Type.STRING, enum: styleNames },
              style_reason: { type: Type.STRING },
              composition_layout: { type: Type.STRING, enum: ["Bold Typographic Stack", "Simple Centered Text", "Vintage Sunset Silhouette", "Half Object Half Text", "Illustrated Scene With Text", "Retro Horizontal Banner", "Collection Grid", "Asymmetric Character Layout", "Heartbeat Line Design", "Stacked Arch Typography", "Badge Crest"] },
              brief_sellability_score: { type: Type.NUMBER },
              originality_score: { type: Type.NUMBER },
              trademark_risk: { type: Type.STRING, enum: ["Low", "Medium", "High"] },
            },
            required: ["slogan", "niche_branch", "branch_family", "commercial_angle", "angle_reason", "buyer_hook", "buyer_truth_used", "humor_mechanism", "purchase_reason", "creative_direction", "visualDescription", "best_style", "composition_layout", "brief_sellability_score", "originality_score", "trademark_risk"],
          },
        },
      },
    });

    const ideas = safeJsonParse(ideasResponse.text, []);
    if (!Array.isArray(ideas) || ideas.length === 0) return [];

    const normalizedIdeas = ideas.map((idea: any) => {
      const contextInferredAngle = inferCommercialAngleFromContext({
        buyerHook: idea?.buyer_hook || params.buyerHook || buyerPersona,
        nicheBranch: idea?.niche_branch || params.nicheBranch || niche,
        branchFamily: idea?.branch_family || params.branchFamily,
        slogan: idea?.slogan,
        humorModes: (params as any)?.merchBrief?.humorModes,
        commercialModes: (params as any)?.merchBrief?.commercialModes,
        insiderJokes: (params as any)?.merchBrief?.insiderJokes,
        buyerTensions: (params as any)?.merchBrief?.buyerTensions,
        giftAngles: (params as any)?.merchBrief?.giftAngles,
        humorAngles: (params as any)?.merchBrief?.humorAngles,
      });
      const normalizedAngle = normalizeCommercialAngle(idea?.commercial_angle || params.commercialAngle || contextInferredAngle);
      return enrichIdeaWithMatchedBrief({
        ...idea,
        niche_branch: String(idea?.niche_branch || params.nicheBranch || niche).replace(/\s+/g, " ").trim(),
        branch_family: String(idea?.branch_family || params.branchFamily || getCommercialAngleLabel(normalizedAngle)).replace(/\s+/g, " ").trim(),
        commercial_angle: normalizedAngle,
        angle_reason: String(idea?.angle_reason || params.commercialAngleReason || params.bestDesignAngle || `${getCommercialAngleLabel(normalizedAngle)} concept for ${niche}`).replace(/\s+/g, " ").trim(),
        buyer_hook: String(idea?.buyer_hook || params.buyerHook || buyerPersona || `Appeals to ${String(idea?.niche_branch || params.nicheBranch || niche).trim()}`).replace(/\s+/g, " ").trim(),
        buyer_truth_used: normalizeOptionalIdeaText(idea?.buyer_truth_used || idea?.buyer_truth),
        humor_mechanism: normalizeOptionalIdeaText(idea?.humor_mechanism || idea?.humor_mode),
        purchase_reason: normalizeOptionalIdeaText(idea?.purchase_reason || idea?.buyer_purchase_reason),
        style_reason: String(idea?.style_reason || "").replace(/\s+/g, " ").trim() || `Chosen for ${getCommercialAngleLabel(normalizedAngle)} appeal in ${String(idea?.niche_branch || params.nicheBranch || niche).trim()}.`,
        brief_sellability_score: normalizeScore(idea?.brief_sellability_score, params.branchSellabilityScore ?? 0.55),
        recommended_style: recommendedStyleFromBrief || null,
        composition_layout: String(idea?.composition_layout || "").replace(/\s+/g, " ").trim() || null,
        // Stamp the parent trend's humor_potential onto the idea so the
        // ranking step can give humor_naturalness slightly more weight when
        // the trend is humor-rich (>= 0.65). Falls through normalizeIdeaCandidate
        // unchanged (it spreads ...idea first).
        trend_humor_potential: trendHumorPotential,
      }, briefs);
    });

    if (params.skipCriticResearch) {
      return normalizedIdeas;
    }

    const critiquedIdeas: any[] = [];
    const critiqueCandidates = [...normalizedIdeas]
      .sort((a, b) => getIdeaSortScoreHelper(b) - getIdeaSortScoreHelper(a))
      .slice(0, Math.min(6, ideas.length));

    for (let index = 0; index < critiqueCandidates.length; index += 3) {
      const pair = critiqueCandidates.slice(index, index + IDEA_CRITIC_BATCH_SIZE);
      const results = await Promise.all(pair.map(async (idea: any) => {
        const ideaKey = `${idea.slogan}::${idea.creative_direction || ""}`;
        try {
          const runCriticWithTimeout = async (fn: () => Promise<any>, ms: number, label: string): Promise<any> => {
            let handle: ReturnType<typeof setTimeout> | undefined;
            try {
              const timeout = new Promise<never>((_, reject) => {
                handle = setTimeout(() => reject(new Error(`${label} timed out after ${Math.ceil(ms / 1000)}s`)), ms);
              });
              return await Promise.race([fn(), timeout]);
            } finally {
              if (handle) clearTimeout(handle);
            }
          };
          const criticResponse = await runCriticWithTimeout(() => ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: `Search Amazon.com for the ${productProfile.singularLabel.toLowerCase()} phrase or design angle: "${idea.slogan}" in the niche "${idea.niche_branch || niche || productProfile.marketLabel}".
Gather these specific signals from the search results:
1. How many competing listings exist for this exact phrase or very similar slogans?
2. What is the approximate price range of the top results?
3. Do the top listings have strong review counts or mostly low-review/new products?
4. Do the top listings use polished graphics or mostly plain text?
5. Is there a clear buyer gap that current listings are not serving well?
Report only what you can actually infer from the search results. Do not guess.`,
            tools: [{ googleSearch: {} }],
          }), IDEA_CRITIC_TIMEOUT_MS, `critic-search-${ideaKey}`);
          const critiqueJSON = await runCriticWithTimeout(() => ai.models.generateContent({
            model: "gemini-2.5-flash-lite",
            contents: [{ role: "user", parts: [{ text: `You are a ruthless Amazon Merch buyer-psychology critic. Reject generic AI-voice designs hard. Score this idea commercially.

RESEARCH:
${criticResponse.text}

SLOGAN: "${idea.slogan}"
NICHE BRANCH: "${idea.niche_branch || niche || "general"}"
BUYER CONTEXT: "${idea.angle_reason || buyerPersona || `general ${productProfile.singularLabel.toLowerCase()} buyer`}"
BUYER TRUTH USED: "${idea.buyer_truth_used || ""}"
HUMOR MECHANISM: "${idea.humor_mechanism || ""}"
PURCHASE REASON: "${idea.purchase_reason || ""}"

GENERIC-VOICE BLACKLIST (if the slogan matches any of these patterns, the score MUST be <= 4 and is_saturated = true):
- "live laugh love [x]", "eat sleep [x] repeat", "keep calm and [x]"
- "life is better with [x]", "powered by [x] and [y]", "just a [noun] who loves [noun]"
- "funny [x] shirt", "[x] is my cardio", "world's best [x]"
- "[x] vibes only", "main character energy", "not today satan"
- ChatGPT-flavored phrasing: "embrace the", "unleash your", "journey of", "let's [verb]"
- Abstract moral slogans a greeting-card could say ("believe", "dream", "shine")
- Anything that could apply to 20 unrelated niches without changing a word (test: swap the noun — does it still work? if yes, it's generic)
SERVER-SIDE AI-VOICE PATTERNS (the post-rank ranker also penalizes these; both systems must agree):
${getAiishSloganBlacklistPromptText()}

WINNING PATTERNS (bonus: score 8+ if the slogan clearly uses one of these WITHOUT falling into the blacklist):
- Insider-truth (something only someone IN this niche would recognize)
- Self-own / deadpan burnout specific to this buyer
- Intersection crossover (two identities the same person holds)
- Cute-plus-adult-truth
- Micro-local specificity
- Profession + real daily frustration

BUYER-TRUTH GROUNDING:
- If a humor-led idea has no specific buyer_truth_used, score MUST be <= 5.
- If buyer_truth_used is vague enough to fit many unrelated niches, score MUST be <= 5.
- If the joke is only a pun, generic cleverness, or wordplay not connected to buyer intent, humor_naturalness_score MUST be <= 4.
- Reward slogans where buyer_truth_used, niche_branch, buyer_hook, and purchase_reason all point to the same real shopper truth.

Score it 1-10 where:
- 9-10: Clear buyer gap, healthy price room, low or moderate competition, uses a winning pattern above with specific niche wording
- 7-8: Some competition but the angle or phrasing still differentiates with clear inside-world voice
- 5-6: Commercially usable but crowded, safe, or only moderately distinctive
- 3-4: Saturated OR matches the generic-voice blacklist OR could apply to any niche
- 1-2: Little demand signal, heavy incumbents, or pure AI filler

Also score:
- relatability_score (1-10): would a real buyer in this niche personally identify with or gift this? (penalize if the phrase feels like it was written for a broad audience)
- wearability_score (1-10): does this feel like something a real person would comfortably wear?
- humor_naturalness_score (1-10): if humorous, does it feel sharp, human, and inside-world? If non-humor, does the voice feel natural instead of AI-ish? Give <= 4 if the humor is a tired pun or a generic "funny x shirt" pattern.
- instant_clarity_score (1-10): would a shopper understand in 1-2 seconds who this is for and why it matters?

improved_slogan: if the slogan is generic/AI-voice, rewrite it as a concrete insider-truth or self-own line specific to "${idea.niche_branch || niche || "this niche"}". Otherwise leave a sharper tighter version.

Return only JSON:
{ "score": number, "relatability_score": number, "wearability_score": number, "humor_naturalness_score": number, "instant_clarity_score": number, "improved_slogan": string, "is_saturated": boolean, "competition_summary": string, "selection_note": string }` }] }],
            config: { responseMimeType: "application/json" },
          }), IDEA_CRITIC_TIMEOUT_MS, `critic-score-${ideaKey}`);
          const critique = safeJsonParse(critiqueJSON.text, {});
          const parsedCriticScore = Number(critique?.score);
          return {
            ...idea,
            __ideaKey: ideaKey,
            critic_score: Number.isFinite(parsedCriticScore) ? parsedCriticScore : null,
            critic_improved_slogan: critique.improved_slogan || null,
            relatability_score: critique?.relatability_score,
            wearability_score: critique?.wearability_score,
            humor_naturalness_score: critique?.humor_naturalness_score,
            instant_clarity_score: critique?.instant_clarity_score,
            is_saturated: Boolean(critique?.is_saturated),
            competition_summary: String(critique?.competition_summary || "").replace(/\s+/g, " ").trim() || null,
            selection_note: String(critique?.selection_note || "").replace(/\s+/g, " ").trim() || null,
          };
        } catch {
          return { ...idea, __ideaKey: ideaKey, __critic_failed: true };
        }
      }));
      results.forEach((resultIdea) => {
        if (resultIdea) critiquedIdeas.push(resultIdea);
      });
      if (index + IDEA_CRITIC_BATCH_SIZE < critiqueCandidates.length) {
        await new Promise((resolve) => setTimeout(resolve, IDEA_CRITIC_BATCH_COOLDOWN_MS));
      }
    }

    const critiquedMap = new Map(critiquedIdeas.map((idea: any) => [idea.__ideaKey, idea]));
    return normalizedIdeas.map((idea: any) => critiquedMap.get(`${idea.slogan}::${idea.creative_direction || ""}`) || idea);
  }, 0, { timeoutMs: IDEA_GENERATION_TIMEOUT_MS });

  if (!Array.isArray(result)) return result;

  const rankedAll = rankIdeaCandidates(
    result.map((idea: any) => normalizeIdeaCandidate({
      ...idea,
      originality_score: normalizeScore(idea.originality_score, 0.45),
      critic_score: normalizeScore(idea.critic_score, 0.45),
      relatability_score: normalizeScore(idea?.relatability_score, computeRelatabilityScore(idea)),
      wearability_score: normalizeScore(idea?.wearability_score, computeWearabilityScore(idea)),
      humor_naturalness_score: normalizeScore(idea?.humor_naturalness_score, computeHumorNaturalnessScore(idea)),
      instant_clarity_score: normalizeScore(idea?.instant_clarity_score, computeInstantClarityScore(idea)),
    })),
  );

  // Phase 4.3 — in-memory saturation filter. The critic flagged these as
  // matching the AI-voice / generic-merch blacklist (which the ranker now
  // shares via getAiishSloganBlacklistPromptText). Filtering here, NOT at
  // the route level, follows the exact same shape as Phase 3 dedupe:
  //   - filter in memory before returning
  //   - recomputed assessIdeaBatchHelper makes the new shape visible
  //   - if the filter drops the batch under thin (5), the existing route
  //     retry at routes/ideas.ts:227-244 fires one more attempt
  // Saturated ideas STAY in the DB if a caller saves them directly (route
  // never returns 4xx); the filter only affects what generateIdeas returns
  // to the automation runner / UI.
  const saturationFiltered = filterSaturatedIdeas(rankedAll);
  const saturationDroppedCount = saturationFiltered.droppedCount;
  const normalizedResult = saturationFiltered.kept;
  if (saturationDroppedCount > 0) {
    log(
      "info",
      "IDEAS",
      `Saturation filter dropped ${saturationDroppedCount}/${rankedAll.length} idea(s) flagged is_saturated by the critic.`,
    );
  }

  const genericFiltered = filterGenericMerchFillerIdeas(normalizedResult);
  const genericDroppedCount = genericFiltered.droppedCount;
  const genericSafeResult = genericFiltered.kept;
  if (genericDroppedCount > 0) {
    log(
      "info",
      "IDEAS",
      `Generic filler filter dropped ${genericDroppedCount}/${normalizedResult.length} idea(s) that still matched hard-banned merch filler formulas.`,
    );
  }

  // Phase 3.3 — in-memory dedupe against slogans already saved for this
  // trend. Variants are NOT in scope (POST /designs/variant uses a different
  // endpoint), so this only blocks repeating a fresh idea slogan that's
  // already a saved design within the same trend's keywords.
  //
  // Volume guarantee:
  //   - If the dedupe drops the batch below the assessIdeaBatch "workable"
  //     threshold (5 ideas), the recomputed assessment.state becomes "thin".
  //   - The existing route-level retry at routes/ideas.ts:227-244 then runs
  //     generateIdeas a second time with ideaAttempts=2. Because Gemini is
  //     non-deterministic, the retry typically produces different slogans
  //     that pass dedupe. This is "filter-then-refill" via the existing
  //     in-memory retry loop, NOT route-level errors.
  //   - Manual re-runs from the UI also benefit because the user's next
  //     click triggers a fresh generation.
  let dedupedResult = genericSafeResult;
  let droppedDuplicateCount = 0;
  if (params.keywordId) {
    try {
      const keywordRow = db.prepare(
        "SELECT trend_id FROM keywords WHERE id = ? LIMIT 1",
      ).get(params.keywordId) as { trend_id: number | null } | undefined;
      const trendId = keywordRow?.trend_id || null;
      if (trendId) {
        const existingRows = db.prepare(`
          SELECT DISTINCT d.slogan_canonical
          FROM designs d
          JOIN keywords k ON k.id = d.keyword_id
          WHERE k.trend_id = ?
            AND d.slogan_canonical IS NOT NULL
            AND d.slogan_canonical != ''
            AND COALESCE(d.status, 'pending') != 'rejected'
        `).all(trendId) as Array<{ slogan_canonical: string }>;
        const existingCanonicals = new Set(
          existingRows.map((row) => String(row?.slogan_canonical || "").trim()).filter(Boolean),
        );
        if (existingCanonicals.size > 0) {
          dedupedResult = genericSafeResult.filter((idea: any) => {
            const canonical = canonicalizeSloganForDedupe(idea?.slogan || idea?.idea || "");
            if (canonical && existingCanonicals.has(canonical)) {
              droppedDuplicateCount += 1;
              return false;
            }
            return true;
          });
          if (droppedDuplicateCount > 0) {
            log(
              "info",
              "IDEAS",
              `Dedupe dropped ${droppedDuplicateCount}/${genericSafeResult.length} idea(s) already saved for trend ${trendId}.`,
            );
          }
        }
      }
    } catch (error: any) {
      // Best-effort dedupe — never block idea generation on a query error.
      log("warn", "IDEAS", `Slogan dedupe skipped due to DB error: ${error?.message || error}`);
      dedupedResult = genericSafeResult;
    }
  }

  // The downstream route uses assessIdeaBatchHelper(...).state to decide
  // whether to retry. Recompute the assessment on the deduped batch so a
  // small post-dedupe count surfaces honestly (e.g. drops to "thin" -> the
  // route retries once, refilling the volume).
  return {
    ideas: dedupedResult,
    batchAssessment: assessIdeaBatchHelper(dedupedResult),
  };
}
