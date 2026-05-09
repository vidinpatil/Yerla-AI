import { normalizeIdeaCandidate } from "../designHelpers.ts";
import { parseTrendMerchBrief } from "../merchBrief.ts";
import { assessTopicQuality } from "../researchQualifiers.ts";

const AUTOMATION_HARD_META_PATTERNS = [
  /\bhyper[-\s]?specific\b/i,
  /\boddly specific\b/i,
  /\bvery specific\b/i,
] as const;

const AUTOMATION_SOFT_ABSTRACT_TERMS = [
  "nostalgia",
  "aesthetic",
  "vibes",
  "energy",
  "core",
  "coded",
] as const;

function normalizeAutomationProbability(value: any) {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric)) return 0;
  return numeric > 1 ? Math.max(0, Math.min(1, numeric / 100)) : Math.max(0, Math.min(1, numeric));
}

// Freshness gate — see ranking.ts for the same logic. Older trends get a
// small penalty (max 0.06) so automation runs hunt fresh angles instead of
// repeatedly picking the same stale picks.
function computeAutomationFreshnessPenalty(lastResearchedAt?: string | null): number {
  if (!lastResearchedAt) return 0;
  const timestamp = Date.parse(String(lastResearchedAt));
  if (!Number.isFinite(timestamp)) return 0;
  const ageDays = (Date.now() - timestamp) / (1000 * 60 * 60 * 24);
  if (ageDays <= 21) return 0;
  const ramp = Math.min(1, (ageDays - 21) / (60 - 21));
  return 0.01 + ramp * 0.05;
}

function computeAutomationTrendScore(trend: any, generalMode: boolean) {
  const topic = String(trend?.topic || "").trim();
  const quality = assessTopicQuality(topic, String(trend?.sell_reason || ""), String(trend?.buyer_persona || ""));
  const normalized = topic.toLowerCase();
  const hardMeta = AUTOMATION_HARD_META_PATTERNS.some((pattern) => pattern.test(topic));
  const softAbstractHits = AUTOMATION_SOFT_ABSTRACT_TERMS.filter((term) => normalized.includes(term)).length;
  const merchBrief = parseTrendMerchBrief(trend?.merch_brief_json || trend?.merch_brief);

  // Humor potential: trends where humor is the winning lane convert harder on POD
  // merch. Default 0.6 mirrors the validators' neutral fallback so legacy rows that
  // pre-date this column do not get punished.
  const humorPotential = Math.max(0, Math.min(1, Number(trend?.humor_potential ?? 0.6)));
  // Commercial-evidence signals (default 0.5 = neutral for legacy rows so old
  // trends are unchanged at the median).
  const buyerIntent = Math.max(0, Math.min(1, Number(trend?.buyer_intent_score ?? 0.5)));
  const giftStrength = Math.max(0, Math.min(1, Number(trend?.gift_score ?? 0.5)));
  const identityStrength = Math.max(0, Math.min(1, Number(trend?.identity_score ?? 0.5)));

  // Weights rebalanced from baseline (sell 0.32, merch 0.20, expand 0.22,
  // topic 0.18, humor 0.08) to add buyer-intent (0.07), gift (0.04),
  // identity (0.04). Net 0.15 shifted off the existing sliders so the total
  // signature is the same; old rows stay roughly where they were.
  let score =
    normalizeAutomationProbability(trend?.sell_probability) * 0.27 +
    Number(trend?.merchability_score || quality.merchability || 0) * 0.18 +
    Number(trend?.expandability_score || quality.expandability || 0) * 0.20 +
    Number(trend?.topic_strength_score || quality.overall || 0) * 0.16 +
    humorPotential * 0.08 +
    buyerIntent * 0.07 +
    giftStrength * 0.04 +
    identityStrength * 0.04;
  score += Number(merchBrief?.briefScore || trend?.merch_brief_score || 0) * 0.14;
  score += Math.min(0.04, (merchBrief?.phraseLanes?.length || 0) * 0.006);
  score += Math.min(0.03, (merchBrief?.keywordSeeds?.length || 0) * 0.005);

  if (hardMeta) score -= 0.22;
  if (generalMode && !quality.phraseLike && softAbstractHits > 0 && !quality.genericCommunityMatch) {
    score -= Math.min(0.16, softAbstractHits * 0.05);
  }
  if (generalMode && !quality.keywordExpansionReadiness) {
    score -= 0.08;
  }
  if (quality.phraseLike) score -= 0.08;
  score -= computeAutomationFreshnessPenalty(trend?.last_researched_at);

  return score;
}

export function rankAutomationTrendCandidates(trends: any[], generalMode = false) {
  return [...trends].sort((left, right) => {
    const scoreDiff = computeAutomationTrendScore(right, generalMode) - computeAutomationTrendScore(left, generalMode);
    if (Math.abs(scoreDiff) > 0.0001) return scoreDiff;
    return Number(right?.sell_probability || 0) - Number(left?.sell_probability || 0);
  });
}

export function selectAutomationIdea(idea: any) {
  return normalizeIdeaCandidate(idea);
}
