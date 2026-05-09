import { Type } from "@google/genai";
import { db } from "../services/db.ts";
import { callTextGemini } from "../services/gemini.ts";
import { log } from "../services/logger.ts";
import { safeJsonParse } from "../services/utils.ts";
import { assessKeywordBatch as assessKeywordBatchPure } from "../services/keywordHelpers.ts";
import {
  buildCommercialAnglePromptList,
  listCommercialAngleIds,
} from "../src/constants/commercialAngles.ts";
import {
  buildPhraseFormulaMenuBlock,
  PHRASE_FORMULA_VARIETY_RULE,
} from "../src/constants/phraseFormulas.ts";
import { buildKeywordMerchRulesBlock } from "../src/constants/merchPromptRules.ts";
import { getProductProfile } from "../src/constants/productProfiles.ts";
import {
  buildKeywordExpansionGuidance,
  buildMerchBriefPromptBlock,
  buildRecoverableKeywordFallbackResult,
  curateKeywordBatchForQuality,
  determineKeywordTargetCount,
  ensureTrendMerchBriefForTrend,
  formatCoverageBucketsForPrompt,
  getMissingCoverageBuckets,
  normalizeFreeText,
  normalizeKeywordCandidates,
  parseTrendMerchBrief,
  synthesizeCoverageKeywordFallbacks,
} from "./keywordsPlanner.ts";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const KEYWORD_GEMINI_TIMEOUT_MS = 210000;
const KEYWORD_RESEARCH_RETRY_DELAYS_MS = [0, 6000, 12000] as const;
const KEYWORD_RESEARCH_MAX_ATTEMPTS = KEYWORD_RESEARCH_RETRY_DELAYS_MS.length;

function clampWholeNumber(value: any, min: number, max: number, fallback: number) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return fallback;
  return Math.min(max, Math.max(min, Math.round(numericValue)));
}

function isRecoverableKeywordError(error: any) {
  const message = normalizeFreeText(String(error?.message || error || "")).toLowerCase();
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
    message.includes("deadline exceeded") ||
    message.includes("internal error") ||
    message.includes("socket hang up") ||
    message.includes("econnreset") ||
    message.includes("enotfound") ||
    message.includes("econnrefused") ||
    message.includes("fetch failed")
  );
}

function compactResearchNotes(value: string, maxLength = 6000) {
  const normalized = String(value || "")
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (normalized.length <= maxLength) return normalized;

  return `${normalized.slice(0, maxLength).trim()}\n\n[Research notes truncated for stability]`;
}

export async function generateKeywordBatch(body: any, reqId = "unknown") {
  const { topics, trendId, productType } = body;
  const skipSearchResearch = body?.skipSearchResearch === true;
  const maxRefills = clampWholeNumber(body?.maxRefills, 0, 2, 2);
  const sanitize = (topic: any) => String(topic ?? "").replace(/["'\x60\\]/g, "").replace(/\s+/g, " ").trim();
  const topicList = (Array.isArray(topics) ? topics : [body.topic]).map(sanitize).filter(Boolean);
  log("info", "KEYWORDS", `[${reqId}] Keyword analysis for: ${JSON.stringify(topicList)}`);
  if (!topicList[0]) {
    throw new Error("topic or topics is required");
  }

  let trendContext = "";
  let trendTopic = topicList[0] || "";
  let trendBuyerPersona = "";
  let trendSellReason = "";
  let trendRow: any = null;
  if (trendId || topicList.length === 1) {
    try {
      const trend = trendId
        ? db.prepare("SELECT * FROM trends WHERE id = ?").get(trendId)
        : db.prepare("SELECT * FROM trends WHERE topic = ?").get(topicList[0]);

      if (trend) {
        trendRow = await ensureTrendMerchBriefForTrend(trend, "lazy_backfill") || trend;
        trendTopic = normalizeFreeText((trend as any).topic) || trendTopic;
        trendBuyerPersona = normalizeFreeText((trend as any).buyer_persona);
        trendSellReason = normalizeFreeText((trend as any).sell_reason);
        const merchBriefBlock = buildMerchBriefPromptBlock(parseTrendMerchBrief(trendRow.merch_brief_json || trendRow.merch_brief));
        let signalText = "No specific signals found.";
        try {
          const signalBreakdown = typeof (trend as any).signal_breakdown === "string"
            ? safeJsonParse((trend as any).signal_breakdown)
            : (trend as any).signal_breakdown;
          if (signalBreakdown && typeof signalBreakdown === "object") {
            const lines = [
              (signalBreakdown.amazon_clothing || signalBreakdown.amazon_demand) ? `  Amazon: ${signalBreakdown.amazon_clothing || signalBreakdown.amazon_demand}` : "",
              (signalBreakdown.etsy_apparel || signalBreakdown.etsy_presence) ? `  Etsy: ${signalBreakdown.etsy_apparel || signalBreakdown.etsy_presence}` : "",
              (signalBreakdown.social_velocity || signalBreakdown.reddit_facebook || signalBreakdown.tiktok_youtube) ? `  Social: ${signalBreakdown.social_velocity || signalBreakdown.reddit_facebook || signalBreakdown.tiktok_youtube}` : "",
              signalBreakdown.google_trends ? `  Google Trends: ${signalBreakdown.google_trends}` : "",
              signalBreakdown.merch_bsr ? `  Merch BSR: ${signalBreakdown.merch_bsr}` : "",
              signalBreakdown.pinterest ? `  Pinterest: ${signalBreakdown.pinterest}` : "",
              signalBreakdown.seasonal ? `  Seasonal: ${signalBreakdown.seasonal}` : "",
            ].filter(Boolean);
            if (lines.length > 0) signalText = lines.join("\n");
          }
        } catch {
          signalText = (trend as any).signal_breakdown || "No specific signals found.";
        }

        const inferredStyleFallback = trendRow?.merch_brief_json?.recommendedStyle
          || trendRow?.merch_brief?.recommendedStyle
          || `Merch-ready style tuned to ${((trend as any).buyer_persona || (trend as any).topic || "this buyer world").toString().trim() || "this buyer world"} — specific visual vocabulary from the niche, not generic POD filler.`;
        const inferredBuyerFallback = trendRow?.merch_brief_json?.coreBuyerWorld
          || trendRow?.merch_brief?.coreBuyerWorld
          || `Buyer inside the "${(trend as any).topic || "topic"}" world — lean on identity, tensions, and inside jokes of that niche, not a generic shopper.`;
        trendContext = `
TREND CONTEXT (VERY IMPORTANT - use this strictly):
* Evidence: ${(trend as any).deep_dive_evidence || "No deep dive evidence yet."}
* Market Signals (verified platform data):
${signalText}
* Winning Style: ${(trend as any).visual_style_guide || inferredStyleFallback}
* Buyer Persona: ${(trend as any).buyer_persona || inferredBuyerFallback}
${merchBriefBlock ? `\n${merchBriefBlock}` : ""}
`.trim();
      }
    } catch (error) {
      console.error("Failed to fetch trend context for keywords:", error);
    }
  }

  const productProfile = getProductProfile(productType || trendRow?.product_type || "t-shirt");

  const expansionGuidance = buildKeywordExpansionGuidance({
    topic: trendTopic || topicList[0] || "",
    buyerPersona: trendBuyerPersona,
    sellReason: trendSellReason,
    merchBrief: trendRow?.merch_brief_json || trendRow?.merch_brief || null,
  });
  const keywordTargetCount = determineKeywordTargetCount(trendRow);
  const humorIntensitySignal = String(
    trendRow?.merch_brief_json?.humorIntensityDefault
      || trendRow?.merch_brief?.humorIntensityDefault
      || "",
  );
  const humorSignals = {
    humorAngles: expansionGuidance.humorAngles,
    humorModes: expansionGuidance.humorModes,
    buyerTensions: expansionGuidance.buyerTensions,
    insiderJokes: expansionGuidance.insiderJokes,
    humorIntensity: humorIntensitySignal,
  };

  const generateKeywordResult = async () => callTextGemini(async (ai) => {
    let marketData = "";
    if (!skipSearchResearch) {
      for (let researchAttempt = 0; researchAttempt < KEYWORD_RESEARCH_MAX_ATTEMPTS; researchAttempt += 1) {
        if (researchAttempt > 0) await sleep(KEYWORD_RESEARCH_RETRY_DELAYS_MS[researchAttempt]);
        try {
          const researchResponse = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: `Research high-intent search terms and buyer behavior for the topic: "${topicList.join(", ")}" on Amazon US and Etsy US.
Return concise findings only:
- 3 Amazon signals
- 3 Etsy signals
- 2 buyer-intent phrase patterns
- 2 giftability observations
Keep the total under 12 short bullet points.`,
            tools: [{ googleSearch: {} }],
          });
          marketData = compactResearchNotes(researchResponse.text);
          break;
        } catch (error: any) {
          if (researchAttempt === KEYWORD_RESEARCH_MAX_ATTEMPTS - 1 || !isRecoverableKeywordError(error)) {
            log("warn", "KEYWORDS", `[${reqId}] Search-backed keyword research fell back to planner-only mode after ${researchAttempt + 1} attempt(s): ${error.message}`);
          } else {
            log("info", "KEYWORDS", `[${reqId}] Retrying search-backed research (attempt ${researchAttempt + 2}/${KEYWORD_RESEARCH_MAX_ATTEMPTS}) after transient failure: ${error.message}`);
          }
        }
      }
    } else {
      log("info", "KEYWORDS", `[${reqId}] Search-backed keyword research skipped by request; using trend context and merch brief guidance only.`);
    }

    const keywordResponseSchema = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          phrase: { type: Type.STRING },
          niche_branch: { type: Type.STRING },
          branch_family: { type: Type.STRING },
          branch_reason: { type: Type.STRING },
          primary_commercial_angle: { type: Type.STRING, enum: listCommercialAngleIds() as string[] },
          secondary_commercial_angle: { type: Type.STRING },
          commercial_angle_reason: { type: Type.STRING },
          buyer_hook: { type: Type.STRING },
          competition_level: { type: Type.STRING, enum: ["Low", "Medium", "High"] },
          competition_reason: { type: Type.STRING },
          demand_score: { type: Type.NUMBER },
          momentum_score: { type: Type.NUMBER },
          competition_score: { type: Type.NUMBER },
          opportunity_score: { type: Type.NUMBER },
          branch_sellability_score: { type: Type.NUMBER },
          exploratory_flag: { type: Type.BOOLEAN },
          gifting_potential: { type: Type.BOOLEAN },
          best_design_angle: { type: Type.STRING },
        },
        required: ["phrase", "niche_branch", "branch_family", "primary_commercial_angle", "commercial_angle_reason", "buyer_hook", "competition_level", "competition_reason", "demand_score", "momentum_score", "competition_score", "opportunity_score", "branch_sellability_score", "exploratory_flag", "gifting_potential", "best_design_angle"],
      },
    } as const;

    const keywordResponse = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [
        { role: "user", parts: [{ text: `Act as a data-driven print-on-demand ${productProfile.singularLabel.toLowerCase()} researcher. Generate 15-20 high-conversion keyword phrases for: "${topicList.join(", ")}".

          MARKET DATA:
          ${marketData || "No live market notes available. Use the trend context and your POD reasoning carefully."}

          ${trendContext}

          PRODUCT FIT:
          - Product: ${productProfile.singularLabel}
          - Product-market focus: ${productProfile.trendResearchFocus}
          - Keyword fit guidance: ${productProfile.keywordFitGuidance}
          - Copy guidance: ${productProfile.copyGuidance}

          EXPANSION GUIDANCE:
          - Underlying buyer world: ${expansionGuidance.buyerWorld}
          - Merch keyword seeds: ${expansionGuidance.keywordSeeds.join(" | ") || "none"}
          - Gift angles: ${expansionGuidance.giftAngles.join(" | ") || "none"}
          - Humor angles: ${expansionGuidance.humorAngles.join(" | ") || "none"}
          - Buyer tensions: ${expansionGuidance.buyerTensions.join(" | ") || "none"}
          - Insider truths / jokes: ${expansionGuidance.insiderJokes.join(" | ") || "none"}
          - Gift moments: ${expansionGuidance.giftMoments.join(" | ") || "none"}
          - Purchase triggers: ${expansionGuidance.purchaseTriggers.join(" | ") || "none"}
          - Thumbnail hooks: ${expansionGuidance.thumbnailHooks.join(" | ") || "none"}
          - Commercial modes: ${expansionGuidance.commercialModes.join(" | ") || "none"}
          - Humor modes: ${expansionGuidance.humorModes.join(" | ") || "none"}
          - Visual metaphors: ${expansionGuidance.visualMetaphors.join(" | ") || "none"}
          - Shirt tests: ${expansionGuidance.shirtTests.join(" | ") || "none"}
          - Thumbnail tests: ${expansionGuidance.thumbnailTests.join(" | ") || "none"}
          - Visual lanes for later design work: ${expansionGuidance.visualLanes.join(" | ") || "none"}
          - Copy guardrails:
          ${expansionGuidance.copyGuardrails.map((item) => `  - ${item}`).join("\n") || "  - Keep phrasing natural and wearable"}
          - Coverage lanes to hit (cover each with a natural shopper search; do NOT echo these labels verbatim):
          ${formatCoverageBucketsForPrompt(expansionGuidance.coverageBuckets)}

          PHRASE FORMULA MENU (use a MIX — never the same formula shape twice in a row):
${buildPhraseFormulaMenuBlock()}

${PHRASE_FORMULA_VARIETY_RULE}

          ${buildKeywordMerchRulesBlock({
            commercialAngleList: buildCommercialAnglePromptList(),
            productLabel: productProfile.singularLabel,
            exampleBuyerWorld: expansionGuidance.buyerWorld || "hobby players",
          })}` }] },
      ],
      config: {
        responseMimeType: "application/json",
        maxOutputTokens: 4096,
        responseSchema: keywordResponseSchema,
      },
    });

    const deduped = new Map<string, any>();
    normalizeKeywordCandidates(safeJsonParse(keywordResponse.text, []), topicList, deduped);

    let orderedKeywords = curateKeywordBatchForQuality(expansionGuidance, [...deduped.values()], keywordTargetCount);
    let assessment = assessKeywordBatchPure(orderedKeywords, keywordTargetCount, humorSignals);

    if (maxRefills >= 1 && assessment.shouldRefill) {
      log("info", "KEYWORDS", `[${reqId}] Keyword refill triggered (${assessment.reasons.join(", ")}) for ${topicList.join(", ")}`);
      const refillResponse = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [
          { role: "user", parts: [{ text: `The first keyword batch for "${topicList.join(", ")}" is too thin or repetitive after safety filtering.

CURRENT SAFE PHRASES:
${orderedKeywords.map((item) => `- ${item.phrase} | ${item.niche_branch} | ${item.branch_family}`).join("\n") || "None yet"}

MARKET DATA:
${marketData || "No live market notes available. Use the trend context and your POD reasoning carefully."}

${trendContext}

EXPANSION GUIDANCE:
- Underlying buyer world: ${expansionGuidance.buyerWorld}
- Missing coverage lanes to prioritize (cover each with a natural shopper search; do NOT echo these labels verbatim):
${formatCoverageBucketsForPrompt(getMissingCoverageBuckets(expansionGuidance, orderedKeywords))}

Generate 8-12 ADDITIONAL safe keyword phrases that:
- do NOT repeat the current phrases or their near-identical wording
- increase branch diversity
- increase buyer-angle diversity
- improve recipient/occasion/style search coverage where it makes sense
- lean harder into the buyer world and branch lanes above if the first batch stayed too literal or too narrow
- explicitly repair missing identity / humor / gifting / style-or-belonging coverage when the niche supports them
- HUMOR REPAIR (HARD REQUIREMENT when the merch brief above lists ANY humorAngles, humorModes, buyerTensions, or insiderJokes): the first 4-5 of these new phrases MUST be humor-led — primary_commercial_angle = humor_sarcasm or profession_tribe AND the phrase MUST encode a specific buyer tension or insider joke from the merch brief (insider truth, self-own, cute-plus-adult-truth, profession-burnout, deadpan identity). Do not return generic "funny X shirt" wording.
- stay merch-ready, wearable, and commercially believable
- avoid brands, model names, franchises, or protected titles
- still include a mix of strong commercial ideas and a few exploratory ones

Return only JSON in the same schema as before.` }] },
        ],
        config: {
          responseMimeType: "application/json",
          maxOutputTokens: 4096,
          responseSchema: keywordResponseSchema,
        },
      });

      normalizeKeywordCandidates(safeJsonParse(refillResponse.text, []), topicList, deduped);
      orderedKeywords = curateKeywordBatchForQuality(expansionGuidance, [...deduped.values()], keywordTargetCount);
      assessment = assessKeywordBatchPure(orderedKeywords, keywordTargetCount, humorSignals);
    }

    const missingCoverage = getMissingCoverageBuckets(expansionGuidance, orderedKeywords);
    const needsCoverageRepair =
      orderedKeywords.length < keywordTargetCount ||
      assessment.state !== "strong" ||
      missingCoverage.length >= 2;

    if (maxRefills >= 2 && needsCoverageRepair) {
      log("info", "KEYWORDS", `[${reqId}] Coverage refill triggered (${missingCoverage.map((bucket) => bucket.id).join(", ") || "count_gap"}) for ${topicList.join(", ")}`);
      const targetedRefillResponse = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [
          { role: "user", parts: [{ text: `The keyword batch for "${topicList.join(", ")}" is still not broad enough after the first refill.

CURRENT SAFE PHRASES:
${orderedKeywords.map((item) => `- ${item.phrase} | ${item.niche_branch} | ${item.branch_family} | ${item.commercial_angle}`).join("\n") || "None yet"}

TARGET:
- Reach at least ${keywordTargetCount} safe keyword phrases if the niche supports it
- Cover the missing keyword families below with natural shopper searches

MISSING COVERAGE LANES (cover each with a natural shopper search; do NOT echo these labels verbatim):
${formatCoverageBucketsForPrompt(missingCoverage, "- Fill the weakest buyer-ready branch lanes")}

TREND CONTEXT:
${trendContext || "No extra trend context available."}

RULES:
- Add 6-10 additional phrases only
- Each new phrase should clearly belong to one of the missing coverage buckets above
- Favor recipient, gifting, humor, pride, retro, and belonging branches if they fit
- Make at least 4 of the added phrases clearly strong, non-exploratory buyer-search branches, not just cute variations
- HUMOR REPAIR (mandatory if the trend's merch brief lists any humorAngles / humorModes / buyerTensions / insiderJokes): at least 3 of the new phrases MUST be humor-led with primary_commercial_angle = humor_sarcasm or profession_tribe AND wording that encodes a specific insider truth, self-own, cute-plus-adult-truth, or profession-burnout line from those merch signals. Generic "funny X" wording is rejected.
- Do not repeat the current wording families
- Keep phrases natural and shopper-readable
- Avoid brands, model names, franchises, and protected titles

Return only JSON in the same schema as before.` }] },
        ],
        config: {
          responseMimeType: "application/json",
          maxOutputTokens: 4096,
          responseSchema: keywordResponseSchema,
        },
      });

      normalizeKeywordCandidates(safeJsonParse(targetedRefillResponse.text, []), topicList, deduped);
      orderedKeywords = curateKeywordBatchForQuality(expansionGuidance, [...deduped.values()], keywordTargetCount);
      assessment = assessKeywordBatchPure(orderedKeywords, keywordTargetCount, humorSignals);
    }

    if (orderedKeywords.length < keywordTargetCount || assessment.state !== "strong") {
      const syntheticFillers = synthesizeCoverageKeywordFallbacks(
        expansionGuidance,
        orderedKeywords,
        assessment.state === "strong" ? keywordTargetCount : Math.max(keywordTargetCount, 10),
        {
          demand: trendRow?.demand_score,
          momentum: trendRow?.momentum_score,
          opportunity: trendRow?.opportunity_score,
        },
      );
      if (syntheticFillers.length > 0) {
        normalizeKeywordCandidates(syntheticFillers, topicList, deduped);
        orderedKeywords = curateKeywordBatchForQuality(
          expansionGuidance,
          [...deduped.values()],
          Math.max(keywordTargetCount, assessment.state === "strong" ? keywordTargetCount : 10),
        );
        assessment = assessKeywordBatchPure(orderedKeywords, keywordTargetCount, humorSignals);
      }
    }

    return {
      phrases: orderedKeywords,
      assessment,
    };
  }, 0, { timeoutMs: KEYWORD_GEMINI_TIMEOUT_MS });

  let result: any = null;
  let finalRecoverableError: any = null;
  let finalKeywordError: any = null;
  const defaultKeywordAttempts = (productType || trendRow?.product_type || "t-shirt") === "t-shirt" ? 3 : 2;
  const keywordAttempts = clampWholeNumber(body?.keywordAttempts, 1, 3, defaultKeywordAttempts);
  for (let attempt = 0; attempt < keywordAttempts; attempt += 1) {
    try {
      result = await generateKeywordResult();
      const phraseCount = Array.isArray(result?.phrases) ? result.phrases.length : 0;
      const assessmentState = String(result?.assessment?.state || "");
      if (attempt < keywordAttempts - 1 && (phraseCount < 8 || assessmentState === "thin" || !assessmentState)) {
        log("warn", "KEYWORDS", `[${reqId}] Retrying live keyword generation after weak batch (${phraseCount}, ${assessmentState || "unknown"}).`);
        await sleep(5000);
        continue;
      }
      break;
    } catch (error: any) {
      finalKeywordError = error;
      if (!isRecoverableKeywordError(error)) throw error;
      if (attempt >= keywordAttempts - 1) {
        finalRecoverableError = error;
        break;
      }
      log("warn", "KEYWORDS", `[${reqId}] Retrying live keyword generation after transient failure: ${error.message}`);
      await sleep(5000);
    }
  }

  if (!result && finalRecoverableError) {
    log("warn", "KEYWORDS", `[${reqId}] Falling back to recovery planner keywords after repeated transient failure: ${finalRecoverableError.message}`);
    result = buildRecoverableKeywordFallbackResult(expansionGuidance, keywordTargetCount, {
      demand: trendRow?.demand_score,
      momentum: trendRow?.momentum_score,
      opportunity: trendRow?.opportunity_score,
    });
  }

  if (!result && finalKeywordError) {
    throw finalKeywordError;
  }

  if (!Array.isArray(result?.phrases) || result.phrases.length === 0) {
    log("warn", "KEYWORDS", `[${reqId}] Generated keyword batch was empty; using recovery planner fallback for ${topicList.join(", ")}`);
    result = buildRecoverableKeywordFallbackResult(expansionGuidance, keywordTargetCount, {
      demand: trendRow?.demand_score,
      momentum: trendRow?.momentum_score,
      opportunity: trendRow?.opportunity_score,
    });
  }

  return result;
}
