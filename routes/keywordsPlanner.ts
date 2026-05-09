import { normalizeUnitScore } from "../services/normalize.ts";
import {
  buildMerchBriefPromptBlock,
  ensureTrendMerchBriefForTrend,
  parseTrendMerchBrief,
} from "../services/merchBrief.ts";
import {
  assessKeywordBatch as assessKeywordBatchPure,
  containsBrandRisk as containsBrandRiskPure,
  diversifyKeywordOrder as diversifyKeywordOrderPure,
  normalizeBranch as normalizeBranchPure,
  normalizeCompetitionLevel as normalizeCompetitionLevelPure,
  normalizeFreeText as normalizeFreeTextPure,
  normalizeKeywordRecord as normalizeKeywordRecordPure,
} from "../services/keywordHelpers.ts";
import {
  getCommercialAngleLabel,
  getCommercialAngleShortLabel,
  normalizeCommercialAngle,
} from "../src/constants/commercialAngles.ts";
import type { CommercialAngleId } from "../src/constants/commercialAngles.ts";

const normalizeFractionScore = (value: any, fallback = 0.5) => normalizeUnitScore(value, fallback);
const KEYWORD_FALLBACKS = {
  demand: 0.35,
  momentum: 0.35,
  competition: 0.65,
} as const;
const BUYER_ROLE_TERMS = [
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
  "retired",
  "retiree",
  "player",
  "players",
] as const;
const TOPIC_FILLER_TERMS = [
  "life",
  "era",
  "club",
  "crew",
  "tribe",
  "team",
  "gift",
  "gifts",
  "funny",
  "retro",
  "vintage",
  "proud",
  "aesthetic",
  "style",
  "with",
  "and",
  "for",
  "the",
  "my",
  "our",
  "your",
  "favorite",
  "lover",
  "lovers",
  "obsessed",
  "obsession",
  "addict",
  "addicted",
  "responsibly",
  "officially",
  "literally",
  "totally",
  "absolutely",
  "sorry",
  "because",
  "please",
  "powered",
  "pure",
  "enthusiasm",
  "energy",
  "chaos",
  "vibes",
  "vibe",
  "forever",
  "queen",
  "king",
  "legend",
  "legends",
] as const;

const CONTEXT_NOISE_TERMS = [
  "strong",
  "clear",
  "lane",
  "angle",
  "buyers",
  "buyer",
  "shopping",
  "shopper",
  "search",
  "searches",
  "phrase",
  "phrases",
  "weekend",
  "daily",
  "busy",
  "who",
  "that",
  "those",
  "these",
  "love",
  "loves",
  "giftable",
  "wearable",
  "design",
  "designs",
  "shirt",
  "shirts",
  "tee",
  "tees",
  "apparel",
  "market",
  "strongest",
  "commercial",
  "niche",
  "pod",
  "identity",
  "gifting",
  "humor",
  "buyers",
  "buying",
  "gifts",
  "gift",
] as const;

const ROLE_SINGULAR_MAP: Record<string, string> = {
  moms: "mom",
  dads: "dad",
  nanas: "nana",
  grandmas: "grandma",
  grandpas: "grandpa",
  teachers: "teacher",
  nurses: "nurse",
  wives: "wife",
  husbands: "husband",
  players: "player",
};

const QUALITY_BUCKET_PRIORITY = [
  "identity",
  "humor",
  "self_own",
  "insider_truth",
  "gifting",
  "cute_adult_truth",
  "retro",
  "tribe",
  "lifestyle",
] as const;

export type KeywordCoverageBucket = {
  id: string;
  label: string;
  anchor: string;
  nicheBranch: string;
  phraseTemplates: string[];
  commercialAngle: CommercialAngleId;
  branchFamily: string;
  buyerHook: string;
  giftingPotential: boolean;
  exploratory: boolean;
  coverageTerms: string[];
};

export type KeywordExpansionGuidance = {
  buyerWorld: string;
  branchLanes: string[];
  topicCore: string;
  roleSingular: string;
  rolePlural: string;
  keywordSeeds: string[];
  giftAngles: string[];
  humorAngles: string[];
  buyerTensions: string[];
  insiderJokes: string[];
  giftMoments: string[];
  purchaseTriggers: string[];
  thumbnailHooks: string[];
  commercialModes: string[];
  humorModes: string[];
  visualMetaphors: string[];
  shirtTests: string[];
  thumbnailTests: string[];
  visualLanes: string[];
  copyGuardrails: string[];
  coverageBuckets: KeywordCoverageBucket[];
};

export function normalizeCompetitionLevel(value: any): "Low" | "Medium" | "High" {
  return normalizeCompetitionLevelPure(value);
}

export function normalizeBranch(value: any, topicFallback: string) {
  return normalizeBranchPure(value, topicFallback);
}

export function containsBrandRisk(value: any) {
  return containsBrandRiskPure(value);
}

export function normalizeFreeText(value: any) {
  return normalizeFreeTextPure(value);
}

export function diversifyKeywordOrder(items: any[]) {
  return diversifyKeywordOrderPure(items);
}

function computeKeywordQualityScore(item: any) {
  const opportunity = normalizeFractionScore(item?.opportunity_score, 0.5);
  const branchSellability = normalizeFractionScore(item?.branch_sellability_score, opportunity);
  const giftingBonus = item?.gifting_potential ? 0.015 : 0;
  const exploratoryPenalty = item?.exploratory_flag ? 0.03 : 0;
  return (opportunity * 0.6) + (branchSellability * 0.28) + giftingBonus - exploratoryPenalty;
}

function computeCoverageBucketPriorityBonus(bucket: KeywordCoverageBucket, guidance: KeywordExpansionGuidance) {
  const signalText = uniqueNonEmpty([
    ...(guidance.commercialModes || []),
    ...(guidance.humorModes || []),
    ...(guidance.buyerTensions || []),
    ...(guidance.insiderJokes || []),
    ...(guidance.giftAngles || []),
    ...(guidance.giftMoments || []),
    ...(guidance.shirtTests || []),
    ...(guidance.thumbnailTests || []),
    ...(guidance.visualLanes || []),
    ...(guidance.visualMetaphors || []),
  ]).join(" | ").toLowerCase();

  let bonus = 0;

  if (bucket.id === "insider_truth" && (guidance.insiderJokes.length > 0 || guidance.buyerTensions.length > 0)) {
    bonus += 0.03;
  }

  if (bucket.id === "self_own") {
    if (/\b(?:self[- ]own|self aware|deadpan|chaos|burnt out|backorder|sorry|over it|tired|relatable|insider truth)\b/.test(signalText)) {
      bonus += 0.035;
    }
    if (guidance.buyerTensions.length > 0 || guidance.insiderJokes.length > 0) {
      bonus += 0.02;
    }
    if (guidance.shirtTests.length > 0 || guidance.thumbnailTests.length > 0) {
      bonus += 0.01;
    }
  }

  if (bucket.id === "cute_adult_truth") {
    if (/\b(?:cute|mascot|cartoon|adorable|cozy|sweet|playful|giftable)\b/.test(signalText)) {
      bonus += 0.045;
    }
    if (/(?:adult|truth|self aware|insider|wearable)/.test(signalText) || guidance.buyerTensions.length > 0 || guidance.insiderJokes.length > 0) {
      bonus += 0.02;
    }
    if (guidance.thumbnailTests.length > 0 || guidance.shirtTests.length > 0 || guidance.giftAngles.length > 0 || guidance.giftMoments.length > 0) {
      bonus += 0.015;
    }
  }

  return Math.min(0.08, bonus);
}

function computeStrategicKeywordPriorityBonus(
  item: any,
  guidance: KeywordExpansionGuidance,
  bucketPriorityMap: Map<string, number>,
) {
  let bestBonus = 0;
  for (const bucket of guidance.coverageBuckets) {
    if (!keywordItemCoversBucket(bucket, item)) continue;
    bestBonus = Math.max(bestBonus, bucketPriorityMap.get(bucket.id) || 0);
  }
  return bestBonus;
}

function uniqueNonEmpty(values: string[]) {
  return [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))];
}

function getPluralRole(role: string) {
  if (!role) return "";
  if (role.endsWith("s")) return role;
  if (role === "mom") return "moms";
  if (role === "dad") return "dads";
  if (role === "grandma") return "grandmas";
  if (role === "grandpa") return "grandpas";
  if (role === "teacher") return "teachers";
  if (role === "nurse") return "nurses";
  if (role === "wife") return "wives";
  if (role === "husband") return "husbands";
  if (role === "player") return "players";
  return role;
}

function getSingularRole(role: string) {
  const normalized = normalizeFreeText(role).toLowerCase();
  if (!normalized) return "";
  return ROLE_SINGULAR_MAP[normalized] || normalized.replace(/s$/, "");
}

function buildCoverageTerms(value: string) {
  return uniqueNonEmpty(
    normalizeFreeText(value)
      .toLowerCase()
      .split(/\s+/)
      .filter((token) => token.length >= 3 && !TOPIC_FILLER_TERMS.includes(token as any)),
  );
}

function extractWorldTokens(value: string, includeRoles = false) {
  return uniqueNonEmpty(
    normalizeFreeText(value)
      .toLowerCase()
      .split(/\s+/)
      .filter((token) => {
        if (!token || token.length < 3) return false;
        if (TOPIC_FILLER_TERMS.includes(token as any)) return false;
        if (CONTEXT_NOISE_TERMS.includes(token as any)) return false;
        if (!includeRoles && BUYER_ROLE_TERMS.includes(token as any)) return false;
        if (token.endsWith("ly")) return false;
        return true;
      }),
  );
}

// Phase 2.4 — `buyerWorld` (= the trend's coreBuyerWorld) is sometimes a long
// noun-phrase or a sentence-shaped persona description ending in a period
// (e.g. "Adults simultaneously caring for aging parents and raising their own
// children."). When that string is concatenated raw into shopper-search
// templates like `gift for X` / `X club` / `weekend X` / `retro X`, the result
// is unwearable garbage with embedded mid-string periods (e.g.
// "adults...children. club"). This helper returns a short, search-friendly
// root used everywhere a *phrase* is built; `buyerWorld` itself is preserved
// for descriptive buyerHook text where the longer form is useful AI guidance.
const SHOPPER_SEARCH_ROOT_MAX_WORDS = 4;

export function deriveShopperSearchRoot(
  buyerWorld: string,
  topicCore: string,
  roleSingular: string,
  rolePlural: string,
): string {
  const stripTrailingPunctuation = (text: string) =>
    normalizeFreeTextPure(text).replace(/[.!?,;:]+\s*$/g, "").trim();
  const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;
  const fits = (text: string) => Boolean(text) && wordCount(text) <= SHOPPER_SEARCH_ROOT_MAX_WORDS;

  const cleanBuyerWorld = stripTrailingPunctuation(buyerWorld);
  if (fits(cleanBuyerWorld)) return cleanBuyerWorld;

  const cleanTopicCore = stripTrailingPunctuation(topicCore);
  const cleanRoleSingular = stripTrailingPunctuation(roleSingular);
  const cleanRolePlural = stripTrailingPunctuation(rolePlural);

  if (cleanTopicCore && cleanRolePlural) {
    const candidate = `${cleanTopicCore} ${cleanRolePlural}`.trim();
    if (fits(candidate)) return candidate;
  }
  if (cleanTopicCore && cleanRoleSingular) {
    const candidate = `${cleanTopicCore} ${cleanRoleSingular}`.trim();
    if (fits(candidate)) return candidate;
  }
  if (fits(cleanRolePlural)) return cleanRolePlural;
  if (fits(cleanRoleSingular)) return cleanRoleSingular;
  if (fits(cleanTopicCore)) return cleanTopicCore;

  // Last resort: take the first SHOPPER_SEARCH_ROOT_MAX_WORDS words of the
  // cleaned buyerWorld so we still produce non-empty bucket templates.
  const truncated = cleanBuyerWorld
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, SHOPPER_SEARCH_ROOT_MAX_WORDS)
    .join(" ");
  return truncated || cleanTopicCore || cleanBuyerWorld;
}

function buildKeywordCoverageBuckets(params: {
  buyerWorld: string;
  topicCore: string;
  roleSingular: string;
  rolePlural: string;
  insiderJokes?: string[];
  humorAngles?: string[];
  humorModes?: string[];
  buyerTensions?: string[];
}): KeywordCoverageBucket[] {
  const buyerWorld = normalizeFreeText(params.buyerWorld).toLowerCase();
  const topicCore = normalizeFreeText(params.topicCore).toLowerCase() || buyerWorld;
  const roleSingular = normalizeFreeText(params.roleSingular).toLowerCase();
  const rolePlural = normalizeFreeText(params.rolePlural).toLowerCase();
  const insiderJokes = uniqueNonEmpty(
    Array.isArray(params.insiderJokes)
      ? params.insiderJokes.map((item) => normalizeFreeText(item).toLowerCase())
      : [],
  );
  const humorAngles = uniqueNonEmpty(
    Array.isArray(params.humorAngles)
      ? params.humorAngles.map((item) => normalizeFreeText(item).toLowerCase())
      : [],
  );
  const humorModes = uniqueNonEmpty(
    Array.isArray(params.humorModes)
      ? params.humorModes.map((item) => normalizeFreeText(item).toLowerCase())
      : [],
  );
  const buyerTensions = uniqueNonEmpty(
    Array.isArray(params.buyerTensions)
      ? params.buyerTensions.map((item) => normalizeFreeText(item).toLowerCase())
      : [],
  );
  const buyerSubject = normalizeFreeText(`${topicCore} ${roleSingular}`.trim() || buyerWorld).toLowerCase();
  const buyerPluralSubject = normalizeFreeText(`${topicCore} ${rolePlural}`.trim() || buyerWorld).toLowerCase();
  // Phase 2.4 — short, search-friendly root used for every place a shopper
  // *phrase* is built. Avoids dumping a long descriptive coreBuyerWorld
  // (e.g. "adults simultaneously caring for aging parents and raising their
  // own children.") into "gift for X" / "X club" / "weekend X" templates.
  // `buyerWorld` itself is kept for descriptive buyerHook text.
  const shopperRoot = deriveShopperSearchRoot(buyerWorld, topicCore, roleSingular, rolePlural);
  const giftAnchor = normalizeFreeText(
    roleSingular ? `${topicCore} gift for ${roleSingular}` : `gift for ${shopperRoot}`,
  ).toLowerCase();
  const lifestyleAnchor = normalizeFreeText(
    roleSingular ? `${buyerSubject} life` : `${shopperRoot} life`,
  ).toLowerCase();
  const tribeAnchor = normalizeFreeText(
    rolePlural ? `${buyerPluralSubject} club` : `${shopperRoot} club`,
  ).toLowerCase();
  const insiderAnchor = normalizeFreeText(
    rolePlural ? `${topicCore} ${rolePlural} humor` : `${shopperRoot} insider humor`,
  ).toLowerCase();
  const humorSignalText = uniqueNonEmpty([
    ...humorAngles,
    ...humorModes,
    ...buyerTensions,
    ...insiderJokes,
  ]).join(" | ");
  const humorFit = Boolean(humorSignalText);
  const cuteHumorFit = /\b(?:cute|playful|whimsy|cozy|sweet|mascot|cartoon|adorable)\b/.test(humorSignalText);

  const buckets: Array<Omit<KeywordCoverageBucket, "branchFamily"> & { shortFamily?: string }> = [
    {
      id: "identity",
      label: "Identity / pride",
      anchor: shopperRoot,
      nicheBranch: shopperRoot,
      phraseTemplates: uniqueNonEmpty([
        shopperRoot,
        buyerPluralSubject,
        normalizeFreeText(`proud ${buyerSubject || shopperRoot}`).toLowerCase(),
        normalizeFreeText(`${topicCore} ${rolePlural || "fans"}`).toLowerCase(),
      ]),
      commercialAngle: "pride_identity",
      shortFamily: "Identity",
      buyerHook: `Buyers who identify with ${buyerWorld}`,
      giftingPotential: false,
      exploratory: false,
      coverageTerms: buildCoverageTerms(buyerWorld),
    },
    {
      id: "humor",
      label: "Humor / chaos",
      anchor: normalizeFreeText(`funny ${shopperRoot}`).toLowerCase(),
      nicheBranch: normalizeFreeText(`funny ${shopperRoot}`).toLowerCase(),
      phraseTemplates: uniqueNonEmpty([
        normalizeFreeText(`funny ${buyerSubject || shopperRoot}`).toLowerCase(),
        normalizeFreeText(`${shopperRoot} humor`).toLowerCase(),
        normalizeFreeText(`${buyerSubject || shopperRoot} chaos`).toLowerCase(),
        normalizeFreeText(`sorry i cant ${topicCore}`).toLowerCase(),
      ]),
      commercialAngle: "humor_sarcasm",
      shortFamily: "Humor",
      buyerHook: `Shoppers looking for a funny ${buyerWorld} search phrase`,
      giftingPotential: false,
      exploratory: false,
      coverageTerms: ["funny", "humor", "sarcasm", "chaos"],
    },
    {
      id: "gifting",
      label: "Recipient / gifting",
      anchor: giftAnchor,
      nicheBranch: normalizeFreeText(rolePlural ? `${topicCore} gifts for ${rolePlural}` : giftAnchor).toLowerCase(),
      phraseTemplates: uniqueNonEmpty([
        giftAnchor,
        normalizeFreeText(`gift for ${shopperRoot}`).toLowerCase(),
        normalizeFreeText(`${topicCore} ${roleSingular || "lover"} gift`).toLowerCase(),
        normalizeFreeText(`present for ${buyerSubject || shopperRoot}`).toLowerCase(),
      ]),
      commercialAngle: "gifting",
      shortFamily: "Gift",
      buyerHook: `Gift buyers shopping for ${buyerWorld}`,
      giftingPotential: true,
      exploratory: false,
      coverageTerms: ["gift", "gifts", "present", "recipient"],
    },
    {
      id: "retro",
      label: "Retro / wearable style",
      anchor: normalizeFreeText(`retro ${shopperRoot}`).toLowerCase(),
      nicheBranch: normalizeFreeText(`retro ${shopperRoot}`).toLowerCase(),
      phraseTemplates: uniqueNonEmpty([
        normalizeFreeText(`retro ${buyerSubject || shopperRoot}`).toLowerCase(),
        normalizeFreeText(`vintage ${buyerSubject || shopperRoot}`).toLowerCase(),
        normalizeFreeText(`minimal ${buyerSubject || shopperRoot}`).toLowerCase(),
        normalizeFreeText(`${topicCore} aesthetic ${roleSingular || "style"}`).toLowerCase(),
      ]),
      commercialAngle: "aesthetic_lifestyle",
      shortFamily: "Lifestyle",
      buyerHook: `Buyers who want a wearable retro ${buyerWorld} look`,
      giftingPotential: false,
      exploratory: false,
      coverageTerms: ["retro", "vintage", "aesthetic"],
    },
    {
      id: "tribe",
      label: "Club / belonging",
      anchor: tribeAnchor,
      nicheBranch: tribeAnchor,
      phraseTemplates: uniqueNonEmpty([
        tribeAnchor,
        normalizeFreeText(`${shopperRoot} crew`).toLowerCase(),
        normalizeFreeText(`${shopperRoot} team`).toLowerCase(),
        normalizeFreeText(`${topicCore} social club`).toLowerCase(),
      ]),
      commercialAngle: "profession_tribe",
      shortFamily: "Tribe",
      buyerHook: `Shoppers who want belonging and insider-group energy for ${buyerWorld}`,
      giftingPotential: false,
      exploratory: false,
      coverageTerms: ["club", "crew", "tribe", "team"],
    },
    {
      id: "lifestyle",
      label: "Lifestyle / routine",
      anchor: lifestyleAnchor,
      nicheBranch: lifestyleAnchor,
      phraseTemplates: uniqueNonEmpty([
        lifestyleAnchor,
        normalizeFreeText(`weekend ${shopperRoot}`).toLowerCase(),
        normalizeFreeText(`everyday ${buyerSubject || shopperRoot}`).toLowerCase(),
        normalizeFreeText(`${topicCore} mom life`).toLowerCase(),
      ]),
      commercialAngle: "aesthetic_lifestyle",
      shortFamily: "Lifestyle",
      buyerHook: `Buyers who relate to the daily-life side of ${buyerWorld}`,
      giftingPotential: false,
      exploratory: true,
      coverageTerms: ["life", "weekend", "routine"],
    },
  ];

  if (insiderJokes.length > 0) {
    buckets.splice(2, 0, {
      id: "insider_truth",
      label: "Insider / relatable truth",
      anchor: insiderAnchor,
      nicheBranch: insiderAnchor,
      phraseTemplates: uniqueNonEmpty([
        insiderAnchor,
        normalizeFreeText(`${topicCore} ${roleSingular || "fan"} jokes`).toLowerCase(),
        normalizeFreeText(`${shopperRoot} sayings`).toLowerCase(),
        normalizeFreeText(`${shopperRoot} humor`).toLowerCase(),
      ]),
      commercialAngle: "humor_sarcasm",
      shortFamily: "Insider",
      buyerHook: `Shoppers who want a relatable, insider-feeling ${buyerWorld} phrase`,
      giftingPotential: false,
      exploratory: false,
      coverageTerms: uniqueNonEmpty([
        ...buildCoverageTerms(insiderAnchor),
        ...insiderJokes.flatMap((item) => buildCoverageTerms(item)),
      ]).slice(0, 8),
    });
  }

  if (humorFit) {
    buckets.splice(2, 0, {
      id: "self_own",
      label: "Funny / self-own",
      anchor: normalizeFreeText(`${shopperRoot} self aware`).toLowerCase(),
      nicheBranch: normalizeFreeText(`funny ${shopperRoot}`).toLowerCase(),
      phraseTemplates: uniqueNonEmpty([
        normalizeFreeText(`funny ${shopperRoot}`).toLowerCase(),
        normalizeFreeText(`${buyerSubject || shopperRoot} chaos`).toLowerCase(),
        normalizeFreeText(`${topicCore} self aware`).toLowerCase(),
        normalizeFreeText(`relatable ${shopperRoot}`).toLowerCase(),
      ]),
      commercialAngle: "humor_sarcasm",
      shortFamily: "Self-own",
      buyerHook: `Shoppers who want a self-aware, wearable ${buyerWorld} joke`,
      giftingPotential: false,
      exploratory: false,
      coverageTerms: uniqueNonEmpty(["funny", "relatable", "chaos", "self aware"]),
    });
  }

  if (humorFit && cuteHumorFit) {
    buckets.splice(4, 0, {
      id: "cute_adult_truth",
      label: "Cute + adult truth",
      anchor: normalizeFreeText(`cute ${shopperRoot}`).toLowerCase(),
      nicheBranch: normalizeFreeText(`cute funny ${shopperRoot}`).toLowerCase(),
      phraseTemplates: uniqueNonEmpty([
        normalizeFreeText(`cute ${buyerSubject || shopperRoot}`).toLowerCase(),
        normalizeFreeText(`funny cute ${shopperRoot}`).toLowerCase(),
        normalizeFreeText(`${topicCore} mascot humor`).toLowerCase(),
        normalizeFreeText(`${shopperRoot} cartoon humor`).toLowerCase(),
      ]),
      commercialAngle: "humor_sarcasm",
      shortFamily: "Cute truth",
      buyerHook: `Shoppers who want funny ${buyerWorld} designs softened by cute or giftable visuals`,
      giftingPotential: true,
      exploratory: true,
      coverageTerms: uniqueNonEmpty(["cute", "mascot", "funny", "gift"]),
    });
  }

  return buckets.map((bucket) => ({
    ...bucket,
    branchFamily: bucket.shortFamily || getCommercialAngleShortLabel(bucket.commercialAngle),
  }));
}

function keywordItemCoversBucket(bucket: KeywordCoverageBucket, item: any) {
  const phrase = normalizeFreeText(item?.phrase).toLowerCase();
  const nicheBranch = normalizeFreeText(item?.niche_branch).toLowerCase();
  const buyerHook = normalizeFreeText(item?.buyer_hook).toLowerCase();
  const angle = normalizeCommercialAngle(item?.commercial_angle);
  if (bucket.id !== "insider_truth" && angle === bucket.commercialAngle) return true;

  const coverageText = `${phrase} ${nicheBranch} ${buyerHook}`;
  if (bucket.anchor && (phrase.includes(bucket.anchor) || nicheBranch.includes(bucket.anchor))) {
    return true;
  }

  const matchedTerms = bucket.coverageTerms.filter((term) => coverageText.includes(term)).length;
  return matchedTerms >= Math.min(2, bucket.coverageTerms.length);
}

export function getMissingCoverageBuckets(guidance: KeywordExpansionGuidance, items: any[]) {
  return guidance.coverageBuckets.filter((bucket) => !items.some((item) => keywordItemCoversBucket(bucket, item)));
}

// Phase 2.1 — render coverage buckets for the keyword-gen prompt as just
// "Label -> commercial_angle". The previous "Label: anchor -> angle" form
// fed the model literal templated anchors like "funny librarians or their
// retireds", which the model then echoed verbatim. Showing only the
// categorical lane keeps the strategy hint without putting words in the
// model's mouth.
export function formatCoverageBucketsForPrompt(
  buckets: KeywordCoverageBucket[],
  emptyFallback = "  - Improve overall branch diversity",
): string {
  if (!Array.isArray(buckets) || buckets.length === 0) return emptyFallback;
  return buckets.map((bucket) => `  - ${bucket.label} -> ${bucket.commercialAngle}`).join("\n");
}

// Phase 2.2 / 2.3 — quality gate for keyword phrases. Rejects strings that
// echo the broken merch-brief shapes we cleaned up in Phase 1 (e.g. a leaked
// "or their retireds" or a "primarily likely women retireds" prefix). Volume
// is preserved because the existing keyword refill path at
// keywordsGenerator.ts already triggers more Gemini calls when the batch is
// thin.
const KEYWORD_PHRASE_BROKEN_PATTERNS: ReadonlyArray<RegExp> = [
  /\bor their\b/i,
  /\bof the\b/i,
  /\bof a\b/i,
  /\b(?:individuals|hobbyist|enthusiasts?)\s+(?:or|who|of)\b/i,
  /\bretireds\b/i,
  /^(?:primarily|likely|typically|actively|regularly|usually|mostly|generally)\b/i,
  /\b(?:or|of)\s*$/i,
  /\bof\s+\w+\s+who\b/i,
];

export function isPoisonedKeywordPhrase(value: any): boolean {
  const text = normalizeFreeText(value).toLowerCase();
  if (!text) return true;
  return KEYWORD_PHRASE_BROKEN_PATTERNS.some((pattern) => pattern.test(text));
}

export function curateKeywordBatchForQuality(
  guidance: KeywordExpansionGuidance,
  items: any[],
  targetCount: number,
) {
  const diversified = diversifyKeywordOrder(items);
  const limit = Math.min(diversified.length, Math.max(1, targetCount));
  if (diversified.length <= limit) return diversified;

  const remaining = [...diversified];
  const selected: any[] = [];
  const seenBranchKeys = new Set<string>();
  const seenAngleKeys = new Set<string>();
  const bucketPriorityMap = new Map(
    guidance.coverageBuckets.map((bucket) => [bucket.id, computeCoverageBucketPriorityBonus(bucket, guidance)]),
  );

  const pickItem = (matcher: (item: any) => boolean) => {
    let bestIndex = -1;
    let bestScore = -Infinity;
    for (let index = 0; index < remaining.length; index += 1) {
      const item = remaining[index];
      if (!matcher(item)) continue;
      const branchKey = normalizeFreeText(item?.niche_branch || item?.phrase).toLowerCase();
      const angleKey = normalizeCommercialAngle(item?.commercial_angle);
      const strategicBonus = computeStrategicKeywordPriorityBonus(item, guidance, bucketPriorityMap);
      const quality =
        computeKeywordQualityScore(item) +
        (seenBranchKeys.has(branchKey) ? 0 : 0.06) +
        (seenAngleKeys.has(angleKey) ? 0 : 0.05) +
        strategicBonus;
      if (quality > bestScore) {
        bestScore = quality;
        bestIndex = index;
      }
    }
    if (bestIndex < 0) return;
    const [picked] = remaining.splice(bestIndex, 1);
    const branchKey = normalizeFreeText(picked?.niche_branch || picked?.phrase).toLowerCase();
    const angleKey = normalizeCommercialAngle(picked?.commercial_angle);
    if (branchKey) seenBranchKeys.add(branchKey);
    if (angleKey) seenAngleKeys.add(angleKey);
    selected.push(picked);
  };

  for (const bucketId of QUALITY_BUCKET_PRIORITY) {
    if (selected.length >= limit) break;
    const bucket = guidance.coverageBuckets.find((entry) => entry.id === bucketId);
    if (!bucket) continue;
    pickItem((item) => keywordItemCoversBucket(bucket, item));
  }

  while (selected.length < limit && remaining.length > 0) {
    pickItem(() => true);
  }

  return selected;
}

export function determineKeywordTargetCount(trend: any) {
  const sellProbability = Number(trend?.sell_probability || 0);
  const expandability = normalizeFractionScore(trend?.expandability_score, 0.55);
  const topicStrength = normalizeFractionScore(trend?.topic_strength_score, 0.55);

  if (sellProbability >= 75 && expandability >= 0.54 && topicStrength >= 0.58) return 10;
  if (sellProbability >= 72 && expandability >= 0.55 && topicStrength >= 0.58) return 9;
  return 8;
}

export function synthesizeCoverageKeywordFallbacks(
  guidance: KeywordExpansionGuidance,
  items: any[],
  targetCount: number,
  trendMetrics?: { demand?: number; momentum?: number; opportunity?: number },
) {
  const missingBuckets = getMissingCoverageBuckets(guidance, items);
  const bucketPriorityMap = new Map(
    guidance.coverageBuckets.map((bucket) => [bucket.id, computeCoverageBucketPriorityBonus(bucket, guidance)]),
  );
  const bucketOrder = new Map<string, number>(QUALITY_BUCKET_PRIORITY.map((id, index) => [id, index]));
  const candidateBuckets = [...(missingBuckets.length > 0 ? missingBuckets : guidance.coverageBuckets)]
    .sort((left, right) =>
      (bucketPriorityMap.get(right.id) || 0) - (bucketPriorityMap.get(left.id) || 0) ||
      (bucketOrder.get(left.id) ?? 99) - (bucketOrder.get(right.id) ?? 99)
    );
  if (candidateBuckets.length === 0 || items.length >= targetCount) return [];

  const baseDemand = normalizeFractionScore(trendMetrics?.demand, 0.62);
  const baseMomentum = normalizeFractionScore(trendMetrics?.momentum, 0.58);
  const baseOpportunity = normalizeFractionScore(trendMetrics?.opportunity, 0.65);
  const existingKeys = new Set(items.map((item) => normalizeFreeText(item?.phrase).toLowerCase()).filter(Boolean));
  const fillers: any[] = [];
  const bucketTemplateIndices = new Map<string, number>();
  const buildFallbackItem = (bucket: KeywordCoverageBucket, phrase: string) => {
    const opportunity = normalizeFractionScore(
      bucket.commercialAngle === "gifting" ? baseOpportunity + 0.03 :
      bucket.commercialAngle === "humor_sarcasm" ? baseOpportunity + 0.01 :
      baseOpportunity,
      baseOpportunity,
    );
    const branchSellability = normalizeFractionScore(
      bucket.commercialAngle === "gifting" ? opportunity + 0.02 :
      bucket.commercialAngle === "pride_identity" ? opportunity + 0.01 :
      opportunity,
      opportunity,
    );

    return {
      phrase,
      niche_branch: bucket.nicheBranch,
      branch_family: bucket.branchFamily,
      commercial_angle: bucket.commercialAngle,
      secondary_commercial_angle: null,
      // Phase 2.2 — tag synthetic-fallback rows with a [synthetic] prefix on
      // the audit field so it's possible to distinguish them from AI-led
      // keywords later without adding a new schema column.
      commercial_angle_reason: `[synthetic] ${bucket.label} expands ${guidance.buyerWorld} into a stronger buyer-search branch.`,
      buyer_hook: bucket.buyerHook,
      competition_level: "Medium" as const,
      competition_reason: "Added as a coverage-preserving branch after the AI batch came back too thin.",
      demand_score: baseDemand,
      momentum_score: baseMomentum,
      competition_score: 0.52,
      opportunity_score: opportunity,
      branch_sellability_score: branchSellability,
      exploratory_flag: bucket.exploratory,
      gifting_potential: bucket.giftingPotential,
      best_design_angle: `${bucket.label} angle for ${bucket.nicheBranch}`,
    };
  };

  while (items.length + fillers.length < targetCount) {
    let addedInRound = false;

    for (const bucket of candidateBuckets) {
      if (items.length + fillers.length >= targetCount) break;
      const startIndex = bucketTemplateIndices.get(bucket.id) || 0;

      for (let index = startIndex; index < bucket.phraseTemplates.length; index += 1) {
        const phrase = normalizeFreeText(bucket.phraseTemplates[index]).toLowerCase();
        if (!phrase || existingKeys.has(phrase) || containsBrandRisk(phrase)) {
          // advance the cursor so we don't re-evaluate this slot next loop
          bucketTemplateIndices.set(bucket.id, index + 1);
          continue;
        }
        // Phase 2.2 — quality gate. Rejects template phrases that still
        // contain the broken markers ("or their retireds", "individuals
        // who", etc.) in case Phase 1's coreBuyerWorld cleanup didn't reach
        // a particular bucket's interpolated string.
        if (isPoisonedKeywordPhrase(phrase)) {
          bucketTemplateIndices.set(bucket.id, index + 1);
          continue;
        }

        fillers.push(buildFallbackItem(bucket, phrase));
        existingKeys.add(phrase);
        bucketTemplateIndices.set(bucket.id, index + 1);
        addedInRound = true;
        break;
      }
    }

    if (!addedInRound) break;
  }

  return fillers;
}

export function buildRecoverableKeywordFallbackResult(
  guidance: KeywordExpansionGuidance,
  targetCount: number,
  trendMetrics?: { demand?: number; momentum?: number; opportunity?: number },
) {
  const safeTargetCount = Math.max(8, targetCount || 0);
  const fallbackItems = synthesizeCoverageKeywordFallbacks(
    guidance,
    [],
    safeTargetCount,
    trendMetrics,
  );
  const curated = curateKeywordBatchForQuality(guidance, fallbackItems, safeTargetCount);

  return {
    phrases: curated,
    assessment: assessKeywordBatchPure(curated, safeTargetCount, {
      humorAngles: guidance.humorAngles,
      humorModes: guidance.humorModes,
      buyerTensions: guidance.buyerTensions,
      insiderJokes: guidance.insiderJokes,
    }),
    mode: "recovery_planner",
  };
}

export function buildKeywordExpansionGuidance(params: {
  topic: string;
  buyerPersona?: string;
  sellReason?: string;
  merchBrief?: any;
}): KeywordExpansionGuidance {
  const merchBrief = parseTrendMerchBrief(params.merchBrief);
  const topic = normalizeFreeText(params.topic).toLowerCase();
  const buyerPersona = normalizeFreeText(params.buyerPersona).toLowerCase();
  const sellReason = normalizeFreeText(params.sellReason).toLowerCase();
  const rawTokens = topic.split(/\s+/).filter(Boolean);
  const roleTokens = uniqueNonEmpty(
    rawTokens.filter((token) => BUYER_ROLE_TERMS.includes(token as any)),
  );
  const nicheTokens = extractWorldTokens(topic);
  const contextNicheTokens = extractWorldTokens(`${buyerPersona} ${sellReason}`);

  const personaRole =
    BUYER_ROLE_TERMS.find((term) => normalizeFreeText(merchBrief?.coreBuyerWorld).toLowerCase().includes(term)) ||
    (Array.isArray(merchBrief?.buyerRoles)
      ? merchBrief.buyerRoles.map((item: any) => normalizeFreeText(item).toLowerCase()).find((term: string) => BUYER_ROLE_TERMS.includes(term as any))
      : "") ||
    BUYER_ROLE_TERMS.find((term) => buyerPersona.includes(term)) ||
    BUYER_ROLE_TERMS.find((term) => sellReason.includes(term)) ||
    roleTokens[0] ||
    "";

  const roleSingular = getSingularRole(personaRole);
  const rolePlural = getPluralRole(roleSingular || personaRole);
  const phraseLikeTopic =
    rawTokens.some((token) => token.endsWith("ly")) ||
    rawTokens.some((token) => ["obsessed", "obsession", "addicted", "addict", "responsibly", "officially", "literally", "totally", "absolutely", "sorry", "because", "please", "powered", "chaos", "rules"].includes(token));
  const preferContextCore =
    !nicheTokens.length ||
    (phraseLikeTopic && contextNicheTokens.length > 0) ||
    (nicheTokens.length <= 1 && contextNicheTokens.length > 0 && (nicheTokens[0]?.length || 0) <= 4);
  const chosenCoreTokens = preferContextCore ? contextNicheTokens.slice(0, 3) : nicheTokens.slice(0, 3);
  const fallbackCoreTokens = chosenCoreTokens.length > 0 ? chosenCoreTokens : nicheTokens.slice(0, 3);
  const topicCore = normalizeFreeText(fallbackCoreTokens.join(" "));
  const buyerWorld = (
    normalizeFreeText(merchBrief?.coreBuyerWorld).toLowerCase() ||
    normalizeFreeText(`${topicCore} ${rolePlural}`.trim() || params.topic).toLowerCase()
  );

  const keywordSeeds = uniqueNonEmpty(
    [
      ...(Array.isArray(merchBrief?.keywordSeeds) ? merchBrief.keywordSeeds.map((seed: any) => normalizeFreeText(seed).toLowerCase()) : []),
      buyerWorld,
      topicCore,
    ].filter(Boolean),
  );
  const giftAngles = uniqueNonEmpty(
    Array.isArray(merchBrief?.giftAngles)
      ? merchBrief.giftAngles.map((angle: any) => normalizeFreeText(angle).toLowerCase())
      : [],
  );
  const humorAngles = uniqueNonEmpty(
    Array.isArray(merchBrief?.humorAngles)
      ? merchBrief.humorAngles.map((angle: any) => normalizeFreeText(angle).toLowerCase())
      : [],
  );
  const buyerTensions = uniqueNonEmpty(
    Array.isArray(merchBrief?.buyerTensions)
      ? merchBrief.buyerTensions.map((item: any) => normalizeFreeText(item))
      : [],
  );
  const insiderJokes = uniqueNonEmpty(
    Array.isArray(merchBrief?.insiderJokes)
      ? merchBrief.insiderJokes.map((item: any) => normalizeFreeText(item))
      : [],
  );
  const giftMoments = uniqueNonEmpty(
    Array.isArray(merchBrief?.giftMoments)
      ? merchBrief.giftMoments.map((item: any) => normalizeFreeText(item))
      : [],
  );
  const purchaseTriggers = uniqueNonEmpty(
    Array.isArray(merchBrief?.purchaseTriggers)
      ? merchBrief.purchaseTriggers.map((item: any) => normalizeFreeText(item))
      : [],
  );
  const thumbnailHooks = uniqueNonEmpty(
    Array.isArray(merchBrief?.thumbnailHooks)
      ? merchBrief.thumbnailHooks.map((item: any) => normalizeFreeText(item))
      : [],
  );
  const commercialModes = uniqueNonEmpty(
    Array.isArray(merchBrief?.commercialModes)
      ? merchBrief.commercialModes.map((item: any) => normalizeFreeText(item))
      : [],
  );
  const humorModes = uniqueNonEmpty(
    Array.isArray(merchBrief?.humorModes)
      ? merchBrief.humorModes.map((item: any) => normalizeFreeText(item))
      : [],
  );
  const visualMetaphors = uniqueNonEmpty(
    Array.isArray(merchBrief?.visualMetaphors)
      ? merchBrief.visualMetaphors.map((item: any) => normalizeFreeText(item))
      : [],
  );
  const shirtTests = uniqueNonEmpty(
    Array.isArray(merchBrief?.shirtTests)
      ? merchBrief.shirtTests.map((item: any) => normalizeFreeText(item))
      : [],
  );
  const thumbnailTests = uniqueNonEmpty(
    Array.isArray(merchBrief?.thumbnailTests)
      ? merchBrief.thumbnailTests.map((item: any) => normalizeFreeText(item))
      : [],
  );
  const visualLanes = uniqueNonEmpty(
    Array.isArray(merchBrief?.visualLanes)
      ? merchBrief.visualLanes.map((lane: any) => normalizeFreeText(lane))
      : [],
  );
  const copyGuardrails = uniqueNonEmpty(
    Array.isArray(merchBrief?.copyGuardrails)
      ? merchBrief.copyGuardrails.map((guardrail: any) => normalizeFreeText(guardrail))
      : [],
  );
  const coverageBuckets = buildKeywordCoverageBuckets({
    buyerWorld: buyerWorld || normalizeFreeText(params.topic),
    topicCore: topicCore || buyerWorld,
    roleSingular,
    rolePlural,
    insiderJokes,
    humorAngles,
    humorModes,
    buyerTensions,
  });
  const branchLanes = uniqueNonEmpty([
    ...keywordSeeds,
    ...(Array.isArray(merchBrief?.phraseLanes) ? merchBrief.phraseLanes.map((lane: any) => normalizeFreeText(lane).toLowerCase()) : []),
    buyerWorld,
    rolePlural ? `gift for ${buyerWorld}` : "",
    ...coverageBuckets.map((bucket) => bucket.anchor),
    ...giftAngles,
    ...humorAngles,
    ...buyerTensions.map((item) => item.toLowerCase()),
    ...insiderJokes.map((item) => item.toLowerCase()),
    ...giftMoments.map((item) => item.toLowerCase()),
    ...purchaseTriggers.map((item) => item.toLowerCase()),
    ...thumbnailHooks.map((item) => item.toLowerCase()),
    ...commercialModes.map((item) => item.toLowerCase()),
    ...humorModes.map((item) => item.toLowerCase()),
    ...visualMetaphors.map((item) => item.toLowerCase()),
    ...shirtTests.map((item) => item.toLowerCase()),
    ...thumbnailTests.map((item) => item.toLowerCase()),
  ]);

  return {
    buyerWorld: buyerWorld || normalizeFreeText(params.topic),
    branchLanes: branchLanes.slice(0, 8),
    topicCore: topicCore || normalizeFreeText(params.topic),
    roleSingular,
    rolePlural,
    keywordSeeds: keywordSeeds.slice(0, 6),
    giftAngles: giftAngles.slice(0, 4),
    humorAngles: humorAngles.slice(0, 4),
    buyerTensions: buyerTensions.slice(0, 3),
    insiderJokes: insiderJokes.slice(0, 3),
    giftMoments: giftMoments.slice(0, 3),
    purchaseTriggers: purchaseTriggers.slice(0, 3),
    thumbnailHooks: thumbnailHooks.slice(0, 3),
    commercialModes: commercialModes.slice(0, 4),
    humorModes: humorModes.slice(0, 4),
    visualMetaphors: visualMetaphors.slice(0, 4),
    shirtTests: shirtTests.slice(0, 4),
    thumbnailTests: thumbnailTests.slice(0, 4),
    visualLanes: visualLanes.slice(0, 4),
    copyGuardrails: copyGuardrails.slice(0, 4),
    coverageBuckets,
  };
}

export function normalizeKeywordRecord(keyword: any) {
  return normalizeKeywordRecordPure(keyword);
}

export function normalizeKeywordCandidates(rawKeywords: any[], topicList: string[], deduped: Map<string, any>) {
  if (!Array.isArray(rawKeywords)) return;

  for (const item of rawKeywords) {
    const phrase = normalizeFreeText(item?.phrase);
    if (!phrase) continue;

    const demandScore = normalizeFractionScore(item?.demand_score, KEYWORD_FALLBACKS.demand);
    const momentumScore = normalizeFractionScore(item?.momentum_score, KEYWORD_FALLBACKS.momentum);
    const competitionScore = normalizeFractionScore(item?.competition_score, KEYWORD_FALLBACKS.competition);
    const primaryCommercialAngle = normalizeCommercialAngle(item?.primary_commercial_angle || item?.commercial_angle);
    const secondaryCommercialAngle = item?.secondary_commercial_angle
      ? normalizeCommercialAngle(item?.secondary_commercial_angle, primaryCommercialAngle)
      : null;
    const nicheBranch = normalizeBranch(normalizeFreeText(item?.niche_branch), topicList[0] || phrase);
    const angleReason = normalizeFreeText(item?.commercial_angle_reason);
    const branchReason = normalizeFreeText(item?.branch_reason);
    const normalizedOpportunity = normalizeFractionScore(
      item?.opportunity_score,
      (demandScore * 0.4) + ((1 - competitionScore) * 0.4) + (momentumScore * 0.2),
    );
    const competitionReason = normalizeFreeText(item?.competition_reason) || null;
    const bestDesignAngle = normalizeFreeText(item?.best_design_angle) || `${getCommercialAngleLabel(primaryCommercialAngle)} angle for ${nicheBranch}`;
    const buyerHook = normalizeFreeText(item?.buyer_hook) || `${getCommercialAngleLabel(primaryCommercialAngle)} buyers who identify with ${nicheBranch}`;
    const branchFamily = normalizeFreeText(item?.branch_family) || getCommercialAngleLabel(primaryCommercialAngle);
    const branchSellability = normalizeFractionScore(item?.branch_sellability_score, normalizedOpportunity);
    const exploratoryFlag = Boolean(item?.exploratory_flag);

    if (
      containsBrandRisk(phrase) ||
      containsBrandRisk(nicheBranch) ||
      containsBrandRisk(bestDesignAngle)
    ) {
      continue;
    }

    // Phase 2.3 — reject phrases / niche branches whose wording matches the
    // broken-template markers we found in the live DB. Volume is preserved
    // because the existing refill machinery in keywordsGenerator.ts retries
    // the AI when the post-normalize batch is thin.
    if (
      isPoisonedKeywordPhrase(phrase) ||
      isPoisonedKeywordPhrase(nicheBranch) ||
      isPoisonedKeywordPhrase(bestDesignAngle)
    ) {
      continue;
    }

    const normalizedKeyword = {
      phrase,
      niche_branch: nicheBranch,
      branch_family: branchFamily,
      commercial_angle: primaryCommercialAngle,
      secondary_commercial_angle: secondaryCommercialAngle,
      commercial_angle_reason: angleReason || branchReason || `${getCommercialAngleLabel(primaryCommercialAngle)} is the clearest buyer hook for this branch.`,
      buyer_hook: buyerHook,
      competition_level: normalizeCompetitionLevel(item?.competition_level),
      competition_reason: competitionReason,
      demand_score: demandScore,
      momentum_score: momentumScore,
      competition_score: competitionScore,
      opportunity_score: normalizedOpportunity,
      branch_sellability_score: branchSellability,
      exploratory_flag: exploratoryFlag,
      gifting_potential: Boolean(item?.gifting_potential),
      best_design_angle: bestDesignAngle,
    };

    const dedupeKey = phrase.toLowerCase();
    const existing = deduped.get(dedupeKey);
    if (!existing || normalizedKeyword.opportunity_score > existing.opportunity_score) {
      deduped.set(dedupeKey, normalizedKeyword);
    }
  }
}

export {
  buildMerchBriefPromptBlock,
  ensureTrendMerchBriefForTrend,
  parseTrendMerchBrief,
};
