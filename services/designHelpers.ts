import { normalizeUnitScore as normalizeScore } from "./normalize.ts";
import {
  getCommercialAngleLabel,
  inferCommercialAngleFromContext,
  normalizeCommercialAngle,
} from "../src/constants/commercialAngles.ts";
import { BUYER_TRUTH_HUMOR_MECHANISM_IDS } from "../src/constants/merchPromptRules.ts";
import { isWeakCreativeSeedPhrase } from "./keywordHelpers.ts";

export type CommercialBrief = {
  niche_branch: string;
  branch_family: string;
  commercial_angle: string;
  secondary_commercial_angle?: string | null;
  commercial_mode?: string | null;
  humor_mode?: string | null;
  humor_intensity?: "safe" | "strong" | "weird" | null;
  angle_reason: string;
  buyer_hook: string;
  slogan_direction: string;
  visual_focus: string;
  shirt_test?: string | null;
  thumbnail_test?: string | null;
  visual_metaphor?: string | null;
  sellability_score: number;
  exploratory_flag?: boolean;
};

export type BatchState = "strong" | "workable" | "thin";
export type IdeaBatchAssessment = {
  state: BatchState;
  actualCount: number;
  targetCount: number;
  strongCount: number;
  buyerTruthStrongCount: number;
  uniqueBranches: number;
  averageScore: number;
  reasons: string[];
};

type BriefFallback = {
  niche: string;
  nicheBranch?: string | null;
  branchFamily?: string | null;
  commercialAngle?: string | null;
  secondaryCommercialAngle?: string | null;
  bestDesignAngle?: string | null;
  buyerPersona?: string | null;
  buyerHook?: string | null;
  branchSellabilityScore?: number | null;
  exploratoryFlag?: boolean | null;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

// Phase 6.1 — small reversible rank-weight rebalance. Keeps every signal
// the v1 ranker used; only the weights shift. Goal: lean a little harder
// on humor naturalness and buyer truth (both correlated with insider-voice
// merch wins on Amazon) and a little less on raw "relatability" anchor
// matching (which rewarded slogans for echoing the niche tokens).
//
// Reversible: flip RANK_TUNE_V2 to false to restore v1 weights with no
// other code change. The score is still bounded to [0, 1] by Math.min /
// Math.max in getIdeaSortScore, so the small absolute shift stays safe.
const RANK_TUNE_V2 = true;
const RANK_WEIGHTS_V1 = {
  critic: 0.22,
  brief: 0.17,
  relatability: 0.17,
  wearability: 0.12,
  humorNaturalness: 0.12,
  clarity: 0.10,
  textRender: 0.05,
  buyerTruth: 0.05,
  anchor: 0.03,
  taste: 0.03,
  styleFit: 0.02,
  originality: 0.02,
} as const;
const RANK_WEIGHTS_V2 = {
  critic: 0.22,
  brief: 0.17,
  relatability: 0.14,       // -0.03 (less reward for niche-token echoing)
  wearability: 0.12,
  humorNaturalness: 0.15,   // +0.03 (humor naturalness is the strongest insider signal)
  clarity: 0.10,
  textRender: 0.05,
  buyerTruth: 0.08,         // +0.03 (buyer-truth grounding correlates with conversion)
  anchor: 0.03,
  taste: 0.03,
  styleFit: 0.02,
  originality: 0.04,        // +0.02 (originality_score gets just enough weight to break ties)
} as const;
const RANK_WEIGHTS = RANK_TUNE_V2 ? RANK_WEIGHTS_V2 : RANK_WEIGHTS_V1;
const CLARITY_GENERIC_TERMS = /\b(?:apparel|design|graphic|streetwear|merch|gift idea|vibe|trend|aesthetic only)\b/i;
const CLARITY_HOOK_TERMS = /\b(?:mom|dad|mama|grandma|grandpa|nurse|teacher|farmer|gamer|retired|club|crew|chaos|era|life|wife|husband|boyfriend|girlfriend)\b/i;
const LITERAL_GIFT_PATTERNS = /\b(?:gift for|gift idea for|perfect gift(?: for)?|shirt for|tee for|hoodie for)\b/i;
const TEMPLATE_PLACEHOLDER_PATTERNS = [
  /\[(?:custom|name|your|text)[^\]]*\]/i,
  /\b(?:your name here|custom name|add name)\b/i,
] as const;
// Phase 4.4 — single source of truth for the AI-ish-slogan blacklist.
// One list of { pattern, description } entries; the ranker uses the regexes
// directly and the critic prompt uses the descriptions, so a future change
// only needs to edit this list once. The existing `AIISH_SLOGAN_PATTERNS`
// export is kept (derived from this list) so call sites that grep the regex
// list keep working unchanged.
const AIISH_SLOGAN_RULES: ReadonlyArray<{ pattern: RegExp; description: string }> = [
  { pattern: /\b(?:perfect gift|gift idea|graphic design|t-shirt design|shirt design|wearable merch)\b/i, description: "Marketing-deck phrasing: \"perfect gift\", \"gift idea\", \"graphic design\", \"t-shirt design\", \"wearable merch\"." },
  { pattern: /^\s*warning:/i, description: "Slogan opens with \"Warning:\" (overused merch trope)." },
  { pattern: /^\s*she(?:'s| is) a\b.*\b(?:she(?:'s| is)|he(?:'s| is))\b/i, description: "\"She's a X but she's a Y\" / \"She is X / He is X\" character-bio formulas." },
  { pattern: /\b(?:trend vibes|aesthetic trend|vibes only)\b/i, description: "Empty-vibe phrasing: \"trend vibes\", \"aesthetic trend\", \"vibes only\"." },
  { pattern: /\bpowered by\b/i, description: "\"Powered by [X]\" filler." },
  { pattern: /\blife is better with\b/i, description: "\"Life is better with [X]\" generic." },
  { pattern: /\bborn to\b.{1,30}\bforced to\b/i, description: "\"Born to [X], forced to [Y]\" dead format." },
  { pattern: /\bi can'?t[,\s]+i have\b/i, description: "\"I can't, I have [X]\" generic excuse format." },
  { pattern: /\bsurviving\b|\bsurvived\b.*\b(?:season|year|day|week)\b/i, description: "\"Surviving / Survived [season|year|day|week]\" trope." },
  { pattern: /\bfueled by\b/i, description: "\"Fueled by [X]\" filler." },
  { pattern: /\bofficial(ly)?\b.{1,20}\bclub\b/i, description: "\"Official(ly) [X] Club\" faux-badge phrasing." },
  { pattern: /\bblessed\b.{1,15}\bobsessed\b/i, description: "\"Blessed and [X] obsessed\" rhyme template." },
  { pattern: /\bdoing it\b.{1,20}\bmy way\b/i, description: "\"Doing it my way\" reframe." },
  { pattern: /\bprofessional\b.{1,20}\b(?:napper|sleeper|overthinker|worrier)\b/i, description: "\"Professional napper/sleeper/overthinker/worrier\" cliche." },
];

const AIISH_SLOGAN_PATTERNS = AIISH_SLOGAN_RULES.map((rule) => rule.pattern) as ReadonlyArray<RegExp>;

/**
 * Phase 4.4 — render the AIISH_SLOGAN_RULES as a bullet list for the critic
 * prompt so the critic and the ranker reject the same shapes. Keep this in
 * lockstep with the regex list above by deriving from a single source.
 */
export function getAiishSloganBlacklistPromptText(): string {
  return AIISH_SLOGAN_RULES.map((rule) => `- ${rule.description}`).join("\n");
}
const FAUX_OFFICIAL_TITLE_PATTERNS = [
  /^\s*(?:official|certified|licensed|registered)\b/i,
  /\bboard certified\b/i,
  /\b(?:official|certified|licensed|registered)\b.{0,24}\b(?:trainer|coach|mom|dad|parent|queen|king|club)\b/i,
] as const;
const GENERIC_AESTHETIC_LABEL_PATTERNS = [
  /\b(?:retro|groovy|vintage|boho|sunset|old school|cute|chill)\b.{0,24}\b(?:squad|vibes|forever|passion)\b/i,
] as const;
const GREETING_CARD_PUN_PATTERNS = [
  /\bbarking passion\b/i,
  /\bpaws(?:ome|itively)\b/i,
  /\bfur[- ]?ever\b/i,
  /\bpurrfect\b/i,
  /\bruff life\b/i,
  /\bwoof life\b/i,
] as const;
const EXPLANATION_REQUIRED_PATTERNS = [
  /\biykyk\b/i,
  /\bif you know(?:,)? you know\b/i,
  /\blet me explain\b/i,
  /\bhere'?s why\b/i,
] as const;
const BUYER_TRUTH_VAGUE_PATTERNS = [
  /\b(?:make it funny|funny idea|generic joke|clever pun|random joke|humor about|joke about)\b/i,
  /\b(?:people who like|anyone who likes|fans of|apparel buyer|design direction|niche concept)\b/i,
  /\b(?:vibe|aesthetic|trend|graphic|shirt|tee|merch)\b/i,
] as const;
const BUYER_TRUTH_SIGNAL_TERMS = /\b(?:tired|exhausted|burnout|burnt out|chaos|late|night shift|retired|knees|back|dirty|hands|weeds|mulch|still|again|never|always|overworked|patience|small talk|alone|introvert|deadline|classroom|patients|mess|laundry|housework|coffee|recipient|gift|self-aware|insider|daily|frustration)\b/i;
const PURCHASE_REASON_SIGNAL_TERMS = /\b(?:wear|wears|buy|buys|gift|recipient|recognize|relate|identity|seen|self-aware|inside|insider|proud|for her|for him|for them)\b/i;
const HUMAN_VOICE_TERMS = /\b(?:sorry|chaos|retired|boss|club|crew|legend|queen|probably|survived|weekend|professional|obsessed)\b/i;
const WEARABLE_OPENING_TERMS = /^(?:less|more|sorry|weekend|retired|mama|mom|dad|grandma|grandpa|nurse|teacher|wife|husband|my|our)\b/i;
const GENERIC_VISUAL_FILLER_PATTERNS = [
  /\b(?:coffee cup|coffee mug)\b/i,
  /\bbattery icon\b/i,
  /\bheart icon\b/i,
  /\blightning bolt\b/i,
  /\bgeneric badge(?: seal)?\b/i,
  /\brandom (?:arrows?|stars?)\b/i,
  /\bclip ?art\b/i,
] as const;
const EXECUTIVE_TITLE_TEMPLATE_PATTERNS = [
  /^\s*ceo of\b/i,
  /^\s*chief\b.{0,24}\b(?:negotiator|manager|operator|officer)\b/i,
] as const;
const IDEA_CONTEXT_FILLER_TERMS = [
  "funny",
  "gift",
  "giftable",
  "buyers",
  "buyer",
  "shirt",
  "tee",
  "hoodie",
  "design",
  "graphic",
  "wearable",
  "style",
  "club",
  "crew",
  "life",
  "era",
  "chaos",
  "weekend",
  "professional",
  "probably",
  "social",
  "group",
  "niche",
  "branch",
  "angle",
  "for",
  "the",
  "and",
  "with",
  "that",
  "this",
  "those",
  "these",
  "who",
  "your",
  "our",
  "their",
  "gifting",
  "identity",
  "humor",
  "buyers",
  "search",
  "phrase",
  "phrases",
] as const;

function normalizeIdeaText(value: any) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normalizeIdeaToken(token: string) {
  if (token.endsWith("ies") && token.length > 4) return `${token.slice(0, -3)}y`;
  if (token.endsWith("s") && token.length > 3 && !/(ss|us|is|os)$/.test(token)) return token.slice(0, -1);
  return token;
}

function normalizeStyleName(value: any) {
  return normalizeIdeaText(value).toLowerCase();
}

function countWords(value: string) {
  return normalizeIdeaText(value).split(/\s+/).filter(Boolean).length;
}

function hasTemplatePlaceholders(value: string) {
  return TEMPLATE_PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(value));
}

function hasAiishPhrasing(value: string) {
  return AIISH_SLOGAN_PATTERNS.some((pattern) => pattern.test(value));
}

function computeOverusedMerchTemplatePenalty(value: string) {
  const slogan = normalizeIdeaText(value);
  if (!slogan) return 0;

  let penalty = 0;
  if (hasAiishPhrasing(slogan)) penalty += 0.12;
  if (FAUX_OFFICIAL_TITLE_PATTERNS.some((pattern) => pattern.test(slogan))) penalty += 0.08;
  if (GENERIC_AESTHETIC_LABEL_PATTERNS.some((pattern) => pattern.test(slogan))) penalty += 0.07;
  if (GREETING_CARD_PUN_PATTERNS.some((pattern) => pattern.test(slogan))) penalty += 0.08;

  return Math.min(0.2, penalty);
}

function needsExplanation(value: string) {
  return EXPLANATION_REQUIRED_PATTERNS.some((pattern) => pattern.test(value));
}

function countSentenceBreaks(value: string) {
  return (value.match(/[.!?](?:\s|$)/g) || []).length;
}

function extractIdeaContextTokens(value: string) {
  return [...new Set(
    normalizeIdeaText(value)
      .toLowerCase()
      .split(/[^a-z0-9']+/)
      .map((token) => normalizeIdeaToken(token))
      .filter((token) => token.length >= 3 && !IDEA_CONTEXT_FILLER_TERMS.includes(token as any))
  )];
}

function computeBuyerWorldAnchorScore(idea: any): number {
  const sloganTokens = extractIdeaContextTokens(idea?.slogan || idea?.idea || "");
  const contextTokens = extractIdeaContextTokens(`${idea?.niche_branch || ""} ${idea?.buyer_hook || ""}`);
  const branchTokens = extractIdeaContextTokens(idea?.niche_branch || "");
  // No niche_branch or buyer_hook at all - don't reward missing context
  if (contextTokens.length === 0) return 0.38;
  if (sloganTokens.length === 0) return 0.35;

  const overlapCount = sloganTokens.filter((token) => contextTokens.includes(token)).length;
  const overlapRatio = overlapCount / Math.max(1, Math.min(contextTokens.length, 3));
  const branchTokenCoverage = branchTokens.length > 0 && branchTokens.every((token) => sloganTokens.includes(token));

  let score = 0.38 + Math.min(0.38, overlapRatio * 0.32);
  if (overlapCount >= 2) score += 0.12;
  else if (overlapCount >= 1) score += 0.06;
  if (branchTokenCoverage) score += 0.08;

  return clamp01(score);
}

function normalizeBuyerTruthMechanism(value: any) {
  const raw = normalizeIdeaText(value).toLowerCase().replace(/[\s-]+/g, "_");
  if (!raw) return "";
  if (BUYER_TRUTH_HUMOR_MECHANISM_IDS.includes(raw as any)) return raw;
  if (/self/.test(raw)) return "self_own";
  if (/frustration|daily/.test(raw)) return "daily_frustration";
  if (/insider|inside/.test(raw)) return "insider_truth";
  if (/gift|recipient/.test(raw)) return "giftable_identity";
  if (/profession|hobby|burnout|burnt/.test(raw)) return "profession_hobby_burnout";
  if (/cute.*adult|adult.*truth/.test(raw)) return "cute_plus_adult_truth";
  if (/deadpan/.test(raw)) return "deadpan_identity";
  return raw;
}

function hasVagueBuyerTruth(value: string) {
  return BUYER_TRUTH_VAGUE_PATTERNS.some((pattern) => pattern.test(value));
}

export function computeBuyerTruthReadinessScore(idea: any): number {
  const slogan = normalizeIdeaText(idea?.slogan || idea?.idea);
  const truth = normalizeIdeaText(idea?.buyer_truth_used || idea?.buyer_truth);
  const mechanism = normalizeBuyerTruthMechanism(idea?.humor_mechanism || idea?.humor_mode);
  const purchaseReason = normalizeIdeaText(idea?.purchase_reason);
  const nicheBranch = normalizeIdeaText(idea?.niche_branch);
  const buyerHook = normalizeIdeaText(idea?.buyer_hook);
  const angle = normalizeCommercialAngle(idea?.commercial_angle || "pride_identity");
  const isHumorLed =
    angle === "humor_sarcasm" ||
    angle === "profession_tribe" ||
    /humor|joke|self|deadpan|burnout|frustration|insider/i.test(`${mechanism} ${idea?.humor_mode || ""} ${idea?.branch_family || ""}`);

  let score = isHumorLed ? 0.34 : 0.48;

  if (truth) {
    const truthWords = countWords(truth);
    score += 0.16;
    if (truthWords >= 5) score += 0.08;
    else if (truthWords <= 2) score -= 0.08;
    if (BUYER_TRUTH_SIGNAL_TERMS.test(truth)) score += 0.08;
  } else if (isHumorLed) {
    score -= 0.16;
  }

  if (BUYER_TRUTH_HUMOR_MECHANISM_IDS.includes(mechanism as any)) {
    score += 0.1;
  } else if (isHumorLed) {
    score -= 0.08;
  }

  if (purchaseReason) {
    score += 0.07;
    if (PURCHASE_REASON_SIGNAL_TERMS.test(purchaseReason)) score += 0.05;
  } else if (isHumorLed) {
    score -= 0.06;
  }

  const truthTokens = extractIdeaContextTokens(truth);
  const sloganTokens = extractIdeaContextTokens(slogan);
  const contextTokens = extractIdeaContextTokens(`${nicheBranch} ${buyerHook}`);
  const sloganOverlap = truthTokens.filter((token) => sloganTokens.includes(token)).length;
  const contextOverlap = truthTokens.filter((token) => contextTokens.includes(token)).length;

  if (sloganOverlap >= 2) score += 0.1;
  else if (sloganOverlap >= 1) score += 0.06;
  if (contextOverlap >= 2) score += 0.08;
  else if (contextOverlap >= 1) score += 0.04;

  if (hasVagueBuyerTruth(`${truth} ${purchaseReason}`)) score -= isHumorLed ? 0.18 : 0.1;
  if (truth && contextOverlap === 0 && sloganOverlap === 0 && nicheBranch) score -= 0.1;
  if (needsExplanation(`${truth} ${slogan}`)) score -= 0.06;
  if (hasAiishPhrasing(`${truth} ${purchaseReason}`)) score -= 0.08;

  return clamp01(score);
}

function computeBestSellerTasteScore(idea: any): number {
  const slogan = normalizeIdeaText(idea?.slogan || idea?.idea);
  const words = countWords(slogan);
  const anchorScore = computeBuyerWorldAnchorScore(idea);
  const hasHumanVoice = HUMAN_VOICE_TERMS.test(slogan) || WEARABLE_OPENING_TERMS.test(slogan);
  const hasLiteralGiftLanguage = LITERAL_GIFT_PATTERNS.test(slogan);
  const templatePenalty = computeOverusedMerchTemplatePenalty(slogan);
  const genericSuffixOnly =
    /\b(?:club|crew|life|era)\b/i.test(slogan) &&
    words <= 3 &&
    !hasHumanVoice;

  let score = 0.46;

  if (words >= 3 && words <= 8) score += 0.12;
  else if (words === 2) score += 0.05;
  else if (words > 10) score -= 0.08;

  if (!/\b(?:shirt|tee|hoodie|apparel|design|graphic)\b/i.test(slogan)) score += 0.08;
  if (hasHumanVoice) score += 0.08;
  if (anchorScore >= 0.68) score += 0.1;
  else if (anchorScore < 0.45) score -= 0.08;
  if (countSentenceBreaks(slogan) <= 1) score += 0.04;
  if (hasLiteralGiftLanguage) score -= 0.18;
  if (genericSuffixOnly) score -= 0.06;
  if (hasTemplatePlaceholders(slogan)) score -= 0.12;
  if (hasAiishPhrasing(slogan)) score -= 0.08;
  if (needsExplanation(slogan)) score -= 0.08;
  if (templatePenalty > 0) score -= templatePenalty;

  return clamp01(score);
}

function scoreIdeaSloganForBuyerQuality(idea: any, sloganValue: string) {
  const candidate = { ...idea, slogan: normalizeIdeaText(sloganValue) };
  return clamp01(
    computeWearabilityScore(candidate) * 0.34 +
    computeInstantClarityScore(candidate) * 0.28 +
    computeRelatabilityScore(candidate) * 0.2 +
    computeHumorNaturalnessScore(candidate) * 0.08 +
    computeBuyerWorldAnchorScore(candidate) * 0.05 +
    computeBestSellerTasteScore(candidate) * 0.05 +
    computeBuyerTruthReadinessScore(candidate) * 0.05
  );
}

function choosePreferredSlogan(idea: any) {
  const slogan = normalizeIdeaText(idea?.slogan || idea?.idea);
  const improved = normalizeIdeaText(idea?.critic_improved_slogan);
  if (!improved || !slogan) return slogan || improved;
  if (improved.toLowerCase() === slogan.toLowerCase()) return slogan;

  const adjustedOriginal =
    scoreIdeaSloganForBuyerQuality(idea, slogan) -
    (hasTemplatePlaceholders(slogan) ? 0.08 : 0) -
    (hasAiishPhrasing(slogan) ? 0.05 : 0) -
    computeOverusedMerchTemplatePenalty(slogan);
  const adjustedImproved =
    scoreIdeaSloganForBuyerQuality(idea, improved) -
    (hasTemplatePlaceholders(improved) ? 0.08 : 0) -
    (hasAiishPhrasing(improved) ? 0.05 : 0) -
    computeOverusedMerchTemplatePenalty(improved);

  // Accept the improved slogan if it's within a reasonable margin of the original.
  // Previous threshold of +0.04 was too strict - small word-count heuristic diffs
  // could reject genuinely better slogans. Now we only reject if the improved version
  // is noticeably worse (0.06 below) OR if it picked up AI-ish patterns.
  if (hasAiishPhrasing(improved) && !hasAiishPhrasing(slogan)) return slogan;
  return adjustedImproved >= adjustedOriginal - 0.06 ? improved : slogan;
}

export function computeTextRenderReadinessScore(idea: any): number {
  const slogan = normalizeIdeaText(idea?.slogan || idea?.idea);
  if (!slogan) return 0.42;

  const productType = String(idea?.product_type || "").toLowerCase();
  const compositionLayout = normalizeIdeaText(idea?.composition_layout || "");
  const words = countWords(slogan);
  const charsNoSpaces = slogan.replace(/\s+/g, "").length;
  const longestWord = slogan
    .split(/\s+/)
    .map((word) => word.replace(/[^a-z0-9']/gi, ""))
    .reduce((max, word) => Math.max(max, word.length), 0);
  const sentenceBreaks = countSentenceBreaks(slogan);

  let score = 0.72;

  if (words <= 4) score += 0.16;
  else if (words === 5) score += 0.08;
  else if (words <= 7) score -= 0.02;
  else if (words <= 10) score -= 0.12;
  else score -= 0.28;

  if (charsNoSpaces <= 18) score += 0.08;
  else if (charsNoSpaces <= 28) score += 0.03;
  else if (charsNoSpaces > 40) score -= 0.08;
  if (charsNoSpaces > 55) score -= 0.12;

  if (longestWord >= 11) score -= 0.06;
  if (longestWord >= 15) score -= 0.06;
  if (sentenceBreaks >= 2) score -= 0.08;

  if (/(hat|cap)/.test(productType)) {
    if (words > 3) score -= 0.18;
    if (charsNoSpaces > 20) score -= 0.12;
  }

  if (/(mug|sticker|phone-case|phone case)/.test(productType)) {
    if (words > 6) score -= 0.12;
    if (charsNoSpaces > 32) score -= 0.08;
  }

  if (/pocket|left chest|left-chest/.test(compositionLayout)) {
    if (words > 4) score -= 0.12;
    if (charsNoSpaces > 24) score -= 0.08;
  } else if (/badge|crest|emblem|patch/i.test(compositionLayout)) {
    if (words > 5) score += 0.04;
  } else if (/simple centered text|bold typographic stack/i.test(compositionLayout)) {
    // Pure text layouts tolerate shorter slogans very well
    if (words <= 5) score += 0.08;
    if (words > 8) score -= 0.06;
  } else if (/heartbeat line/i.test(compositionLayout)) {
    // Heartbeat works best with very short slogans
    if (words > 5) score -= 0.10;
  } else if (/vintage sunset silhouette|illustrated scene|asymmetric character/i.test(compositionLayout)) {
    // Scene/illustration layouts let the graphic carry complexity - text can be shorter
    if (words > 7) score -= 0.06;
  } else if (/minimal/.test(compositionLayout) && words > 4) {
    score -= 0.08;
  }

  if (hasTemplatePlaceholders(slogan)) score -= 0.08;
  if (hasAiishPhrasing(slogan)) score -= 0.06;
  if (needsExplanation(slogan)) score -= 0.06;

  return clamp01(score);
}

export function getTextRenderRiskLevel(idea: any): "low" | "moderate" | "high" {
  const readiness = computeTextRenderReadinessScore(idea);
  if (readiness < 0.45) return "high";
  if (readiness < 0.68) return "moderate";
  return "low";
}

export function computeWearabilityScore(idea: any): number {
  const slogan = normalizeIdeaText(idea?.slogan || idea?.idea);
  const words = countWords(slogan);
  const anchorScore = computeBuyerWorldAnchorScore(idea);
  const textRenderReadiness = computeTextRenderReadinessScore(idea);
  let score = 0.5;

  if (words >= 2 && words <= 6) score += 0.14;
  else if (words <= 9) score += 0.06;
  else if (words > 10) score -= 0.12;

  if (slogan.length >= 8 && slogan.length <= 40) score += 0.08;
  else if (slogan.length > 60) score -= 0.12;

  if (!/[!?]{2,}|["“”]/.test(slogan)) score += 0.04;
  if (/\b(?:shirt|tee|hoodie|perfect gift|gift for|graphic design)\b/i.test(slogan)) score -= 0.08;
  if (countSentenceBreaks(slogan) >= 2) score -= 0.08;
  if (hasTemplatePlaceholders(slogan)) score -= 0.16;
  if (hasAiishPhrasing(slogan)) score -= 0.08;
  if (normalizeIdeaText(idea?.buyer_hook)) score += 0.05;
  if (normalizeIdeaText(idea?.creative_direction || idea?.visualDescription)) score += 0.03;
  if (anchorScore >= 0.68) score += 0.05;
  else if (anchorScore < 0.45 && normalizeIdeaText(idea?.niche_branch)) score -= 0.07;
  if (textRenderReadiness < 0.45) score -= 0.1;
  else if (textRenderReadiness < 0.68) score -= 0.04;

  return clamp01(score);
}

export function computeRelatabilityScore(idea: any): number {
  const slogan = normalizeIdeaText(idea?.slogan || idea?.idea);
  const words = countWords(slogan);
  const anchorScore = computeBuyerWorldAnchorScore(idea);
  let score = 0.46;

  if (normalizeIdeaText(idea?.buyer_hook)) score += 0.12;
  if (normalizeIdeaText(idea?.niche_branch)) score += 0.08;
  if (normalizeIdeaText(idea?.angle_reason)) score += 0.06;
  if (words >= 2 && words <= 7) score += 0.08;
  if (/\b(?:proud|mom|dad|mama|grandma|club|crew|chaos|era|retired|social club|life)\b/i.test(slogan)) score += 0.05;
  if (HUMAN_VOICE_TERMS.test(slogan)) score += 0.04;
  if (countSentenceBreaks(slogan) >= 2) score -= 0.06;
  if (hasTemplatePlaceholders(slogan)) score -= 0.14;
  if (hasAiishPhrasing(slogan)) score -= 0.1;
  if (needsExplanation(slogan)) score -= 0.08;
  if (/\b(?:general|concept|niche|apparel buyer|design direction)\b/i.test(`${slogan} ${idea?.buyer_hook || ""}`)) score -= 0.12;
  if (anchorScore >= 0.68) score += 0.08;
  else if (anchorScore < 0.45 && normalizeIdeaText(idea?.niche_branch)) score -= 0.08;

  return clamp01(score);
}

export function computeHumorNaturalnessScore(idea: any): number {
  const slogan = normalizeIdeaText(idea?.slogan || idea?.idea);
  const words = countWords(slogan);
  const angle = normalizeCommercialAngle(idea?.commercial_angle || "pride_identity");
  const anchorScore = computeBuyerWorldAnchorScore(idea);
  let score = angle === "humor_sarcasm" ? 0.48 : 0.55;

  if (words >= 2 && words <= 7) score += 0.08;
  if (!/[:"“”]/.test(slogan)) score += 0.04;
  if (angle === "humor_sarcasm" && /\b(?:club|chaos|era|professional|survived|retired|probably|social club)\b/i.test(slogan)) score += 0.06;
  if (HUMAN_VOICE_TERMS.test(slogan)) score += 0.03;
  if (countSentenceBreaks(slogan) >= 2) score -= 0.04;
  if (hasTemplatePlaceholders(slogan)) score -= 0.1;
  if (hasAiishPhrasing(slogan)) score -= 0.08;
  if (normalizeIdeaText(idea?.buyer_hook)) score += 0.04;
  if (words > 10) score -= 0.12;
  if (anchorScore >= 0.68) score += 0.04;
  else if (anchorScore < 0.42 && normalizeIdeaText(idea?.niche_branch)) score -= 0.05;

  return clamp01(score);
}

export function computeInstantClarityScore(idea: any): number {
  const slogan = normalizeIdeaText(idea?.slogan || idea?.idea);
  const buyerHook = normalizeIdeaText(idea?.buyer_hook);
  const nicheBranch = normalizeIdeaText(idea?.niche_branch);
  const words = countWords(slogan);
  const anchorScore = computeBuyerWorldAnchorScore(idea);
  const textRenderReadiness = computeTextRenderReadinessScore(idea);
  let score = 0.48;

  if (words >= 2 && words <= 7) score += 0.12;
  else if (words > 10) score -= 0.12;

  if (buyerHook) score += 0.08;
  if (nicheBranch) score += 0.06;
  if (CLARITY_HOOK_TERMS.test(slogan)) score += 0.05;
  if (CLARITY_GENERIC_TERMS.test(slogan)) score -= 0.12;
  if (countSentenceBreaks(slogan) >= 2) score -= 0.08;
  if (hasTemplatePlaceholders(slogan)) score -= 0.16;
  if (hasAiishPhrasing(slogan)) score -= 0.08;
  if (/^[a-z0-9'&-]+(?: [a-z0-9'&-]+){1,6}$/i.test(slogan)) score += 0.04;
  if (anchorScore >= 0.68) score += 0.08;
  else if (anchorScore < 0.45 && nicheBranch) score -= 0.1;
  if (textRenderReadiness < 0.45) score -= 0.12;
  else if (textRenderReadiness < 0.68) score -= 0.05;

  return clamp01(score);
}

export function computeCommercialSignalScore(idea: any): number {
  const slogan = normalizeIdeaText(idea?.slogan || idea?.idea).toLowerCase();
  const buyerHook = normalizeIdeaText(idea?.buyer_hook).toLowerCase();
  const nicheBranch = normalizeIdeaText(idea?.niche_branch).toLowerCase();
  const commercialMode = normalizeIdeaText(idea?.commercial_mode).toLowerCase();
  const humorMode = normalizeIdeaText(idea?.humor_mode).toLowerCase();
  const buyerTruth = normalizeIdeaText(idea?.buyer_truth_used || idea?.buyer_truth).toLowerCase();
  const purchaseReason = normalizeIdeaText(idea?.purchase_reason).toLowerCase();
  const shirtTest = normalizeIdeaText(idea?.shirt_test).toLowerCase();
  const thumbnailTest = normalizeIdeaText(idea?.thumbnail_test).toLowerCase();
  const visualMetaphor = normalizeIdeaText(idea?.visual_metaphor).toLowerCase();
  const angle = normalizeCommercialAngle(idea?.commercial_angle || "pride_identity");
  const combined = `${slogan} ${buyerHook} ${nicheBranch} ${buyerTruth} ${purchaseReason}`;

  let score = 0.48;

  if (commercialMode) score += 0.05;
  if (/\b(?:buyer[- ]truth|identity[- ]led|giftable|recipient|insider|wearable)\b/.test(commercialMode)) score += 0.07;

  if (buyerTruth) score += 0.05;
  if (BUYER_TRUTH_SIGNAL_TERMS.test(buyerTruth)) score += 0.04;
  if (purchaseReason) score += 0.04;
  if (PURCHASE_REASON_SIGNAL_TERMS.test(purchaseReason)) score += 0.03;
  if (hasVagueBuyerTruth(`${buyerTruth} ${purchaseReason}`)) score -= 0.08;

  if (shirtTest) score += 0.05;
  if (/\b(?:proud|wear|public|wearable|giftable|real buyer)\b/.test(shirtTest)) score += 0.05;

  if (thumbnailTest) score += 0.05;
  if (/\b(?:two seconds|thumbnail|read|instantly|fast|clear)\b/.test(thumbnailTest)) score += 0.05;

  if (visualMetaphor) score += 0.02;
  if (/\b(?:one|single|clean|support|amplif)\b/.test(visualMetaphor)) score += 0.02;

  if (angle === "humor_sarcasm" && humorMode) score += 0.04;
  if (angle === "humor_sarcasm" && /\b(?:insider truth|self-own|deadpan|recipient joke|wholesome funny)\b/.test(humorMode)) {
    score += 0.05;
  }
  if (angle === "humor_sarcasm" && /cute.*adult/.test(humorMode)) {
    score += 0.05;
  }

  if (
    /(?:cute.*adult|mascot|cozy|sweet|adorable)/.test(`${humorMode} ${commercialMode} ${combined}`) &&
    /\b(?:gift|mom|dad|grandma|grandpa|cat|dog|duck|frog|pet|cozy|sweet)\b/.test(combined)
  ) {
    score += 0.05;
  }

  if (angle === "gifting" && LITERAL_GIFT_PATTERNS.test(slogan)) score -= 0.08;
  if (needsExplanation(slogan)) score -= 0.04;

  return clamp01(score);
}

function computeWeakMerchPenalty(idea: any): number {
  const slogan = normalizeIdeaText(idea?.slogan || idea?.idea);
  const words = countWords(slogan);
  const anchor = normalizeScore(
    idea?.buyer_world_anchor_score,
    computeBuyerWorldAnchorScore(idea)
  );
  const readiness = normalizeScore(
    idea?.text_render_readiness_score,
    computeTextRenderReadinessScore(idea)
  );

  let penalty = 0;
  const sloganTokens = extractIdeaContextTokens(slogan);
  const branchTokens = extractIdeaContextTokens(idea?.niche_branch || "");
  const overlapRatio = branchTokens.length > 0
    ? branchTokens.filter((token) => sloganTokens.includes(token)).length / branchTokens.length
    : 0;
  const visualText = normalizeIdeaText(`${idea?.creative_direction || ""} ${idea?.visualDescription || ""} ${idea?.visual_focus || ""}`);

  if (needsExplanation(slogan)) penalty += 0.05;
  if (CLARITY_GENERIC_TERMS.test(slogan)) penalty += 0.05;
  if (LITERAL_GIFT_PATTERNS.test(slogan)) penalty += 0.04;
  if (isWeakCreativeSeedPhrase(slogan)) penalty += 0.08;
  if (overlapRatio >= 0.8 && isWeakCreativeSeedPhrase(idea?.niche_branch || "")) penalty += 0.08;
  if (LITERAL_GIFT_PATTERNS.test(slogan) && isWeakCreativeSeedPhrase(slogan)) penalty += 0.04;
  if (EXECUTIVE_TITLE_TEMPLATE_PATTERNS.some((pattern) => pattern.test(slogan))) penalty += 0.1;
  if (GENERIC_VISUAL_FILLER_PATTERNS.some((pattern) => pattern.test(visualText))) penalty += 0.06;
  if (words > 10) penalty += 0.04;
  if (anchor < 0.48 && readiness < 0.6) penalty += 0.03;

  return Math.min(0.2, penalty);
}

export function getIdeaSortScore(idea: any): number {
  const critic = normalizeScore(idea?.critic_score, 0.45);
  const originality = normalizeScore(idea?.originality_score, 0.45);
  const brief = normalizeScore(idea?.brief_sellability_score, 0.55);
  const relatability = normalizeScore(idea?.relatability_score, computeRelatabilityScore(idea));
  const wearability = normalizeScore(idea?.wearability_score, computeWearabilityScore(idea));
  const humorNaturalness = normalizeScore(idea?.humor_naturalness_score, computeHumorNaturalnessScore(idea));
  const clarity = normalizeScore(idea?.instant_clarity_score, computeInstantClarityScore(idea));
  const anchor = normalizeScore(idea?.buyer_world_anchor_score, computeBuyerWorldAnchorScore(idea));
  const taste = normalizeScore(idea?.best_seller_taste_score, computeBestSellerTasteScore(idea));
  const styleFit = normalizeScore(idea?.style_fit_score, computeStyleFitScore(idea));
  const textRenderReadiness = normalizeScore(idea?.text_render_readiness_score, computeTextRenderReadinessScore(idea));
  const commercialSignal = normalizeScore(idea?.commercial_signal_score, computeCommercialSignalScore(idea));
  const buyerTruth = normalizeScore(idea?.buyer_truth_readiness_score, computeBuyerTruthReadinessScore(idea));
  const templatePenalty = computeOverusedMerchTemplatePenalty(normalizeIdeaText(idea?.slogan || idea?.idea));
  const weakMerchPenalty = computeWeakMerchPenalty(idea);
  const competitionText = normalizeIdeaText(`${idea?.competition_summary || ""} ${idea?.selection_note || ""}`).toLowerCase();
  const trademarkRisk = String(idea?.trademark_risk || "Low");
  const isHighTrademarkRisk = trademarkRisk === "High";
  // Generic / saturated voice is the #1 reason designs don't sell. Punish harder.
  const saturationPenalty =
    idea?.is_saturated === true
      ? 0.12
      : /\b(?:crowded|saturated|dominated|generic|ai[- ]?ish|ai voice|greeting card)\b/.test(competitionText)
        ? 0.06
        : 0;
  const riskPenalty =
    isHighTrademarkRisk
      ? 0.19
      : trademarkRisk === "Medium"
        ? 0.05
        : 0;
  // Extra floor-penalty: if humor_naturalness OR relatability comes back low, the design
  // is almost certainly reading as generic AI voice. Nudge it below high-scoring peers.
  const genericVoicePenalty =
    (humorNaturalness < 0.5 ? (0.5 - humorNaturalness) * 0.3 : 0) +
    (relatability < 0.5 ? (0.5 - relatability) * 0.18 : 0);
  const weakBuyerTruthPenalty = buyerTruth < 0.52 ? (0.52 - buyerTruth) * 0.16 : 0;

  // Humor-led trends should pick humorier ideas. When the parent trend's
  // humor_potential is >= 0.65 (a strong humor lane), give humor_naturalness
  // a 1.3x weight bump. Bounded — only applies on humor-rich
  // trends, never penalizes pride/identity/aesthetic ideas on dry trends.
  // Default 0.6 mirrors the validators' neutral fallback.
  const trendHumorPotential = Number((idea as any)?.trend_humor_potential);
  const humorTrendBoost = Number.isFinite(trendHumorPotential) && trendHumorPotential >= 0.65 ? 1.3 : 1.0;

  const w = RANK_WEIGHTS;
  const baseScore =
    (critic * w.critic) +
    (brief * w.brief) +
    (relatability * w.relatability) +
    (wearability * w.wearability) +
    (humorNaturalness * w.humorNaturalness * humorTrendBoost) +
    (clarity * w.clarity) +
    (textRenderReadiness * w.textRender) +
    (buyerTruth * w.buyerTruth) +
    (anchor * w.anchor) +
    (taste * w.taste) +
    (styleFit * w.styleFit) +
    (originality * w.originality);

  const boundedScore = Math.max(
    0,
    Math.min(
      1,
      baseScore +
      ((commercialSignal - 0.5) * 0.08) -
      riskPenalty -
      templatePenalty -
      weakMerchPenalty -
      saturationPenalty -
      genericVoicePenalty -
      weakBuyerTruthPenalty
    )
  );

  // High trademark-risk ideas should stay visible for review, but they should not
  // outrank low-risk fallback candidates just because their humor/originality signals
  // are stronger. Keep them out of the top safety tier.
  return isHighTrademarkRisk ? Math.min(boundedScore, 0.58) : boundedScore;
}

export function computeStyleFitScore(idea: any): number {
  const angle = normalizeCommercialAngle(idea?.commercial_angle || "pride_identity");
  const style = normalizeStyleName(idea?.best_style || idea?.style || (Array.isArray(idea?.styles) ? idea?.styles[0] : ""));
  const recommendedStyle = normalizeStyleName(idea?.recommended_style);
  const buyerHook = String(idea?.buyer_hook || "").toLowerCase();
  const nicheBranch = String(idea?.niche_branch || idea?.branch_family || "").toLowerCase();
  const slogan = String(idea?.slogan || idea?.idea || "").trim();
  const sloganWordCount = slogan.split(/\s+/).filter(Boolean).length;
  const productType = String(idea?.product_type || "").toLowerCase();
  const compositionLayout = String(idea?.composition_layout || "").toLowerCase();
  const textRenderRisk = getTextRenderRiskLevel(idea);
  const combined = `${buyerHook} ${nicheBranch} ${slogan.toLowerCase()}`;
  let score = 0.58;

  if (recommendedStyle) {
    if (style === recommendedStyle) score += 0.12;
    else if (style && recommendedStyle && style !== recommendedStyle) score -= 0.05;
  }

  if ((angle === "humor_sarcasm" || angle === "pride_identity" || angle === "profession_tribe") && /line art/.test(style)) {
    score -= 0.18;
  }

  if ((angle === "humor_sarcasm" || angle === "pride_identity") && (/clean typography|typographic|vintage distressed|bold retro/.test(style))) {
    score += 0.08;
  }

  if ((angle === "humor_sarcasm" || angle === "pride_identity" || angle === "profession_tribe") && /deadpan bold type/.test(style)) {
    score += 0.1;
  }

  if ((angle === "humor_sarcasm" || angle === "pride_identity") && /70s wavy retro|90s bootleg|vintage mascot/.test(style)) {
    score += 0.08;
  }

  if ((angle === "pride_identity" || angle === "profession_tribe") && /vintage hobby badge/.test(style)) {
    score += 0.1;
  }

  if ((angle === "humor_sarcasm" || angle === "gifting" || angle === "pride_identity") && /cute mascot truth/.test(style)) {
    score += 0.07;
  }

  if (angle === "aesthetic_lifestyle" && /vintage distressed|hand-drawn imperfect/.test(style)) {
    score -= 0.08;
  }

  if (angle === "aesthetic_lifestyle" && /vintage hobby badge/.test(style)) {
    score -= 0.1;
  }

  if ((angle === "emotional_sentimental" || angle === "gifting") && /clean typography|minimalist|boho wildflower|cottagecore/.test(style)) {
    score += 0.06;
  }

  if (angle === "emotional_sentimental" && /gorpcore utility|pop art/.test(style)) {
    score -= 0.1;
  }

  if ((angle === "humor_sarcasm" || angle === "pride_identity" || angle === "profession_tribe") && /tarot card/.test(style)) {
    score -= 0.14;
  }

  if ((angle === "emotional_sentimental" || angle === "gifting") && /90s bootleg/.test(style)) {
    score -= 0.12;
  }

  if ((angle === "emotional_sentimental" || angle === "gifting") && /deadpan bold type/.test(style)) {
    score -= 0.1;
  }

  if ((angle === "emotional_sentimental" || angle === "aesthetic_lifestyle") && /vintage mascot/.test(style)) {
    score -= 0.1;
  }

  if ((angle === "emotional_sentimental" || angle === "gifting") && /tarot card/.test(style)) {
    score += 0.08;
  }

  if ((angle === "humor_sarcasm" || angle === "profession_tribe") && /line art/.test(style) && sloganWordCount >= 4) {
    score -= 0.08;
  }

  if ((productType === "hat" || productType === "sticker") && /tarot card/.test(style)) {
    score -= 0.06;
  }

  if ((productType === "hat" || productType === "mug") && /90s bootleg/.test(style) && sloganWordCount >= 6) {
    score -= 0.05;
  }

  if (/(teacher|nurse|sunshine|happy|positive|groovy)/.test(combined) && /70s wavy retro/.test(style)) {
    score += 0.08;
  }

  if (/(coffee|sarcasm|spooky|tired|exhausted|chaos|feral|goblin|gym|cult)/.test(combined) && /vintage mascot/.test(style)) {
    score += 0.09;
  }

  if (/(sarcasm|deadpan|introvert|chaos|self aware|over it|tired|exhausted|burnt out|backorder)/.test(combined) && /deadpan bold type/.test(style)) {
    score += 0.09;
  }

  if (/(cat|dog|pet|frog|duck|capybara|mascot|cute|adorable|cozy|sweet)/.test(combined) && /cute mascot truth/.test(style)) {
    score += 0.09;
  }

  if (/(club|crew|team|badge|society|league|hobby|nurse|teacher|pickleball|camp|gardening|fishing|book club)/.test(combined) && /vintage hobby badge/.test(style)) {
    score += 0.09;
  }

  if (/(floppy|retro tech|vhs|cassette|arcade|pixel|internet|nostalgia|dramatic|identity|club|crew)/.test(combined) && /90s bootleg/.test(style)) {
    score += 0.09;
  }

  if (/(introvert|bookish|reader|witchy|moon|stars|celestial|mystic|cosmic|tarot|oracle)/.test(combined) && /tarot card/.test(style)) {
    score += 0.1;
  }

  if (sloganWordCount >= 8 && /line art|tarot card/.test(style) && (angle === "humor_sarcasm" || angle === "pride_identity")) {
    score -= 0.08;
  }

  if (sloganWordCount <= 5 && /clean typography|70s wavy retro|vintage mascot|90s bootleg/.test(style)) {
    score += 0.03;
  }

  if (sloganWordCount <= 6 && /deadpan bold type|vintage hobby badge/.test(style)) {
    score += 0.04;
  }

  if (sloganWordCount >= 8 && /deadpan bold type/.test(style)) {
    score -= 0.06;
  }

  if (textRenderRisk === "high" && /line art|minimalist|tarot card/.test(style)) {
    score -= 0.12;
  } else if (textRenderRisk === "high" && /clean typography|vintage distressed|bold retro|vintage mascot|deadpan bold type|vintage hobby badge/.test(style)) {
    score += 0.05;
  } else if (textRenderRisk === "moderate" && /line art|minimalist/.test(style)) {
    score -= 0.06;
  }

  if (textRenderRisk !== "low" && /pocket|left chest|left-chest|minimal/.test(compositionLayout)) {
    score -= 0.08;
  }
  // New layout-style compatibility bonuses
  if (/bold typographic stack|simple centered text/.test(compositionLayout) && /clean typography|typographic|deadpan bold type/i.test(style)) {
    score += 0.08;
  }
  if (/badge|crest|emblem|patch/.test(compositionLayout) && /vintage hobby badge/i.test(style)) {
    score += 0.08;
  }
  if (/vintage sunset silhouette/.test(compositionLayout) && /retro sunrise|vintage distressed|americana/i.test(style)) {
    score += 0.08;
  }
  if (/illustrated scene|asymmetric character/.test(compositionLayout) && /vintage mascot|cute mascot truth|cottagecore|boho wildflower/i.test(style)) {
    score += 0.06;
  }
  if (/heartbeat line/.test(compositionLayout) && /clean typography|minimalist|typographic/i.test(style)) {
    score += 0.06;
  }

  return clamp01(score);
}

export function normalizeIdeaCandidate(idea: any) {
  const preferredSlogan = choosePreferredSlogan(idea);
  const buyerTruthUsed = normalizeIdeaText(idea?.buyer_truth_used || idea?.buyer_truth) || null;
  const humorMechanism = normalizeBuyerTruthMechanism(idea?.humor_mechanism || idea?.humor_mode) || null;
  const purchaseReason = normalizeIdeaText(idea?.purchase_reason) || null;
  return {
    ...idea,
    slogan: preferredSlogan,
    buyer_truth_used: buyerTruthUsed,
    humor_mechanism: humorMechanism,
    purchase_reason: purchaseReason,
    originality_score: normalizeScore(idea?.originality_score, 0.45),
    // P3/P4 fix: uncritiqued ideas (critic_score is null/undefined) get a lower
    // default of 0.35 instead of 0.45, so they don't rank equal to or above
    // ideas that received a real but mediocre critic score. Failed-critic ideas
    // should be set to 0.32 by the caller so they rank even lower.
    critic_score: normalizeScore(idea?.critic_score, idea?.__critic_failed ? 0.32 : (idea?.critic_score == null ? 0.35 : 0.45)),
    brief_sellability_score: normalizeScore(idea?.brief_sellability_score, 0.55),
    relatability_score: normalizeScore(idea?.relatability_score, computeRelatabilityScore(idea)),
    wearability_score: normalizeScore(idea?.wearability_score, computeWearabilityScore(idea)),
    humor_naturalness_score: normalizeScore(idea?.humor_naturalness_score, computeHumorNaturalnessScore(idea)),
    instant_clarity_score: normalizeScore(idea?.instant_clarity_score, computeInstantClarityScore(idea)),
    buyer_world_anchor_score: normalizeScore(idea?.buyer_world_anchor_score, computeBuyerWorldAnchorScore(idea)),
    best_seller_taste_score: normalizeScore(idea?.best_seller_taste_score, computeBestSellerTasteScore(idea)),
    text_render_readiness_score: normalizeScore(idea?.text_render_readiness_score, computeTextRenderReadinessScore(idea)),
    commercial_signal_score: normalizeScore(idea?.commercial_signal_score, computeCommercialSignalScore(idea)),
    buyer_truth_readiness_score: normalizeScore(idea?.buyer_truth_readiness_score, computeBuyerTruthReadinessScore({ ...idea, slogan: preferredSlogan, buyer_truth_used: buyerTruthUsed, humor_mechanism: humorMechanism, purchase_reason: purchaseReason })),
    style_fit_score: normalizeScore(idea?.style_fit_score, computeStyleFitScore(idea)),
    is_saturated: Boolean(idea?.is_saturated),
    competition_summary: normalizeIdeaText(idea?.competition_summary) || null,
    trademark_risk: String(idea?.trademark_risk || "Low"),
  };
}

export function rankIdeaCandidates(ideas: any[]) {
  return [...(Array.isArray(ideas) ? ideas : [])]
    .map((idea) => normalizeIdeaCandidate(idea))
    .sort((a, b) => getIdeaSortScore(b) - getIdeaSortScore(a));
}

export function assessIdeaBatch(ideas: any[], targetCount = 10): IdeaBatchAssessment {
  const entries = Array.isArray(ideas) ? ideas : [];
  const actualCount = entries.length;
  const uniqueBranches = new Set(
    entries.map((idea) => normalizeIdeaText(idea?.niche_branch || idea?.branch_family || idea?.idea).toLowerCase()).filter(Boolean)
  ).size;
  const scores = entries.map((idea) => getIdeaSortScore(idea));
  const averageScore = scores.length > 0 ? scores.reduce((sum, score) => sum + score, 0) / scores.length : 0;
  const strongCount = scores.filter((score) => score >= 0.67).length;
  const buyerTruthScores = entries.map((idea) => computeBuyerTruthReadinessScore(idea));
  const buyerTruthStrongCount = buyerTruthScores.filter((score) => score >= 0.58).length;
  const needsBuyerTruthRetry = actualCount >= Math.min(targetCount, 8) && buyerTruthStrongCount < 4;

  const reasons: string[] = [];
  if (actualCount < Math.min(targetCount, 8)) reasons.push("low_idea_count");
  if (uniqueBranches < 3) reasons.push("low_branch_diversity");
  if (strongCount < 3) reasons.push("few_strong_ideas");
  if (averageScore < 0.6) reasons.push("soft_average_quality");
  if (needsBuyerTruthRetry) reasons.push("low_buyer_truth_grounding");

  let state: BatchState = "thin";
  if (!needsBuyerTruthRetry && actualCount >= 8 && uniqueBranches >= 3 && strongCount >= 3 && averageScore >= 0.64) {
    state = "strong";
  } else if (!needsBuyerTruthRetry && actualCount >= 5 && strongCount >= 2 && averageScore >= 0.55) {
    state = "workable";
  }

  return {
    state,
    actualCount,
    targetCount,
    strongCount,
    buyerTruthStrongCount,
    uniqueBranches,
    averageScore,
    reasons,
  };
}

export function normalizeBrief(brief: any, fallback: BriefFallback): CommercialBrief {
  const inferredAngle = inferCommercialAngleFromContext({
    buyerHook: brief?.buyer_hook || fallback.buyerHook || fallback.buyerPersona,
    nicheBranch: brief?.niche_branch || fallback.nicheBranch || fallback.niche,
    branchFamily: brief?.branch_family || fallback.branchFamily,
    slogan: brief?.slogan_direction || fallback.bestDesignAngle,
    humorModes: (fallback as any)?.humorModes,
    commercialModes: (fallback as any)?.commercialModes,
    insiderJokes: (fallback as any)?.insiderJokes,
    buyerTensions: (fallback as any)?.buyerTensions,
    giftAngles: (fallback as any)?.giftAngles,
    humorAngles: (fallback as any)?.humorAngles,
  });
  const primaryAngle = normalizeCommercialAngle(
    brief?.commercial_angle || fallback.commercialAngle || inferredAngle
  );
  const secondaryAngle = brief?.secondary_commercial_angle || fallback.secondaryCommercialAngle || null;
  const nicheBranch = String(brief?.niche_branch || fallback.nicheBranch || fallback.niche || "")
    .replace(/\s+/g, " ")
    .trim() || fallback.niche;

  return {
    niche_branch: nicheBranch,
    branch_family: String(
      brief?.branch_family || fallback.branchFamily || getCommercialAngleLabel(primaryAngle)
    )
      .replace(/\s+/g, " ")
      .trim(),
    commercial_angle: primaryAngle,
    secondary_commercial_angle: secondaryAngle ? normalizeCommercialAngle(secondaryAngle, primaryAngle) : null,
    commercial_mode: String(brief?.commercial_mode || "").replace(/\s+/g, " ").trim() || null,
    humor_mode: String(brief?.humor_mode || "").replace(/\s+/g, " ").trim() || null,
    humor_intensity: ["safe", "strong", "weird"].includes(String(brief?.humor_intensity)) ? brief?.humor_intensity : null,
    angle_reason: String(
      brief?.angle_reason || fallback.bestDesignAngle || `${getCommercialAngleLabel(primaryAngle)} is the clearest buyer hook here.`
    )
      .replace(/\s+/g, " ")
      .trim(),
    buyer_hook: String(
      brief?.buyer_hook || fallback.buyerHook || fallback.buyerPersona || `Appeals to ${nicheBranch}`
    )
      .replace(/\s+/g, " ")
      .trim(),
    slogan_direction: String(
      brief?.slogan_direction || fallback.bestDesignAngle || `${getCommercialAngleLabel(primaryAngle)} concept for ${nicheBranch}`
    )
      .replace(/\s+/g, " ")
      .trim(),
    visual_focus: String(brief?.visual_focus || `Shirt-ready composition for ${nicheBranch}`)
      .replace(/\s+/g, " ")
      .trim(),
    shirt_test: String(brief?.shirt_test || "").replace(/\s+/g, " ").trim() || null,
    thumbnail_test: String(brief?.thumbnail_test || "").replace(/\s+/g, " ").trim() || null,
    visual_metaphor: String(brief?.visual_metaphor || "").replace(/\s+/g, " ").trim() || null,
    sellability_score: normalizeScore(brief?.sellability_score, fallback.branchSellabilityScore ?? 0.55),
    exploratory_flag: Boolean(brief?.exploratory_flag ?? fallback.exploratoryFlag ?? false),
  };
}

export function buildFallbackBriefs(params: BriefFallback & { isGiftable?: boolean }): CommercialBrief[] {
  const primary = normalizeBrief({}, params);
  // Humor + gifting outsell pure pride_identity on Amazon Merch in 2026 — prioritize them
  // in the fallback mix so blank-brief trends don't collapse into identical identity shirts.
  const fallbackAngles = [
    primary.commercial_angle,
    "humor_sarcasm",
    params.isGiftable ? "gifting" : null,
    "profession_tribe",
    "pride_identity",
    "aesthetic_lifestyle",
  ].filter(Boolean) as string[];

  const uniqueAngles = [...new Set(fallbackAngles)].slice(0, 3);
  return uniqueAngles.map((angle, index) => normalizeBrief({
    niche_branch: index === 0 ? (params.nicheBranch || params.niche) : `${params.nicheBranch || params.niche} - alternate angle`,
    branch_family: index === 0 ? (params.branchFamily || getCommercialAngleLabel(angle)) : `${getCommercialAngleLabel(angle)} Alt`,
    commercial_angle: angle,
    secondary_commercial_angle: index === 0 ? params.secondaryCommercialAngle : null,
    commercial_mode: index === 0 ? "buyer-truth" : (angle === "humor_sarcasm" ? "funny-self-own" : angle === "gifting" ? "giftable-recipient-truth" : "identity-led"),
    humor_mode: angle === "humor_sarcasm" ? (index === 0 ? "insider truth" : "deadpan self-aware") : null,
    humor_intensity: angle === "humor_sarcasm" ? (index === 0 ? "strong" : "safe") : null,
    angle_reason: params.bestDesignAngle || `${getCommercialAngleLabel(angle)} keeps this idea commercially grounded.`,
    buyer_hook: params.buyerHook || params.buyerPersona || `People who strongly identify with ${params.niche}`,
    slogan_direction: params.bestDesignAngle || `${getCommercialAngleLabel(angle)} concept for ${params.niche}`,
    visual_focus: `Clear wearable shirt graphic for ${params.niche}`,
    shirt_test: `A real ${params.niche} buyer should feel proud to wear this in public.`,
    thumbnail_test: `The hook should still read clearly in two seconds at thumbnail size.`,
    visual_metaphor: `Use one clean symbol or mascot that amplifies the buyer truth.`,
    sellability_score: index === 0 ? normalizeScore(params.branchSellabilityScore, 0.62) : normalizeScore(params.branchSellabilityScore, 0.5) - (index * 0.05),
    exploratory_flag: index > 1 || Boolean(params.exploratoryFlag),
  }, params));
}
