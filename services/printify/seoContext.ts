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
    sourceModel?: string;
  } | null;
};

function normalizeText(value: unknown) {
  return String(value || "").replace(/\s+/g, " ").trim();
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

export function resolveSeoDifferentiationPlan(params: {
  marketplace: "generic" | "etsy" | "amazon";
  productTypeKey: string;
  productTypeLabel: string;
  templateName?: string | null;
  templateId?: number | null;
}) {
  const source = `${params.productTypeKey} ${params.productTypeLabel} ${params.templateName || ""}`.toLowerCase();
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
  const prompt = normalizeText(params.designData?.prompt);
  const visionFacts = params.visionFacts || null;
  const visualDescription = clipToWordBoundary(
    visionFacts?.mainMotif ||
      params.designData?.visual_description ||
      extractPromptLine(prompt, ["VISUAL CONCEPT", "VISUAL DESCRIPTION", "CONCEPT"]),
    220,
  );
  const creativeDirection = clipToWordBoundary(
    params.designData?.creative_direction ||
      extractPromptLine(prompt, ["CREATIVE DIRECTION", "ART DIRECTION", "IMAGE EXECUTION PLAN"]),
    220,
  );
  const compositionLayout = clipToWordBoundary(
    visionFacts?.composition ||
      params.designData?.composition_layout ||
      extractPromptLine(prompt, ["COMPOSITION STRUCTURE", "LAYOUT"]),
    120,
  );
  const differentiation = resolveSeoDifferentiationPlan({
    marketplace: params.marketplace,
    productTypeKey: params.productTypeKey,
    productTypeLabel: params.productTypeLabel,
    templateName: params.template?.name,
    templateId: Number(params.template?.id || 0) || null,
  });
  const buyerTruth = clipToWordBoundary(params.designData?.buyer_truth_used, 180);
  const purchaseReason = clipToWordBoundary(params.designData?.purchase_reason, 180);
  const humorMechanism = clipToWordBoundary(params.designData?.humor_mechanism, 80);

  return {
    slogan: clipToWordBoundary(params.designData?.idea, 90),
    visibleText: clipToWordBoundary(params.designData?.idea, 90),
    visionVisibleText: clipToWordBoundary(visionFacts?.visibleText, 90),
    visualDescription,
    creativeDirection,
    compositionLayout,
    style: clipToWordBoundary(params.designData?.style || visionFacts?.style || "graphic", 60),
    visionStyle: clipToWordBoundary(visionFacts?.style, 80),
    visionColors: normalizePhraseList(visionFacts?.colors || [], 4),
    visionBuyerSignal: clipToWordBoundary(visionFacts?.buyerSignal, 120),
    visionSourceModel: clipToWordBoundary(visionFacts?.sourceModel, 60),
    buyerTruth,
    humorMechanism,
    purchaseReason,
    niche: clipToWordBoundary(
      params.designData?.niche_branch || params.designData?.keyword_phrase || params.designData?.trend_topic || "apparel",
      90,
    ),
    buyerPersona: clipToWordBoundary(params.designData?.buyer_persona || params.designData?.buyer_hook || "niche buyer", 90),
    buyerHook: clipToWordBoundary(params.designData?.buyer_hook || params.designData?.keyword_buyer_hook, 120),
    productTypeLabel: params.productTypeLabel,
    productTypeKey: params.productTypeKey,
    templateName: clipToWordBoundary(params.template?.name, 80),
    storeName: clipToWordBoundary(params.store?.name || "Default Store", 80),
    marketplace: params.marketplace,
    productSeoGuidance: clipToWordBoundary(params.productSeoGuidance, 180),
    differentiationRole: differentiation.role,
    differentiationTitleAngle: differentiation.titleAngle,
    differentiationPhrases: normalizePhraseList(differentiation.phrases, 8),
  };
}

export function buildSeoDesignFactsPromptBlock(facts: ReturnType<typeof buildSeoDesignFacts>) {
  return [
    "IMAGE-AWARE LISTING FACTS:",
    `- Exact visible text/slogan: "${facts.visibleText}"`,
    facts.visionVisibleText ? `- Image OCR/read: ${facts.visionVisibleText}` : "",
    facts.visualDescription ? `- What is visible in the artwork: ${facts.visualDescription}` : "",
    facts.creativeDirection ? `- Creative direction: ${facts.creativeDirection}` : "",
    facts.compositionLayout ? `- Composition/layout: ${facts.compositionLayout}` : "",
    `- Style/aesthetic: ${facts.visionStyle || facts.style}`,
    facts.visionColors.length > 0 ? `- Visible colors: ${facts.visionColors.join(", ")}` : "",
    facts.visionBuyerSignal ? `- Visual buyer signal: ${facts.visionBuyerSignal}` : "",
    facts.buyerTruth ? `- Buyer truth behind the joke: ${facts.buyerTruth}` : "",
    facts.humorMechanism ? `- Humor mechanism: ${facts.humorMechanism}` : "",
    facts.purchaseReason ? `- Purchase reason: ${facts.purchaseReason}` : "",
    `- Target buyer/niche: ${facts.buyerPersona} / ${facts.niche}`,
    facts.buyerHook ? `- Buyer hook: ${facts.buyerHook}` : "",
    `- Product/template: ${facts.productTypeLabel}${facts.templateName ? ` via ${facts.templateName}` : ""}`,
    `- Marketplace/store: ${facts.marketplace} / ${facts.storeName}`,
    `- Differentiation for this sibling listing: ${facts.differentiationRole}; title angle should lean ${facts.differentiationTitleAngle}.`,
    facts.productSeoGuidance ? `- Product SEO guidance: ${facts.productSeoGuidance}` : "",
  ].filter(Boolean).join("\n");
}
