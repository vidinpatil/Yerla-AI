import { Type } from "@google/genai";
import { callTextGemini } from "../gemini.ts";
import { safeJsonParse } from "../utils.ts";
import { log } from "../logger.ts";
import { incrementPipelineMetric } from "../pipelineTelemetry.ts";
import { normalizeProductType } from "../../src/constants/productProfiles.ts";
import { styleNames } from "../../src/constants/styleGuide.ts";
import {
  buildFallbackTrendMerchBrief,
  deriveRecommendedStyle,
  deriveTopicFirstCoreBuyerWorld,
  detectPoisonedBriefContent,
  extractWinningPatternLines,
  extractSignalHighlights,
  normalizeBriefArray,
  normalizeRecommendedStyle,
  normalizeText,
  scoreTrendMerchBrief,
  summarizeDeepDiveEvidence,
  summarizeVisualGuide,
  validateCoreBuyerWorld,
} from "./core.ts";
import type { TrendBriefInput, TrendMerchBrief, TrendMerchBriefSourceMode } from "./types.ts";

// Phase 1.2 — fuzzy topic matching. Best-similarity scoring (NOT lex-first)
// against the AI batch response. Both inputs are canonicalized first
// (lowercase, ASCII-only, single-spaced) before similarity runs.
function canonicalizeTopicForMatch(value: any): string {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const del = prev[j] + 1;
      const ins = curr[j - 1] + 1;
      const sub = prev[j - 1] + cost;
      curr[j] = del < ins ? (del < sub ? del : sub) : (ins < sub ? ins : sub);
    }
    const swap = prev;
    prev = curr;
    curr = swap;
  }
  return prev[n];
}

function pairSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const shorter = a.length <= b.length ? a : b;
  const longer = a.length > b.length ? a : b;
  const isProperPrefix = longer.startsWith(`${shorter} `) || longer === shorter;
  const prefixRatio = isProperPrefix ? shorter.length / longer.length : 0;
  const distance = levenshteinDistance(a, b);
  const maxLen = Math.max(a.length, b.length);
  const levRatio = maxLen > 0 ? Math.max(0, 1 - distance / maxLen) : 0;
  return Math.max(prefixRatio, levRatio);
}

// Phase 1.6 fix — head-aware similarity. The previous version only compared
// full strings, so common production rephrasings like
//   input "Retired Nurse who prefers plants over people"
//   AI    "Retired Nurse"
// scored ~0.30 and missed the 0.85 threshold even though they're the same
// niche. We now also compare:
//   * head-of-A  vs head-of-B   (both stripped to noun phrase)
//   * head-of-A  vs full-B      (catches "AI returned head only")
//   * head-of-B  vs full-A      (catches "AI returned full sentence")
// The score returned is the max of all four, so any one match >= threshold
// is enough. This does NOT lower the floor on truly different topics:
// "Retired Nurses" vs "Empty Nesters" still scores well below 0.85.
export function topicSimilarity(rawA: string, rawB: string): number {
  const a = canonicalizeTopicForMatch(rawA);
  const b = canonicalizeTopicForMatch(rawB);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const headA = canonicalizeTopicForMatch(deriveTopicFirstCoreBuyerWorld(rawA));
  const headB = canonicalizeTopicForMatch(deriveTopicFirstCoreBuyerWorld(rawB));
  const fullScore = pairSimilarity(a, b);
  const headScore = headA && headB ? pairSimilarity(headA, headB) : 0;
  const crossA = headA && headA !== a ? pairSimilarity(headA, b) : 0;
  const crossB = headB && headB !== b ? pairSimilarity(a, headB) : 0;
  return Math.max(fullScore, headScore, crossA, crossB);
}

// Phase 1.2 — pick the best AI candidate for each input topic. Threshold is
// strict (0.85) so loosely-similar items don't cross-contaminate. Each AI
// candidate can be claimed by at most one input.
const TOPIC_MATCH_ACCEPT_THRESHOLD = 0.85;

export function matchAiBriefItemsToInputs(
  inputs: Array<{ topic: string }>,
  aiItems: any[],
): Array<{ inputIndex: number; aiIndex: number; score: number } | null> {
  const items = Array.isArray(aiItems) ? aiItems : [];
  const claimed = new Set<number>();
  return inputs.map((input, inputIndex) => {
    let bestIdx = -1;
    let bestScore = 0;
    for (let i = 0; i < items.length; i += 1) {
      if (claimed.has(i)) continue;
      const candidateTopic = items[i]?.topic;
      const score = topicSimilarity(input.topic, candidateTopic);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && bestScore >= TOPIC_MATCH_ACCEPT_THRESHOLD) {
      claimed.add(bestIdx);
      return { inputIndex, aiIndex: bestIdx, score: bestScore };
    }
    return null;
  });
}

async function runWithOptionalTimeout<T>(fn: () => Promise<T>, timeoutMs?: number, label = "merch brief batch") {
  const normalizedTimeoutMs = Number(timeoutMs);
  if (!Number.isFinite(normalizedTimeoutMs) || normalizedTimeoutMs <= 0) {
    return fn();
  }

  let handle: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      handle = setTimeout(() => reject(new Error(`${label} timed out after ${Math.ceil(normalizedTimeoutMs / 1000)}s`)), normalizedTimeoutMs);
    });
    return await Promise.race([fn(), timeout]);
  } finally {
    if (handle) clearTimeout(handle);
  }
}

function summarizeWinningPatterns(value: any) {
  return extractWinningPatternLines(value, 12);
}

function buildPromptPayload(input: TrendBriefInput) {
  const signalHighlights = extractSignalHighlights(input.signal_breakdown);
  const deepDive = summarizeDeepDiveEvidence(input.deep_dive_evidence);
  return {
    topic: normalizeText(input.topic),
    sell_reason: normalizeText(input.sell_reason),
    buyer_persona: normalizeText(input.buyer_persona),
    signal_breakdown: signalHighlights,
    product_type: normalizeProductType(input.product_type || "t-shirt"),
    deep_dive_evidence: typeof deepDive === "string" ? deepDive.slice(0, 1800) : deepDive,
    visual_style_guide: summarizeVisualGuide(input.visual_style_guide),
    winning_patterns: summarizeWinningPatterns(input.winning_patterns),
  };
}

function buildPromptText(items: TrendBriefInput[]) {
  return items
    .map((item, index) => {
      const payload = buildPromptPayload(item);
      return [
        `ITEM ${index + 1}`,
        `topic: ${payload.topic}`,
        `product_type: ${payload.product_type}`,
        `sell_reason: ${payload.sell_reason || "none"}`,
        `buyer_persona: ${payload.buyer_persona || "none"}`,
        `signal_breakdown: ${payload.signal_breakdown.length > 0 ? payload.signal_breakdown.join(" | ") : "none"}`,
        `deep_dive_evidence: ${payload.deep_dive_evidence || "none"}`,
        `visual_style_guide: ${payload.visual_style_guide || "none"}`,
        `winning_patterns: ${payload.winning_patterns.length > 0 ? payload.winning_patterns.join(" | ") : "none"}`,
      ].join("\n");
    })
    .join("\n\n");
}

function normalizeGeneratedBrief(raw: any, input: TrendBriefInput, sourceMode: TrendMerchBriefSourceMode) {
  // Phase 1.1 — when the AI returned nothing for this input (mismatched topic
  // or short response), every field below resolves to the fallback. We must
  // own up to that and tag the brief as "fallback", not "scan", so downstream
  // retry/UI logic acts on the truth.
  const aiPayloadMissing = raw == null || typeof raw !== "object";

  // Phase 1.3 — validate AI-provided coreBuyerWorld BEFORE we trust it.
  // If invalid (e.g. "primarily likely women retireds" came straight from the
  // model), we replace it with the fallback derivation, which is now safe.
  const aiCoreBuyerWorldRaw = aiPayloadMissing ? "" : normalizeText(raw?.coreBuyerWorld);
  let aiCoreBuyerWorldRejectedReason: string | null = null;
  if (aiCoreBuyerWorldRaw) {
    const validation = validateCoreBuyerWorld(aiCoreBuyerWorldRaw);
    if (!validation.ok) {
      aiCoreBuyerWorldRejectedReason = validation.reason || "invalid";
      incrementPipelineMetric("merch_brief_core_buyer_world_invalid_ai");
      log(
        "warn",
        "MERCH_BRIEF",
        `Rejected AI coreBuyerWorld for "${normalizeText(input.topic)}" (${aiCoreBuyerWorldRejectedReason}): "${aiCoreBuyerWorldRaw}"`,
      );
    }
  }

  const fallback = buildFallbackTrendMerchBrief(input, sourceMode === "fallback" ? "fallback" : sourceMode);
  const visualGuideText = summarizeVisualGuide(input.visual_style_guide);
  const safeAiCoreBuyerWorld = aiCoreBuyerWorldRaw && !aiCoreBuyerWorldRejectedReason
    ? aiCoreBuyerWorldRaw
    : "";
  const baseBrief: Omit<TrendMerchBrief, "briefScore"> = {
    version: 1,
    productType: normalizeProductType(raw?.productType || input.product_type || fallback.productType),
    coreBuyerWorld: safeAiCoreBuyerWorld || fallback.coreBuyerWorld,
    buyerRoles: normalizeBriefArray(raw?.buyerRoles, fallback.buyerRoles, 4),
    emotionalHooks: normalizeBriefArray(raw?.emotionalHooks, fallback.emotionalHooks, 4),
    identityHooks: normalizeBriefArray(raw?.identityHooks, fallback.identityHooks, 4),
    phraseLanes: normalizeBriefArray(raw?.phraseLanes, fallback.phraseLanes, 5),
    visualLanes: normalizeBriefArray(raw?.visualLanes, fallback.visualLanes, 4),
    keywordSeeds: normalizeBriefArray(raw?.keywordSeeds, fallback.keywordSeeds, 6),
    giftAngles: normalizeBriefArray(raw?.giftAngles, fallback.giftAngles, 4),
    humorAngles: normalizeBriefArray(raw?.humorAngles, fallback.humorAngles, 4),
    buyerTensions: normalizeBriefArray(raw?.buyerTensions, fallback.buyerTensions, 3),
    insiderJokes: normalizeBriefArray(raw?.insiderJokes, fallback.insiderJokes, 3),
    giftMoments: normalizeBriefArray(raw?.giftMoments, fallback.giftMoments, 3),
    purchaseTriggers: normalizeBriefArray(raw?.purchaseTriggers, fallback.purchaseTriggers, 3),
    thumbnailHooks: normalizeBriefArray(raw?.thumbnailHooks, fallback.thumbnailHooks, 3),
    commercialModes: normalizeBriefArray(raw?.commercialModes, fallback.commercialModes, 4),
    humorModes: normalizeBriefArray(raw?.humorModes, fallback.humorModes, 4),
    visualMetaphors: normalizeBriefArray(raw?.visualMetaphors, fallback.visualMetaphors, 4),
    shirtTests: normalizeBriefArray(raw?.shirtTests, fallback.shirtTests, 4),
    thumbnailTests: normalizeBriefArray(raw?.thumbnailTests, fallback.thumbnailTests, 4),
    humorIntensityDefault: ["safe", "strong", "weird"].includes(String(raw?.humorIntensityDefault))
      ? (String(raw?.humorIntensityDefault) as any)
      : fallback.humorIntensityDefault,
    weirdnessCeiling: normalizeText(raw?.weirdnessCeiling) || fallback.weirdnessCeiling,
    copyGuardrails: normalizeBriefArray(raw?.copyGuardrails, fallback.copyGuardrails, 4),
    avoidList: normalizeBriefArray(raw?.avoidList, fallback.avoidList, 4),
    recommendedStyle: normalizeRecommendedStyle(raw?.recommendedStyle) || fallback.recommendedStyle || deriveRecommendedStyle(input, visualGuideText, fallback.coreBuyerWorld),
    generatedAt: new Date().toISOString(),
    sourceMode,
  };
  const scored = {
    ...baseBrief,
    briefScore: scoreTrendMerchBrief(baseBrief),
  };

  // Phase 1.1 — when the AI gave us nothing (no item matched this input), the
  // brief above was assembled entirely from fallback templates. Tag it
  // honestly as fallback so the retry path in attachMerchBriefsToTrends
  // ([persistence.ts] sourceMode === "fallback") fires for it instead of the
  // brief silently shipping as "scan / Brief Ready".
  if (aiPayloadMissing) {
    incrementPipelineMetric("merch_brief_silent_fallback_caught");
    log(
      "warn",
      "MERCH_BRIEF",
      `Brief for "${normalizeText(input.topic)}" had no matching AI item; tagging as fallback.`,
    );
    return { ...scored, sourceMode: "fallback" as TrendMerchBriefSourceMode };
  }

  // Phase 1.6 — content-quality poison check. scoreTrendMerchBrief() is
  // mostly structural (it counts cardinalities), so a brief whose humorAngles
  // are literal fallback-template strings ("insider truth only X would text
  // a friend about") can still score >= 0.42. Demote those briefs explicitly
  // so the persistence retry path picks them up instead of shipping as ready.
  const poison = detectPoisonedBriefContent(scored);

  // Instead of silently dropping the whole AI brief when the structural score is low,
  // preserve AI-generated humor/insider signal (which the fallback can't invent) and
  // only backfill the weak structural fields from the fallback. The same merge runs
  // when poison is detected at content level.
  if (scored.briefScore < 0.42 || poison.poisoned) {
    const fb = buildFallbackTrendMerchBrief(input, "fallback");
    const merged: Omit<TrendMerchBrief, "briefScore"> = {
      ...fb,
      coreBuyerWorld: baseBrief.coreBuyerWorld || fb.coreBuyerWorld,
      buyerRoles: baseBrief.buyerRoles.length > 0 ? baseBrief.buyerRoles : fb.buyerRoles,
      emotionalHooks: baseBrief.emotionalHooks.length > 0 ? baseBrief.emotionalHooks : fb.emotionalHooks,
      identityHooks: baseBrief.identityHooks.length > 0 ? baseBrief.identityHooks : fb.identityHooks,
      phraseLanes: baseBrief.phraseLanes.length >= 3 ? baseBrief.phraseLanes : fb.phraseLanes,
      visualLanes: baseBrief.visualLanes.length >= 2 ? baseBrief.visualLanes : fb.visualLanes,
      keywordSeeds: baseBrief.keywordSeeds.length >= 3 ? baseBrief.keywordSeeds : fb.keywordSeeds,
      giftAngles: baseBrief.giftAngles.length > 0 ? baseBrief.giftAngles : fb.giftAngles,
      // Humor signal is precious — always keep AI output when present, even if structural score is low.
      humorAngles: baseBrief.humorAngles.length > 0 ? baseBrief.humorAngles : fb.humorAngles,
      buyerTensions: baseBrief.buyerTensions.length > 0 ? baseBrief.buyerTensions : fb.buyerTensions,
      insiderJokes: baseBrief.insiderJokes.length > 0 ? baseBrief.insiderJokes : fb.insiderJokes,
      giftMoments: baseBrief.giftMoments.length > 0 ? baseBrief.giftMoments : fb.giftMoments,
      purchaseTriggers: baseBrief.purchaseTriggers.length > 0 ? baseBrief.purchaseTriggers : fb.purchaseTriggers,
      thumbnailHooks: baseBrief.thumbnailHooks.length > 0 ? baseBrief.thumbnailHooks : fb.thumbnailHooks,
      commercialModes: baseBrief.commercialModes.length > 0 ? baseBrief.commercialModes : fb.commercialModes,
      humorModes: baseBrief.humorModes.length > 0 ? baseBrief.humorModes : fb.humorModes,
      visualMetaphors: baseBrief.visualMetaphors.length > 0 ? baseBrief.visualMetaphors : fb.visualMetaphors,
      shirtTests: baseBrief.shirtTests.length > 0 ? baseBrief.shirtTests : fb.shirtTests,
      thumbnailTests: baseBrief.thumbnailTests.length > 0 ? baseBrief.thumbnailTests : fb.thumbnailTests,
      humorIntensityDefault: baseBrief.humorIntensityDefault || fb.humorIntensityDefault,
      weirdnessCeiling: baseBrief.weirdnessCeiling || fb.weirdnessCeiling,
      copyGuardrails: baseBrief.copyGuardrails.length > 0 ? baseBrief.copyGuardrails : fb.copyGuardrails,
      avoidList: baseBrief.avoidList.length > 0 ? baseBrief.avoidList : fb.avoidList,
      recommendedStyle: baseBrief.recommendedStyle || fb.recommendedStyle,
      // Phase 1.1 — once we structurally backfill from the fallback, the brief
      // is no longer purely AI-led. Tag it as "fallback" so the existing
      // retry path picks it up and the UI chip ("Fallback Brief") tells the
      // truth instead of silently labeling it "Brief Ready".
      sourceMode: "fallback",
    };
    incrementPipelineMetric("merch_brief_silent_fallback_caught");
    const demotionReason = poison.poisoned
      ? `poisoned content (${poison.reason}, score ${scored.briefScore.toFixed(2)})`
      : `low structural score ${scored.briefScore.toFixed(2)} < 0.42`;
    log(
      "warn",
      "MERCH_BRIEF",
      `Brief for "${normalizeText(input.topic)}" demoted to fallback: ${demotionReason}.`,
    );
    return {
      ...merged,
      briefScore: scoreTrendMerchBrief(merged),
    };
  }
  return scored;
}

export async function generateTrendMerchBriefBatch(
  items: TrendBriefInput[],
  sourceMode: Exclude<TrendMerchBriefSourceMode, "fallback">,
  options: { timeoutMs?: number } = {},
) {
  if (items.length === 0) return [];
  incrementPipelineMetric("merch_brief_attempt", items.length);

  try {
    const response = await runWithOptionalTimeout<any>(
      () => callTextGemini(async (ai) => ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [
          {
            role: "user",
            parts: [{
              text: `You are a senior Amazon Merch on Demand strategist who studies what ACTUALLY sells in 2026. Your brief must produce designs that people buy because they say "this is SO me" or "I have to get this for ___".

Convert each trend input into a compact merch strategy brief. Return one JSON object per input item. Concrete, merchable, buyer-aware, commercially useful.

MARKET CONTEXT (2026, what is winning right now):
- Micro-niche beats broad niche: "retired HVAC tech who still fixes neighbors' AC" sells; "HVAC tech" is saturated.
- Insider-truth humor outperforms punchline humor: the phrase is something only people inside that world would laugh at (e.g. "I tried turning it off and on again — that's it, that's my whole career" for IT).
- Intersection strategy dominates: two unrelated identities crossed (Corgi + Ramen, Pickleball + Grandma, AI prompt engineer + Dad jokes).
- Cute-plus-dark / cute-plus-adult-truth wins: soft visual + spicy or tired truth underneath.
- Profession + specific frustration beats profession alone.
- Micro-local signals (area codes, landmarks, school mascots) convert hard.
- Typography humor: Comic Sans used self-aware, ironic 90s type, handwritten scrawl.

RULES:
1. Never write poetic filler or generic AI fluff. No "embrace the journey," no "live laugh love," no "main character energy" unless the topic literally is that phrase.
2. Phrase lanes must be search-friendly AND specific to this buyer's inside-world, not finished poster quotes and not vague vibes.
3. Visual lanes must name a concrete designable direction (what's on the shirt, composition, tone).
4. Keyword seeds = practical expansion anchors a merch lister would actually use.
5. copyGuardrails protect wearability, buyer clarity, IP safety.
6. avoidList names what to AVOID for this niche (don't repeat the topic back).
7. Preserve the exact topic field.
8. REQUIRED humor fields — these are not optional:
   - humorAngles (min 3): each one is a concrete comedic ANGLE, not a genre label. Bad: "self-deprecating humor". Good: "owning the fact that you spent more on lure than fish in 10 years".
   - buyerTensions (min 2): real contradictions inside this buyer's life (e.g. "loves the hobby but hates how expensive it got", "introvert but the loudest in their team chat").
   - insiderJokes (min 2): truths only people IN this niche would recognize — the thing they'd text a friend. Never a generic joke.
   - humorModes (min 2): the voice/tone this niche responds to (dry, chaotic-wholesome, deadpan, self-own, cute-plus-adult-truth, intersection-bait, local-pride, profession-burnout).
   - humorIntensityDefault: pick safe / strong / weird based on the evidence and buyer persona.
9. commercialModes describes HOW the design wins commercially (pride_identity, humor_sarcasm, profession_tribe, gifting, emotional_sentimental, aesthetic_lifestyle, intersection_crossover, micro_local). Not finished slogans.
10. shirtTests and thumbnailTests = short pass/fail checks about wearability and 2-inch readability. No invented psychology.
11. Prefer intersection angles when the trend allows (profession × hobby, identity × animal, place × profession).
12. giftAngles should name a specific gift moment (retirement, first-day-of-job, after-a-rough-shift), not "birthday gift" generic.

INPUTS:
${buildPromptText(items)}`,
            }],
          },
        ],
        config: {
          responseMimeType: "application/json",
          maxOutputTokens: 8192,
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                topic: { type: Type.STRING },
                productType: { type: Type.STRING },
                coreBuyerWorld: { type: Type.STRING },
                buyerRoles: { type: Type.ARRAY, items: { type: Type.STRING } },
                emotionalHooks: { type: Type.ARRAY, items: { type: Type.STRING } },
                identityHooks: { type: Type.ARRAY, items: { type: Type.STRING } },
                phraseLanes: { type: Type.ARRAY, items: { type: Type.STRING } },
                visualLanes: { type: Type.ARRAY, items: { type: Type.STRING } },
                keywordSeeds: { type: Type.ARRAY, items: { type: Type.STRING } },
                giftAngles: { type: Type.ARRAY, items: { type: Type.STRING } },
                humorAngles: { type: Type.ARRAY, items: { type: Type.STRING } },
                buyerTensions: { type: Type.ARRAY, items: { type: Type.STRING } },
                insiderJokes: { type: Type.ARRAY, items: { type: Type.STRING } },
                giftMoments: { type: Type.ARRAY, items: { type: Type.STRING } },
                purchaseTriggers: { type: Type.ARRAY, items: { type: Type.STRING } },
                thumbnailHooks: { type: Type.ARRAY, items: { type: Type.STRING } },
                commercialModes: { type: Type.ARRAY, items: { type: Type.STRING } },
                humorModes: { type: Type.ARRAY, items: { type: Type.STRING } },
                visualMetaphors: { type: Type.ARRAY, items: { type: Type.STRING } },
                shirtTests: { type: Type.ARRAY, items: { type: Type.STRING } },
                thumbnailTests: { type: Type.ARRAY, items: { type: Type.STRING } },
                humorIntensityDefault: { type: Type.STRING, enum: ["safe", "strong", "weird"] },
                weirdnessCeiling: { type: Type.STRING },
                copyGuardrails: { type: Type.ARRAY, items: { type: Type.STRING } },
                avoidList: { type: Type.ARRAY, items: { type: Type.STRING } },
                recommendedStyle: { type: Type.STRING, enum: styleNames },
              },
              required: [
                "topic",
                "productType",
                "coreBuyerWorld",
                "buyerRoles",
                "emotionalHooks",
                "identityHooks",
                "phraseLanes",
                "visualLanes",
                "keywordSeeds",
                "giftAngles",
                "humorAngles",
                "buyerTensions",
                "insiderJokes",
                "humorModes",
                "commercialModes",
                "copyGuardrails",
                "avoidList",
              ],
            },
          },
        },
      })),
      options.timeoutMs,
      "trend merch brief batch",
    );

    const parsed = safeJsonParse(response?.text, []);
    const parsedItems = Array.isArray(parsed) ? parsed : [];

    // Phase 1.2 — best-similarity matching, claim-once.
    // Replaces the previous exact-match map plus positional fallback, which
    // silently mis-routed AI items whenever the model rephrased the topic.
    const matches = matchAiBriefItemsToInputs(items, parsedItems);
    const normalizedBriefs = items.map((item, index) => {
      const match = matches[index];
      const mapped = match ? parsedItems[match.aiIndex] : null;
      if (!match) {
        incrementPipelineMetric("merch_brief_topic_match_miss");
        log(
          "warn",
          "MERCH_BRIEF",
          `No fuzzy AI brief match for "${normalizeText(item.topic)}" (best below 0.85); will fall back.`,
        );
      }
      return normalizeGeneratedBrief(mapped, item, sourceMode);
    });
    const fallbackCount = normalizedBriefs.filter((item) => item.sourceMode === "fallback").length;
    const successCount = Math.max(0, normalizedBriefs.length - fallbackCount);
    if (successCount > 0) incrementPipelineMetric("merch_brief_ai_success", successCount);
    if (fallbackCount > 0) {
      const fallbackTopics = normalizedBriefs
        .map((brief, index) => brief.sourceMode === "fallback" ? items[index]?.topic : "")
        .filter(Boolean)
        .slice(0, 5)
        .join(", ");
      log("warn", "MERCH_BRIEF", `Brief generation normalized ${fallbackCount}/${items.length} fallback brief(s)${fallbackTopics ? `: ${fallbackTopics}` : ""}.`);
      incrementPipelineMetric("merch_brief_fallback", fallbackCount);
      incrementPipelineMetric("merch_brief_fallback_normalized", fallbackCount);
    }
    return normalizedBriefs;
  } catch (error: any) {
    log("warn", "MERCH_BRIEF", `Brief generation fell back for ${items.length} trend(s): ${error.message}`);
    incrementPipelineMetric("merch_brief_fallback", items.length);
    if (/timed out/i.test(String(error?.message || ""))) {
      incrementPipelineMetric("merch_brief_fallback_timeout", items.length);
    } else {
      incrementPipelineMetric("merch_brief_fallback_error", items.length);
    }
    return items.map((item) => buildFallbackTrendMerchBrief(item, "fallback"));
  }
}
