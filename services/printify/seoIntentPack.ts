import { parseTrendMerchBrief } from "../merchBrief.ts";
import { safeJsonParse } from "../utils.ts";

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
}: BuildSeoIntentPackParams): SeoIntentPack {
  const trendBrief = parseTrendMerchBrief(designData?.merch_brief_json);
  const keywordBrief = parseTrendMerchBrief(designData?.trend_merch_brief_json);
  const merchBrief = keywordBrief || trendBrief;

  const slogan = normalizeText(designData?.idea);
  const keywordPhrase = normalizeText(designData?.keyword_phrase);
  const nicheBranch = normalizeText(designData?.niche_branch || designData?.keyword_niche_branch || keywordPhrase);
  const trendTopic = normalizeText(designData?.trend_topic);
  const primaryPhrase = clipToWordBoundary(
    keywordPhrase || nicheBranch || merchBrief?.keywordSeeds?.[0] || trendTopic || productTypeLabel,
    72,
  );
  const buyerPersona = normalizeText(designData?.buyer_persona);
  const buyerHook = normalizeText(designData?.buyer_hook || designData?.keyword_buyer_hook);
  const branchFamily = normalizeText(designData?.branch_family || designData?.keyword_branch_family);
  const primaryAngle = normalizeText(designData?.commercial_angle || designData?.keyword_commercial_angle || "identity");
  const secondaryAngle = normalizeText(designData?.secondary_commercial_angle);
  const emotionalHook = normalizeText(
    designData?.best_design_angle || designData?.commercial_angle_reason || designData?.sell_reason || "wearable niche identity",
  );
  const style = normalizeText(designData?.style);
  const creativeDirection = normalizeText(designData?.creative_direction);

  const secondaryPhrases = normalizeList([
    nicheBranch,
    keywordPhrase,
    ...((merchBrief?.phraseLanes || []) as string[]),
    ...((merchBrief?.keywordSeeds || []) as string[]),
    branchFamily,
    trendTopic,
  ].filter((value) => toSignature(value) !== toSignature(primaryPhrase)), 8);

  const recipientPhrases = normalizeList([
    ...((merchBrief?.giftAngles || []) as string[]),
    buyerHook,
    buyerPersona,
    Number(designData?.gifting_potential || 0) > 0 ? `gift for ${nicheBranch || primaryPhrase}` : "",
  ], 6);

  const buyerIntentPhrases = normalizeList([
    buyerHook,
    buyerPersona,
    emotionalHook,
    designData?.best_design_angle,
    designData?.sell_reason,
    ...((merchBrief?.emotionalHooks || []) as string[]),
    ...((merchBrief?.identityHooks || []) as string[]),
    ...((merchBrief?.humorAngles || []) as string[]),
  ], 8);

  const stylePhrases = normalizeList([
    style,
    creativeDirection,
    ...((merchBrief?.visualLanes || []) as string[]),
  ], 6);

  const duplicateSignals = buildDuplicateSignals(recentMemory, primaryPhrase, slogan);
  const marketSignals = extractSignalPhrases(signalBreakdown);

  return {
    primaryPhrase,
    secondaryPhrases,
    buyerIntentPhrases,
    recipientPhrases,
    stylePhrases,
    buyerIntentSummary: clipToWordBoundary(
      normalizeList([
        buyerHook,
        buyerPersona,
        emotionalHook,
        ...((merchBrief?.emotionalHooks || []) as string[]),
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
      ...((merchBrief?.avoidList || []) as string[]),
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
    intentPack.buyerIntentSummary ? `- Buyer intent summary: ${intentPack.buyerIntentSummary}` : "",
    intentPack.listingAngleSummary ? `- Listing angle summary: ${intentPack.listingAngleSummary}` : "",
    intentPack.marketSignals.length > 0 ? `- Real-world demand signals: ${intentPack.marketSignals.join(" | ")}` : "",
    intentPack.avoidPhrases.length > 0 ? `- Avoid phrases and duplicates: ${intentPack.avoidPhrases.join(" | ")}` : "",
    intentPack.duplicateSignals.recentTitles.length > 0
      ? `- Recent catalog titles to avoid duplicating: ${intentPack.duplicateSignals.recentTitles.join(" | ")}`
      : "",
    intentPack.duplicateSignals.overusedTags.length > 0
      ? `- Overused recent tag ideas to avoid copying verbatim: ${intentPack.duplicateSignals.overusedTags.join(" | ")}`
      : "",
  ].filter(Boolean).join("\n");
}
