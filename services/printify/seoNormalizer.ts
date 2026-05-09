const SEO_BRAND_RISK_PATTERNS = [
  /\b(?:disney|marvel|pokemon|star wars|harry potter|barbie|lego|minecraft|nintendo|playstation|xbox|valorant|counter[\s-]?strike|tesla|adidas|nike|sanrio|hello kitty|pixar|nba|nfl|nhl|mlb)\b/i,
  /(?:\u00AE|\u2122|\u00C2\u00AE|\u00E2\u201E\u00A2)/,
] as const;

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
  return normalizeSeoText(lastSpace > 30 ? clipped.slice(0, lastSpace) : clipped);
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

function sanitizeTagPhrase(value: unknown, maxLength = 48) {
  return clipToWordBoundary(
    normalizeSeoText(String(value || "").toLowerCase().replace(/[^a-z0-9\s&-]/g, " ")),
    maxLength
  );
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
    .replace(/\b(?:funny|humor|humour|sarcasm|sarcastic|gift|gifts|present|idea|ideas|design|graphic|merch|apparel|unisex|mens|womens|women's|men's)\b/gi, " ")
    .replace(/\b(?:t[-\s]?shirt|tee|shirt|hoodie|mug|sticker|poster|phone case|hat|cap)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (productCategory === "mug") {
    text = text.replace(/\b(?:coffee|ceramic)\b/gi, " ").replace(/\s+/g, " ").trim();
  }
  return text;
}

function simplifySloganForTitle(slogan: string) {
  const normalized = normalizeSeoText(slogan)
    .replace(/["'`]+/g, "")
    .replace(/[.!?]+$/g, "");
  const segments = normalized.split(/[:;|]+/).map((segment) => normalizeSeoText(segment)).filter(Boolean);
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
    .map((candidate) => stripSeoNoise(candidate, params.productType))
    .filter((candidate) => candidate.length >= 3 && !containsSeoBrandRisk(candidate) && !containsMismatchedProductTerm(candidate, params.productType));
  return clipToWordBoundary(cleaned[0] || stripSeoNoise(params.niche || params.nicheBranch, params.productType) || "Niche", 42);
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
  if (combined.includes("retire")) return "Funny Retirement Gift";
  if (combined.includes("birthday")) return `Birthday Gift for ${toTitleCasePhrase(buyer)}`;
  if (combined.includes("christmas") || combined.includes("holiday")) return `Holiday Gift for ${toTitleCasePhrase(buyer)}`;
  if (combined.includes("mom")) return "Gift for Mom";
  if (combined.includes("dad")) return "Gift for Dad";
  if (params.recipientHint) return `Gift for ${toTitleCasePhrase(params.recipientHint)}`;
  return `Gift for ${toTitleCasePhrase(buyer)}`;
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
    base = [buyerTitle, sloganAlreadyCovered ? "" : sloganTitle, productTitle]
      .filter(Boolean)
      .join(" ");
    base = appendTitlePart(base, occasionTitle);
    return normalizeAmazonTitle(base, 110);
  }

  const first = sloganTitle || buyerTitle;
  base = titleMentionsProductType(first, productTitle) ? first : `${first} ${productTitle}`;
  base = appendTitlePart(base, buyerSignature && normalizePhraseSignature(base).includes(buyerSignature) ? occasionTitle : `${buyerTitle} ${occasionTitle}`);
  const maxLength = params.marketplace === "etsy" ? 120 : 140;
  let title = normalizeAmazonTitle(base, maxLength);
  if (params.marketplace === "etsy" && titleWordCount(title) > 15) {
    title = normalizeAmazonTitle(`${first} ${productTitle}, ${occasionTitle}`, maxLength);
  }
  return title;
}

function looksRoboticMarketplaceTitle(title: string) {
  const normalized = normalizeSeoText(title);
  const lower = normalized.toLowerCase();
  return (
    !normalized ||
    /^unisex\s+(?:t[-\s]?shirt|tee|shirt)\s+for\b/.test(lower) ||
    /\bgift shirt\b/.test(lower) ||
    /\b(?:apparel merch|trendy design|search-ready)\b/.test(lower) ||
    looksRepeatedOrStuffedTitle(normalized)
  );
}

function looksGenericSeoCopy(value: string) {
  const lower = normalizeSeoText(value).toLowerCase();
  if (!lower) return true;
  return /\b(?:this hilarious|perfect gift|crafted from|comfortable high-quality|search-ready|trendy design|generic merch|premium quality fabric|soft ring-spun|made from cotton|dishwasher safe|machine washable)\b/.test(lower);
}

function looksGenericSeoTag(value: string) {
  const lower = normalizeSeoText(value).toLowerCase();
  return /\b(?:gift shirt|trendy design|apparel merch|generic merch|search-ready)\b/.test(lower);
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
  const nicheBranch = clipToWordBoundary(context.nicheBranch || context.niche || niche, 72);
  const productType = clipToWordBoundary(context.productType || "Apparel", 32);
  const slogan = clipToWordBoundary(context.slogan || niche, 72);
  const style = clipToWordBoundary(context.style || "graphic", 28);
  const buyerPersona = clipToWordBoundary(context.buyerPersona || "product buyer", 50);
  const emotionalHook = clipToWordBoundary(context.emotionalHook || "wearable niche identity", 100);
  const giftingIntent = normalizeSeoText(context.giftingIntent || "");
  const primaryAngle = clipToWordBoundary(context.primaryAngle || "identity", 32);
  const visualDescription = clipToWordBoundary(context.visualDescription || "", 120);
  const creativeDirection = clipToWordBoundary(context.creativeDirection || "", 120);
  const compositionLayout = clipToWordBoundary(context.compositionLayout || "", 80);
  const visualColors = dedupePhrases(Array.isArray(context.visualColors) ? context.visualColors : []).slice(0, 4);
  const visionBuyerSignal = clipToWordBoundary(context.visionBuyerSignal || "", 120);
  const buyerTruth = clipToWordBoundary(context.buyerTruth || "", 130);
  const purchaseReason = clipToWordBoundary(context.purchaseReason || "", 140);
  const differentiationRole = clipToWordBoundary(context.differentiationRole || "", 70);
  const differentiationTitleAngle = clipToWordBoundary(context.differentiationTitleAngle || differentiationRole, 64);
  const recipientHint = extractBuyerRecipientHint(buyerPersona);
  const buyerIntentPhrases = dedupePhrases(Array.isArray(context.buyerIntentPhrases) ? context.buyerIntentPhrases : []).slice(0, 6);
  const secondaryPhrases = dedupePhrases(Array.isArray(context.secondaryPhrases) ? context.secondaryPhrases : []).slice(0, 6);
  const recipientPhrases = dedupePhrases(Array.isArray(context.recipientPhrases) ? context.recipientPhrases : []).slice(0, 6);
  const stylePhrases = dedupePhrases(Array.isArray(context.stylePhrases) ? context.stylePhrases : []).slice(0, 4);
  const differentiationPhrases = dedupePhrases(Array.isArray(context.differentiationPhrases) ? context.differentiationPhrases : []).slice(0, 6);
  const buyerIntentSummary = clipToWordBoundary(context.buyerIntentSummary || "", 220);
  const avoidPhrases = dedupePhrases(Array.isArray(context.avoidPhrases) ? context.avoidPhrases : []).slice(0, 6);
  const marketplace = context.marketplace || "generic";
  const tagCap = Math.max(1, Number(context.tagCap || (marketplace === "etsy" ? 13 : 10)));
  const tagMaxLength = marketplace === "etsy" ? 20 : 48;
  const titleMaxLength = marketplace === "amazon" ? 110 : 140;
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

  const siblingTitleSignatures = [...duplicateTitleSignatures];
  const buyerPhrase = buildBuyerPhrase({
    niche,
    nicheBranch,
    buyerPersona,
    buyerIntentPhrases,
    recipientPhrases,
    productType,
  });
  const occasionPhrase = buildOccasionPhrase({
    buyerPhrase,
    niche,
    nicheBranch,
    purchaseReason,
    buyerTruth,
    recipientHint,
    recipientPhrases,
    buyerIntentPhrases,
    differentiationTitleAngle,
  });
  const nativeTitle = buildMarketplaceNativeTitle({
    marketplace,
    productType,
    slogan,
    buyerPhrase,
    occasionPhrase,
    differentiationTitleAngle,
  });

  let title = normalizeSeoText(seoContent?.title);
  const titleNeedsFormula =
    looksRoboticMarketplaceTitle(title) ||
    containsSeoBrandRisk(title) ||
    containsMismatchedProductTerm(title, productType) ||
    duplicateTitleSignatures.has(normalizePhraseSignature(title)) ||
    isNearDuplicateTitle(title, siblingTitleSignatures) ||
    !titleMentionsProductType(title, productType) ||
    (marketplace === "etsy" && titleWordCount(title) > 18);

  title = titleNeedsFormula ? nativeTitle : normalizeAmazonTitle(title, titleMaxLength);
  if (marketplace === "amazon") {
    title = compressAmazonTitleSegments(title, titleMaxLength);
  }
  if (looksRoboticMarketplaceTitle(title) || containsSeoBrandRisk(title) || containsMismatchedProductTerm(title, productType)) {
    title = nativeTitle;
  }
  if (isNearDuplicateTitle(title, siblingTitleSignatures)) {
    title = buildMarketplaceNativeTitle({
      marketplace,
      productType,
      slogan,
      buyerPhrase,
      occasionPhrase: differentiationTitleAngle || occasionPhrase,
      differentiationTitleAngle,
    });
  }

  const visualCopy = clipToWordBoundary(
    visualDescription ||
      creativeDirection ||
      compositionLayout ||
      visionBuyerSignal ||
      `${style.toLowerCase()} artwork`,
    180,
  );
  const buyerCopy = clipToWordBoundary(
    buyerTruth || visionBuyerSignal || buyerIntentSummary || emotionalHook || purchaseReason,
    190,
  );
  const colorCopy = visualColors.length > 0 ? ` with ${visualColors.join(", ")} colors` : "";
  const deterministicDescription = marketplace === "etsy"
    ? `For ${buyerPhrase.toLowerCase()} shoppers, this ${productType.toLowerCase()} features "${slogan}" in a ${visualCopy}${colorCopy}. The design is built around ${buyerCopy.toLowerCase()}, so it feels specific instead of generic. It works as ${occasionPhrase.toLowerCase()} while still reading like something someone would actually use or wear. The listing angle stays focused on the artwork, the buyer identity, and the visible text.`
    : `This ${productType.toLowerCase()} is built for ${buyerPhrase.toLowerCase()} shoppers around the visible "${slogan}" design. The artwork uses ${visualCopy}${colorCopy} to make the joke or identity cue clear at a glance. It fits ${occasionPhrase.toLowerCase()} without relying on generic trend wording.`;

  let description = normalizeSeoText(seoContent?.description);
  if (description.length < 80 || looksGenericSeoCopy(description) || containsSeoBrandRisk(description) || containsMismatchedProductTerm(description, productType)) {
    description = deterministicDescription;
  } else if (!/[.!?]$/.test(description)) {
    description = `${description}.`;
  }
  description = clipToWordBoundary(description, marketplace === "etsy" ? 1500 : 900);

  const aiBullets = Array.isArray(seoContent?.bullet_points)
    ? seoContent.bullet_points
        .map((item) => clipToWordBoundary(item as string, 190))
        .filter((item) => item && !looksGenericSeoCopy(item) && !containsSeoBrandRisk(item) && !containsMismatchedProductTerm(item, productType))
    : [];
  const fallbackBullets = [
    `Features "${slogan}" as the main visible text hook`,
    `Designed for ${buyerPhrase.toLowerCase()} buyers with ${occasionPhrase.toLowerCase()} intent`,
    visualCopy ? `Artwork focus: ${visualCopy}` : "",
    buyerCopy ? `Buyer angle: ${buyerCopy}` : "",
    differentiationRole ? `Product angle: ${differentiationRole}` : "",
    visionBuyerSignal ? `Visual signal: ${visionBuyerSignal}` : "",
    `${simplifyProductTypeForTitle(productType)} listing copy is kept product-correct and marketplace-specific`,
  ].filter(Boolean);
  const bullet_points = dedupePhrases([...aiBullets, ...fallbackBullets]).slice(0, 5);

  {
    const fillerPool = [
      `Clear ${simplifyProductTypeForTitle(productType).toLowerCase()} listing for ${buyerPhrase.toLowerCase()} shoppers`,
      `Uses the exact "${slogan}" line without adding unrelated copy`,
      `Specific gift and identity angle instead of broad trend wording`,
      `Visual direction stays tied to the artwork and buyer context`,
    ];
    let fillerIdx = 0;
    while (bullet_points.length < 5) {
      bullet_points.push(clipToWordBoundary(fillerPool[fillerIdx % fillerPool.length], 190));
      fillerIdx++;
    }
  }

  const productTitle = simplifyProductTypeForTitle(productType).toLowerCase();
  const sloganShort = simplifySloganForTitle(slogan).toLowerCase();
  const buyerLower = buyerPhrase.toLowerCase();
  const occasionLower = occasionPhrase.toLowerCase();
  const aiTags = Array.isArray(seoContent?.tags) ? seoContent.tags : [];
  const fallbackTags = [
    `${buyerLower} ${productTitle}`,
    `${sloganShort} ${productTitle}`,
    sloganShort,
    buyerLower,
    occasionLower,
    `${buyerLower} gift`,
    recipientHint ? `gift for ${recipientHint}` : "",
    recipientHint ? `${recipientHint} gift` : "",
    `${stripSeoNoise(nicheBranch, productType).toLowerCase()} ${productTitle}`,
    `${stripSeoNoise(niche, productType).toLowerCase()} ${productTitle}`,
    buyerTruth,
    visionBuyerSignal,
    visualDescription,
    creativeDirection,
    compositionLayout,
    `${style} ${productTitle}`,
    ...visualColors.map((color) => `${color} ${productTitle}`),
    differentiationTitleAngle,
    ...differentiationPhrases,
    ...recipientPhrases,
    ...stylePhrases,
    ...buyerIntentPhrases,
    ...secondaryPhrases,
    `${primaryAngle} ${productTitle}`,
    `${productTitle} gift`,
    `funny ${productTitle}`,
    `retro ${productTitle}`,
    `graphic ${productTitle}`,
  ];

  const tags: string[] = [];
  const seenTags = new Set<string>();
  for (const rawTag of [...aiTags, ...fallbackTags]) {
    const tag = sanitizeTagPhrase(rawTag, tagMaxLength);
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

  const finalTagFillers = [
    `${buyerLower} gift`,
    `${buyerLower} ${productTitle}`,
    `${sloganShort} ${productTitle}`,
    `${productTitle} for ${recipientHint || buyerLower}`,
    `${style} ${productTitle}`,
    `${primaryAngle} ${productTitle}`,
    `${productTitle} design`,
    `${productTitle} idea`,
  ];

  let fallbackIndex = 0;
  while (tags.length < tagCap && fallbackIndex < finalTagFillers.length * 3) {
    const filler = finalTagFillers[fallbackIndex % finalTagFillers.length];
    fallbackIndex++;
    const tag = sanitizeTagPhrase(filler, tagMaxLength);
    const signature = normalizePhraseSignature(tag);
    if (!tag || !signature) continue;
    if (looksGenericSeoTag(tag)) continue;
    if (containsSeoBrandRisk(tag) || containsMismatchedProductTerm(tag, productType)) continue;
    if (duplicateTagSignatures.has(signature)) continue;
    if (avoidPhrases.some((phrase) => normalizePhraseSignature(phrase) === signature)) continue;
    if (seenTags.has(signature)) continue;
    if (marketplace === "etsy" && tag.length > 20) continue;
    seenTags.add(signature);
    tags.push(tag);
  }

  return { title, description, bullet_points, tags };
}
