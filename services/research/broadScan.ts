import { db } from "../db.ts";
import { callTextGemini } from "../gemini.ts";
import { log } from "../logger.ts";
import { attachMerchBriefsToTrends } from "../merchBrief.ts";
import { safeJsonParse } from "../utils.ts";
import {
  BROAD_SCAN_QUALIFICATION_BATCH_SIZE,
  BROAD_SCAN_MERCH_BRIEF_TIMEOUT_MS,
  BROAD_SCAN_LOW_RESULT_RESCUE_TOPIC_LIMIT,
  BROAD_SCAN_LOW_RESULT_TARGET_MIN,
  BROAD_SCAN_REFILL_RESERVE_MS,
  BROAD_SCAN_SIGNAL_KEYS,
  BROAD_SCAN_STAGE_BUFFER_MS,
  BROAD_SCAN_TOTAL_BUDGET_MS,
  DISCOVERY_BATCH_SIZE,
  MAX_BROAD_SCAN_TOPICS,
  MIN_BROAD_SCAN_BUDGET_MS,
  TREND_CACHE_HOURS,
  TSHIRT_BROAD_SCAN_BATCH_SIZE,
} from "./constants.ts";
import {
  buildBroadSearchTarget,
  buildTopicFreshnessGuidance,
  buildTopicFreshnessProfile,
  canonicalizeTopic,
  dedupeTopicList,
  extractTopicSignalTokens,
  normalizeSearchTopic,
  scoreTopicFreshnessPenalty,
  type TopicFreshnessProfile,
} from "./topicHelpers.ts";
import {
  readCachedJson,
  saveTrendsToDb as saveTrendsToDbSupport,
  writeCachedJson,
} from "./storage.ts";
import type { TrendRecord } from "./types.ts";
import {
  validateAndHealTrendData as validateAndHealTrendDataSupport,
  validateTopicGrammar,
} from "./validators.ts";
import {
  rerankTrendResultsWithMerchBrief,
  scoreDiscoveredTopicCandidate,
  selectBestTrendResults,
  shouldRunLowResultTrendRescue,
  shouldReturnUsableTshirtBatch,
  shouldRunTrendRefill,
} from "./ranking.ts";

function timeRemaining(startedAt: number, budgetMs: number) {
  return budgetMs - (Date.now() - startedAt);
}

function hasBroadScanTimeRemaining(startedAt: number, budgetMs: number, reserveMs = 0) {
  return timeRemaining(startedAt, budgetMs) > reserveMs;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const TREND_QUALIFICATION_PRIMARY_MODEL = "gemini-2.5-flash";
const TREND_QUALIFICATION_PROVIDER_FALLBACK_MODEL = "gemini-2.5-flash-lite";

function isRecoverableResearchError(error: any) {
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
    message.includes("deadline exceeded") ||
    message.includes("temporary server error") ||
    message.includes("internal error") ||
    message.includes("socket hang up") ||
    message.includes("econnreset") ||
    message.includes("enotfound") ||
    message.includes("econnrefused") ||
    message.includes("fetch failed")
  );
}

function formatResearchError(error: any) {
  return String(error?.message || error || "Unknown research error").replace(/\s+/g, " ").trim();
}

function chunkItems<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [items];
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

async function researchTrendTopicBatch(params: {
  topics: string[];
  productType: string;
  searchTarget: string;
}) {
  const { topics, productType, searchTarget } = params;
  if (topics.length === 0) return [];

  const topicList = topics.map((topicName, index) => `${index + 1}. ${topicName}`).join("\n");

  const runModel = (model: string) => callTextGemini(async (ai) => {
    const researchResult = await ai.models.generateContent({
      model,
      contents: [{
        role: "user",
        parts: [{
          text: `You are a POD market intelligence agent. Research each niche lane separately for ${productType.toUpperCase()}S in the US market.

Seed buyer world:
${searchTarget}

TOPICS TO RESEARCH:
${topicList}

Use Google Search. Do not guess. Keep every topic anchored to real buyer intent for this product type.

Return only a raw JSON array. Include one object for EACH topic above and do not invent extra topics.

Each object must use this exact shape:
{
  "topic": "Topic from the list",
  "source": "Primary signal source",
  "sell_reason": "Why this sells right now",
  "buyer_persona": "Who buys this",
  "sell_probability": 0,
  "demand_score": 0.0,
  "competition_score": 0.0,
  "momentum_score": 0.0,
  "opportunity_score": 0.0,
  "humor_potential": 0.0,
  "humor_signal_evidence": "One short sentence on why humor sells (or does not sell) for this exact niche on Amazon Merch — quote the kind of insider line buyers in this world actually wear, not generic 'funny X' wording. If humor genuinely does not fit (somber memorial, hard medical, etc.), say so plainly.",
  "buyer_intent_score": 0.0,
  "buyer_intent_evidence": "One short sentence quoting (or paraphrasing) a real recent shopper-intent signal — e.g. a Reddit post asking 'where can I find a shirt that says X', an Etsy review begging for a variant, a TikTok comment 'I need this on a hoodie'. Cite the source platform if you can. If you cannot find any explicit buyer-intent signal, say so plainly and lower the score.",
  "gift_score": 0.0,
  "gift_evidence": "One short sentence on the strongest gift moment for this niche (retirement, first-day-of-job, after-a-rough-shift, Mother's/Father's Day, graduation, birthday for a specific identity). Gift purchases convert 3-4x harder than self-purchase, so this score directly drives sellability.",
  "identity_score": 0.0,
  "identity_evidence": "One short sentence on how strongly the buyer self-identifies as part of this world - i.e. would they say 'I AM part of this buyer world' rather than 'I like this topic'. Named role plus hobby/life-stage identities are strong; generic aesthetic interests are weak.",
  "signal_breakdown": {
    "amazon_demand": "Concise Amazon evidence",
    "etsy_presence": "Concise Etsy evidence",
    "merch_bsr": "Concise merch/BSR evidence if available",
    "google_trends": "Trend direction",
    "pinterest": "Pinterest or visual-shopping evidence",
    "social_velocity": "Social or forum evidence",
    "seasonal": "Seasonality"
  }
}

RULES:
- Research every topic on the list.
- Keep evidence snippets concise and concrete.
- If a topic is weaker, be honest with lower scores instead of omitting it.
- Scores must vary by niche and evidence.
- Do not default to 85 or repeat the same score pattern.
- Use 0-1 decimals for demand_score, competition_score, momentum_score, opportunity_score, humor_potential, buyer_intent_score, gift_score, and identity_score.
- humor_potential = how strongly insider-truth / self-own / cute-plus-adult-truth / profession-burnout humor lines sell on Amazon Merch for THIS exact buyer world. 0.8+ for niches where humor is the dominant winning lane: sharp professions, parent/family identities, hobby tribes, recipient/gift identities, and daily-frustration worlds. 0.5-0.7 for niches where humor and pride share the lane. Below 0.4 only when the niche is genuinely somber (memorial, illness, grief) or when buyers shop this niche for purely aesthetic reasons. When in doubt, do not under-rate humor - POD merch overwhelmingly converts on humor.
- buyer_intent_score = strength of REAL recent shopper-intent signals (last ~30 days). 0.8+ when you can quote multiple "I need a shirt that says X" / "looking for Y merch" type posts on Reddit/Etsy/TikTok. 0.5-0.7 when there are clear search-intent signals but no explicit asks. Below 0.4 when you can only find topical conversation, not buyer requests. Default to 0.5 only if you genuinely cannot find evidence either way.
- gift_score = how strongly this niche supports gift purchases. 0.8+ for niches with obvious recurring gift moments: career milestone, appreciation week, new family role, after-a-rough-shift, graduation, birthday age, team/club milestone. 0.5-0.7 for niches that work either way. Below 0.4 only when the niche is purely a self-purchase identity.
- identity_score = how strongly the buyer says "this IS me". 0.8+ for sharp identity declarations: role plus hobby crossovers, micro-niche identities, life-stage identities, job-world identities, and named tribe identities. 0.5-0.7 for moderate identity hooks. Below 0.4 only when the buyer just "likes" the topic without identifying with it.
- Use 0-100 for sell_probability.
- Be honest with low scores when evidence is weak — under-confident scoring is more useful than confident-looking guesses. The downstream pipeline weights these signals; inflated scores produce worse design selection, not better.`
        }]
      }],
      config: {
        tools: [{ googleSearch: {} }],
      }
    });

    const parsed = safeJsonParse(researchResult.text, null);
    if (!Array.isArray(parsed)) {
      log(
        "warn",
        "RESEARCH",
        `Trend qualification returned non-array or unparsable JSON for ${topics.join(", ")}; raw length ${String(researchResult.text || "").length}.`,
      );
      return [];
    }
    if (parsed.length === 0) {
      log("warn", "RESEARCH", `Trend qualification returned 0 researched item(s) for ${topics.join(", ")}.`);
    }
    return parsed;
  });

  try {
    return await runModel(TREND_QUALIFICATION_PRIMARY_MODEL);
  } catch (primaryError: any) {
    if (!isRecoverableResearchError(primaryError)) throw primaryError;
    log(
      "warn",
      "RESEARCH",
      `Trend qualification provider trouble on ${TREND_QUALIFICATION_PRIMARY_MODEL} for ${topics.join(", ")}; retrying with ${TREND_QUALIFICATION_PROVIDER_FALLBACK_MODEL}: ${formatResearchError(primaryError)}`,
    );
    try {
      return await runModel(TREND_QUALIFICATION_PROVIDER_FALLBACK_MODEL);
    } catch (fallbackError: any) {
      log(
        "warn",
        "RESEARCH",
        `Trend qualification fallback model ${TREND_QUALIFICATION_PROVIDER_FALLBACK_MODEL} also failed for ${topics.join(", ")}: ${formatResearchError(fallbackError)}`,
      );
      throw primaryError;
    }
  }
}

async function researchTrendTopicBatchWithFallback(params: {
  topics: string[];
  productType: string;
  searchTarget: string;
}) {
  try {
    return await researchTrendTopicBatch(params);
  } catch (error: any) {
    if (params.topics.length <= 1) throw error;
    if (isRecoverableResearchError(error)) {
      throw error;
    }

    log("warn", "RESEARCH", `Batch topic research split retry for ${params.topics.length} topics: ${formatResearchError(error)}`);
    const midpoint = Math.ceil(params.topics.length / 2);
    const topicGroups = [
      params.topics.slice(0, midpoint),
      params.topics.slice(midpoint),
    ].filter((group) => group.length > 0);

    const recovered: any[] = [];
    for (const topicGroup of topicGroups) {
      try {
        const partial = await researchTrendTopicBatch({
          ...params,
          topics: topicGroup,
        });
        if (Array.isArray(partial)) recovered.push(...partial);
      } catch (innerError: any) {
        log("warn", "RESEARCH", `Split retry still failed for ${topicGroup.join(", ")}: ${formatResearchError(innerError)}`);
      }
    }

    return recovered;
  }
}

async function discoverTrendTopics(params: {
  searchTarget: string;
  productType: string;
  currentDate: string;
  randomSeed: string;
  avoidList: string;
  freshnessGuidance?: string;
  priorCandidates: string[];
  refillMode?: boolean;
}) {
  const {
    searchTarget,
    productType,
    currentDate,
    randomSeed,
    avoidList,
    freshnessGuidance = "",
    priorCandidates,
    refillMode = false,
  } = params;

  const priorCandidateText = priorCandidates.length > 0 ? priorCandidates.join(", ") : "None yet";
  const refillContext = refillMode
    ? `\nREFILL MODE:\n- The first pass became too thin after safety and quality checks.\n- Do NOT fall back to broader / safer / more generic lanes. Broad lanes are already saturated on Amazon Merch.\n- Instead, go SHARPER: push further into intersection territory (profession × hobby, identity × animal, place × profession), micro-local niches (area codes, landmarks, school mascots, regional slang), and insider-truth pockets.\n- Avoid repeating any prior candidate from this run.\n- Lean into humor + identity crossovers with a clear inside-world feel.\n- Avoid abstract labels, policy-style communities, or fully finished slogans.\n`
    : "";
  // Hard topic-anchor instruction. Only added when the user provided a
  // specific search topic. Without this the model could reasonably interpret
  // the search target as "soft inspiration" and drift into adjacent worlds —
  // which is what produces the "I searched fishing, got unrelated stuff"
  // experience. We let the model EXPAND the topic into sub-niches and
  // crossovers, but the topic must be the anchor of every niche.
  const topicAnchorContext = searchTarget && searchTarget.includes(`"`)
    ? `\nTOPIC ANCHOR (HARD REQUIREMENT — read carefully):\n- The user explicitly searched for a specific topic anchor (quoted in the seed buyer world above).\n- EVERY niche lane you return MUST clearly belong to that topic's world. Sub-niches, crossovers (topic × profession, topic × life-stage), micro-niches inside the topic, and gifting/recipient angles inside the topic are all welcome.\n- DO NOT drift into adjacent or unrelated worlds just because they sound merch-friendly. If you cannot find 14-16 niches within the topic's world, return fewer rather than padding with off-topic picks.\n- The avoid-list above is filtered to that topic's lane — it is showing already-saved niches WITHIN the topic, not unrelated niches. Stay inside the topic but find FRESH angles the avoid-list does not cover.\n`
    : "";

  return callTextGemini(async (ai) => {
    const result = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{
        role: "user",
        parts: [{
          text: `You are a POD trend scout for the US market. Today is ${currentDate}. (Seed: ${randomSeed})
Identify 14-16 high-potential, merch-ready, and expandable POD niche lanes for ${productType.toUpperCase()}S in the US market (${searchTarget}).

CRITICAL: Do NOT suggest direct duplicates of these existing niches already in our database:
${avoidList || "None yet"}
${freshnessGuidance}

CRITICAL: Do NOT repeat any candidate already suggested in this scan:
${priorCandidateText}
${topicAnchorContext}${refillContext}

Focus on merchable buyer lanes: identities, humor pockets, hobbies, professions, gifting angles, aesthetic lifestyles, and underserved interest groups.
Think commercially, not academically.

WHAT MAKES A GOOD NICHE LANE FOR MERCH (use these criteria):
- It has a SPECIFIC buyer identity: exact role, life stage, job, hobby, local identity, or crossover beats broad interest groups
- People INSIDE this world share a common experience, tension, or inside joke that outsiders wouldn't fully get
- It has both a strong self-purchase angle AND a strong gift-purchase angle
- It's specific enough to stand out on Amazon search but broad enough to support 8-10 different design ideas
- The buyer would wear it proudly because it signals THEIR world to people they know
- MICRO-NICHES outperform broad ones on conversion: buyer identity plus activity beats the plain activity every time
- HUMOR-RICH niches outperform dry niches by a wide margin on Amazon Merch — prioritize lanes where insider-truth, self-own, or cute-plus-adult-truth humor lands naturally
- BUYER-INTENT EVIDENCE matters more than vibes — niches where you can find real shoppers asking for the merch (Reddit "where can I find...", Etsy reviews "needs more variants", TikTok "I need this") are dramatically higher-converting than niches with just topical buzz
- GIFT-FRIENDLY niches compound — anything with clear recipient occasions (retirement, new grandma, teacher appreciation, after-a-rough-shift, graduation) sells 3-4x harder than pure self-purchase aesthetics

WHAT TO AVOID:
- Lanes that are already saturated with thousands of Amazon Merch listings (generic "dog mom", "cat lover", basic professions alone)
- Abstract identities that don't have a clear visual or emotional hook
- Lanes where the only design angle is "I love X" - no tension, no humor, no inside knowledge
- Trend-chasing topics that will be dead in 6 months (viral memes, political moments, trending shows unless evergreen)
- Topics so broad that a design could apply to anyone ("coffee lover", "book lover" alone without a specific buyer layer)

PROVEN NICHE STRUCTURES — use NOUN PHRASES, never sentences:
- [Adjective] [Role]: "retired nurses", "night shift nurses", "home bakers"
- [Niche] [Hobbyist]: "fly fishing dads", "pickleball grandmas"
- [Place] [Identity]: "Pacific Northwest hikers", "outer sunset surfers"
- [Life-stage] [Role]: "first-time homeowners", "empty nesters", "new grandparents"
- [Profession] [Tension] as a NOUN, not a verb: "burned-out ER nurses" (not "ER nurses who run on coffee")

TOPIC GRAMMAR (HARD REQUIREMENT — read carefully):
- Each topic MUST be a noun phrase that a real shopper would type into Amazon search.
- Maximum 5 words.
- NO sentences and NO relative clauses: do not use "who", "that", or "which" inside a topic.
- NO verbs after the noun: "Boy Mom" is OK, "Boy Mom fueled by caffeine" is NOT.
- NO finished slogans: "Empty Nest. Full Passport." is a slogan, not a topic.
- The downstream pipeline writes the SLOGAN later. The topic is just the buyer-world label.

RULES:
- Each topic must be broad enough to expand into at least 5 keyword/design branches later.
- Prefer niche lanes that could support identity, humor, gifting, profession, or aesthetic variations.
- Prefer lanes that could also produce natural shopper searches, recipient phrases, or occasion-led tags later.
- Avoid abstract community labels unless they are clearly merch-ready.
- Avoid brand names, product model names, copyrighted franchises, or trademark-heavy wording.
- Prefer names that sound like a real buyer world or product lane, not a policy group, activist label, or academic category.
- Fresh adjacent angles are allowed. Do not force weird novelty just to be different.
- Prioritize MICRO-NICHES with a specific buyer identity over broad category labels.

Return only a raw JSON array of niche lane names.`
        }]
      }],
      config: { responseMimeType: "application/json" }
    });
    return safeJsonParse(result.text, []);
  });
}

async function discoverTrendTopicsWithRetry(params: {
  searchTarget: string;
  productType: string;
  currentDate: string;
  randomSeed: string;
  avoidList: string;
  freshnessGuidance?: string;
  priorCandidates: string[];
  refillMode?: boolean;
}) {
  const attempts = params.productType === "t-shirt" ? 2 : 1;
  let lastError: any = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await discoverTrendTopics({
        ...params,
        randomSeed: `${params.randomSeed}-try-${attempt + 1}`,
      });
    } catch (error: any) {
      lastError = error;
      if (attempt >= attempts - 1 || !isRecoverableResearchError(error)) throw error;
      log("warn", "RESEARCH", `Retrying live ${params.productType} discovery after transient failure: ${error.message}`);
      await sleep(5000);
    }
  }
  throw lastError || new Error("Trend discovery failed");
}

function selectDiscoveredTopics(params: {
  discoveredTopics: unknown[];
  seenCandidates: Set<string>;
  freshnessProfile?: TopicFreshnessProfile;
  limit: number;
}) {
  // Phase 5.3 — drop only the unambiguous sentence-shaped topics ("block"
  // tier). The validator is intentionally narrow: word count > 5 AND a
  // relative pronoun (who/that/which) — both conditions must be true.
  // "warn" topics still pass through — they're noted for observability but
  // not removed, so output volume is preserved. The outer broadScan.ts pass
  // loop already refills via discoverTrendTopics, so any "block" drops are
  // recovered by the existing 2-pass machinery.
  let blockedCount = 0;
  let warnCount = 0;
  const dedupedRaw = dedupeTopicList(Array.isArray(params.discoveredTopics) ? params.discoveredTopics : []);
  const grammarFiltered = dedupedRaw.filter((topicName) => {
    const verdict = validateTopicGrammar(topicName);
    if (verdict.tier === "block") {
      blockedCount += 1;
      return false;
    }
    if (verdict.tier === "warn") warnCount += 1;
    return true;
  });
  if (blockedCount > 0 || warnCount > 0) {
    log(
      "info",
      "RESEARCH",
      `Topic grammar filter: blocked ${blockedCount}, warned ${warnCount} of ${dedupedRaw.length} discovered topic(s).`,
    );
  }

  const rankedTopics = grammarFiltered
    .filter((topicName) => !params.seenCandidates.has(canonicalizeTopic(topicName)))
    .sort((left, right) => {
      const leftScore = scoreDiscoveredTopicCandidate(left) - scoreTopicFreshnessPenalty(left, params.freshnessProfile);
      const rightScore = scoreDiscoveredTopicCandidate(right) - scoreTopicFreshnessPenalty(right, params.freshnessProfile);
      return rightScore - leftScore;
    });

  const overusedTokenSet = new Set((params.freshnessProfile?.overusedTokens || []).map((item) => item.token));
  const overusedUsage = new Map<string, number>();
  const topics: string[] = [];
  const deferred: string[] = [];
  const overusedPerPassLimit = params.limit >= 8 ? 2 : 1;

  const acceptTopic = (topicName: string) => {
    topics.push(topicName);
    for (const token of extractTopicSignalTokens(topicName)) {
      if (!overusedTokenSet.has(token)) continue;
      overusedUsage.set(token, (overusedUsage.get(token) || 0) + 1);
    }
  };

  for (const topicName of rankedTopics) {
    if (topics.length >= params.limit) break;
    const overusedHits = extractTopicSignalTokens(topicName).filter((token) => overusedTokenSet.has(token));
    const wouldOveruseRecentFamily = overusedHits.some((token) => (overusedUsage.get(token) || 0) >= overusedPerPassLimit);
    if (wouldOveruseRecentFamily) {
      deferred.push(topicName);
      continue;
    }
    acceptTopic(topicName);
  }

  for (const topicName of deferred) {
    if (topics.length >= params.limit) break;
    acceptTopic(topicName);
  }

  for (const topicName of topics) {
    const canonicalCandidate = canonicalizeTopic(topicName);
    if (canonicalCandidate) params.seenCandidates.add(canonicalCandidate);
  }

  return topics;
}

function appendValidatedTrendSurvivors(params: {
  rawItems: unknown;
  topicBatch: string[];
  acceptedTopics: Set<string>;
  results: TrendRecord[];
  productType: string;
}) {
  const allowedCanonicals = new Set(params.topicBatch.map((topicName) => canonicalizeTopic(topicName)).filter(Boolean));
  let added = 0;
  let validatorDropped = 0;
  let duplicateOrOffTopic = 0;
  const rawItems = Array.isArray(params.rawItems) ? params.rawItems : [];

  for (const nicheData of rawItems) {
    const healed = validateAndHealTrendDataSupport(nicheData, BROAD_SCAN_SIGNAL_KEYS);
    if (!healed) {
      validatorDropped += 1;
      continue;
    }
    if (!allowedCanonicals.has(healed.canonical_topic) || params.acceptedTopics.has(healed.canonical_topic)) {
      duplicateOrOffTopic += 1;
      continue;
    }

    params.acceptedTopics.add(healed.canonical_topic);
    saveTrendsToDbSupport([healed], params.productType);
    params.results.push(healed);
    added += 1;
  }

  return {
    added,
    rawCount: rawItems.length,
    validatorDropped,
    duplicateOrOffTopic,
  };
}

async function researchAndAppendTrendBatch(params: {
  topicBatch: string[];
  productType: string;
  searchTarget: string;
  acceptedTopics: Set<string>;
  results: TrendRecord[];
}) {
  const researchedBatch = await researchTrendTopicBatchWithFallback({
    topics: params.topicBatch,
    productType: params.productType,
    searchTarget: params.searchTarget,
  });

  return appendValidatedTrendSurvivors({
    rawItems: researchedBatch,
    topicBatch: params.topicBatch,
    acceptedTopics: params.acceptedTopics,
    results: params.results,
    productType: params.productType,
  });
}

async function scanBroadTrends(
  topic?: string,
  productType = "t-shirt",
  force = false,
  budgetOverrideMs?: number,
) {
  const normalizedTopic = normalizeSearchTopic(topic);
  const cacheKey = `${normalizedTopic || "general"}_${productType}_broad`;
  const broadScanBudgetMs = Number.isFinite(Number(budgetOverrideMs)) && Number(budgetOverrideMs) >= MIN_BROAD_SCAN_BUDGET_MS
    ? Math.round(Number(budgetOverrideMs))
    : BROAD_SCAN_TOTAL_BUDGET_MS;

  if (!force) {
    const cached = readCachedJson(cacheKey, "trend_scan", TREND_CACHE_HOURS);
    if (Array.isArray(cached) && cached.length > 0) {
      log("info", "RESEARCH", `Using cached trend scan for ${cacheKey}`);
      const healedCached = cached
        .map((item) => validateAndHealTrendDataSupport(item, BROAD_SCAN_SIGNAL_KEYS))
        .filter(Boolean) as TrendRecord[];
      if (healedCached.length > 0) {
        const briefedCached = await attachMerchBriefsToTrends(
          healedCached.map((trend) => ({ ...trend, product_type: productType })),
          "lazy_backfill",
        ) as TrendRecord[];
        const rankedCached = rerankTrendResultsWithMerchBrief(briefedCached);
        saveTrendsToDbSupport(rankedCached, productType);
        writeCachedJson(cacheKey, "trend_scan", rankedCached);
        return rankedCached;
      }
    }
  } else {
    log("info", "RESEARCH", `Force scan requested for ${cacheKey}, bypassing cache.`);
  }

  const searchTarget = buildBroadSearchTarget(normalizedTopic, productType);
  const existingTrendsRaw = db
    .prepare("SELECT topic, canonical_topic FROM trends WHERE created_at > datetime('now', '-30 days') ORDER BY created_at DESC LIMIT 100")
    .all() as { topic: string; canonical_topic: string }[];

  // Filter avoid-list by search topic: when the user is anchoring to a
  // specific topic (e.g. "fishing"), only avoid trends ALREADY in that lane.
  // Including unrelated recent trends used to bloat the avoid-list and pull
  // the model away from the user's topic ("avoid X, Y, Z" + "find topic"
  // produced contradictory pressure → off-topic drift). When the search box
  // is empty, keep the original full 100-trend list (general scans want
  // broad freshness across the whole catalog).
  const topicTokens = normalizedTopic
    ? canonicalizeTopic(normalizedTopic)
        .split(" ")
        .filter((token) => token.length >= 3)
    : [];
  const existingTrends = topicTokens.length > 0
    ? existingTrendsRaw.filter((row) => {
        const canonical = String(row?.canonical_topic || row?.topic || "").toLowerCase();
        return topicTokens.some((token) => canonical.includes(token));
      })
    : existingTrendsRaw;
  const avoidList = existingTrends.map((item) => item.topic).join(", ");
  const freshnessProfile = normalizedTopic
    ? undefined
    : buildTopicFreshnessProfile(existingTrends, { minCount: 2, limit: 12 });
  const freshnessGuidance = buildTopicFreshnessGuidance(freshnessProfile);
  const currentDate = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  const randomSeed = Math.random().toString(36).substring(7);

  const results: TrendRecord[] = [];
  const seenCandidates = new Set<string>();
  const acceptedTopics = new Set<string>();
  const scanStartedAt = Date.now();
  const scanStats = {
    qualificationBatches: 0,
    recoverableFailures: 0,
    emptyResearchResponses: 0,
    validatorDropped: 0,
    duplicateOrOffTopic: 0,
  };
  let consecutiveRecoverableFailures = 0;
  let abortDueProviderFailures = false;

  for (let pass = 0; pass < 2; pass += 1) {
    const refillMode = pass > 0;
    const stageReserve = refillMode ? BROAD_SCAN_STAGE_BUFFER_MS : BROAD_SCAN_REFILL_RESERVE_MS;

    if (!hasBroadScanTimeRemaining(scanStartedAt, broadScanBudgetMs, stageReserve)) {
      log("warn", "RESEARCH", `Broad scan budget exhausted early for ${cacheKey}; returning ${results.length} result(s).`);
      break;
    }

    let discoveredTopics: unknown[] = [];

    try {
      discoveredTopics = await discoverTrendTopicsWithRetry({
        searchTarget,
        productType,
          currentDate,
          randomSeed: `${randomSeed}-${pass + 1}`,
          avoidList,
          freshnessGuidance,
          priorCandidates: Array.from(seenCandidates),
          refillMode,
        });
    } catch (error: any) {
      log("error", "RESEARCH", `Failed to discover topics for ${productType}: ${error.message}`);
      if (pass === 0 && results.length === 0) return [];
      break;
    }

    const topics = selectDiscoveredTopics({
      discoveredTopics,
      seenCandidates,
      freshnessProfile,
      limit: DISCOVERY_BATCH_SIZE,
    });

    if (topics.length === 0) break;

    log("info", "RESEARCH", `${refillMode ? "Refill" : "Primary"} discovery produced ${topics.length} candidate trend(s) for ${cacheKey}.`);

    let stopCurrentPass = false;
    const qualificationBatchSize = productType === "t-shirt"
      ? TSHIRT_BROAD_SCAN_BATCH_SIZE
      : BROAD_SCAN_QUALIFICATION_BATCH_SIZE;

    for (const topicBatch of chunkItems(topics, qualificationBatchSize)) {
      const batchReserve = refillMode ? BROAD_SCAN_STAGE_BUFFER_MS : BROAD_SCAN_REFILL_RESERVE_MS;
      if (!hasBroadScanTimeRemaining(scanStartedAt, broadScanBudgetMs, batchReserve)) {
        log("warn", "RESEARCH", `Broad scan reached the ${refillMode ? "refill" : "primary"} stage budget for ${cacheKey}; preserving time for remaining scan steps.`);
        break;
      }

      try {
        scanStats.qualificationBatches += 1;
        const batchResult = await researchAndAppendTrendBatch({
          topicBatch,
          productType,
          searchTarget,
          acceptedTopics,
          results,
        });
        consecutiveRecoverableFailures = 0;
        scanStats.emptyResearchResponses += batchResult.rawCount === 0 ? 1 : 0;
        scanStats.validatorDropped += batchResult.validatorDropped;
        scanStats.duplicateOrOffTopic += batchResult.duplicateOrOffTopic;

        log(
          "info",
          "RESEARCH",
          `Trend qualification batch added ${batchResult.added}/${topicBatch.length} survivor(s) for ${cacheKey} (AI returned ${batchResult.rawCount}, validator dropped ${batchResult.validatorDropped}, duplicate/off-topic ${batchResult.duplicateOrOffTopic}).`,
        );

        const interim = shouldRunTrendRefill(results);
        const reachedStrongTopTen =
          interim.ranked.length >= MAX_BROAD_SCAN_TOPICS &&
          interim.assessment.state === "strong" &&
          !interim.assessment.shouldRefill;
        const reachedStrongNearFullTshirt =
          productType === "t-shirt" &&
          interim.ranked.length >= MAX_BROAD_SCAN_TOPICS - 1 &&
          interim.assessment.state === "strong";
        const reachedUsableRefillTarget =
          refillMode &&
          interim.ranked.length >= MAX_BROAD_SCAN_TOPICS;
        const refillNoLongerNeeded =
          !interim.shouldRefill &&
          interim.ranked.length >= Math.min(MAX_BROAD_SCAN_TOPICS, 8);
        const shouldReturnUsableNow = shouldReturnUsableTshirtBatch({
          productType,
          ranked: interim.ranked,
          assessment: interim.assessment,
          scanStartedAt,
          budgetMs: broadScanBudgetMs,
        });

        if (reachedStrongTopTen || reachedStrongNearFullTshirt || reachedUsableRefillTarget || refillNoLongerNeeded || shouldReturnUsableNow) {
          stopCurrentPass = true;
          log("info", "RESEARCH", `Trend qualification stopped early for ${cacheKey} after reaching a sufficient ranked batch (${interim.ranked.length}).`);
          break;
        }
      } catch (error: any) {
        const recoverable = isRecoverableResearchError(error);
        if (recoverable) {
          scanStats.recoverableFailures += 1;
          consecutiveRecoverableFailures += 1;
        } else {
          consecutiveRecoverableFailures = 0;
        }
        log("warn", "RESEARCH", `Failed to research trend batch (${topicBatch.join(", ")}): ${formatResearchError(error)}`);
        if (consecutiveRecoverableFailures >= 2) {
          log(
            "warn",
            "RESEARCH",
            `Aborting broad scan qualification for ${cacheKey}: ${consecutiveRecoverableFailures} consecutive recoverable provider failures, returning ${results.length} survivor(s).`,
          );
          abortDueProviderFailures = true;
          stopCurrentPass = true;
          break;
        }
      }

      if (!hasBroadScanTimeRemaining(scanStartedAt, broadScanBudgetMs, 0)) {
        log("warn", "RESEARCH", `Broad scan budget exhausted mid-loop for ${cacheKey}; breaking early.`);
        break;
      }
    }

    const { ranked, assessment, shouldRefill } = shouldRunTrendRefill(results);
    if (abortDueProviderFailures) break;
    if (stopCurrentPass && (ranked.length >= MAX_BROAD_SCAN_TOPICS || !shouldRefill)) {
      if (ranked.length >= MAX_BROAD_SCAN_TOPICS) {
        log("info", "RESEARCH", `Broad scan reached a full ranked batch (${ranked.length}) for ${cacheKey}.`);
      }
      break;
    }

    const strongEnough = ranked.length >= MAX_BROAD_SCAN_TOPICS && assessment.state === "strong" && !assessment.shouldRefill;
    if (strongEnough) {
      log("info", "RESEARCH", `Broad scan reached a full strong batch (${ranked.length}) for ${cacheKey}.`);
      break;
    }

    if (productType === "t-shirt" && ranked.length >= MAX_BROAD_SCAN_TOPICS - 1 && assessment.state === "strong") {
      log("info", "RESEARCH", `Broad scan reached a strong near-full t-shirt batch (${ranked.length}) for ${cacheKey}.`);
      break;
    }

    if (shouldReturnUsableTshirtBatch({
      productType,
      ranked,
      assessment,
      scanStartedAt,
      budgetMs: broadScanBudgetMs,
    })) {
      log("info", "RESEARCH", `Broad scan returning a usable live t-shirt batch (${ranked.length}, ${assessment.state}) for ${cacheKey} before the request budget expires.`);
      break;
    }

    if (!shouldRefill) break;

    if (refillMode) {
      log("info", "RESEARCH", `Trend scan completed refill stage for ${cacheKey} with ${ranked.length} ranked result(s).`);
      break;
    }

    if (!hasBroadScanTimeRemaining(scanStartedAt, broadScanBudgetMs, BROAD_SCAN_STAGE_BUFFER_MS)) {
      log("warn", "RESEARCH", `Trend scan needs refill (${assessment.reasons.join(", ")}) but no refill budget remains for ${cacheKey}.`);
      break;
    }

    log("info", "RESEARCH", `Trend scan refill triggered (${assessment.reasons.join(", ")}) after ${ranked.length} ranked trend(s).`);
  }

  const finalScanState = shouldRunTrendRefill(results);
  let finalResults = finalScanState.ranked;

  if (!abortDueProviderFailures && shouldRunLowResultTrendRescue({
    ranked: finalScanState.ranked,
    assessment: finalScanState.assessment,
    remainingMs: timeRemaining(scanStartedAt, broadScanBudgetMs),
  })) {
    log(
      "warn",
      "RESEARCH",
      `Broad scan produced only ${finalScanState.ranked.length} ranked survivor(s) for ${cacheKey}; running one sharper low-result rescue pass.`,
    );

    try {
      const rescueTopics = selectDiscoveredTopics({
        discoveredTopics: await discoverTrendTopicsWithRetry({
          searchTarget,
          productType,
          currentDate,
          randomSeed: `${randomSeed}-rescue`,
          avoidList,
          freshnessGuidance,
          priorCandidates: Array.from(seenCandidates),
          refillMode: true,
        }),
        seenCandidates,
        freshnessProfile,
        limit: BROAD_SCAN_LOW_RESULT_RESCUE_TOPIC_LIMIT,
      });

      for (const topicBatch of chunkItems(rescueTopics, 1)) {
        if (!hasBroadScanTimeRemaining(scanStartedAt, broadScanBudgetMs, BROAD_SCAN_STAGE_BUFFER_MS)) {
          log("warn", "RESEARCH", `Low-result rescue stopped because the broad scan budget is nearly exhausted for ${cacheKey}.`);
          break;
        }

        try {
          const addedThisBatch = await researchAndAppendTrendBatch({
            topicBatch,
            productType,
            searchTarget,
            acceptedTopics,
            results,
          });
          scanStats.emptyResearchResponses += addedThisBatch.rawCount === 0 ? 1 : 0;
          scanStats.validatorDropped += addedThisBatch.validatorDropped;
          scanStats.duplicateOrOffTopic += addedThisBatch.duplicateOrOffTopic;
          log(
            "info",
            "RESEARCH",
            `Low-result rescue added ${addedThisBatch.added}/${topicBatch.length} survivor(s) for ${cacheKey} (AI returned ${addedThisBatch.rawCount}, validator dropped ${addedThisBatch.validatorDropped}, duplicate/off-topic ${addedThisBatch.duplicateOrOffTopic}).`,
          );

          finalResults = selectBestTrendResults(results);
          if (finalResults.length >= BROAD_SCAN_LOW_RESULT_TARGET_MIN) {
            log("info", "RESEARCH", `Low-result rescue recovered a healthier live batch (${finalResults.length}) for ${cacheKey}.`);
            break;
          }
        } catch (error: any) {
          log("warn", "RESEARCH", `Low-result rescue failed for ${topicBatch.join(", ")}: ${formatResearchError(error)}`);
        }
      }
    } catch (error: any) {
      log("warn", "RESEARCH", `Low-result rescue discovery failed for ${cacheKey}: ${error.message}`);
    }

    finalResults = selectBestTrendResults(results);
  }

  log(
    "info",
    "RESEARCH",
    `Trend scan qualification summary for ${cacheKey}: batches=${scanStats.qualificationBatches}, recoverable_failures=${scanStats.recoverableFailures}, empty_ai_responses=${scanStats.emptyResearchResponses}, validator_dropped=${scanStats.validatorDropped}, duplicate_or_off_topic=${scanStats.duplicateOrOffTopic}, survivors=${results.length}.`,
  );

  if (finalResults.length > 0) {
    finalResults = await attachMerchBriefsToTrends(
      finalResults.map((trend) => ({ ...trend, product_type: productType })),
      "scan",
      { generationTimeoutMs: BROAD_SCAN_MERCH_BRIEF_TIMEOUT_MS },
    ) as TrendRecord[];
    finalResults = rerankTrendResultsWithMerchBrief(finalResults);
    saveTrendsToDbSupport(finalResults, productType);
    writeCachedJson(cacheKey, "trend_scan", finalResults);
  }

  return finalResults;
}

export { isRecoverableResearchError, scanBroadTrends };
