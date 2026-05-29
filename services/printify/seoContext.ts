type SeoFactsParams = {
  designData: any;
  template: any;
  store: any;
  marketplace: "generic" | "etsy" | "amazon";
  productTypeLabel: string;
  productTypeKey: string;
  productSeoGuidance: string;
  visionFacts?: {
    visibleText?: string;
    mainMotif?: string;
    style?: string;
    colors?: string[];
    composition?: string;
    buyerSignal?: string;
    audience?: string;
    giftRecipient?: string;
    toneHook?: string;
    searchPhrases?: string[];
    sourceModel?: string;
  } | null;
};

function normalizeText(value: unknown) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

// App-internal label leakage that should NEVER appear in marketplace copy. These are
// the actual junk patterns — strings that betray our app's pipeline, NOT legitimate
// shopper phrases. "graphic tee" and "casual wear" used to be in this list but they
// are real Amazon/Etsy search terms — keeping them killed otherwise-valid output.
const SEO_SOURCE_NOISE_PATTERNS = [
  /\bmanual upload(?:ed)?\b/i,
  /\bupload(?:ed)? design\b/i,
  /\binspire upload\b/i,
  /\btest design\b/i,
  /\bgive me similar type\b/i,
  /\bwearable niche identity\b/i,
  /\bgeneral product buyer\b/i,
  /\bself[-\s]?purchase\b/i,
  /\beveryday expression\b/i,
] as const;

export function isLikelyGarbageSeoSourceText(value: unknown) {
  const normalized = normalizeText(value);
  if (!normalized) return true;

  const lower = normalized.toLowerCase();
  if (SEO_SOURCE_NOISE_PATTERNS.some((pattern) => pattern.test(lower))) return true;
  if (/[\\/]/.test(normalized)) return true;
  if (/\.(?:png|jpe?g|webp|gif|svg)\b/i.test(normalized)) return true;
  if (/\b20\d{6,}\b/.test(normalized)) return true;
  if (/\(\d+\)\s*$/.test(normalized) && /\d/.test(normalized)) return true;
  if (/[._-]/.test(normalized) && /\d{4,}/.test(normalized)) return true;

  const letters = (normalized.match(/[a-z]/gi) || []).length;
  const digits = (normalized.match(/\d/g) || []).length;
  if (digits >= 5 && digits >= Math.max(letters, 1)) return true;

  const alphaTokens = normalized
    .split(/\s+/)
    .map((token) => token.replace(/[^a-z]/gi, ""))
    .filter((token) => token.length >= 2);
  if (alphaTokens.length <= 2 && digits >= 4) return true;

  return false;
}

function clipToWordBoundary(value: unknown, maxLength: number) {
  const normalized = normalizeText(value);
  if (normalized.length <= maxLength) return normalized;
  const clipped = normalized.slice(0, maxLength);
  const lastSpace = clipped.lastIndexOf(" ");
  return normalizeText(lastSpace > 24 ? clipped.slice(0, lastSpace) : clipped);
}

function extractPromptLine(prompt: unknown, labels: string[]) {
  const text = String(prompt || "");
  for (const label of labels) {
    const pattern = new RegExp(`${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*:?\\s*([^\\n]+)`, "i");
    const match = text.match(pattern);
    if (match?.[1]) return clipToWordBoundary(match[1], 220);
  }
  return "";
}

export function sanitizeSeoSourceText(value: unknown, maxLength = 180) {
  const normalized = normalizeText(value)
    .replace(/\.(?:png|jpe?g|webp|gif|svg)\b/gi, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized || isLikelyGarbageSeoSourceText(normalized)) return "";
  return clipToWordBoundary(normalized, maxLength);
}

export function isWeakSeoMarketplacePhrase(value: unknown) {
  const text = sanitizeSeoSourceText(value, 180);
  if (!text) return true;

  const lower = text.toLowerCase();
  if (
    /\b(?:design buyer|identity shopper|general product buyer|graphic design|manual upload|uploaded design)\b/.test(lower) ||
    /\b(?:shoppers?|buyers?)\b/.test(lower) ||
    /\bpeople with\b/.test(lower) ||
    /\bvarious\b/.test(lower) ||
    /\baround the visible\b/.test(lower) ||
    /\bwithout relying on generic trend wording\b/.test(lower) ||
    /\bto make the joke or identity cue clear at a glance\b/.test(lower)
  ) {
    return true;
  }

  if (/[(),]/.test(text) && text.split(/\s+/).length >= 6) return true;
  if (/^(?:a|an|the)\s+/i.test(text) && text.split(/\s+/).length >= 6) return true;
  if (text.split(/\s+/).length > 10) return true;
  return false;
}

export function chooseSeoSourceText(candidates: unknown[], maxLength = 180) {
  for (const candidate of candidates) {
    const sanitized = sanitizeSeoSourceText(candidate, maxLength);
    if (sanitized) return sanitized;
  }
  return "";
}

export function chooseStrongSeoSourceText(candidates: unknown[], maxLength = 180) {
  for (const candidate of candidates) {
    const sanitized = sanitizeSeoSourceText(candidate, maxLength);
    if (sanitized && !isWeakSeoMarketplacePhrase(sanitized)) return sanitized;
  }
  return "";
}

function normalizePhraseList(values: unknown[], limit = 8) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const phrase = clipToWordBoundary(value, 72);
    const key = phrase.toLowerCase();
    if (!phrase || seen.has(key)) continue;
    seen.add(key);
    result.push(phrase);
    if (result.length >= limit) break;
  }
  return result;
}

function cleanupVisionBuyerSignal(value: unknown, maxLength = 120) {
  const text = sanitizeSeoSourceText(value, maxLength);
  if (!text) return "";

  let cleaned = text
    .replace(/^(?:a|an|the)\s+/i, "")
    .replace(/\bshoppers?\b/gi, "")
    .replace(/\bpeople who\b/gi, "")
    .replace(/\bfans of\b/gi, "")
    .replace(/\bpeople with a sense of irony\b/gi, "")
    .replace(/\bpeople with\b/gi, "")
    .replace(/\bperfect for\b/gi, "")
    .replace(/\bideal for\b/gi, "")
    .replace(/\bgift for\b/gi, "")
    .replace(/\bhumorous for\b/gi, "humor for")
    .replace(/\bdesigned for\b/gi, "")
    .replace(/\bvarious\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, "");

  cleaned = cleaned
    .replace(/\b(?:around|built for|featuring|showing|with)\b.+$/i, "")
    .trim()
    .replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, "");

  if (!cleaned || cleaned.split(/\s+/).length < 2 || isWeakSeoMarketplacePhrase(cleaned)) return "";
  return clipToWordBoundary(cleaned, maxLength);
}

function cleanupShortSearchPhrase(value: unknown, maxLength = 80) {
  const text = sanitizeSeoSourceText(value, maxLength);
  if (!text) return "";
  const cleaned = text
    .replace(/^(?:a|an|the)\s+/i, "")
    .replace(/\b(?:shoppers?|buyers?|lovers?|enthusiasts?|fans?)\b$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!cleaned || isWeakSeoMarketplacePhrase(cleaned)) return "";
  return clipToWordBoundary(cleaned, maxLength);
}

function compressVisionMotif(value: unknown, maxLength = 180) {
  const text = sanitizeSeoSourceText(value, maxLength);
  if (!text) return "";

  const cleaned = text
    .replace(/\([^)]*\)/g, "")
    .replace(/\bvarious\b/gi, "")
    .replace(/^(?:a|an|the)\s+/i, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, "");

  return clipToWordBoundary(cleaned, maxLength);
}

export function resolveSeoDifferentiationPlan(params: {
  marketplace: "generic" | "etsy" | "amazon";
  productTypeKey: string;
  productTypeLabel: string;
  templateId?: number | null;
}) {
  // Strict purity: only the product type words decide the differentiation angle.
  // We intentionally do NOT include the user-set templateName in the regex source —
  // that's app-side metadata, not image- or product-derived. The templateId is still
  // used as a seed to cycle through apparel angles for sibling listings so the same
  // design on three different t-shirt templates still gets three distinct angles.
  const source = `${params.productTypeKey} ${params.productTypeLabel}`.toLowerCase();
  const seed = Math.abs(Number(params.templateId || 0));

  if (/kids|youth|child|toddler/.test(source)) {
    return {
      role: "kids and family gift angle",
      titleAngle: "family gift version",
      phrases: ["kids gift", "family matching", "youth shirt", "funny family"],
    };
  }
  if (/hoodie|sweatshirt|crewneck/.test(source)) {
    return {
      role: "cozy gift and everyday layer angle",
      titleAngle: "cozy hoodie gift",
      phrases: ["cozy gift", "hoodie gift", "everyday layer", "cold weather"],
    };
  }
  if (/mug|coffee|ceramic/.test(source)) {
    return {
      role: "coffee desk gift angle",
      titleAngle: "coffee mug gift",
      phrases: ["coffee mug", "desk gift", "morning coffee", "office gift"],
    };
  }
  if (/sticker|decal/.test(source)) {
    return {
      role: "laptop bottle sticker angle",
      titleAngle: "sticker for laptops and bottles",
      phrases: ["laptop sticker", "water bottle", "vinyl decal", "sticker gift"],
    };
  }
  if (/poster|wall art|print/.test(source)) {
    return {
      role: "wall art and room decor angle",
      titleAngle: "poster wall art",
      phrases: ["wall art", "poster print", "room decor", "gift poster"],
    };
  }
  if (/tote|bag/.test(source)) {
    return {
      role: "errand tote and reusable bag angle",
      titleAngle: "tote bag gift",
      phrases: ["tote bag", "reusable bag", "errand bag", "book bag"],
    };
  }
  if (/phone case|iphone|samsung/.test(source)) {
    return {
      role: "phone case personal accessory angle",
      titleAngle: "phone case accessory",
      phrases: ["phone case", "iphone case", "samsung case", "phone accessory"],
    };
  }

  const apparelAngles = [
    {
      role: "wearable identity angle",
      titleAngle: "wearable identity shirt",
      phrases: ["funny shirt", "identity tee", "everyday shirt", "conversation starter"],
    },
    {
      role: "giftable apparel angle",
      titleAngle: "giftable graphic tee",
      phrases: ["birthday gift", "holiday gift", "gift for them", "casual graphic tee"],
    },
    {
      role: "graphic tee style angle",
      titleAngle: "graphic tee",
      phrases: ["graphic tee", "retro shirt", "shirt design", "casual tee"],
    },
  ];
  return apparelAngles[seed % apparelAngles.length];
}

export function buildSeoDesignFacts(params: SeoFactsParams) {
  const visionFacts = params.visionFacts || null;
  const visibleText = chooseSeoSourceText([visionFacts?.visibleText], 90);
  const buyerSignal = cleanupVisionBuyerSignal(chooseSeoSourceText([visionFacts?.buyerSignal], 120), 120);
  const audience = cleanupVisionBuyerSignal(chooseSeoSourceText([visionFacts?.audience], 120), 120);
  const giftRecipient = cleanupVisionBuyerSignal(chooseSeoSourceText([visionFacts?.giftRecipient], 100), 100);
  const toneHook = cleanupShortSearchPhrase(chooseSeoSourceText([visionFacts?.toneHook], 100), 100);
  const searchPhrases = normalizePhraseList(
    Array.isArray(visionFacts?.searchPhrases)
      ? visionFacts?.searchPhrases.map((item) => cleanupShortSearchPhrase(item, 56)).filter(Boolean)
      : [],
    5,
  );
  const visualDescription = clipToWordBoundary(
    compressVisionMotif(chooseSeoSourceText([visionFacts?.mainMotif], 220), 220),
    220,
  );
  const compositionLayout = clipToWordBoundary(
    chooseSeoSourceText([visionFacts?.composition], 120),
    120,
  );
  const differentiation = resolveSeoDifferentiationPlan({
    marketplace: params.marketplace,
    productTypeKey: params.productTypeKey,
    productTypeLabel: params.productTypeLabel,
    templateId: Number(params.template?.id || 0) || null,
  });
  const buyerTruth = "";
  const purchaseReason = "";
  const humorMechanism = "";
  const niche = chooseStrongSeoSourceText([
    buyerSignal,
    audience,
    ...searchPhrases,
    visualDescription,
    visibleText,
  ], 90) || "";
  const buyerPersona = chooseStrongSeoSourceText([
    audience,
    buyerSignal,
    giftRecipient,
    niche,
    ...searchPhrases,
  ], 90) || "";
  const buyerHook = chooseStrongSeoSourceText([
    toneHook,
    buyerSignal,
    audience,
    giftRecipient,
    niche,
    ...searchPhrases,
    visualDescription,
  ], 120);
  const style = chooseSeoSourceText([
    visionFacts?.style,
  ], 60) || "graphic";

  return {
    slogan: visibleText,
    visibleText,
    visionVisibleText: chooseSeoSourceText([visionFacts?.visibleText], 90),
    visualDescription,
    creativeDirection: "",
    compositionLayout,
    style,
    visionStyle: chooseSeoSourceText([visionFacts?.style], 80),
    visionColors: normalizePhraseList(visionFacts?.colors || [], 4),
    visionBuyerSignal: buyerSignal,
    visionAudience: audience,
    visionGiftRecipient: giftRecipient,
    visionToneHook: toneHook,
    visionSearchPhrases: searchPhrases,
    visionSourceModel: chooseSeoSourceText([visionFacts?.sourceModel], 60),
    buyerTruth,
    humorMechanism,
    purchaseReason,
    niche,
    buyerPersona,
    buyerHook,
    productTypeLabel: params.productTypeLabel,
    productTypeKey: params.productTypeKey,
    marketplace: params.marketplace,
    differentiationRole: differentiation.role,
    differentiationTitleAngle: differentiation.titleAngle,
    differentiationPhrases: normalizePhraseList(differentiation.phrases, 8),
  };
}

export function buildSeoDesignFactsPromptBlock(facts: ReturnType<typeof buildSeoDesignFacts>) {
  // IMPORTANT: do NOT include the internal "differentiation role / angle" label here.
  // Models echo verbatim labels back into bullets (e.g. "giftable apparel angle"),
  // which reads like internal metadata to shoppers and hurts conversion. Instead,
  // surface the differentiation phrases as plain shopper-search candidates.
  return [
    "IMAGE-AWARE LISTING FACTS:",
    `- Exact visible text/slogan: "${facts.visibleText}"`,
    facts.visionVisibleText ? `- Image OCR/read: ${facts.visionVisibleText}` : "",
    facts.visualDescription ? `- What is visible in the artwork: ${facts.visualDescription}` : "",
    facts.compositionLayout ? `- Composition/layout: ${facts.compositionLayout}` : "",
    `- Style/aesthetic: ${facts.visionStyle || facts.style}`,
    facts.visionColors.length > 0 ? `- Visible colors: ${facts.visionColors.join(", ")}` : "",
    facts.visionBuyerSignal ? `- Visual buyer signal: ${facts.visionBuyerSignal}` : "",
    facts.visionAudience ? `- Likely audience: ${facts.visionAudience}` : "",
    facts.visionGiftRecipient ? `- Gift recipient phrase: ${facts.visionGiftRecipient}` : "",
    facts.visionToneHook ? `- Tone/humor hook: ${facts.visionToneHook}` : "",
    facts.visionSearchPhrases?.length > 0 ? `- Search phrase candidates: ${facts.visionSearchPhrases.join(" | ")}` : "",
    `- Product type: ${facts.productTypeLabel}`,
    `- Marketplace: ${facts.marketplace}`,
    facts.differentiationPhrases?.length > 0
      ? `- Additional shopper search phrases for this product variant: ${facts.differentiationPhrases.join(" | ")}`
      : "",
  ].filter(Boolean).join("\n");
}
