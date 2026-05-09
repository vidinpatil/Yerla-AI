import { safeJsonParse } from "../utils.ts";
import { normalizeUnitScore } from "../normalize.ts";
import {
  assessTopicQuality as assessTopicQualityPure,
  computeBroadScanSellProbability as computeBroadScanSellProbabilityPure,
  computeEvidenceQuality as computeEvidenceQualityPure,
  computeKeywordExpansionReadiness as computeKeywordExpansionReadinessPure,
  containsBrandRisk as containsBrandRiskPure,
  normalizeBuyerPersona as normalizeBuyerPersonaPure,
  normalizeSourceLabel as normalizeSourceLabelPure,
} from "../researchQualifiers.ts";
import { canonicalizeTopic, normalizeWhitespace } from "./topicHelpers.ts";
import type { DeepDiveRecord, TrendRecord } from "./types.ts";

const NEGATIVE_SIGNAL_HINTS = [
  "not found",
  "no result",
  "no major",
  "no strong",
  "no clear",
  "none",
  "minimal",
  "weak",
  "low demand",
  "declining",
  "zero",
];

const clamp01 = (value: any, fallback = 0) => normalizeUnitScore(value, fallback);

function normalizeSignalBreakdown(raw: any): Record<string, string> {
  if (!raw || typeof raw !== "object") return {};

  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value == null) continue;
    const normalized = normalizeWhitespace(String(value));
    if (normalized) result[key] = normalized;
  }
  return result;
}

function isPositiveSignal(value: string): boolean {
  const lower = value.toLowerCase();
  return !NEGATIVE_SIGNAL_HINTS.some((hint) => lower.includes(hint));
}

function countSignalSources(signalBreakdown: Record<string, string>) {
  const values = Object.values(signalBreakdown).filter(Boolean);
  const sourceCount = values.length;
  const positiveCount = values.filter(isPositiveSignal).length;
  return { sourceCount, positiveCount };
}

function validateAndHealTrendData(
  data: any,
  expectedSignals: readonly string[]
): TrendRecord | null {
  if (!data || typeof data !== "object" || !data.topic) return null;

  const topic = normalizeWhitespace(String(data.topic));
  const canonical_topic = canonicalizeTopic(topic);
  if (!topic || canonical_topic.length < 3) return null;

  const sell_reason = normalizeWhitespace(String(data.sell_reason || ""));
  const buyer_persona = normalizeBuyerPersonaPure(data.buyer_persona);
  const demand_score = clamp01(data.demand_score, 0.5);
  const competition_score = clamp01(data.competition_score, 0.5);
  const momentum_score = clamp01(data.momentum_score, 0.5);

  let opportunity_score = clamp01(data.opportunity_score, -1);
  if (opportunity_score < 0) {
    opportunity_score = (demand_score * 0.4) + ((1 - competition_score) * 0.4) + (momentum_score * 0.2);
  }

  const signal_breakdown = normalizeSignalBreakdown(
    typeof data.signal_breakdown === "object" ? data.signal_breakdown : safeJsonParse(data.signal_breakdown, {})
  );
  const { sourceCount } = countSignalSources(signal_breakdown);
  const evidence_quality = computeEvidenceQualityPure(
    signal_breakdown,
    opportunity_score,
    sell_reason,
    buyer_persona,
    expectedSignals
  );
  const topicQuality = assessTopicQualityPure(topic, sell_reason, buyer_persona);
  const keywordExpansion = computeKeywordExpansionReadinessPure(topic, sell_reason, buyer_persona);
  const riskFlags = [
    topicQuality.genericCommunityMatch ? "generic_community_label" : "",
    topicQuality.phraseLike ? "phrase_like_topic" : "",
    topicQuality.expandability < 0.45 ? "low_expandability" : "",
    topicQuality.merchability < 0.45 ? "low_merchability" : "",
    keywordExpansion.readiness < 0.52 ? "thin_keyword_branchability" : "",
    keywordExpansion.narrowComboHit ? "narrow_combo_topic" : "",
    sourceCount < 3 ? "thin_source_coverage" : "",
  ].filter(Boolean);

  if (sourceCount === 0 && !sell_reason) return null;
  if (sourceCount < 2 && evidence_quality < 0.35) return null;
  if (containsBrandRiskPure(topic) || containsBrandRiskPure(sell_reason)) return null;
  if (topicQuality.expandability < 0.25 && sourceCount < 4) return null;
  if (topicQuality.merchability < 0.3 && evidence_quality < 0.6) return null;
  if (keywordExpansion.readiness < 0.38 && sourceCount < 4) return null;

  const computedSellProbability = computeBroadScanSellProbabilityPure(
    opportunity_score,
    evidence_quality,
    sourceCount,
    topicQuality.overall
  );

  // Humor potential is provided by the model. Default to a neutral lean-into-humor
  // value (0.6) when missing — POD merch converts overwhelmingly on humor lines, so
  // the neutral default should not zero-out humor for trends the model forgot to score.
  const humor_potential = clamp01(data.humor_potential, 0.6);
  // Commercial-evidence scores. All default to 0.5 (neutral) so a missing
  // model field is treated as "no opinion" rather than a hard penalty.
  // - buyer_intent_score: real recent buyer-intent signals (asks, requests).
  // - gift_score: gift-purchase strength (gift buyers convert harder).
  // - identity_score: how strongly the buyer self-identifies.
  let buyer_intent_score = clamp01(data.buyer_intent_score, 0.5);
  // Vague-evidence guardrail: the model will sometimes return high
  // buyer_intent_score (0.7+) with empty or hand-wavy evidence ("there is
  // demand", "people are interested"). When the evidence string doesn't
  // actually quote a real shopper-intent signal verb, downgrade the score
  // to at most 0.5 (neutral) so it loses the ranking boost. We never
  // PROMOTE a low score — only clamp inflated ones.
  const buyerIntentEvidence = normalizeWhitespace(String((data as any).buyer_intent_evidence || ""));
  const SIGNAL_VERB_PATTERN = /\b(?:said|says|saying|asked|asking|posted|posting|requested|requesting|looking for|need|needs|needed|needing|where can i find|searching for|search for|want|wants|wanted|can'?t find|anyone know|anyone got|anyone have|recommend|recommended|recommendation|please make|i want|i'd love|i would love|begged|begging|comment|review|tweeted|tweets|asked for|asks for)\b/i;
  const evidenceIsVague =
    buyerIntentEvidence.length < 30 || !SIGNAL_VERB_PATTERN.test(buyerIntentEvidence);
  if (evidenceIsVague && buyer_intent_score > 0.5) {
    buyer_intent_score = 0.5;
  }
  const gift_score = clamp01(data.gift_score, 0.5);
  const identity_score = clamp01(data.identity_score, 0.5);

  return {
    topic,
    canonical_topic,
    source: normalizeSourceLabelPure(data.source, signal_breakdown),
    sell_reason,
    buyer_persona,
    sell_probability: computedSellProbability,
    demand_score,
    competition_score,
    momentum_score,
    opportunity_score,
    signal_breakdown,
    evidence_quality,
    source_count: sourceCount,
    merchability_score: topicQuality.merchability,
    expandability_score: topicQuality.expandability,
    topic_strength_score: topicQuality.overall,
    humor_potential,
    buyer_intent_score,
    gift_score,
    identity_score,
    risk_flags: riskFlags,
  };
}

// Phase 5.2 — conservative topic-grammar validator.
// Three tiers: ok | warn | block.
//   block: unambiguous sentence shape — word count > 5 AND a relative
//          pronoun (who / that / which). Both conditions must be true.
//          The actual production-broken topics are 7-8 words with "who",
//          so this threshold catches them while still requiring TWO
//          independent signals.
//   warn:  slogan-ish shapes but salvageable: word count > 5 alone, or
//          a relative pronoun alone, or a trailing participle verb.
//   ok:    everything else.
//
// Intentionally narrow. Per the Phase 5 guardrails: "no broad validator
// overreach". A topic is ONLY hard-rejected when length AND relative
// pronoun co-occur.
const TOPIC_RELATIVE_PRONOUNS = /\b(?:who|that|which)\b/i;
const TOPIC_TRAILING_PARTICIPLE_VERB = /\b(?:fueled|powered|running|captures?|judges?|spends?|prefers?|kneads?|shushes?|coordinates?|brews?|saves?|believes?|rediscovers?(?:ing)?)\b/i;

export type TopicGrammarVerdict =
  | { tier: "ok" }
  | { tier: "warn"; reason: string }
  | { tier: "block"; reason: string };

export function validateTopicGrammar(topic: any): TopicGrammarVerdict {
  const text = normalizeWhitespace(String(topic || ""));
  if (!text) return { tier: "block", reason: "empty_topic" };

  const words = text.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const hasRelativePronoun = TOPIC_RELATIVE_PRONOUNS.test(text);
  const hasTrailingVerb = TOPIC_TRAILING_PARTICIPLE_VERB.test(text);

  // Block tier — both LONG (> 5 words) and a relative clause. This is
  // the actual production-broken shape: "Retired Nurse who prefers plants
  // over people" (7 words + "who"), "Elementary Teacher who runs on
  // coffee and kindness" (8 words + "who"), etc.
  if (wordCount > 5 && hasRelativePronoun) {
    return { tier: "block", reason: "long_with_relative_clause" };
  }

  // Warn tier — slogan-ish shapes that we keep, just flagged.
  if (wordCount > 5) return { tier: "warn", reason: "word_count_over_5" };
  if (hasRelativePronoun) return { tier: "warn", reason: "contains_relative_pronoun" };
  if (hasTrailingVerb) return { tier: "warn", reason: "contains_trailing_verb" };

  return { tier: "ok" };
}

function validateAndHealDeepDiveData(data: any): DeepDiveRecord {
  const deepDiveEvidence = {
    amazon: normalizeWhitespace(String(data?.deep_dive_evidence?.amazon || "")),
    etsy: normalizeWhitespace(String(data?.deep_dive_evidence?.etsy || "")),
    social: normalizeWhitespace(String(data?.deep_dive_evidence?.social || "")),
    google_trends: normalizeWhitespace(String(data?.deep_dive_evidence?.google_trends || "")),
  };
  const source_count = Object.values(deepDiveEvidence).filter(Boolean).length;
  const visual_style_guide = {
    typography: normalizeWhitespace(String(data?.visual_style_guide?.typography || "")),
    colors: Array.isArray(data?.visual_style_guide?.colors)
      ? data.visual_style_guide.colors.map((color: any) => normalizeWhitespace(String(color))).filter(Boolean)
      : [],
    composition: normalizeWhitespace(String(data?.visual_style_guide?.composition || "")),
    graphics: normalizeWhitespace(String(data?.visual_style_guide?.graphics || "")),
    overall_vibe: normalizeWhitespace(String(data?.visual_style_guide?.overall_vibe || "")),
  };
  const winning_patterns = Array.isArray(data?.winning_patterns)
    ? data.winning_patterns
        .map((pattern: any) => ({
          pattern_name: normalizeWhitespace(String(pattern?.pattern_name || "")),
          description: normalizeWhitespace(String(pattern?.description || "")),
          evidence: normalizeWhitespace(String(pattern?.evidence || "")),
        }))
        .filter((pattern: any) => pattern.pattern_name || pattern.description || pattern.evidence)
    : [];
  const styleCompleteness =
    [
      visual_style_guide.typography,
      visual_style_guide.colors.length ? "colors" : "",
      visual_style_guide.composition,
      visual_style_guide.graphics,
      visual_style_guide.overall_vibe,
    ].filter(Boolean).length / 5;

  const rawConfidence = clamp01(data?.confidence_score, 0);
  const evidence_quality = Math.max(rawConfidence, Math.min(1, (source_count / 4) * 0.7 + styleCompleteness * 0.3));

  return {
    deep_dive_evidence: deepDiveEvidence,
    source_proof: normalizeWhitespace(String(data?.source_proof || "No proof provided")),
    visual_style_guide,
    winning_patterns,
    confidence_score: evidence_quality,
    source_count,
    evidence_quality,
  };
}

export {
  validateAndHealDeepDiveData,
  validateAndHealTrendData,
};
