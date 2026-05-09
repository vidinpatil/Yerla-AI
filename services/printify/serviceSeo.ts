import { db } from "../db.ts";
import { callSeoGemini } from "../gemini.ts";
import { log } from "../logger.ts";
import { getProductProfile } from "../../src/constants/productProfiles.ts";
import { safeJsonParse } from "../utils.ts";
import { normalizeSeoContentForListing } from "./seoNormalizer.ts";
import { buildSeoIntentPack, buildSeoIntentPackPromptBlock } from "./seoIntentPack.ts";
import { normalizeTemplateRow, resolveSeoProductContext } from "./support.ts";
import {
  buildSeoDesignFacts,
  buildSeoDesignFactsPromptBlock,
} from "./seoContext.ts";
import { resolveSeoVisionFacts } from "./seoVisionFacts.ts";
import {
  loadPublishedTemplateTargetsForDesign,
  publishedTargetsToSiblingSeoRows,
} from "./publishTargets.ts";

type GenerateSeoOptions = {
  store?: any;
  siblingSeoRows?: Array<{ title?: string | null; tags?: unknown; slogan?: string | null }>;
  imageBuffer?: Buffer | null;
  imageMimeType?: string | null;
};

type GenerateSeoDeps = {
  getStoreById(storeId?: number | string | null): any;
  getRecentSeoMemory(productTypeKey: string, designId: number): any;
  normalizeSeoSignature(value: unknown): string;
  getMarketplaceSeoPolicy(marketplace: string): {
    marketplace: "generic" | "etsy" | "amazon";
    tagCap: number;
    prompt: string;
  };
};

type BuildSeoPreviewDeps = {
  getDesignData(designId: number): any;
  getStoreById(storeId?: number | string | null): any;
  generateSeo(
    designData: any,
    template: any,
    signalBreakdown: any,
    options?: GenerateSeoOptions,
  ): Promise<any>;
};

function normalizeSeoSignature(value: unknown) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getMarketplaceSeoPolicy(marketplace: string) {
  const normalized = String(marketplace || "").trim().toLowerCase();
  if (normalized === "etsy") {
    return {
      marketplace: "etsy" as const,
      tagCap: 13,
      prompt: `You are writing Etsy-ready marketplace SEO for print-on-demand listings.

TITLE RULES:
- Write ONE short, human Etsy title, roughly 8-15 words.
- Lead with the phrase/buyer hook, then product type, then gift/recipient angle if useful.
- Never start with "Unisex T-Shirt for". No keyword dumping, no repeated words, no robotic product-prefix style.

DESCRIPTION RULES:
- Write 4-5 flowing sentences in a human shop voice.
- Describe the visible slogan/artwork, the buyer identity, and the gift/use moment.
- No generic filler, no trend-research language, no unverified material claims.

BULLET POINT RULES:
- Exactly 5 concise bullets specific to the design, buyer, recipient, and use case.

TAG RULES:
- Exactly 13 long-tail Etsy-style tags.
- All lowercase. No brand names. No single-word junk tags.
- Each tag must be 20 characters or less and cover different buyer/search angles.`,
    };
  }
  if (normalized === "amazon") {
    return {
      marketplace: "amazon" as const,
      tagCap: 10,
      prompt: `You are writing Amazon-oriented marketplace SEO for print-on-demand listings.

TITLE RULES:
- Write one readable product-identifying title, normally 60-90 characters when possible.
- Use this pattern: buyer/search phrase + visible slogan/hook + product type, then one gift/use angle.
- Never start with "Unisex T-Shirt for". No keyword salad, no repeated product words, no promotional claims.

DESCRIPTION RULES:
- Write 3-5 concise but persuasive sentences.
- Lead with the buyer/use-case angle, then describe the design and buying occasion.
- No bullet points or dash-list formatting inside the description. No unverified material/fabric claims.

BULLET POINT RULES:
- Exactly 5 complete bullets.
- Cover buyer fit, visible design, slogan/readability, gifting/use case, and product-specific angle.

TAG RULES:
- Exactly 10 search phrases.
- All lowercase. No brand names.`,
    };
  }
  return {
    marketplace: "generic" as const,
    tagCap: 10,
    prompt: `You are writing channel-safe marketplace SEO for print-on-demand listings.

TITLE RULES:
- Write ONE readable title that balances discoverability with buyer clarity and product type.
- Do not keyword stuff or repeat words awkwardly.

DESCRIPTION RULES:
- Write 3-5 flowing sentences of buyer-friendly prose.
- No bullet points or dash-list formatting inside the description.

BULLET POINT RULES:
- Exactly 5 complete bullets.

TAG RULES:
- Exactly 10 long-tail search phrases.
- All lowercase. No brand names.`,
  };
}

async function buildSeoPreview(
  designId: number,
  templateId: number | null | undefined,
  storeId: number | null | undefined,
  deps: BuildSeoPreviewDeps,
) {
  const designData = deps.getDesignData(designId);
  if (!designData) throw new Error("Design not found");

  const signalBreakdown = designData.signal_breakdown
    ? (typeof designData.signal_breakdown === "string" ? safeJsonParse(designData.signal_breakdown, null) : designData.signal_breakdown)
    : null;
  const rawTemplateRow = Number(templateId || 0) > 0
    ? ((db.prepare(`
        SELECT
          t.*,
          s.name as store_name,
          s.shop_id as store_shop_id,
          s.shop_name as store_shop_name,
          s.marketplace as marketplace
        FROM printify_templates t
        LEFT JOIN printify_stores s ON s.id = t.store_id
        WHERE t.id = ?
      `).get(Number(templateId)) as any) || null)
    : null;
  const templateRow = rawTemplateRow ? normalizeTemplateRow(rawTemplateRow) : null;
  if (Number(templateId || 0) > 0 && !templateRow) {
    throw new Error("Template not found");
  }

  const previewStore = templateRow ? deps.getStoreById(templateRow.store_id) : deps.getStoreById(storeId);
  const publishedTargets = loadPublishedTemplateTargetsForDesign(designId);
  const { seo, intentPack, productTypeLabel, templateId: resolvedTemplateId, templateName, storeId: resolvedStoreId, marketplace } = await deps.generateSeo(
    designData,
    templateRow,
    signalBreakdown,
    {
      store: previewStore,
      siblingSeoRows: publishedTargetsToSiblingSeoRows(publishedTargets),
    },
  );
  return {
    designId,
    templateId: resolvedTemplateId,
    templateName,
    storeId: resolvedStoreId,
    marketplace,
    productType: productTypeLabel,
    seo,
    intentPack,
  };
}

async function generateSeo(
  designData: any,
  template: any,
  signalBreakdown: any,
  options: GenerateSeoOptions | undefined,
  deps: GenerateSeoDeps,
) {
  const niche = designData.niche_branch || designData.keyword_phrase || designData.trend_topic || "apparel";
  const buyerPersona = designData.buyer_persona || "general product buyer";
  const emotionalHook = designData.best_design_angle || designData.commercial_angle_reason || designData.sell_reason || "wearable niche identity";
  const primaryAngle = designData.commercial_angle || "general commercial angle";
  const secondaryAngle = designData.secondary_commercial_angle || "none";
  const giftingIntent = Number(designData.gifting_potential || 0) > 0 ? "strong gifting potential" : "primarily self-purchase / identity driven";
  const {
    productTypeKey,
    productTypeLabel,
    templateId,
    templateName,
    storeId,
  } = resolveSeoProductContext(template, designData.product_type || "t-shirt");
  const store = options?.store || deps.getStoreById(storeId);
  const marketplacePolicy = deps.getMarketplaceSeoPolicy(store?.marketplace || template?.marketplace || "generic");
  const productProfile = getProductProfile(productTypeKey);
  const visionFacts = await resolveSeoVisionFacts({
    designId: Number(designData.id || 0),
    imageUrl: designData.image_url,
    imageBuffer: options?.imageBuffer,
    imageMimeType: options?.imageMimeType,
  });
  const designFacts = buildSeoDesignFacts({
    designData,
    template,
    store,
    marketplace: marketplacePolicy.marketplace,
    productTypeLabel,
    productTypeKey,
    productSeoGuidance: productProfile.seoGuidance,
    visionFacts,
  });
  const recentMemory = deps.getRecentSeoMemory(productTypeKey, Number(designData.id || 0));
  const intentPack = buildSeoIntentPack({
    designData,
    productTypeLabel,
    signalBreakdown,
    recentMemory,
  });
  const siblingTitleSignatures = (options?.siblingSeoRows || [])
    .map((row) => deps.normalizeSeoSignature(row?.title))
    .filter(Boolean);
  const siblingTagSignatures = (options?.siblingSeoRows || [])
    .flatMap((row) => Array.isArray(row?.tags) ? row.tags : safeJsonParse(row?.tags || "[]", []))
    .map((tag: unknown) => deps.normalizeSeoSignature(tag))
    .filter(Boolean);
  const buildPrompt = (repairOf?: unknown) => `You are a marketplace-native print-on-demand listing copywriter. Write clear, buyer-readable SEO that sounds like a real ${marketplacePolicy.marketplace} listing, not trend research.

DESIGN SLOGAN: "${designData.idea}"
STYLE: ${designData.style || "Apparel"}
NICHE / CATEGORY: ${niche}
BUYER PERSONA: ${buyerPersona}
PRODUCT TYPE: ${productTypeLabel}
TARGET MARKETPLACE: ${marketplacePolicy.marketplace}
TARGET STORE: ${store?.name || "Default Store"}
COMMERCIAL HOOK: ${emotionalHook}
PRIMARY COMMERCIAL ANGLE: ${primaryAngle}
SECONDARY COMMERCIAL ANGLE: ${secondaryAngle}
GIFTING INTENT: ${giftingIntent}
PRODUCT SEO GUIDANCE: ${productProfile.seoGuidance}

${buildSeoDesignFactsPromptBlock(designFacts)}

${buildSeoIntentPackPromptBlock(intentPack)}

${marketplacePolicy.prompt}

GLOBAL RULES:
- Match the exact product type. Never use shirt, tee, hoodie, mug, sticker, poster, phone case, or hat language for the wrong product.
- Mention the exact visible slogan/text and the actual artwork concept naturally in title, description, or bullets. Do not invent a different slogan.
- Reuse the merch-aware phrases already provided, but do not make the listing sound like trend research.
- Avoid empty filler like "apparel", "merch", "trendy design", "perfect gift", "this hilarious", or generic keyword salad.
- Do not claim fabric, cotton, softness, handmade production, shipping, price, discounts, or quality certifications unless provided above.
- Avoid exact duplicates of the recent catalog titles and duplicate-prone tags listed above.
- This listing is part of a sibling batch. Make its title and tags meaningfully different from sibling listings created from the same design.
- Use the differentiation angle for this template so the same image on a different product does not look like a copied listing.
${repairOf ? `\nREPAIR NOTE: Your previous draft was too generic, repetitive, malformed, or not marketplace-native. Rewrite it more naturally and use the image/design facts above. Previous draft: ${JSON.stringify(repairOf).slice(0, 1200)}` : ""}

Return only valid JSON:
{ "title": string, "description": string, "bullet_points": string[5], "tags": string[${marketplacePolicy.tagCap}] }`;

  const normalizeSeo = (seoContent: { title?: unknown; description?: unknown; bullet_points?: unknown; tags?: unknown }) => normalizeSeoContentForListing(seoContent, {
    niche,
    nicheBranch: designData.niche_branch || designData.keyword_phrase || niche,
    productType: productTypeLabel,
    marketplace: marketplacePolicy.marketplace,
    tagCap: marketplacePolicy.tagCap,
    slogan: designData.idea,
    style: designData.style || "Apparel",
    buyerPersona,
    emotionalHook,
    giftingIntent,
    primaryAngle,
    visualDescription: designFacts.visualDescription,
    creativeDirection: designFacts.creativeDirection,
    compositionLayout: designFacts.compositionLayout,
    visualColors: designFacts.visionColors,
    visionBuyerSignal: designFacts.visionBuyerSignal,
    buyerTruth: designFacts.buyerTruth,
    humorMechanism: designFacts.humorMechanism,
    purchaseReason: designFacts.purchaseReason,
    differentiationRole: designFacts.differentiationRole,
    differentiationTitleAngle: designFacts.differentiationTitleAngle,
    differentiationPhrases: designFacts.differentiationPhrases,
    buyerIntentPhrases: intentPack.buyerIntentPhrases,
    secondaryPhrases: intentPack.secondaryPhrases,
    recipientPhrases: intentPack.recipientPhrases,
    stylePhrases: intentPack.stylePhrases,
    buyerIntentSummary: intentPack.buyerIntentSummary,
    avoidPhrases: intentPack.avoidPhrases,
    duplicateSignals: intentPack.duplicateSignals,
    siblingTitleSignatures,
    siblingTagSignatures,
  });

  const parseSeoResponse = (raw: string) => {
    const parsed = safeJsonParse(raw || "{}", null) || safeJsonParse(String(raw || "").match(/\{[\s\S]*\}/)?.[0] || "", null);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as { title?: unknown; description?: unknown; bullet_points?: unknown; tags?: unknown };
  };

  const looksWeakSeoDraft = (draft: any) => {
    const title = String(draft?.title || "").toLowerCase();
    const description = String(draft?.description || "").toLowerCase();
    const tags = Array.isArray(draft?.tags) ? draft.tags.map((tag: unknown) => String(tag || "").toLowerCase()) : [];
    return (
      !draft ||
      !String(draft?.title || "").trim() ||
      !String(draft?.description || "").trim() ||
      !Array.isArray(draft?.tags) ||
      /^unisex\s+(?:t[-\s]?shirt|tee)\s+for\b/.test(title) ||
      /\bgift shirt\b/.test(title) ||
      /\b(?:this hilarious|perfect gift|search-ready|trendy design|generic merch)\b/.test(description) ||
      tags.some((tag: string) => /\bgift shirt\b|\bapparel merch\b|\btrendy design\b/.test(tag))
    );
  };

  let seo;
  try {
    seo = await callSeoGemini(async (ai) => {
      const requestSeo = async (promptText: string) => {
        const resp = await ai.models.generateContent({
          model: "gemini-2.5-flash-lite",
          contents: [{ role: "user", parts: [{ text: promptText }] }],
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "object",
              properties: {
                title: { type: "string" },
                description: { type: "string" },
                bullet_points: { type: "array", items: { type: "string" } },
                tags: { type: "array", items: { type: "string" } },
              },
              required: ["title", "description", "bullet_points", "tags"],
            },
          },
        });
        return parseSeoResponse(resp.text || "");
      };

      let parsed = await requestSeo(buildPrompt());
      if (looksWeakSeoDraft(parsed)) {
        const repaired = await requestSeo(buildPrompt(parsed || { error: "empty or malformed JSON" }));
        if (repaired && !looksWeakSeoDraft(repaired)) {
          parsed = repaired;
        }
      }

      return normalizeSeo(parsed || {});
    });
  } catch (error: any) {
    log("warn", "PRINTIFY_SEO", `Gemini SEO failed; using deterministic marketplace fallback: ${String(error?.message || error)}`);
    seo = normalizeSeo({});
  }

  return {
    seo,
    intentPack,
    productTypeLabel,
    templateId,
    templateName,
    storeId: store?.id || null,
    marketplace: marketplacePolicy.marketplace,
  };
}

export {
  buildSeoPreview,
  generateSeo,
  getMarketplaceSeoPolicy,
  normalizeSeoSignature,
};
