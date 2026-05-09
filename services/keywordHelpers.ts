import { normalizeUnitScore } from "./normalize.ts";
import {
  getCommercialAngleLabel,
  normalizeCommercialAngle,
} from "../src/constants/commercialAngles.ts";
import { getTrendMerchBriefState, parseTrendMerchBrief } from "./merchBrief.ts";

const normalizeFractionScore = (value: any, fallback = 0.5) => normalizeUnitScore(value, fallback);
export type BatchState = "strong" | "workable" | "thin";
export type KeywordBatchAssessment = {
  state: BatchState;
  shouldRefill: boolean;
  actualCount: number;
  targetCount: number;
  uniqueBranches: number;
  uniqueAngles: number;
  strongCount: number;
  averageOpportunity: number;
  averageBranchSellability: number;
  reasons: string[];
  humorRequired: boolean;
  humorCoverage: number;
  humorTarget: number;
};

// Brief-derived signals that tell the keyword stage humor is on-niche for this trend.
// Passed in optionally so legacy single-arg callers (UI, automation) keep working unchanged.
export type KeywordHumorSignals = {
  humorAngles?: string[];
  humorModes?: string[];
  buyerTensions?: string[];
  insiderJokes?: string[];
  humorIntensity?: string | null;
};

const HUMOR_PHRASE_MARKERS = [
  "funny",
  "joke",
  "humor",
  "humour",
  "sarcastic",
  "sarcasm",
  "ironic",
  "irony",
  "deadpan",
  "self own",
  "self-own",
  "tired",
  "exhausted",
  "introvert",
  "burnout",
  "snark",
  "sassy",
  "sass",
  "chaos",
  "chaotic",
  "barely",
  "snore",
  "honestly",
  "regret",
  "guilty",
  "lazy",
  "petty",
  "drama",
] as const;

function tokenizeHumorMarkers(values: string[]): string[] {
  const out = new Set<string>();
  for (const value of values) {
    const lowered = String(value || "").toLowerCase();
    if (!lowered) continue;
    for (const token of lowered.split(/[^a-z0-9]+/)) {
      if (token && token.length >= 4) out.add(token);
    }
  }
  return Array.from(out);
}

function keywordEncodesHumor(
  item: any,
  briefMarkers: string[],
  briefMarkerPhrases: string[],
): boolean {
  const angle = String(item?.commercial_angle || "").toLowerCase();
  if (angle === "humor_sarcasm" || angle === "profession_tribe") return true;

  const haystack = [
    item?.phrase,
    item?.niche_branch,
    item?.branch_family,
    item?.buyer_hook,
    item?.best_design_angle,
  ]
    .map((value) => String(value || "").toLowerCase())
    .join(" | ");
  if (!haystack.trim()) return false;

  for (const marker of HUMOR_PHRASE_MARKERS) {
    if (haystack.includes(marker)) return true;
  }
  for (const phrase of briefMarkerPhrases) {
    if (phrase && haystack.includes(phrase)) return true;
  }
  for (const token of briefMarkers) {
    if (token && haystack.includes(token)) return true;
  }
  return false;
}

const BRAND_RISK_PATTERNS = [
  /\b(?:kodak|portra|fujifilm|instax|canon|nikon|sony|disney|marvel|pokemon|star wars|harry potter|barbie|lego|minecraft|nintendo|playstation|xbox|valorant|counter[\s-]?strike|tesla|ford|chevy|adidas|nike|sanrio|hello kitty|pixar|nba|nfl|nhl|mlb)\b/i,
  /(?:\u00AE|\u2122|\u00C2\u00AE|\u00E2\u201E\u00A2)/,
] as const;

const WEAK_CREATIVE_SEED_PATTERNS = [
  /^(?:gift for|present for)\b/i,
  /^(?:retro|vintage|weekend|everyday)\b/i,
  /\b(?:club|crew|life|team|social club)\b$/i,
  /\b(?:gift|gifts)\b.{0,20}\b(?:for|idea)\b/i,
] as const;

function countIdeaWords(value: string) {
  return normalizeFreeText(value).split(/\s+/).filter(Boolean).length;
}

export function isWeakCreativeSeedPhrase(value: any): boolean {
  const phrase = normalizeFreeText(value).toLowerCase();
  if (!phrase) return true;
  const wordCount = countIdeaWords(phrase);
  return WEAK_CREATIVE_SEED_PATTERNS.some((pattern) => pattern.test(phrase)) ||
    (/\b(?:club|crew|life|team)\b$/i.test(phrase) && wordCount <= 4);
}

export function isWeakCreativeSeedKeyword(keyword: any): boolean {
  const phrase = normalizeFreeText(keyword?.phrase);
  const reason = normalizeFreeText(keyword?.commercial_angle_reason || keyword?.angle_reason);
  const nicheBranch = normalizeFreeText(keyword?.niche_branch);

  if (!phrase) return true;
  if (reason.toLowerCase().startsWith("[synthetic]")) return true;
  if (isWeakCreativeSeedPhrase(phrase)) return true;
  if (phrase.toLowerCase() === nicheBranch.toLowerCase() && isWeakCreativeSeedPhrase(nicheBranch)) return true;
  return false;
}

export function normalizeCompetitionLevel(value: any): "Low" | "Medium" | "High" {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "low") return "Low";
  if (normalized === "high") return "High";
  return "Medium";
}

export function normalizeBranch(value: any, topicFallback: string) {
  const branch = String(value || topicFallback || "").replace(/\s+/g, " ").trim();
  return branch || topicFallback;
}

export function containsBrandRisk(value: any) {
  const text = String(value || "").trim();
  if (!text) return false;
  return BRAND_RISK_PATTERNS.some((pattern) => pattern.test(text)) || /(?:\u00AE|\u2122|\u00C2\u00AE|\u00E2\u201E\u00A2)/.test(text);
}

export function normalizeFreeText(value: any) {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    const normalized = String(value).replace(/\s+/g, " ").trim();
    return normalized === "[object Object]" ? "" : normalized;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeFreeText(item)).filter(Boolean).join("; ").replace(/\s+/g, " ").trim();
  }
  if (typeof value === "object") {
    return Object.values(value).map((item) => normalizeFreeText(item)).filter(Boolean).join("; ").replace(/\s+/g, " ").trim();
  }
  return "";
}

export function diversifyKeywordOrder(items: any[]) {
  const remaining = [...items].sort((a, b) => b.opportunity_score - a.opportunity_score);
  const selected: any[] = [];
  const seenAngles = new Set<string>();
  const seenBranches = new Set<string>();
  const seenFamilies = new Set<string>();

  while (remaining.length > 0) {
    let bestIndex = 0;
    let bestScore = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const item = remaining[i];
      const branchKey = String(item.niche_branch || item.phrase || "").toLowerCase();
      const angleKey = String(item.commercial_angle || "");
      const familyKey = String(item.branch_family || "").toLowerCase();
      const diversityBonus =
        (seenBranches.has(branchKey) ? 0 : 0.14) +
        (seenAngles.has(angleKey) ? 0 : 0.1) +
        (familyKey && !seenFamilies.has(familyKey) ? 0.08 : 0);
      const giftingBonus = item.gifting_potential ? 0.015 : 0;
      const branchStrength = normalizeFractionScore(item.branch_sellability_score, item.opportunity_score);
      const exploratoryPenalty = item.exploratory_flag ? 0.03 : 0;
      const weakCreativeSeedPenalty = isWeakCreativeSeedKeyword(item) ? 0.08 : 0;
      const score =
        (item.opportunity_score * 0.62) +
        (branchStrength * 0.25) +
        diversityBonus +
        giftingBonus -
        exploratoryPenalty -
        weakCreativeSeedPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }

    const [picked] = remaining.splice(bestIndex, 1);
    selected.push(picked);
    seenBranches.add(String(picked.niche_branch || picked.phrase || "").toLowerCase());
    seenAngles.add(String(picked.commercial_angle || ""));
    if (picked.branch_family) seenFamilies.add(String(picked.branch_family).toLowerCase());
  }

  return selected;
}

export function assessKeywordBatch(
  items: any[],
  targetCount = 12,
  humorSignals?: KeywordHumorSignals,
): KeywordBatchAssessment {
  const keywords = Array.isArray(items) ? items : [];
  const actualCount = keywords.length;
  const uniqueBranches = new Set(
    keywords.map((item) => String(item?.niche_branch || item?.phrase || "").toLowerCase()).filter(Boolean)
  ).size;
  const uniqueAngles = new Set(
    keywords.map((item) => String(item?.commercial_angle || "").toLowerCase()).filter(Boolean)
  ).size;

  const normalized = keywords.map((item) => {
    const opportunity = normalizeFractionScore(item?.opportunity_score, 0.5);
    const branchSellability = normalizeFractionScore(item?.branch_sellability_score, opportunity);
    const exploratory = Boolean(item?.exploratory_flag);
    return { opportunity, branchSellability, exploratory };
  });

  const averageOpportunity = normalized.length > 0
    ? normalized.reduce((sum, item) => sum + item.opportunity, 0) / normalized.length
    : 0;
  const averageBranchSellability = normalized.length > 0
    ? normalized.reduce((sum, item) => sum + item.branchSellability, 0) / normalized.length
    : 0;
  const strongCount = normalized.filter((item, index) =>
    !item.exploratory &&
    item.opportunity >= 0.68 &&
    item.branchSellability >= 0.66 &&
    !isWeakCreativeSeedKeyword(keywords[index])
  ).length;

  // Humor coverage gate: when the merch brief carries any humor signal, refuse to call the
  // batch "strong" until at least N keywords actually encode that humor. This is the
  // missing measurement that made the soft "REQUIRED" prompt language toothless before.
  const briefHumorPool = [
    ...(humorSignals?.humorAngles || []),
    ...(humorSignals?.humorModes || []),
    ...(humorSignals?.buyerTensions || []),
    ...(humorSignals?.insiderJokes || []),
  ].map((value) => String(value || "").toLowerCase()).filter(Boolean);
  const humorRequired = briefHumorPool.length > 0;
  const intensity = String(humorSignals?.humorIntensity || "").toLowerCase();
  const humorTarget = humorRequired
    ? (intensity === "strong" || intensity === "weird" ? 5 : 4)
    : 0;
  const briefMarkerTokens = humorRequired ? tokenizeHumorMarkers(briefHumorPool) : [];
  const briefMarkerPhrases = humorRequired ? briefHumorPool : [];
  const humorCoverage = humorRequired
    ? keywords.filter((item) => keywordEncodesHumor(item, briefMarkerTokens, briefMarkerPhrases)).length
    : 0;

  const reasons: string[] = [];
  if (actualCount < Math.min(targetCount, 10)) reasons.push("low_phrase_count");
  if (uniqueBranches < 4) reasons.push("low_branch_diversity");
  if (uniqueAngles < 3) reasons.push("low_angle_diversity");
  if (strongCount < 4) reasons.push("few_strong_branches");
  if (humorRequired && humorCoverage < humorTarget) reasons.push("low_humor_coverage");

  let state: BatchState = "thin";
  if (
    actualCount >= Math.min(targetCount, 12) &&
    uniqueBranches >= 5 &&
    uniqueAngles >= 4 &&
    strongCount >= 4 &&
    averageOpportunity >= 0.65 &&
    (!humorRequired || humorCoverage >= humorTarget)
  ) {
    state = "strong";
  } else if (
    actualCount >= 8 &&
    uniqueBranches >= 3 &&
    uniqueAngles >= 2 &&
    averageOpportunity >= 0.58
  ) {
    state = "workable";
  }

  return {
    state,
    shouldRefill: state !== "strong" && reasons.length > 0,
    actualCount,
    targetCount,
    uniqueBranches,
    uniqueAngles,
    strongCount,
    averageOpportunity,
    averageBranchSellability,
    reasons,
    humorRequired,
    humorCoverage,
    humorTarget,
  };
}

export function normalizeKeywordRecord(keyword: any) {
  const normalizedOpportunity = normalizeFractionScore(keyword.opportunity_score, 0.5);
  const rawBranchSellability = Number(keyword?.branch_sellability_score);
  const branchSellabilityScore =
    Number.isFinite(rawBranchSellability) && rawBranchSellability > 0
      ? normalizeFractionScore(rawBranchSellability, normalizedOpportunity)
      : normalizedOpportunity;
  const trendMerchBrief = parseTrendMerchBrief(keyword.trend_merch_brief_json || keyword.trend_merch_brief);

  return {
    ...keyword,
    buyer_persona: normalizeFreeText(keyword.buyer_persona),
    trend_merch_brief: trendMerchBrief,
    trend_merch_brief_state: getTrendMerchBriefState(trendMerchBrief),
    branch_family: normalizeFreeText(keyword.branch_family) || getCommercialAngleLabel(normalizeCommercialAngle(keyword.commercial_angle)),
    buyer_hook:
      normalizeFreeText(keyword.buyer_hook) ||
      normalizeFreeText(keyword.best_design_angle) ||
      `${getCommercialAngleLabel(normalizeCommercialAngle(keyword.commercial_angle))} buyers who identify with ${normalizeBranch(keyword.niche_branch, keyword.phrase)}`,
    branch_sellability_score: branchSellabilityScore,
    exploratory_flag: Boolean(keyword.exploratory_flag),
    weak_creative_seed: isWeakCreativeSeedKeyword(keyword),
  };
}
