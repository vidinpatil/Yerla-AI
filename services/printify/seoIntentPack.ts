import { safeJsonParse } from "../utils.ts";
import {
  chooseSeoSourceText,
  chooseStrongSeoSourceText,
  isWeakSeoMarketplacePhrase,
  sanitizeSeoSourceText,
} from "./seoContext.ts";

export type SeoListingMemoryRow = {
  title?: string | null;
  tags?: unknown;
  slogan?: string | null;
};

export type SeoListingMemory = {
  publishedRows?: SeoListingMemoryRow[];
  approvedRows?: Array<{ slogan?: string | null }>;
};

export type SeoIntentPack = {
  primaryPhrase: string;
  secondaryPhrases: string[];
  buyerIntentPhrases: string[];
  recipientPhrases: string[];
  stylePhrases: string[];
  buyerIntentSummary: string;
  listingAngleSummary: string;
  marketSignals: string[];
  avoidPhrases: string[];
  duplicateSignals: {
    recentTitles: string[];
    recentSlogans: string[];
    titleSignatures: string[];
    tagSignatures: string[];
    overusedTags: string[];
  };
};

type BuildSeoIntentPackParams = {
  designData: any;
  productTypeLabel: string;
  signalBreakdown?: any;
  recentMemory?: SeoListingMemory;
  designFacts?: {
    visibleText?: string;
    visionVisibleText?: string;
    visualDescription?: string;
    creativeDirection?: string;
    compositionLayout?: string;
    style?: string;
    visionStyle?: string;
    visionColors?: string[];
    visionBuyerSignal?: string;
    buyerTruth?: string;
    humorMechanism?: string;
    purchaseReason?: string;
    niche?: string;
    buyerPersona?: string;
    buyerHook?: string;
    visionAudience?: string;
    visionGiftRecipient?: string;
    visionToneHook?: string;
    visionSearchPhrases?: string[];
  } | null;
};

function normalizeText(value: unknown) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function clipToWordBoundary(value: string, maxLength: number) {
  const normalized = normalizeText(value);
  if (normalized.length <= maxLength) return normalized;
  const clipped = normalized.slice(0, maxLength);
  const lastSpace = clipped.lastIndexOf(" ");
  return normalizeText(lastSpace > 18 ? clipped.slice(0, lastSpace) : clipped);
}

function normalizeList(values: unknown[], limit = 8) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const rawValue of values) {
    const value = clipToWordBoundary(normalizeText(rawValue), 80);
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
    if (result.length >= limit) break;
  }

  return result;
}

function toSignature(value: unknown) {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(value: unknown) {
  return toSignature(value)
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token.length >= 3);
}

function computeTokenOverlap(left: unknown, right: unknown) {
  const leftTokens = new Set(tokenize(left));
  const rightTokens = new Set(tokenize(right));
  if (leftTokens.size === 0 || rightTokens.size === 0) return 0;

  let overlap = 0;
  for (const token of leftTokens) {
    if (rightTokens.has(token)) overlap += 1;
  }

  return overlap / Math.max(Math.min(leftTokens.size, rightTokens.size), 1);
}

function extractSignalPhrases(signalBreakdown: any) {
  const parsed = typeof signalBreakdown === "string"
    ? safeJsonParse(signalBreakdown, {})
    : (signalBreakdown || {});
  if (!parsed || typeof parsed !== "object") return [];

  return normalizeList(
    Object.values(parsed).map((value) => clipToWordBoundary(normalizeText(value), 110)),
    4,
  );
}

function keepStrongPhrases(values: unknown[], limit = 8) {
  return normalizeList(
    values.filter((value) => {
      const text = normalizeText(value);
      return text && !isWeakSeoMarketplacePhrase(text);
    }),
    limit,
  );
}

function extractStoredTags(value: unknown) {
  const parsed = typeof value === "string" ? safeJsonParse(value, value) : value;
  if (Array.isArray(parsed)) {
    return normalizeList(parsed.map((item) => String(item || "").toLowerCase()), 20);
  }
  if (typeof parsed === "string") {
    return normalizeList(parsed.split(/[\n,;|]+/).map((item) => String(item || "").toLowerCase()), 20);
  }
  return [];
}

function buildDuplicateSignals(
  memory: SeoListingMemory,
  targetPhrase: string,
  targetSlogan: string,
) {
  const publishedRows = Array.isArray(memory.publishedRows) ? memory.publishedRows : [];
  const approvedRows = Array.isArray(memory.approvedRows) ? memory.approvedRows : [];
  const target = `${targetPhrase} ${targetSlogan}`.trim();
  const titleSignatures: string[] = [];
  const tagSignatures: string[] = [];
  const recentTitles = normalizeList(publishedRows.map((row) => row.title || ""), 8);
  const recentSlogans = normalizeList([
    ...publishedRows.map((row) => row.slogan || ""),
    ...approvedRows.map((row) => row.slogan || ""),
  ], 10);

  const tagFrequency = new Map<string, number>();

  for (const row of publishedRows) {
    const title = normalizeText(row.title);
    const slogan = normalizeText(row.slogan);
    const nearDuplicate =
      (title && computeTokenOverlap(title, target) >= 0.67) ||
      (slogan && computeTokenOverlap(slogan, targetSlogan) >= 0.75) ||
      toSignature(title) === toSignature(target) ||
      toSignature(slogan) === toSignature(targetSlogan);

    const tags = extractStoredTags(row.tags);
    for (const tag of tags) {
      const signature = toSignature(tag);
      if (!signature) continue;
      tagFrequency.set(signature, (tagFrequency.get(signature) || 0) + 1);
      if (nearDuplicate) tagSignatures.push(signature);
    }

    if (nearDuplicate && title) {
      titleSignatures.push(toSignature(title));
    }
  }

  const overusedTags = normalizeList(
    Array.from(tagFrequency.entries())
      .filter(([, count]) => count >= 2)
      .sort((left, right) => right[1] - left[1])
      .map(([tag]) => tag),
    8,
  );

  return {
    recentTitles,
    recentSlogans,
    titleSignatures: normalizeList(titleSignatures, 8).map((item) => toSignature(item)),
    tagSignatures: normalizeList(tagSignatures, 20).map((item) => toSignature(item)),
    overusedTags,
  };
}

export function buildSeoIntentPack({
  designData,
  productTypeLabel,
  signalBreakdown,
  recentMemory = {},
  designFacts = null,
}: BuildSeoIntentPackParams): SeoIntentPack {
  const slogan = chooseSeoSourceText([
    designFacts?.visionVisibleText,
    designFacts?.visibleText,
  ], 90);
  const keywordPhrase = chooseStrongSeoSourceText([
    ...(Array.isArray(designFacts?.visionSearchPhrases) ? designFacts.visionSearchPhrases : []),
    designFacts?.visionToneHook,
    designFacts?.visionBuyerSignal,
    designFacts?.visionAudience,
    designFacts?.visualDescription,
  ], 90);
  const nicheBranch = chooseStrongSeoSourceText([
    keywordPhrase,
    ...(Array.isArray(designFacts?.visionSearchPhrases) ? designFacts.visionSearchPhrases : []),
    designFacts?.visionToneHook,
    designFacts?.visionBuyerSignal,
    designFacts?.visionAudience,
    designFacts?.visualDescription,
  ], 90);
  const trendTopic = chooseSeoSourceText([
    designFacts?.visualDescription,
    designFacts?.compositionLayout,
  ], 90);
  const primaryPhrase = clipToWordBoundary(
    chooseStrongSeoSourceText([
      ...(Array.isArray(designFacts?.visionSearchPhrases) ? designFacts.visionSearchPhrases : []),
      designFacts?.visionToneHook,
      designFacts?.visionBuyerSignal,
      designFacts?.visionAudience,
      nicheBranch,
      keywordPhrase,
      designFacts?.visualDescription,
      trendTopic,
    ], 72) || chooseSeoSourceText([
      designFacts?.visualDescription,
      trendTopic,
      slogan,
      productTypeLabel,
    ], 72) || productTypeLabel,
    72,
  );
  const buyerPersona = chooseStrongSeoSourceText([
    designFacts?.visionGiftRecipient,
    designFacts?.visionAudience,
    designFacts?.visionBuyerSignal,
  ], 90);
  const buyerHook = chooseStrongSeoSourceText([
    designFacts?.visionToneHook,
    designFacts?.visionBuyerSignal,
    designFacts?.visionAudience,
    slogan,
    designFacts?.visualDescription,
  ], 110);
  const branchFamily = "";
  const primaryAngle = "image-led";
  const secondaryAngle = "";
  const emotionalHook = chooseStrongSeoSourceText([
    designFacts?.visionToneHook,
    designFacts?.visionBuyerSignal,
    designFacts?.buyerTruth,
    designFacts?.purchaseReason,
    slogan,
    designFacts?.visualDescription,
  ], 120);
  const style = chooseSeoSourceText([
    designFacts?.visionStyle,
    designFacts?.style,
  ], 60);
  const creativeDirection = chooseSeoSourceText([
    designFacts?.creativeDirection,
    designFacts?.visualDescription,
  ], 120);

  const secondaryPhrases = keepStrongPhrases([
    ...(Array.isArray(designFacts?.visionSearchPhrases) ? designFacts.visionSearchPhrases : []),
    designFacts?.visionVisibleText,
    designFacts?.visibleText,
    designFacts?.visionToneHook,
    designFacts?.visualDescription,
    designFacts?.compositionLayout,
    nicheBranch,
    trendTopic,
  ].filter((value) => toSignature(value) !== toSignature(primaryPhrase)), 8);

  const recipientPhrases = keepStrongPhrases([
    designFacts?.visionGiftRecipient,
    buyerPersona,
    buyerHook,
  ], 6);

  const buyerIntentPhrases = keepStrongPhrases([
    ...(Array.isArray(designFacts?.visionSearchPhrases) ? designFacts.visionSearchPhrases : []),
    designFacts?.visionToneHook,
    designFacts?.visionGiftRecipient,
    designFacts?.visionAudience,
    designFacts?.visionBuyerSignal,
    buyerPersona,
    emotionalHook,
  ], 8);

  const stylePhrases = normalizeList([
    style,
    creativeDirection,
    ...(Array.isArray(designFacts?.visionColors) ? designFacts.visionColors : []),
    designFacts?.compositionLayout,
  ], 6);

  const duplicateSignals = buildDuplicateSignals(recentMemory, primaryPhrase, slogan);
  const marketSignals: string[] = [];

  return {
    primaryPhrase,
    secondaryPhrases,
    buyerIntentPhrases,
    recipientPhrases,
    stylePhrases,
    buyerIntentSummary: clipToWordBoundary(
      keepStrongPhrases([
        buyerHook,
        buyerPersona,
        emotionalHook,
        designFacts?.visionBuyerSignal,
        slogan,
        designFacts?.visualDescription,
      ], 4).join(" | "),
      220,
    ),
    listingAngleSummary: clipToWordBoundary(
      normalizeList([
        `${primaryAngle} ${productTypeLabel}`.trim(),
        secondaryAngle,
        branchFamily,
        emotionalHook,
      ], 4).join(" | "),
      220,
    ),
    marketSignals,
    avoidPhrases: normalizeList([
      ...duplicateSignals.recentSlogans.slice(0, 4),
      ...duplicateSignals.overusedTags.slice(0, 4),
    ], 8),
    duplicateSignals,
  };
}

export function buildSeoIntentPackPromptBlock(intentPack: SeoIntentPack) {
  return [
    "SEO INTENT PACK:",
    `- Primary phrase: ${intentPack.primaryPhrase}`,
    intentPack.secondaryPhrases.length > 0 ? `- Secondary search families: ${intentPack.secondaryPhrases.join(" | ")}` : "",
    intentPack.buyerIntentPhrases.length > 0 ? `- Buyer-intent phrases: ${intentPack.buyerIntentPhrases.join(" | ")}` : "",
    intentPack.recipientPhrases.length > 0 ? `- Recipient / gift phrases: ${intentPack.recipientPhrases.join(" | ")}` : "",
    intentPack.stylePhrases.length > 0 ? `- Style / aesthetic phrases: ${intentPack.stylePhrases.join(" | ")}` : "",
    intentPack.avoidPhrases.length > 0 ? `- Avoid phrases and duplicates: ${intentPack.avoidPhrases.join(" | ")}` : "",
    intentPack.duplicateSignals.recentTitles.length > 0
      ? `- Recent catalog titles to avoid duplicating: ${intentPack.duplicateSignals.recentTitles.join(" | ")}`
      : "",
    intentPack.duplicateSignals.overusedTags.length > 0
      ? `- Overused recent tag ideas to avoid copying verbatim: ${intentPack.duplicateSignals.overusedTags.join(" | ")}`
      : "",
  ].filter(Boolean).join("\n");
}
