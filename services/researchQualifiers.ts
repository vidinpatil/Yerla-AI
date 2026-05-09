import { normalizeUnitScore, normalizePercent } from "./normalize.ts";

const SIGNAL_KEYS = [
  "amazon_clothing",
  "amazon_demand",
  "etsy_apparel",
  "etsy_presence",
  "merch_bsr",
  "google_trends",
  "pinterest",
  "reddit_facebook",
  "social_velocity",
  "tiktok_youtube",
  "seasonal",
] as const;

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

const GENERIC_COMMUNITY_TERMS = [
  "enthusiast",
  "enthusiasts",
  "advocate",
  "advocates",
  "community",
  "communities",
  "lover",
  "lovers",
  "fans",
  "supporters",
] as const;

const MERCH_READY_HINTS = [
  "funny",
  "retro",
  "vintage",
  "proud",
  "mom",
  "dad",
  "grandma",
  "grandpa",
  "nurse",
  "teacher",
  "farmer",
  "gamer",
  "player",
  "maker",
  "builder",
  "artist",
  "coach",
  "club",
  "crew",
  "team",
  "squad",
  "league",
  "tribe",
  "life",
  "era",
  "humor",
  "aesthetic",
  "gift",
  "dog",
  "cat",
  "wife",
  "husband",
  "boyfriend",
  "girlfriend",
  "retired",
  "weekend",
  "daily",
  "chaos",
  "legend",
] as const;

const BUYER_ROLE_HINTS = [
  "mom",
  "moms",
  "dad",
  "dads",
  "nana",
  "nanas",
  "grandma",
  "grandmas",
  "grandpa",
  "grandpas",
  "teacher",
  "teachers",
  "nurse",
  "nurses",
  "wife",
  "wives",
  "husband",
  "husbands",
  "retired",
  "retiree",
  "bride",
  "groom",
  "sister",
  "brother",
] as const;

const BRANCH_EXPANSION_HINTS = [
  "gift",
  "gifting",
  "club",
  "crew",
  "tribe",
  "team",
  "squad",
  "league",
  "era",
  "life",
  "humor",
  "funny",
  "retro",
  "vintage",
  "proud",
  "aesthetic",
  "teacher",
  "nurse",
  "mom",
  "dad",
  "grandma",
  "grandpa",
  "retired",
  "player",
  "players",
  "maker",
  "makers",
  "builder",
  "builders",
  "legend",
  "chaos",
  "weekend",
  "daily",
] as const;

const GENERIC_INTEREST_WORLD_PATTERNS = [
  /\b[a-z]{5,}ing\b/,
  /\b[a-z]{6,}graphy\b/,
  /\b[a-z]{6,}ics\b/,
] as const;

const NARROW_COMBO_HINTS = [
  "prosecco",
  "wine",
  "margarita",
  "tequila",
  "beer",
  "coffee",
  "brunch",
  "cocktail",
  "latte",
] as const;

const PHRASE_NOISE_TERMS = [
  "responsibly",
  "officially",
  "literally",
  "totally",
  "absolutely",
  "sorry",
  "because",
  "please",
  "obsessed",
  "addicted",
  "powered",
  "chaos",
  "rules",
] as const;

const BRAND_RISK_PATTERNS = [
  /\b(?:kodak|portra|fujifilm|instax|canon|nikon|sony|disney|marvel|pokemon|star wars|harry potter|barbie|lego|minecraft|nintendo|playstation|xbox|valorant|counter[\s-]?strike|tesla|ford|chevy|adidas|nike|sanrio|hello kitty|pixar|nba|nfl|nhl|mlb)\b/i,
  /(?:\u00AE|\u2122|\u00C2\u00AE|\u00E2\u201E\u00A2)/,
] as const;

const clamp01 = (value: any, fallback = 0) => normalizeUnitScore(value, fallback);
const clampPercent = (value: any, fallback = 0) => normalizePercent(value, fallback);

function normalizeWhitespace(value: any): string {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function flattenStructuredText(value: any, depth = 0): string[] {
  if (depth > 3 || value == null) return [];
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    const normalized = normalizeWhitespace(String(value));
    if (!normalized || normalized === "[object Object]") return [];
    return [normalized];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item) => flattenStructuredText(item, depth + 1));
  }
  if (typeof value === "object") {
    return Object.values(value).flatMap((item) => flattenStructuredText(item, depth + 1));
  }
  return [];
}

export function normalizeBuyerPersona(value: any): string {
  const fragments = [...new Set(flattenStructuredText(value))].filter(Boolean);
  if (fragments.length === 0) return "";
  return normalizeWhitespace(fragments.slice(0, 6).join("; "));
}

export function containsBrandRisk(value: string): boolean {
  const text = normalizeWhitespace(String(value || ""));
  if (!text) return false;
  return BRAND_RISK_PATTERNS.some((pattern) => pattern.test(text)) || /(?:\u00AE|\u2122|\u00C2\u00AE|\u00E2\u201E\u00A2)/.test(text);
}

export function normalizeSourceLabel(rawSource: any, signalBreakdown: Record<string, string>) {
  const sourceText = normalizeWhitespace(String(rawSource || ""));
  const lower = sourceText.toLowerCase();
  const labels: string[] = [];
  const add = (label: string, shouldAdd: boolean) => {
    if (shouldAdd && !labels.includes(label)) labels.push(label);
  };

  add("Amazon", Boolean(signalBreakdown.amazon_clothing || signalBreakdown.amazon_demand) || /\bamazon\b/.test(lower));
  add("Etsy", Boolean(signalBreakdown.etsy_apparel || signalBreakdown.etsy_presence) || /\betsi\b/.test(lower));
  add("Google Trends", Boolean(signalBreakdown.google_trends) || /google trends|search trends|google\b/.test(lower));
  add("Reddit", Boolean(signalBreakdown.reddit_facebook) || /\breddit\b/.test(lower));
  add("TikTok", Boolean(signalBreakdown.tiktok_youtube) || /tiktok\b/.test(lower));
  add("YouTube", /youtube\b/.test(lower));
  add("Pinterest", Boolean(signalBreakdown.pinterest) || /pinterest\b/.test(lower));
  add("Forums", /forum|forums|community|communities/.test(lower));

  if (labels.length > 0) return labels.join(", ");
  return sourceText || "AI Discovery";
}

export function computeKeywordExpansionReadiness(topic: string, sellReason: string, buyerPersona: string) {
  const normalizedTopic = normalizeWhitespace(topic).toLowerCase();
  const normalizedSellReason = normalizeWhitespace(sellReason).toLowerCase();
  const normalizedBuyerPersona = normalizeWhitespace(buyerPersona).toLowerCase();
  const tokens = normalizedTopic.split(/\s+/).filter(Boolean);
  const wordCount = tokens.length;
  const hasBuyerRole = BUYER_ROLE_HINTS.some((hint) => normalizedTopic.includes(hint));
  const hasGenericInterestWorld = GENERIC_INTEREST_WORLD_PATTERNS.some((pattern) => pattern.test(normalizedTopic));
  const expansionHintCount =
    BRANCH_EXPANSION_HINTS.filter((hint) => normalizedTopic.includes(hint)).length +
    (hasGenericInterestWorld ? 1 : 0);
  const connectorCount = (normalizedTopic.match(/\s(?:and|with|plus|vs)\s|[&+/]/g) || []).length;
  const narrowComboHit = NARROW_COMBO_HINTS.some((hint) => normalizedTopic.includes(hint));
  const phraseNoiseCount = tokens.filter((token) =>
    PHRASE_NOISE_TERMS.includes(token as any) || (token.length >= 5 && token.endsWith("ly"))
  ).length;
  const phraseLike =
    /^(my|our|your|their|his|her|we|i|you)\b/.test(normalizedTopic) ||
    /\b(is|am|are|got|ready|just|but)\b/.test(normalizedTopic) ||
    /[:!?]/.test(topic) ||
    (phraseNoiseCount > 0 && wordCount <= 4) ||
    (phraseNoiseCount > 0 && hasBuyerRole);

  let readiness = 0.52;

  if (wordCount >= 2 && wordCount <= 4) readiness += 0.1;
  else if (wordCount === 5) readiness += 0.04;
  else if (wordCount >= 7) readiness -= 0.08;

  if (hasBuyerRole) readiness += 0.16;
  readiness += Math.min(0.14, expansionHintCount * 0.04);
  if (hasGenericInterestWorld) readiness += 0.04;

  if (normalizedSellReason.includes("gift") || normalizedBuyerPersona.includes("gift")) readiness += 0.04;
  if (normalizedSellReason.includes("identity") || normalizedBuyerPersona.includes("identity")) readiness += 0.03;
  if (normalizedBuyerPersona.includes("mom") || normalizedBuyerPersona.includes("dad") || normalizedBuyerPersona.includes("teacher") || normalizedBuyerPersona.includes("nurse")) readiness += 0.05;

  if (connectorCount > 0) readiness -= 0.06;
  if (connectorCount > 0 && !hasBuyerRole) readiness -= 0.06;
  if (narrowComboHit) readiness -= 0.12;
  if (narrowComboHit && connectorCount > 0) readiness -= 0.08;
  if (phraseLike) readiness -= 0.14;
  readiness -= Math.min(0.12, phraseNoiseCount * 0.04);

  return {
    readiness: Math.max(0, Math.min(1, readiness)),
    hasBuyerRole,
    hasGenericInterestWorld,
    phraseLike,
    connectorCount,
    narrowComboHit,
    phraseNoiseCount,
  };
}

export function assessTopicQuality(topic: string, sellReason: string, buyerPersona: string) {
  const normalizedTopic = normalizeWhitespace(topic).toLowerCase();
  const wordCount = normalizedTopic.split(/\s+/).filter(Boolean).length;
  const hasGenericInterestWorld = GENERIC_INTEREST_WORLD_PATTERNS.some((pattern) => pattern.test(normalizedTopic));
  const hasMerchHook = hasGenericInterestWorld || MERCH_READY_HINTS.some((hint) => normalizedTopic.includes(hint));
  const genericCommunityMatch = GENERIC_COMMUNITY_TERMS.some((term) => normalizedTopic.endsWith(term));
  const keywordExpansion = computeKeywordExpansionReadiness(topic, sellReason, buyerPersona);
  const phraseLike = keywordExpansion.phraseLike;

  let merchability = 0.55;
  let expandability = 0.55;

  if (wordCount >= 2 && wordCount <= 5) {
    merchability += 0.08;
    expandability += 0.08;
  } else if (wordCount >= 7) {
    merchability -= 0.07;
    expandability -= 0.1;
  }

  if (hasMerchHook) {
    merchability += 0.16;
    expandability += 0.08;
  }

  if (genericCommunityMatch) {
    merchability -= 0.12;
    expandability -= 0.2;
  }

  if (phraseLike) {
    expandability -= 0.18;
    merchability -= 0.05;
  }

  if (keywordExpansion.hasBuyerRole) {
    expandability += 0.08;
  }

  if (keywordExpansion.connectorCount > 0 && !keywordExpansion.hasBuyerRole) {
    expandability -= 0.08;
  }

  if (keywordExpansion.narrowComboHit) {
    expandability -= 0.12;
  }

  if (sellReason) merchability += 0.05;
  if (buyerPersona) expandability += 0.05;

  const overall = clamp01(
    (merchability * 0.45) +
    (expandability * 0.35) +
    (keywordExpansion.readiness * 0.2),
    0.45
  );
  return {
    merchability: clamp01(merchability, 0.45),
    expandability: clamp01(expandability, 0.45),
    overall,
    genericCommunityMatch,
    phraseLike,
    keywordExpansionReadiness: keywordExpansion.readiness,
  };
}

export function isPositiveSignal(value: string): boolean {
  const lower = value.toLowerCase();
  return !NEGATIVE_SIGNAL_HINTS.some((hint) => lower.includes(hint));
}

export function countSignalSources(signalBreakdown: Record<string, string>) {
  const values = Object.values(signalBreakdown).filter(Boolean);
  const sourceCount = values.length;
  const positiveCount = values.filter(isPositiveSignal).length;
  return { sourceCount, positiveCount };
}

export function computeEvidenceQuality(
  signalBreakdown: Record<string, string>,
  opportunityScore: number,
  sellReason: string,
  buyerPersona: string,
  expectedSignals: readonly string[] = SIGNAL_KEYS
): number {
  const { sourceCount, positiveCount } = countSignalSources(signalBreakdown);
  const sourceCoverage = Math.min(1, sourceCount / Math.max(1, expectedSignals.length));
  const positiveRatio = sourceCount > 0 ? positiveCount / sourceCount : 0;
  const narrativeBonus = (sellReason ? 0.05 : 0) + (buyerPersona ? 0.05 : 0);
  return Math.max(
    0,
    Math.min(1, (sourceCoverage * 0.45) + (positiveRatio * 0.35) + (opportunityScore * 0.15) + narrativeBonus)
  );
}

export function computeBroadScanSellProbability(opportunityScore: number, evidenceQuality: number, sourceCount: number, topicStrength: number) {
  const sourceStrength = Math.min(1, sourceCount / 6);
  const blended =
    (opportunityScore * 0.5) +
    (evidenceQuality * 0.22) +
    (sourceStrength * 0.13) +
    (topicStrength * 0.15);
  let curved = Math.pow(Math.max(0, Math.min(1, blended)), 1.22);
  if (sourceCount < 3) curved *= 0.93;
  if (evidenceQuality < 0.6) curved *= 0.95;
  if (topicStrength < 0.55) curved *= 0.9;
  return clampPercent(Math.round(curved * 100), 0);
}

function normalizeChanceLike(value: any) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  if (numeric > 1 && numeric <= 10) return clamp01(numeric / 10, 0);
  if (numeric > 10) return clamp01(numeric / 100, 0);
  return clamp01(numeric, 0);
}

export type BatchState = "strong" | "workable" | "thin";
export type TrendBatchAssessment = {
  state: BatchState;
  shouldRefill: boolean;
  actualCount: number;
  targetCount: number;
  strongCount: number;
  workableCount: number;
  averageSellProbability: number;
  averageMerchability: number;
  averageExpandability: number;
  reasons: string[];
};

export function assessTrendBatch(items: any[], targetCount = 10): TrendBatchAssessment {
  const trends = Array.isArray(items) ? items : [];
  const actualCount = trends.length;
  const normalized = trends.map((trend) => {
    const sellProbability = normalizeChanceLike(trend?.sell_probability);
    const merchability = clamp01(trend?.merchability_score, 0.45);
    const expandability = clamp01(trend?.expandability_score, 0.45);
    return { sellProbability, merchability, expandability };
  });

  const averageSellProbability = normalized.length > 0
    ? normalized.reduce((sum, item) => sum + item.sellProbability, 0) / normalized.length
    : 0;
  const averageMerchability = normalized.length > 0
    ? normalized.reduce((sum, item) => sum + item.merchability, 0) / normalized.length
    : 0;
  const averageExpandability = normalized.length > 0
    ? normalized.reduce((sum, item) => sum + item.expandability, 0) / normalized.length
    : 0;

  const strongCount = normalized.filter((trend) =>
    trend.sellProbability >= 0.74 &&
    trend.merchability >= 0.62 &&
    trend.expandability >= 0.58
  ).length;
  const workableCount = normalized.filter((trend) =>
    trend.sellProbability >= 0.62 &&
    trend.merchability >= 0.5 &&
    trend.expandability >= 0.48
  ).length;

  const reasons: string[] = [];
  if (actualCount < Math.min(targetCount, 7)) reasons.push("low_volume");
  if (strongCount < 4) reasons.push("few_strong_candidates");
  if (averageExpandability < 0.56) reasons.push("weak_expandability_mix");
  if (averageMerchability < 0.58) reasons.push("weak_merchability_mix");

  let state: BatchState = "thin";
  if (
    actualCount >= Math.min(targetCount, 8) &&
    strongCount >= 4 &&
    averageSellProbability >= 0.7 &&
    averageExpandability >= 0.58
  ) {
    state = "strong";
  } else if (
    actualCount >= 5 &&
    workableCount >= 3 &&
    averageSellProbability >= 0.6
  ) {
    state = "workable";
  }

  return {
    state,
    shouldRefill: state !== "strong" && reasons.length > 0,
    actualCount,
    targetCount,
    strongCount,
    workableCount,
    averageSellProbability,
    averageMerchability,
    averageExpandability,
    reasons,
  };
}
