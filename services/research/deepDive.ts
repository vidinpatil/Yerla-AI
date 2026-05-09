import { Type } from "@google/genai";
import { db } from "../db.ts";
import { callTextGemini } from "../gemini.ts";
import { log } from "../logger.ts";
import { attachMerchBriefsToTrends } from "../merchBrief.ts";
import { safeJsonParse } from "../utils.ts";
import { DEEP_DIVE_CACHE_HOURS } from "./constants.ts";
import { canonicalizeTopic, normalizeWhitespace } from "./topicHelpers.ts";
import {
  readCachedJson,
  saveDeepDiveToDb as saveDeepDiveToDbSupport,
  writeCachedJson,
} from "./storage.ts";
import type { DeepDiveRecord } from "./types.ts";
import { validateAndHealDeepDiveData as validateAndHealDeepDiveDataSupport } from "./validators.ts";

function trimModelText(value: string, maxLength = 8000) {
  const normalized = normalizeWhitespace(value || "");
  if (!normalized) return "";
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength)}...` : normalized;
}

function buildFallbackDeepDiveData(seed: {
  rawEvidence?: string;
  signalBreakdown?: Record<string, string>;
  existingVisualStyle?: any;
  existingWinningPatterns?: any;
}) {
  const signalBreakdown = seed.signalBreakdown || {};
  const rawEvidence = normalizeWhitespace(seed.rawEvidence || "");
  const existingVisualStyle =
    typeof seed.existingVisualStyle === "string"
      ? safeJsonParse(seed.existingVisualStyle, {})
      : seed.existingVisualStyle;
  const existingWinningPatterns =
    typeof seed.existingWinningPatterns === "string"
      ? safeJsonParse(seed.existingWinningPatterns, [])
      : seed.existingWinningPatterns;

  return validateAndHealDeepDiveDataSupport({
    deep_dive_evidence: {
      amazon: signalBreakdown.amazon_clothing || signalBreakdown.amazon_demand || rawEvidence || "No additional Amazon evidence captured.",
      etsy: signalBreakdown.etsy_apparel || signalBreakdown.etsy_presence || rawEvidence || "No additional Etsy evidence captured.",
      social: signalBreakdown.social_velocity || signalBreakdown.reddit_facebook || signalBreakdown.tiktok_youtube || rawEvidence || "No additional social evidence captured.",
      google_trends: signalBreakdown.google_trends || rawEvidence || "No additional Google Trends evidence captured.",
    },
    source_proof: rawEvidence || "Fallback deep dive built from saved trend evidence because the live structured deep dive did not complete in time.",
    visual_style_guide: existingVisualStyle || {},
    winning_patterns: Array.isArray(existingWinningPatterns) ? existingWinningPatterns : [],
    confidence_score: 0.35,
  });
}

function buildDeepDiveSeedContext(seed: {
  signalBreakdown?: Record<string, string>;
  existingVisualStyle?: any;
  existingWinningPatterns?: any;
}) {
  const signalSummary = Object.entries(seed.signalBreakdown || {})
    .filter(([, value]) => Boolean(value))
    .slice(0, 6)
    .map(([key, value]) => `${key}: ${normalizeWhitespace(String(value))}`)
    .join("\n");
  const visualStyle =
    typeof seed.existingVisualStyle === "string"
      ? safeJsonParse(seed.existingVisualStyle, {})
      : seed.existingVisualStyle;
  const winningPatterns =
    typeof seed.existingWinningPatterns === "string"
      ? safeJsonParse(seed.existingWinningPatterns, [])
      : seed.existingWinningPatterns;

  const visualSummary = visualStyle && typeof visualStyle === "object"
    ? Object.entries(visualStyle)
        .map(([key, value]) => {
          const rendered = Array.isArray(value) ? value.join(", ") : String(value ?? "");
          return `${key}: ${normalizeWhitespace(rendered)}`;
        })
        .filter((line) => !line.endsWith(":"))
        .join("\n")
    : "";

  const winningSummary = Array.isArray(winningPatterns)
    ? winningPatterns
        .slice(0, 3)
        .map((pattern: any) =>
          `${normalizeWhitespace(String(pattern?.pattern_name || "Pattern"))}: ${normalizeWhitespace(String(pattern?.description || pattern?.evidence || ""))}`
        )
        .filter(Boolean)
        .join("\n")
    : "";

  const sections = [
    signalSummary ? `Saved signal hints:\n${signalSummary}` : "",
    visualSummary ? `Saved visual hints:\n${visualSummary}` : "",
    winningSummary ? `Saved winning patterns:\n${winningSummary}` : "",
  ].filter(Boolean);

  return sections.join("\n\n");
}

async function gatherDeepDiveEvidence(params: {
  topic: string;
  productType: string;
  seedContext?: string;
  focused?: boolean;
}) {
  const { topic, productType, seedContext = "", focused = false } = params;
  const focusBlock = focused
    ? `Focus on the strongest, most recent buyer proof only. Keep it concise but concrete.
Prioritize Amazon, Etsy, Google Trends, social proof, and recurring winning-design signals.`
    : `Gather broad, verified evidence plus the most common winning visual patterns in the market.`;
  const seedBlock = seedContext ? `\nKnown saved clues you may use as direction, but verify them live:\n${seedContext}\n` : "";

  return callTextGemini(async (ai) => {
    const result = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{
        role: "user",
        parts: [{
          text: `Perform a verified US-market deep dive for "${topic}" (${productType}s).

${focusBlock}${seedBlock}
Use Google Search to gather:
1. Amazon evidence
2. Etsy evidence
3. Social proof
4. Google Trends direction
5. Visual style patterns from winning designs
6. Specific repeated visual commonalities among top-selling products in this niche, such as recurring font styles, color palettes, layout structures, icon types, slogan placement, or illustration motifs that show up repeatedly

Return concise raw research notes only.`
        }]
      }],
      tools: [{ googleSearch: {} }]
    });
    return normalizeWhitespace(result.text || "");
  });
}

async function structureDeepDiveData(params: {
  rawEvidence: string;
  seedContext?: string;
  repairMode?: boolean;
}) {
  const { rawEvidence, seedContext = "", repairMode = false } = params;
  const evidenceText = trimModelText(rawEvidence, repairMode ? 5000 : 8000);
  const seedBlock = seedContext ? `\nSUPPORTING HINTS:\n${trimModelText(seedContext, 2200)}\n` : "";
  const repairBlock = repairMode
    ? `If the raw evidence is incomplete, use the supporting hints only to stabilize structure and fill obvious gaps conservatively. Do not invent unverified claims.`
    : `Use the raw evidence as the primary source of truth.`;

  return callTextGemini(async (ai) => {
    const result = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{
        role: "user",
        parts: [{
          text: `Structure this research into JSON.

${repairBlock}

RAW EVIDENCE:
${evidenceText}${seedBlock}`
        }]
      }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            deep_dive_evidence: {
              type: Type.OBJECT,
              properties: {
                amazon: { type: Type.STRING },
                etsy: { type: Type.STRING },
                social: { type: Type.STRING },
                google_trends: { type: Type.STRING }
              }
            },
            source_proof: { type: Type.STRING },
            visual_style_guide: {
              type: Type.OBJECT,
              properties: {
                typography: { type: Type.STRING },
                colors: { type: Type.ARRAY, items: { type: Type.STRING } },
                composition: { type: Type.STRING },
                graphics: { type: Type.STRING },
                overall_vibe: { type: Type.STRING }
              }
            },
            winning_patterns: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  pattern_name: { type: Type.STRING },
                  description: { type: Type.STRING },
                  evidence: { type: Type.STRING }
                },
                required: ["pattern_name", "description", "evidence"]
              }
            },
            confidence_score: { type: Type.NUMBER }
          },
          required: ["deep_dive_evidence", "visual_style_guide", "winning_patterns", "confidence_score"]
        }
      }
    });

    return validateAndHealDeepDiveDataSupport(safeJsonParse(result.text, {}));
  });
}

async function performDeepDive(topic: string, productType: string, trendId?: number) {
  const normalizedTopic = normalizeWhitespace(topic);
  if (!normalizedTopic) {
    throw new Error("A topic is required for deep dive analysis.");
  }

  const cacheKey = `${normalizedTopic}_${productType}_deep`;
  const cached = readCachedJson(cacheKey, "deep_dive", DEEP_DIVE_CACHE_HOURS);
  if (cached && typeof cached === "object") {
    log("info", "RESEARCH", `Using cached deep dive for ${cacheKey}`);
    const healedCached = validateAndHealDeepDiveDataSupport(cached);
    saveDeepDiveToDbSupport(healedCached, productType, trendId, normalizedTopic);
    const persistedTrend = trendId
      ? db.prepare("SELECT * FROM trends WHERE id = ? LIMIT 1").get(trendId)
      : db.prepare("SELECT * FROM trends WHERE canonical_topic = ? AND product_type = ? ORDER BY is_deep_dive DESC, last_researched_at DESC LIMIT 1").get(canonicalizeTopic(normalizedTopic), productType);
    if (persistedTrend) {
      await attachMerchBriefsToTrends(
        [{ ...persistedTrend, product_type: productType, merch_brief_json: null, merch_brief: null }],
        "deep_dive",
      );
    }
    return healedCached;
  }

  const trendSeed = trendId
    ? (db.prepare("SELECT signal_breakdown, visual_style_guide, winning_patterns FROM trends WHERE id = ? LIMIT 1").get(trendId) as any)
    : (db.prepare("SELECT signal_breakdown, visual_style_guide, winning_patterns FROM trends WHERE canonical_topic = ? AND product_type = ? ORDER BY is_deep_dive DESC, last_researched_at DESC LIMIT 1").get(canonicalizeTopic(normalizedTopic), productType) as any);

  const parsedSignalBreakdown =
    typeof trendSeed?.signal_breakdown === "string"
      ? safeJsonParse(trendSeed.signal_breakdown, {})
      : trendSeed?.signal_breakdown;
  const seedContext = buildDeepDiveSeedContext({
    signalBreakdown: parsedSignalBreakdown,
    existingVisualStyle: trendSeed?.visual_style_guide,
    existingWinningPatterns: trendSeed?.winning_patterns,
  });

  let rawEvidence = "";
  try {
    rawEvidence = await gatherDeepDiveEvidence({
      topic: normalizedTopic,
      productType,
      seedContext,
    });
  } catch (error: any) {
    log("warn", "RESEARCH", `Deep dive evidence gathering fell back for ${normalizedTopic}: ${error.message}`);
  }

  if (rawEvidence.length < 220) {
    try {
      const focusedEvidence = await gatherDeepDiveEvidence({
        topic: normalizedTopic,
        productType,
        seedContext,
        focused: true,
      });
      if (focusedEvidence.length > rawEvidence.length) {
        rawEvidence = focusedEvidence;
      }
    } catch (error: any) {
      log("warn", "RESEARCH", `Focused deep dive evidence retry failed for ${normalizedTopic}: ${error.message}`);
    }
  }

  let deepData: DeepDiveRecord;
  try {
    deepData = await structureDeepDiveData({
      rawEvidence,
      seedContext,
    });
  } catch (error: any) {
    log("warn", "RESEARCH", `Deep dive primary structuring failed for ${normalizedTopic}: ${error.message}`);
    try {
      deepData = await structureDeepDiveData({
        rawEvidence,
        seedContext,
        repairMode: true,
      });
    } catch (repairError: any) {
      log("warn", "RESEARCH", `Deep dive repair structuring fell back for ${normalizedTopic}: ${repairError.message}`);
      deepData = buildFallbackDeepDiveData({
        rawEvidence,
        signalBreakdown: parsedSignalBreakdown,
        existingVisualStyle: trendSeed?.visual_style_guide,
        existingWinningPatterns: trendSeed?.winning_patterns,
      });
    }
  }

  if (deepData.source_count < 2 || deepData.confidence_score < 0.45) {
    try {
      const repaired = await structureDeepDiveData({
        rawEvidence,
        seedContext,
        repairMode: true,
      });
      if (repaired.confidence_score >= deepData.confidence_score || repaired.source_count > deepData.source_count) {
        deepData = repaired;
      }
    } catch (error: any) {
      log("warn", "RESEARCH", `Deep dive low-confidence repair skipped for ${normalizedTopic}: ${error.message}`);
    }
  }

  writeCachedJson(cacheKey, "deep_dive", deepData);
  saveDeepDiveToDbSupport(deepData, productType, trendId, normalizedTopic);
  const persistedTrend = trendId
    ? db.prepare("SELECT * FROM trends WHERE id = ? LIMIT 1").get(trendId)
    : db.prepare("SELECT * FROM trends WHERE canonical_topic = ? AND product_type = ? ORDER BY is_deep_dive DESC, last_researched_at DESC LIMIT 1").get(canonicalizeTopic(normalizedTopic), productType);
  if (persistedTrend) {
    await attachMerchBriefsToTrends(
      [{ ...persistedTrend, product_type: productType, merch_brief_json: null, merch_brief: null }],
      "deep_dive",
    );
  }
  return deepData;
}

export { performDeepDive };
