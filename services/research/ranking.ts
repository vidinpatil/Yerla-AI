import { assessTopicQuality, assessTrendBatch, computeKeywordExpansionReadiness } from "../researchQualifiers.ts";
import {
  BROAD_SCAN_LOW_RESULT_RESCUE_MIN_REMAINING_MS,
  BROAD_SCAN_LOW_RESULT_TARGET_MIN,
  MAX_BROAD_SCAN_TOPICS,
  TSHIRT_USABLE_RETURN_MIN,
  TSHIRT_USABLE_RETURN_REMAINING_MS,
} from "./constants.ts";
import type { TrendRecord } from "./types.ts";

function scoreDiscoveredTopicCandidate(topic: string) {
  const quality = assessTopicQuality(topic, "", "");
  const keywordExpansion = computeKeywordExpansionReadiness(topic, "", "");
  // Sharp phrasing (e.g. "plant dad", "certified HVAC grandma") is what sells in 2026.
  // We keep a tiny signal-only penalty so obvious finished-poster quotes still get nudged
  // down, but we no longer punish useful micro-niche crossovers.
  return (
    (quality.overall * 0.42) +
    (quality.expandability * 0.24) +
    (quality.merchability * 0.14) +
    (keywordExpansion.readiness * 0.2) -
    (keywordExpansion.phraseLike ? 0.02 : 0) -
    (keywordExpansion.narrowComboHit ? 0.015 : 0) -
    Math.min(0.02, (keywordExpansion.phraseNoiseCount || 0) * 0.01)
  );
}

// Freshness gate — trends older than ~3 weeks lose a small score so the
// system keeps hunting fresh angles instead of recycling stale picks. The
// penalty is bounded (max 0.06) and only kicks in past the 21-day mark.
// Linear ramp from 21 to 60 days, then capped — never zeroes out a strong
// trend, just nudges fresher trends ahead at equal merit.
function computeFreshnessPenalty(lastResearchedAt?: string | null): number {
  if (!lastResearchedAt) return 0;
  const timestamp = Date.parse(String(lastResearchedAt));
  if (!Number.isFinite(timestamp)) return 0;
  const ageDays = (Date.now() - timestamp) / (1000 * 60 * 60 * 24);
  if (ageDays <= 21) return 0;
  // Linear ramp: 0.01 at 21d -> 0.06 at 60d, capped beyond.
  const ramp = Math.min(1, (ageDays - 21) / (60 - 21));
  return 0.01 + ramp * 0.05;
}

function getTrendReturnScore(trend: TrendRecord) {
  const sellProbability = Math.max(0, Math.min(1, Number(trend.sell_probability || 0) / 100));
  const evidenceQuality = Math.max(0, Math.min(1, Number(trend.evidence_quality || 0)));
  const sourceStrength = Math.max(0, Math.min(1, Number(trend.source_count || 0) / 6));
  const merchability = Math.max(0, Math.min(1, Number(trend.merchability_score || 0)));
  const expandability = Math.max(0, Math.min(1, Number(trend.expandability_score || 0)));
  const topicStrength = Math.max(0, Math.min(1, Number(trend.topic_strength_score || 0)));
  // POD merch converts overwhelmingly on humor; rank trends with strong humor lanes
  // ahead of dry trends with similar evidence so the keyword/idea stages have signals
  // to lock onto. Default 0.6 mirrors the validators' neutral fallback.
  const humorPotential = Math.max(0, Math.min(1, Number((trend as any).humor_potential ?? 0.6)));
  // Commercial-evidence signals. Default 0.5 = neutral so legacy rows
  // without these scores are neither boosted nor penalized — only trends
  // with explicit AI-rated buyer intent / gift / identity move the needle.
  const buyerIntent = Math.max(0, Math.min(1, Number((trend as any).buyer_intent_score ?? 0.5)));
  const giftStrength = Math.max(0, Math.min(1, Number((trend as any).gift_score ?? 0.5)));
  const identityStrength = Math.max(0, Math.min(1, Number((trend as any).identity_score ?? 0.5)));
  const keywordExpansion = computeKeywordExpansionReadiness(
    trend.topic,
    trend.sell_reason,
    trend.buyer_persona,
  );
  const keywordReadiness = keywordExpansion.readiness;
  const buyerWorldBonus =
    (keywordExpansion.hasBuyerRole ? 0.035 : 0) +
    (keywordExpansion.hasGenericInterestWorld ? 0.02 : 0) +
    (keywordExpansion.connectorCount === 0 ? 0.01 : 0);
  // Softened: micro-niche sharp phrasing is a winner pattern, not noise.
  const phrasePenalty =
    (keywordExpansion.phraseLike ? 0.018 : 0) +
    (keywordExpansion.narrowComboHit ? 0.012 : 0) +
    Math.min(0.02, (keywordExpansion.phraseNoiseCount || 0) * 0.012);
  const freshnessPenalty = computeFreshnessPenalty((trend as any).last_researched_at);

  // Weights rebalanced from the previous (sell 0.26, keyword 0.24, expand 0.14,
  // evidence 0.11, merch 0.09, humor 0.08, topic 0.045, source 0.025) baseline
  // to add buyer-intent (0.07), gift (0.04), identity (0.04). Net 0.15 of
  // weight redistributed proportionally from the existing sliders so the
  // total still sums near 1.0 and old trends without these fields (defaulting
  // to 0.5) end up unchanged at the median. This means humor + commercial
  // evidence together drive ~23% of ranking, vs 8% before.
  return (
    (sellProbability * 0.22) +
    (keywordReadiness * 0.20) +
    (expandability * 0.12) +
    (evidenceQuality * 0.10) +
    (merchability * 0.08) +
    (humorPotential * 0.08) +
    (buyerIntent * 0.07) +
    (giftStrength * 0.04) +
    (identityStrength * 0.04) +
    (topicStrength * 0.04) +
    (sourceStrength * 0.02) +
    buyerWorldBonus -
    phrasePenalty -
    freshnessPenalty
  );
}

function selectBestTrendResults(results: TrendRecord[], targetCount = MAX_BROAD_SCAN_TOPICS) {
  return [...results]
    .sort((left, right) => {
      const scoreDelta = getTrendReturnScore(right) - getTrendReturnScore(left);
      if (scoreDelta !== 0) return scoreDelta;
      const sellDelta = (right.sell_probability || 0) - (left.sell_probability || 0);
      if (sellDelta !== 0) return sellDelta;
      return (right.source_count || 0) - (left.source_count || 0);
    })
    .slice(0, targetCount);
}

function rerankTrendResultsWithMerchBrief(results: TrendRecord[]) {
  return [...results].sort((left, right) => {
    const leftBriefScore = Number((left as any)?.merch_brief?.briefScore || (left as any)?.merch_brief_score || 0);
    const rightBriefScore = Number((right as any)?.merch_brief?.briefScore || (right as any)?.merch_brief_score || 0);
    const leftLaneBonus =
      Math.min(0.04, (((left as any)?.merch_brief?.phraseLanes?.length || 0) * 0.006)) +
      Math.min(0.03, (((left as any)?.merch_brief?.keywordSeeds?.length || 0) * 0.004));
    const rightLaneBonus =
      Math.min(0.04, (((right as any)?.merch_brief?.phraseLanes?.length || 0) * 0.006)) +
      Math.min(0.03, (((right as any)?.merch_brief?.keywordSeeds?.length || 0) * 0.004));
    const leftScore = getTrendReturnScore(left) + (leftBriefScore * 0.12) + leftLaneBonus;
    const rightScore = getTrendReturnScore(right) + (rightBriefScore * 0.12) + rightLaneBonus;
    if (rightScore !== leftScore) return rightScore - leftScore;
    return (Number(right.sell_probability || 0) - Number(left.sell_probability || 0));
  });
}

function shouldRunTrendRefill(results: TrendRecord[]) {
  const ranked = selectBestTrendResults(results);
  const assessment = assessTrendBatch(ranked, MAX_BROAD_SCAN_TOPICS);
  return {
    ranked,
    assessment,
    shouldRefill: ranked.length < MAX_BROAD_SCAN_TOPICS || assessment.shouldRefill,
  };
}

function shouldReturnUsableTshirtBatch(params: {
  productType: string;
  ranked: TrendRecord[];
  assessment: ReturnType<typeof assessTrendBatch>;
  scanStartedAt: number;
  budgetMs: number;
}) {
  if (params.productType !== "t-shirt") return false;
  if (params.ranked.length < TSHIRT_USABLE_RETURN_MIN) return false;
  if (params.assessment.state === "thin") return false;
  return (params.budgetMs - (Date.now() - params.scanStartedAt)) <= TSHIRT_USABLE_RETURN_REMAINING_MS;
}

function shouldRunLowResultTrendRescue(params: {
  ranked: TrendRecord[];
  assessment: ReturnType<typeof assessTrendBatch>;
  remainingMs: number;
  targetMin?: number;
  minRemainingMs?: number;
}) {
  const requestedTargetMin = Number(params.targetMin ?? BROAD_SCAN_LOW_RESULT_TARGET_MIN);
  const requestedMinRemainingMs = Number(params.minRemainingMs ?? BROAD_SCAN_LOW_RESULT_RESCUE_MIN_REMAINING_MS);
  const targetMin = Math.max(
    1,
    Math.min(
      MAX_BROAD_SCAN_TOPICS,
      Number.isFinite(requestedTargetMin) ? requestedTargetMin : BROAD_SCAN_LOW_RESULT_TARGET_MIN,
    ),
  );
  const minRemainingMs = Math.max(
    0,
    Number.isFinite(requestedMinRemainingMs)
      ? requestedMinRemainingMs
      : BROAD_SCAN_LOW_RESULT_RESCUE_MIN_REMAINING_MS,
  );
  if (!Array.isArray(params.ranked) || params.ranked.length >= targetMin) return false;
  if (!Number.isFinite(params.remainingMs) || params.remainingMs < minRemainingMs) return false;
  if (params.assessment.state === "strong") return false;
  return params.assessment.actualCount < targetMin;
}

export {
  rerankTrendResultsWithMerchBrief,
  scoreDiscoveredTopicCandidate,
  selectBestTrendResults,
  shouldRunLowResultTrendRescue,
  shouldReturnUsableTshirtBatch,
  shouldRunTrendRefill,
};
