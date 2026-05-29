import { isLikelyGarbageSeoSourceText } from "./seoContext.ts";

const SEO_BRAND_RISK_PATTERNS = [
  /\b(?:disney|marvel|pokemon|star wars|harry potter|barbie|lego|minecraft|nintendo|playstation|xbox|valorant|counter[\s-]?strike|tesla|adidas|nike|sanrio|hello kitty|pixar|nba|nfl|nhl|mlb)\b/i,
  /(?:\u00AE|\u2122|\u00C2\u00AE|\u00E2\u201E\u00A2)/,
] as const;

// \u2500\u2500 Marketplace-common visual junk \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
// Emojis and decorative symbols (stars, hearts, etc.) hurt CTR on BOTH Etsy and Amazon.
// Etsy's style guide flags them as spammy; Amazon's automated scanner rejects them.
const EMOJI_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/gu;
const DECORATIVE_SYMBOL_PATTERN = /[\u2605\u2606\u2730\u2665\u2666\u2663\u2660\u2713\u2717\u2718\u2714\u2726\u2727\u2729\u272A\u272B\u272C\u272D\u272E\u272F\u2730\u2764\uFE0F\u2661]/g;

// Trademark symbols: Amazon's bullet/title policy bans all of them. Etsy allows \u2122 \u00A9 but
// not \u00AE in titles (less common usage in handmade context \u2014 strip defensively).
const TRADEMARK_AMAZON = /[\u2122\u00AE\u00A9]/g;
const TRADEMARK_ETSY = /[\u00AE]/g;

// Amazon Seller Central January 2025 title policy: these special characters are not
// allowed unless they form part of an actual brand name. Etsy permits most of these.
const AMAZON_BANNED_TITLE_CHARS = /[!$?_{}^\u00AC\u00A6]/g;

// \u2500\u2500 Banned claims: shared base + marketplace-specific extras \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
// Medical claims and overt promotional language are banned on BOTH Etsy and Amazon.
// Etsy's medical-claims policy is strict enough to delist offending items
// (see https://www.etsy.com/legal/policy/medical-claims/).
const MEDICAL_CLAIM_PATTERNS: RegExp[] = [
  /\b(?:cure[sd]?|treats?|heals?|prevents?|diagnose[sd]?|remedy|relieves? pain)\b/i,
  /\banti[-\s]?(?:bacterial|viral|inflammatory|microbial|fungal)\b/i,
  /\b(?:weight loss|fat burn(?:er|ing)?)\b/i,
  /\b(?:bleach|lighten|whiten)\s+(?:skin|teeth)\b/i,
];
const PROMOTIONAL_CLAIM_PATTERNS: RegExp[] = [
  /\b#\s?1\b/,
  /\bbest[\s-]?sell(?:er|ing)\b/i,
  /\btop[\s-]?rated\b/i,
  /\b(?:money[\s-]?back|unconditional)\s+guarante/i,
  /\bsatisfaction guaranteed\b/i,
  /\bfree shipping\b/i,
  /\blimited[\s-]?time\b/i,
  /\b(?:discount|sale|promo|coupon|clearance)\b/i,
  /\b(?:click here|visit our|our website|www\.)\b/i,
];
// Amazon-specific extras: eco-friendly and bamboo/soy claims are explicitly listed in
// Amazon's bullet-point policy. Etsy doesn't prohibit these the same way.
const AMAZON_ONLY_BANNED_CLAIM_PATTERNS: RegExp[] = [
  /\b(?:eco[-\s]?friendly|environmentally friendly|ecologically friendly)\b/i,
  /\bmade from (?:bamboo|soy)\b/i,
];

const TITLE_STOPWORDS = new Set([
  "a", "an", "the", "for", "to", "of", "with", "in", "on", "and", "or", "by", "at",
  "from", "as", "is", "it", "be",
]);

// \u2500\u2500 Sanitization pipelines \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
// Common scrub applied to BOTH marketplaces: strip emojis and decorative symbols.
function stripCommonVisualJunk(value: string) {
  return String(value || "")
    .replace(EMOJI_PATTERN, "")
    .replace(DECORATIVE_SYMBOL_PATTERN, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Amazon: strip every trademark symbol + convert `&` \u2192 "and" (Jan 2025 policy mandates this).
function sanitizeForAmazonText(value: string) {
  return stripCommonVisualJunk(value)
    .replace(/&/g, " and ")
    .replace(TRADEMARK_AMAZON, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Etsy: KEEP `&` (explicitly allowed in titles), keep \u2122 \u00A9, strip only \u00AE.
// Etsy lets sellers use commas, pipes (|), parens, hyphens, ampersands in titles.
function sanitizeForEtsyText(value: string) {
  return stripCommonVisualJunk(value)
    .replace(TRADEMARK_ETSY, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Apply the right pipeline based on marketplace, falling back to common cleanup.
function sanitizeForMarketplaceText(value: string, marketplace: "generic" | "etsy" | "amazon") {
  if (marketplace === "amazon") return sanitizeForAmazonText(value);
  if (marketplace === "etsy") return sanitizeForEtsyText(value);
  return stripCommonVisualJunk(value);
}

function sanitizeAmazonTitleChars(value: string) {
  return value.replace(AMAZON_BANNED_TITLE_CHARS, " ").replace(/\s+/g, " ").trim();
}

// ALL-CAPS words >3 chars hurt CTR on both Etsy and Amazon. Acronyms \u22643 letters
// (AI, USA, NYC) are preserved. Apply to both marketplaces.
function downgradeAllCapsWords(value: string) {
  return String(value || "")
    .split(/\s+/)
    .map((word) => {
      const letters = word.replace(/[^A-Za-z]/g, "");
      if (letters.length > 3 && letters === letters.toUpperCase()) {
        return word.charAt(0) + word.slice(1).toLowerCase();
      }
      return word;
    })
    .join(" ");
}

// Amazon Jan 2025 policy: no non-stopword may appear more than twice in a title.
// Etsy's algorithm penalizes word repetition for "keyword stuffing" but doesn't
// have a hard 2x rule \u2014 we still surface it because repetition usually means weak copy.
export function exceedsAmazonWordRepetition(value: unknown) {
  const words = String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const counts = new Map<string, number>();
  for (const word of words) {
    if (TITLE_STOPWORDS.has(word)) continue;
    counts.set(word, (counts.get(word) || 0) + 1);
  }
  for (const count of counts.values()) {
    if (count > 2) return true;
  }
  return false;
}

// Detect within-bullet exact word repetition. Conservative: only flags when the
// SAME word (lowercased, 4+ chars) appears twice in the same bullet. This catches
// obvious cases like "Humor … Humor" but does NOT false-positive on natural
// English copy with related stems like "Capture / Captured" or "Memory / Memorable"
// — those are common in photography/gift copy and shouldn't be rejected.
//
// Stem-level repetition ("Humorous … Humor") is handled at the PROMPT layer instead;
// it's a stylistic preference, not a hard reject, because catching it with regex
// has too many false positives (e.g. "garden … gardener" is normal in POD copy).
export function bulletHasWordRepeat(value: unknown) {
  const text = String(value || "").toLowerCase().replace(/[^a-z\s]/g, " ");
  const words = text.split(/\s+/).filter((w) => w.length >= 4);
  if (words.length < 2) return false;
  const seen = new Map<string, number>();
  for (const word of words) {
    seen.set(word, (seen.get(word) || 0) + 1);
  }
  for (const count of seen.values()) {
    if (count >= 2) return true;
  }
  return false;
}

// Marketplace-aware banned-claim check. Medical and promotional claims are blocked
// on BOTH Etsy and Amazon. Amazon adds eco-friendly/bamboo/soy as also banned.
export function containsBannedMarketplaceClaim(
  value: unknown,
  marketplace: "generic" | "etsy" | "amazon" = "generic",
) {
  const text = String(value || "");
  if (!text) return false;
  if (MEDICAL_CLAIM_PATTERNS.some((p) => p.test(text))) return true;
  if (PROMOTIONAL_CLAIM_PATTERNS.some((p) => p.test(text))) return true;
  if (marketplace === "amazon" && AMAZON_ONLY_BANNED_CLAIM_PATTERNS.some((p) => p.test(text))) return true;
  return false;
}

// Backward-compat alias so any existing import path keeps working.
export function containsBannedAmazonClaim(value: unknown) {
  return containsBannedMarketplaceClaim(value, "amazon");
}

const PRODUCT_MISMATCH_PATTERNS: Record<string, RegExp[]> = {
  "t-shirt": [
    /\b(?:mug|coffee mug|ceramic mug|sticker|poster|phone case|iphone case|samsung case|hat|cap)\b/i,
  ],
  hoodie: [
    /\b(?:shirt|t-shirt|tee|mug|coffee mug|ceramic mug|sticker|poster|phone case|iphone case|samsung case|hat|cap)\b/i,
  ],
  mug: [
    /\b(?:shirt|t-shirt|tee|hoodie|sticker|poster|phone case|iphone case|samsung case|hat|cap)\b/i,
  ],
  sticker: [
    /\b(?:shirt|t-shirt|tee|hoodie|mug|coffee mug|ceramic mug|poster|phone case|iphone case|samsung case|hat|cap)\b/i,
  ],
  poster: [
    /\b(?:shirt|t-shirt|tee|hoodie|mug|coffee mug|ceramic mug|sticker|phone case|iphone case|samsung case|hat|cap)\b/i,
  ],
  "phone-case": [
    /\b(?:shirt|t-shirt|tee|hoodie|mug|coffee mug|ceramic mug|sticker|poster|hat|cap)\b/i,
  ],
  hat: [
    /\b(?:shirt|t-shirt|tee|hoodie|mug|coffee mug|ceramic mug|sticker|poster|phone case|iphone case|samsung case)\b/i,
  ],
  "kids-t-shirt": [
    /\b(?:hoodie|mug|coffee mug|ceramic mug|sticker|poster|phone case|iphone case|samsung case|hat|cap)\b/i,
  ],
};

export function normalizeSeoText(value: unknown) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function clipToWordBoundary(value: string, maxLength: number) {
  const normalized = normalizeSeoText(value);
  if (normalized.length <= maxLength) return normalized;
  const clipped = normalized.slice(0, maxLength);
  const lastSpace = clipped.lastIndexOf(" ");
  // Proportional threshold: respect word boundaries as long as the cut keeps at least
  // half the budget. The old fixed `> 30` broke for short caps (Etsy tags at 20 chars
  // ALWAYS fell through to mid-word clipping, producing "cultivating joy shir"). The
  // proportional version preserves "cultivating joy" (within 20-char Etsy tag cap) AND
  // still avoids over-trimming long titles where 30+ chars of headroom matters.
  const minWordBoundary = Math.max(8, Math.floor(maxLength / 2));
  return normalizeSeoText(lastSpace >= minWordBoundary ? clipped.slice(0, lastSpace) : clipped);
}

// For BULLET content specifically: prefer to clip at the last sentence-ending punctuation
// (.!?) so we never leave a bullet hanging mid-thought like "for a unique, visually".
// Returns either a complete-sentence prefix or an empty string when no usable sentence
// boundary exists — callers should DROP empty results rather than emit the truncated fragment.
function clipBulletToSentenceBoundary(value: string, maxLength: number) {
  const normalized = normalizeSeoText(value);
  if (!normalized) return "";
  if (normalized.length <= maxLength && /[.!?]\s*$/.test(normalized)) {
    // Already fits AND already ends with a complete sentence. Done.
    return normalized;
  }

  // Walk through the candidate text (clipped at maxLength) and find the LAST .!? we can
  // cut on. We only accept sentence endings that leave ≥ half the budget — anything less
  // is a stub that can't carry a complete thought (e.g. "Hook:" + 12 chars is useless).
  const clipped = normalized.length > maxLength ? normalized.slice(0, maxLength) : normalized;
  const minSentenceBoundary = Math.max(40, Math.floor(maxLength / 2));
  // Strip trailing whitespace and look for sentence punct, optionally followed by closing quote.
  const sentenceMatch = clipped.match(/^([\s\S]*?[.!?]["']?)(?:\s|$)/g);
  if (sentenceMatch && sentenceMatch.length > 0) {
    // Concatenate matched sentences greedily until adding the next would overflow.
    let kept = "";
    for (const sentence of sentenceMatch) {
      const next = kept ? `${kept}${sentence}` : sentence;
      if (next.length > maxLength) break;
      kept = next;
    }
    const trimmed = normalizeSeoText(kept);
    if (trimmed.length >= minSentenceBoundary) return trimmed;
  }

  // No complete sentence ending in the budget. The model produced a runaway bullet
  // with no natural break — return empty so the caller drops it. Better to lose one
  // bullet than ship a truncated fragment to shoppers.
  return "";
}

export function containsSeoBrandRisk(value: unknown) {
  const text = normalizeSeoText(value);
  if (!text) return false;
  return SEO_BRAND_RISK_PATTERNS.some((pattern) => pattern.test(text));
}

function resolveSeoProductCategory(productType: string) {
  const normalized = normalizePhraseSignature(productType);
  if (normalized.includes("phone case")) return "phone-case";
  if (normalized.includes("kids")) return "kids-t-shirt";
  if (normalized.includes("hoodie")) return "hoodie";
  if (normalized.includes("mug")) return "mug";
  if (normalized.includes("sticker")) return "sticker";
  if (normalized.includes("poster")) return "poster";
  if (normalized.includes("hat") || normalized.includes("cap")) return "hat";
  if (normalized.includes("shirt") || normalized.includes("t shirt") || normalized.includes("tee")) return "t-shirt";
  return "t-shirt";
}

export function containsMismatchedProductTerm(value: unknown, productType: string) {
  const text = normalizeSeoText(value);
  if (!text) return false;
  const category = resolveSeoProductCategory(productType);
  const patterns = PRODUCT_MISMATCH_PATTERNS[category] || [];
  return patterns.some((pattern) => pattern.test(text));
}

function titleMentionsProductType(value: unknown, productType: string) {
  const text = normalizePhraseSignature(value);
  if (!text) return false;
  const category = resolveSeoProductCategory(productType);
  if (category === "phone-case") return text.includes("phone case") || text.includes("iphone case") || text.includes("samsung case");
  if (category === "kids-t-shirt") return text.includes("kids") || text.includes("t shirt") || text.includes("tee") || text.includes("shirt");
  if (category === "t-shirt") return text.includes("t shirt") || text.includes("tee") || text.includes("shirt");
  if (category === "hoodie") return text.includes("hoodie");
  if (category === "mug") return text.includes("mug");
  if (category === "sticker") return text.includes("sticker");
  if (category === "poster") return text.includes("poster");
  if (category === "hat") return text.includes("hat") || text.includes("cap");
  return false;
}

function buildPhraseLedNonAmazonTitle(
  productType: string,
  primaryPhrase: unknown,
  supportPhrase?: unknown,
) {
  const primary = clipToWordBoundary(normalizeSeoText(primaryPhrase), 90);
  const support = clipToWordBoundary(normalizeSeoText(supportPhrase), 54);

  if (!primary) {
    return clipToWordBoundary(normalizeSeoText(`${support} ${productType}`), 140);
  }

  let base = titleMentionsProductType(primary, productType)
    ? primary
    : `${primary} ${productType}`;

  const supportSignature = normalizePhraseSignature(support);
  if (support && supportSignature && !normalizePhraseSignature(base).includes(supportSignature)) {
    base = `${base} - ${support}`;
  }

  return clipToWordBoundary(normalizeSeoText(base), 140);
}

function sanitizeTagPhrase(value: unknown, maxLength = 48, marketplace: "generic" | "etsy" | "amazon" = "generic") {
  // Etsy tag rules: only ™ and © are permitted as symbols; everything else is stripped.
  // Ampersand (`&`) is allowed in titles but NOT inside tags. Hyphens and spaces are fine.
  // Amazon backend search terms are even stricter (single-space-separated alphanumerics).
  const allowedExtra = marketplace === "etsy" ? "" : marketplace === "amazon" ? "-" : "&-";
  const filterRegex = new RegExp(`[^a-z0-9\\s${allowedExtra}]`, "g");
  const normalized = normalizeSeoText(String(value || "").toLowerCase().replace(filterRegex, " "));

  // If the original tag fits the cap, return as-is. No need to clip.
  if (normalized.length <= maxLength) {
    if (normalized.split(/\s+/).filter(Boolean).length < 2) return "";
    return normalized;
  }

  // Tag is over the cap — try a word-boundary clip. We only KEEP the clip if it
  // ends ON a word boundary AND retains at least 2 meaningful words. Otherwise we
  // DROP the tag entirely — a truncation artifact like "gift for photographe" reads
  // worse to shoppers than having one fewer tag.
  const clipped = normalized.slice(0, maxLength);
  const lastSpace = clipped.lastIndexOf(" ");
  if (lastSpace <= 0) return "";

  const wordBoundaryCut = normalizeSeoText(clipped.slice(0, lastSpace));
  // Must be: at least 2 words long, and at least 60% of the maxLength budget used
  // (otherwise the tag is too short to convey shopper intent).
  const minWordCount = 2;
  const minLength = Math.max(8, Math.floor(maxLength * 0.6));
  if (wordBoundaryCut.length < minLength) return "";
  if (wordBoundaryCut.split(/\s+/).filter(Boolean).length < minWordCount) return "";
  return wordBoundaryCut;
}

function normalizePhraseSignature(value: unknown) {
  return normalizeSeoText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function dedupePhrases(values: unknown[]) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const phrase = normalizeSeoText(String(value || ""));
    const key = phrase.toLowerCase();
    if (!phrase || seen.has(key)) continue;
    seen.add(key);
    result.push(phrase);
  }

  return result;
}

function tokenizeSeoText(value: unknown) {
  return normalizePhraseSignature(value)
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token.length >= 3 && !/^(?:and|for|the|with|gift|shirt|tee|tshirt|t|product)$/i.test(token));
}

function computeSeoTokenOverlap(left: unknown, right: unknown) {
  const leftTokens = new Set(tokenizeSeoText(left));
  const rightTokens = new Set(tokenizeSeoText(right));
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0;
  let overlap = 0;
  for (const token of leftTokens) {
    if (rightTokens.has(token)) overlap += 1;
  }
  return overlap / Math.max(1, Math.min(leftTokens.size, rightTokens.size));
}

function countSharedSeoTokens(left: unknown, right: unknown) {
  const leftTokens = new Set(tokenizeSeoText(left));
  const rightTokens = new Set(tokenizeSeoText(right));
  let overlap = 0;
  for (const token of leftTokens) {
    if (rightTokens.has(token)) overlap += 1;
  }
  return overlap;
}

function isNearDuplicateTitle(title: string, signatures: string[]) {
  const titleSignature = normalizePhraseSignature(title);
  if (!titleSignature) return false;
  return signatures.some((signature) => {
    const normalized = normalizePhraseSignature(signature);
    return normalized === titleSignature || computeSeoTokenOverlap(titleSignature, normalized) >= 0.72;
  });
}

function normalizeAmazonTitle(title: string, maxLength = 140) {
  const stripped = normalizeSeoText(title.replace(/(?:\u00C2\u00AC|\u00C2\u00A6|\u00AC|\u00A6)/g, " ").replace(/[!$?_{}^<>|*;~]+/g, " "));
  const words = stripped.split(/\s+/).filter(Boolean);
  const counts = new Map<string, number>();
  const kept: string[] = [];

  for (const word of words) {
    const lower = word.toLowerCase();
    const nextCount = (counts.get(lower) || 0) + 1;
    if (nextCount > 2 && !/^(?:and|or|the|a|an|for|to|of|with|in|on)$/i.test(word)) {
      continue;
    }
    counts.set(lower, nextCount);
    kept.push(word);
  }

  return clipToWordBoundary(kept.join(" "), maxLength);
}

function dedupeLeadingRepeatedTitlePhrase(title: string) {
  const words = normalizeSeoText(title).split(/\s+/).filter(Boolean);
  for (let span = Math.min(4, Math.floor(words.length / 2)); span >= 1; span -= 1) {
    const left = words.slice(0, span).join(" ").toLowerCase();
    const right = words.slice(span, span * 2).join(" ").toLowerCase();
    if (left && left === right) {
      return normalizeSeoText([...words.slice(0, span), ...words.slice(span * 2)].join(" "));
    }
  }
  return normalizeSeoText(title);
}

function isProductTitleToken(token: string) {
  return /^(?:t|shirt|shirts|tee|tees|tshirt|tshirts|unisex|hoodie|hoodies|sweatshirt|sweatshirts|mug|mugs|ceramic|sticker|stickers|poster|posters|hat|hats|cap|caps|phone|case|cases|apparel|product)$/i.test(token);
}

function stripLeadingRepeatedTitleWords(segment: string, previousTitle: string) {
  const previousTokens = new Set(normalizePhraseSignature(previousTitle).split(" ").filter(Boolean));
  const words = normalizeSeoText(segment).split(/\s+/).filter(Boolean);
  let index = 0;

  while (index < words.length) {
    const parts = normalizePhraseSignature(words[index]).split(" ").filter(Boolean);
    if (!parts.length) {
      index += 1;
      continue;
    }
    const repeated = parts.every((part) => previousTokens.has(part) || isProductTitleToken(part));
    if (!repeated) break;
    index += 1;
  }

  return normalizeSeoText(words.slice(index).join(" "));
}

function compressAmazonTitleSegments(title: string, maxLength: number) {
  const segments = normalizeSeoText(title)
    .split(/\s+-\s+/)
    .map((segment) => normalizeSeoText(segment))
    .filter(Boolean);
  if (segments.length < 2) return normalizeAmazonTitle(title, maxLength);

  const kept: string[] = [];
  for (const segment of segments) {
    if (!kept.length) {
      kept.push(segment);
      continue;
    }

    const prior = kept.join(" ");
    const trimmed = stripLeadingRepeatedTitleWords(segment, prior);
    const candidate = trimmed || segment;
    const duplicate = computeSeoTokenOverlap(candidate, prior) >= 0.78;
    if (!candidate || duplicate) continue;
    kept.push(candidate);
  }

  return normalizeAmazonTitle(kept.join(" - "), maxLength);
}

function titleAlreadyCoversAmazonLead(title: string, keywordLead: string, productType: string) {
  const normalizedTitle = normalizeSeoText(title);
  if (!normalizedTitle) return false;
  const titleSignature = normalizePhraseSignature(normalizedTitle);
  const productSignature = normalizePhraseSignature(productType);
  if (productSignature && !titleSignature.includes(productSignature)) return false;
  if (!titleMentionsProductType(normalizedTitle, productType)) return false;
  return computeSeoTokenOverlap(normalizedTitle, keywordLead) >= 0.55;
}

function looksRepeatedOrStuffedTitle(title: string) {
  const signature = normalizePhraseSignature(title);
  if (!signature) return false;

  const segments = normalizeSeoText(title)
    .split(/\s+-\s+/)
    .map((segment) => normalizePhraseSignature(segment))
    .filter(Boolean);
  for (let i = 0; i < segments.length; i++) {
    for (let j = i + 1; j < segments.length; j++) {
      if (computeSeoTokenOverlap(segments[i], segments[j]) >= 0.78) return true;
    }
  }

  const words = signature.split(" ").filter(Boolean);
  if (words.length >= 4 && words.length % 2 === 0) {
    const midpoint = words.length / 2;
    if (words.slice(0, midpoint).join(" ") === words.slice(midpoint).join(" ")) {
      return true;
    }
  }

  const uniqueRatio = new Set(words).size / Math.max(1, words.length);
  return words.length >= 6 && uniqueRatio < 0.6;
}

function extractBuyerRecipientHint(buyerPersona: string) {
  const lower = normalizeSeoText(buyerPersona).toLowerCase();
  const match = lower.match(/\b(?:mom|dad|mama|grandma|grandpa|wife|husband|boyfriend|girlfriend|teacher|nurse|gamer|farmer|dog mom|dog dad|cat mom|cat dad)\b/);
  return match?.[0] || "";
}

function toTitleCasePhrase(value: unknown) {
  return normalizeSeoText(value)
    .split(/\s+/)
    .map((word) => {
      const lower = word.toLowerCase();
      if (/^(?:and|or|for|the|a|an|of|with|in|on|to|by)$/i.test(lower)) return lower;
      if (/^(?:t-shirt|tshirt)$/i.test(lower)) return "T-Shirt";
      if (/^(?:tee)$/i.test(lower)) return "Tee";
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ")
    .replace(/\bAi\b/g, "AI")
    .replace(/\bUsa\b/g, "USA");
}

function simplifyProductTypeForTitle(productType: string) {
  const category = resolveSeoProductCategory(productType);
  if (category === "t-shirt" || category === "kids-t-shirt") return category === "kids-t-shirt" ? "Kids T-Shirt" : "T-Shirt";
  if (category === "phone-case") return "Phone Case";
  if (category === "hoodie") return "Hoodie";
  if (category === "mug") return "Mug";
  if (category === "sticker") return "Sticker";
  if (category === "poster") return "Poster";
  if (category === "hat") return "Hat";
  return toTitleCasePhrase(productType || "Product");
}

function stripSeoNoise(value: unknown, productType = "") {
  const productCategory = resolveSeoProductCategory(productType);
  let text = normalizeSeoText(value)
    .replace(/["'`]+/g, "")
    .replace(/[.!?]+$/g, "")
    .replace(/\b(?:gift|gifts|present|idea|ideas|design|graphic|merch|apparel|unisex|mens|womens|women's|men's)\b/gi, " ")
    .replace(/\b(?:t[-\s]?shirt|tee|shirt|hoodie|mug|sticker|poster|phone case|hat|cap)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (productCategory === "mug") {
    text = text.replace(/\b(?:coffee|ceramic)\b/gi, " ").replace(/\s+/g, " ").trim();
  }
  return text;
}

function normalizeBuyerPhraseForListing(value: unknown, productType: string) {
  const cleaned = stripSeoNoise(value, productType)
    .replace(/\b(?:gift for|perfect for|ideal for|great for)\b/gi, " ")
    .replace(/\b(?:shoppers?|buyers?)\b/gi, " ")
    .replace(/\bpeople who love\b/gi, " ")
    .replace(/\bfans of\b/gi, " ")
    .replace(/\s+or\s+.*$/i, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return clipToWordBoundary(cleaned, 42);
}

function simplifySloganForTitle(slogan: string) {
  const normalized = normalizeSeoText(slogan)
    .replace(/["'`]+/g, "")
    .replace(/[.!?]+$/g, "");
  const segments = normalized.split(/[:;|.!?]+/).map((segment) => normalizeSeoText(segment)).filter(Boolean);
  const bestSegment = segments.length > 1
    ? segments.sort((left, right) => Math.abs(left.length - 28) - Math.abs(right.length - 28))[0]
    : normalized;
  return clipToWordBoundary(bestSegment || normalized, 46);
}

function buildBuyerPhrase(params: {
  niche: string;
  nicheBranch: string;
  buyerPersona: string;
  buyerIntentPhrases: string[];
  recipientPhrases: string[];
  productType: string;
}) {
  const candidates = dedupePhrases([
    params.nicheBranch,
    params.niche,
    params.buyerPersona,
    ...params.recipientPhrases,
    ...params.buyerIntentPhrases,
  ]);
  const cleaned = candidates
    .map((candidate) => normalizeBuyerPhraseForListing(candidate, params.productType))
    .filter((candidate) =>
      candidate.length >= 3 &&
      !containsSeoBrandRisk(candidate) &&
      !containsMismatchedProductTerm(candidate, params.productType) &&
      !/\b(?:enthusiasts?|lovers?|fans?)\b$/i.test(candidate)
    );
  return clipToWordBoundary(cleaned[0] || normalizeBuyerPhraseForListing(params.niche || params.nicheBranch, params.productType) || "Niche", 42);
}

function buildOccasionPhrase(params: {
  buyerPhrase: string;
  niche: string;
  nicheBranch: string;
  purchaseReason: string;
  buyerTruth: string;
  recipientHint: string;
  recipientPhrases: string[];
  buyerIntentPhrases: string[];
  differentiationTitleAngle: string;
}) {
  const combined = normalizePhraseSignature([
    params.purchaseReason,
    params.buyerTruth,
    params.niche,
    params.nicheBranch,
    ...params.recipientPhrases,
    ...params.buyerIntentPhrases,
    params.differentiationTitleAngle,
  ].join(" "));
  const buyer = stripSeoNoise(params.buyerPhrase) || params.recipientHint || "them";
  const buyerLower = buyer.toLowerCase();
  if (combined.includes("retire")) return "Funny Retirement Gift";
  if (combined.includes("birthday")) return `Birthday Gift for ${toTitleCasePhrase(buyer)}`;
  if (combined.includes("christmas") || combined.includes("holiday")) return `Holiday Gift for ${toTitleCasePhrase(buyer)}`;
  if (combined.includes("mom")) return "Gift for Mom";
  if (combined.includes("dad")) return "Gift for Dad";
  if (/\b(?:lovers?|fans?|readers?|teachers?|nurses?|librarians?|gardeners?|gamers?|parents?|moms?|dads?|grandmas?|grandpas?)\b/.test(buyerLower)) {
    return `Gift for ${toTitleCasePhrase(buyer)}`;
  }
  if (params.recipientHint) return `Gift for ${toTitleCasePhrase(params.recipientHint)}`;
  return "";
}

function titleWordCount(value: string) {
  return normalizeSeoText(value).split(/\s+/).filter(Boolean).length;
}

function appendTitlePart(base: string, part: string, separator = ", ") {
  const cleanPart = normalizeSeoText(part);
  if (!cleanPart) return base;
  if (normalizePhraseSignature(base).includes(normalizePhraseSignature(cleanPart))) return base;
  return `${base}${separator}${cleanPart}`;
}

function trimDanglingTitleTail(value: string) {
  return normalizeSeoText(value)
    .replace(/(?:,|\s)+(?:gift for|for|with)\s*$/i, "")
    .replace(/(?:,|\s)+$/g, "")
    .trim();
}

function buildMarketplaceNativeTitle(params: {
  marketplace: "generic" | "etsy" | "amazon";
  productType: string;
  slogan: string;
  buyerPhrase: string;
  occasionPhrase: string;
  differentiationTitleAngle: string;
}) {
  const productTitle = simplifyProductTypeForTitle(params.productType);
  const sloganTitle = toTitleCasePhrase(simplifySloganForTitle(params.slogan));
  const buyerTitle = toTitleCasePhrase(params.buyerPhrase);
  const occasionTitle = toTitleCasePhrase(params.occasionPhrase || params.differentiationTitleAngle);
  const buyerSignature = normalizePhraseSignature(buyerTitle);
  const sloganSignature = normalizePhraseSignature(sloganTitle);

  let base = "";
  if (params.marketplace === "amazon") {
    const sloganAlreadyCovered =
      sloganSignature.includes(buyerSignature) ||
      buyerSignature.includes(sloganSignature) ||
      (countSharedSeoTokens(buyerTitle, sloganTitle) >= 2 && computeSeoTokenOverlap(buyerTitle, sloganTitle) >= 0.5);
    const amazonLeadParts = sloganTitle && sloganTitle.length <= 42
      ? [sloganTitle, buyerTitle, productTitle]
      : [buyerTitle, sloganAlreadyCovered ? "" : sloganTitle, productTitle];
    base = amazonLeadParts.filter(Boolean).join(" ");
    if (normalizePhraseSignature(occasionTitle) && !/\bgift idea\b/i.test(occasionTitle)) {
      base = appendTitlePart(base, occasionTitle);
    }
    return trimDanglingTitleTail(normalizeAmazonTitle(base, 110));
  }

  const first = sloganTitle || buyerTitle;
  base = titleMentionsProductType(first, productTitle) ? first : `${first} ${productTitle}`;
  const nonEmptyOccasion = normalizePhraseSignature(occasionTitle);
  if (nonEmptyOccasion) {
    base = appendTitlePart(base, buyerSignature && normalizePhraseSignature(base).includes(buyerSignature) ? occasionTitle : `${buyerTitle} ${occasionTitle}`);
  } else if (!buyerSignature || !normalizePhraseSignature(base).includes(buyerSignature)) {
    base = appendTitlePart(base, buyerTitle);
  }
  const maxLength = params.marketplace === "etsy" ? 120 : 140;
  let title = normalizeAmazonTitle(base, maxLength);
  if (params.marketplace === "etsy" && titleWordCount(title) > 15) {
    title = normalizeAmazonTitle(nonEmptyOccasion ? `${first} ${productTitle}, ${occasionTitle}` : `${first} ${productTitle}`, maxLength);
  }
  return trimDanglingTitleTail(title);
}

function looksRoboticMarketplaceTitle(title: string) {
  const normalized = normalizeSeoText(title);
  const lower = normalized.toLowerCase();
  return (
    !normalized ||
    isLikelyGarbageSeoSourceText(normalized) ||
    /^unisex\s+(?:t[-\s]?shirt|tee|shirt)\s+for\b/.test(lower) ||
    /\bgift shirt\b/.test(lower) ||
    /\b(?:apparel merch|trendy design|search-ready)\b/.test(lower) ||
    looksRepeatedOrStuffedTitle(normalized)
  );
}

function looksGenericSeoCopy(value: string) {
  const lower = normalizeSeoText(value).toLowerCase();
  if (!lower) return true;
  return (
    isLikelyGarbageSeoSourceText(lower) ||
    /\b(?:this hilarious|perfect gift|crafted from|comfortable high-quality|search-ready|trendy design|generic merch|premium quality fabric|soft ring-spun|made from cotton|dishwasher safe|machine washable|identity cue clear at a glance)\b/.test(lower) ||
    /\bbuilt for .+ shoppers around the visible\b/.test(lower) ||
    /\b(?:humorous|funny)\s+for\s+.+\b/.test(lower) ||
    /\b(?:strong fit for|works well as gift for|shaped for)\b/.test(lower) ||
    /\bvisible text hook\b/.test(lower) ||
    /\bbuyers with\b/.test(lower) ||
    /\bproduct-correct\b/.test(lower)
  );
}

function looksGenericSeoTag(value: string) {
  const lower = normalizeSeoText(value).toLowerCase();
  return isLikelyGarbageSeoSourceText(lower) || /\b(?:gift shirt|trendy design|apparel merch|generic merch|search-ready)\b/.test(lower);
}

export function normalizeSeoContentForListing(
  seoContent: { title?: unknown; description?: unknown; bullet_points?: unknown; tags?: unknown },
  context: {
    niche: string;
    nicheBranch?: string;
    productType: string;
    marketplace?: "generic" | "etsy" | "amazon";
    tagCap?: number;
    slogan: string;
    style?: string;
    buyerPersona?: string;
    emotionalHook?: string;
    giftingIntent?: string;
    primaryAngle?: string;
    visualDescription?: string;
    creativeDirection?: string;
    compositionLayout?: string;
    visualColors?: string[];
    visionBuyerSignal?: string;
    visionAudience?: string;
    visionGiftRecipient?: string;
    visionToneHook?: string;
    buyerTruth?: string;
    humorMechanism?: string;
    purchaseReason?: string;
    differentiationRole?: string;
    differentiationTitleAngle?: string;
    differentiationPhrases?: string[];
    buyerIntentPhrases?: string[];
    secondaryPhrases?: string[];
    recipientPhrases?: string[];
    stylePhrases?: string[];
    buyerIntentSummary?: string;
    avoidPhrases?: string[];
    duplicateSignals?: {
      titleSignatures?: string[];
      tagSignatures?: string[];
      overusedTags?: string[];
    };
    siblingTitleSignatures?: string[];
    siblingTagSignatures?: string[];
  }
) {
  const niche = clipToWordBoundary(context.niche || context.nicheBranch || "apparel", 72);
  const productType = clipToWordBoundary(context.productType || "Apparel", 32);
  const slogan = clipToWordBoundary(context.slogan || niche, 72);
  const avoidPhrases = dedupePhrases(Array.isArray(context.avoidPhrases) ? context.avoidPhrases : []).slice(0, 6);
  const marketplace = context.marketplace || "generic";
  const tagCap = Math.max(1, Number(context.tagCap || (marketplace === "etsy" ? 13 : 10)));
  const tagMaxLength = marketplace === "etsy" ? 20 : 48;
  // Amazon Seller Central Apparel: titles capped at 125 chars (mobile shows ~80, so the
  // model is told to front-load there). Etsy: 140 chars hard cap, ~45-55 chars visible.
  const titleMaxLength = marketplace === "amazon" ? 125 : 140;
  // Amazon Seller Central description: 2000 chars plain text. Etsy: 1500 chars.
  const descriptionMaxLength = marketplace === "amazon" ? 1900 : 1500;
  // Bullets are capped at 185 chars across all marketplaces so the Printify publish-time
  // validator (which enforces 190 chars max — see seoOverrides.ts BULLET_MAX_LENGTH) never
  // rejects a draft we generated. The 5-char buffer absorbs any post-normalization
  // expansions (apostrophe normalization, ampersand → " and " for Amazon, etc.).
  // Amazon Apparel technically allows up to 255 chars per bullet, but Printify's own
  // queue gate enforces 190, so 185 is the effective limit. A9 only indexes the first
  // 1,000 bytes total across all 5 bullets anyway, so 185×5 = 925 chars fits the index budget.
  const bulletMaxLength = 185;
  const duplicateTitleSignatures = new Set(
    [...(context.duplicateSignals?.titleSignatures || []), ...(context.siblingTitleSignatures || [])]
      .map((item) => normalizePhraseSignature(item))
      .filter(Boolean)
  );
  const duplicateTagSignatures = new Set(
    [...(context.duplicateSignals?.tagSignatures || []), ...(context.siblingTagSignatures || [])]
      .map((item) => normalizePhraseSignature(item))
      .filter(Boolean)
  );

  let title = normalizeSeoText(seoContent?.title);
  // Common cleanup that applies to BOTH Etsy and Amazon: strip emojis, decorative
  // symbols (★♥), trademark symbols per marketplace rules, and downgrade ALL-CAPS
  // words (Etsy: hurts CTR; Amazon: explicit policy). The ampersand handling diverges:
  // Amazon converts `&` → "and" (Jan 2025 mandatory), Etsy leaves it alone.
  title = sanitizeForMarketplaceText(title, marketplace);
  title = downgradeAllCapsWords(title);
  if (marketplace === "amazon") {
    title = sanitizeAmazonTitleChars(title);
  }
  title = normalizeAmazonTitle(title, titleMaxLength);
  if (marketplace === "amazon") {
    title = compressAmazonTitleSegments(title, titleMaxLength);
  }
  title = dedupeLeadingRepeatedTitlePhrase(title);
  title = trimDanglingTitleTail(title);
  if (
    looksRoboticMarketplaceTitle(title) ||
    containsSeoBrandRisk(title) ||
    containsMismatchedProductTerm(title, productType) ||
    duplicateTitleSignatures.has(normalizePhraseSignature(title)) ||
    isNearDuplicateTitle(title, [...duplicateTitleSignatures]) ||
    !titleMentionsProductType(title, productType) ||
    (marketplace === "etsy" && titleWordCount(title) > 18) ||
    (marketplace === "amazon" && exceedsAmazonWordRepetition(title)) ||
    // Medical claims and overt promo blocked on both marketplaces. Amazon adds
    // eco-friendly/bamboo/soy via the marketplace param.
    containsBannedMarketplaceClaim(title, marketplace)
  ) {
    title = "";
  }

  let description = normalizeSeoText(seoContent?.description);
  if (marketplace === "amazon" || marketplace === "etsy") {
    description = sanitizeForMarketplaceText(description, marketplace);
    // Strip HTML from descriptions on both marketplaces:
    //   Amazon: HTML deprecated in description field since July 2021.
    //   Etsy: HTML not supported through the Printify API publish path either.
    description = description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }
  if (
    description.length < 110 ||
    looksGenericSeoCopy(description) ||
    containsSeoBrandRisk(description) ||
    containsMismatchedProductTerm(description, productType) ||
    // Both marketplaces reject medical claims (Etsy: delisting; Amazon: auto-flag).
    containsBannedMarketplaceClaim(description, marketplace)
  ) {
    description = "";
  } else if (!/[.!?]$/.test(description)) {
    description = `${description}.`;
  }
  description = clipToWordBoundary(description, descriptionMaxLength);

  const aiBullets = Array.isArray(seoContent?.bullet_points)
    ? seoContent.bullet_points
        .map((item) => {
          let text = String(item || "");
          // Bullets get the same emoji/symbol/trademark cleanup as title for both marketplaces.
          // Amazon additionally strips Jan 2025 banned chars and runs the ALL-CAPS downgrade
          // because Amazon's automated scanner explicitly rejects them.
          text = sanitizeForMarketplaceText(text, marketplace);
          text = downgradeAllCapsWords(text);
          if (marketplace === "amazon") {
            text = text.replace(AMAZON_BANNED_TITLE_CHARS, " ").replace(/\s+/g, " ").trim();
          }
          // CRITICAL: use sentence-boundary clipping for bullets, not word-boundary.
          // Earlier word-boundary clipping at 185 chars left bullets hanging mid-thought
          // ("for a unique, visually" with nothing after). The sentence-boundary clipper
          // returns "" when no complete sentence fits in the budget, so the filter below
          // drops it instead of shipping a truncated fragment to shoppers.
          return clipBulletToSentenceBoundary(text, bulletMaxLength);
        })
        .filter((item) =>
          item &&
          !looksGenericSeoCopy(item) &&
          !containsSeoBrandRisk(item) &&
          !containsMismatchedProductTerm(item, productType) &&
          !(slogan && /\b(?:no text|wordless)\b/i.test(item)) &&
          // Only filter bullets containing specific verifiable fabric/fit claims.
          // Common retail words ("comfortable", "soft", "breathable") are allowed.
          !/\b(?:fits true to size|regular fit|classic fit|soft cotton|high-quality fabric|100%\s*cotton|moisture[\s-]?wicking|machine washable)\b/i.test(item) &&
          !containsBannedMarketplaceClaim(item, marketplace) &&
          // After sentence-boundary clipping, every kept bullet must end with .!? (or ".'/!'/?'"
          // for quoted endings). Anything else is a fragment slipping through the clipper
          // and would read as half-finished — drop it.
          /[.!?]["']?\s*$/.test(item)
          // NOTE: do NOT hard-filter bullets for within-bullet word repetition. Real
          // marketplace copy legitimately repeats words when it quotes the slogan
          // ("Candid Moments Slogan — The 'My Mom's Best Candid Moments' text…")
          // or doubles up keywords for SEO ("gift for moms … thoughtful mom gift").
          // The prompt rule discourages stylistic doubles like "Humorous Humor",
          // but the hard filter caused too many false positives. Keep as advice, not policy.
        )
    : [];
  const bullet_points = dedupePhrases(aiBullets).slice(0, 5);

  const aiTags = Array.isArray(seoContent?.tags) ? seoContent.tags : [];

  const tags: string[] = [];
  const seenTags = new Set<string>();
  for (const rawTag of aiTags) {
    const tag = sanitizeTagPhrase(rawTag, tagMaxLength, marketplace);
    const signature = normalizePhraseSignature(tag);
    if (!tag || !signature) continue;
    if (looksGenericSeoTag(tag)) continue;
    if (containsSeoBrandRisk(tag) || containsMismatchedProductTerm(tag, productType)) continue;
    if (duplicateTagSignatures.has(signature)) continue;
    if (avoidPhrases.some((phrase) => normalizePhraseSignature(phrase) === signature)) continue;
    if (seenTags.has(signature)) continue;
    if (marketplace === "etsy" && (tag.length > 20 || signature.split(" ").length > 4)) continue;
    seenTags.add(signature);
    tags.push(tag);
    if (tags.length >= tagCap) break;
  }

  return { title, description, bullet_points, tags };
}
