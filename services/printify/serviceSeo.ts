import { db } from "../db.ts";
import { callSeoGemini } from "../gemini.ts";
import { log } from "../logger.ts";
import { getProductProfile } from "../../src/constants/productProfiles.ts";
import { safeJsonParse } from "../utils.ts";
import {
  normalizeSeoContentForListing,
  containsBannedMarketplaceClaim,
  exceedsAmazonWordRepetition,
} from "./seoNormalizer.ts";
import { buildSeoIntentPack, buildSeoIntentPackPromptBlock } from "./seoIntentPack.ts";
import { normalizeTemplateRow, resolveSeoProductContext } from "./support.ts";
import {
  buildSeoDesignFacts,
  buildSeoDesignFactsPromptBlock,
  chooseSeoSourceText,
} from "./seoContext.ts";
import { resolveSeoVisionFacts } from "./seoVisionFacts.ts";
import {
  loadPublishedTemplateTargetsForDesign,
  publishedTargetsToSiblingSeoRows,
} from "./publishTargets.ts";
import {
  buildSeoPreviewCacheKey,
  getCachedSeoPreview,
  setCachedSeoPreview,
} from "./seoPreviewCache.ts";
import { getStoredSeoTextModels } from "../seoModels.ts";

type GenerateSeoOptions = {
  store?: any;
  siblingSeoRows?: Array<{ title?: string | null; tags?: unknown; slogan?: string | null }>;
  imageBuffer?: Buffer | null;
  imageMimeType?: string | null;
  previewMode?: boolean;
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

// The SEO text model list comes from a shared resolver in services/seoModels.ts so
// the same priority/default logic is used by vision and listing. Order = priority:
// position 0 is the user's "make this default" pick, rest are fallbacks tried on
// actual failure (timeout, overload, rate-limit). Quality gate stays unchanged.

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
      prompt: `You are writing high-converting Etsy SEO for a print-on-demand listing. Etsy's 2025-2026 algorithm ranks listings primarily by CONVERSION RATE and CLICK-THROUGH RATE — a listing that converts at 2x category average wins over one with better keywords that doesn't sell. Keyword-stuffed titles are penalized; buyer-friendly natural language is rewarded. Etsy buyers are buying IDENTITY and EMOTION ("cozy bookish sweatshirt", not just "graphic tee") — sell the feeling, prove with the image, name the recipient.

TITLE RULES (Etsy 140-char hard cap; only the first 40-50 chars show in mobile + search results, where 70%+ of buyers click):
- Write ONE readable Etsy title, roughly 10-15 words, 70-130 characters. Titles over 110 chars get keyword-stuffing penalty.
- Front-load the strongest long-tail shopper phrase in the FIRST 40-50 CHARACTERS. That's the only part shoppers see. A phrase like "Funny Cat Mom T-Shirt" in the first 40 chars is worth more than ten keywords later.
- Recommended structure: [primary long-tail keyword phrase] | [secondary keyword phrase] | [recipient or occasion phrase]. Pipes (|) and commas both work — they signal distinct phrase clusters to Etsy's algorithm AND scan well to humans.
- Write like a small-shop owner, not an SEO bot. "Custom Birthday T-Shirt — Personalized Gift for Minimalist Dads" converts. "T Shirt Birthday Gift Funny Custom Personalized Cotton Apparel" does not.
- No word may appear more than twice. Exact-match long-tail phrases rank — keep the primary keyword phrase intact and unbroken.
- No brand names you don't own ("Disney style", "like Anthropologie" = takedown risk).
- No ALL CAPS. No medical/healing claims ("anxiety relief", "healing crystal" — instant delisting).
- No "best seller", "free shipping", "limited time", "sale", "discount".
- Avoid filler ("beautiful", "amazing", "unique", "perfect"). Avoid empty closers ("gift idea", "for anyone", "various occasions").
- Audience words like "lovers", "fans", "enthusiasts" only work when paired with a specific noun shoppers actually type. "Dog Lovers Tee" ✓. "Enthusiasts Shirt" ✗.

DESCRIPTION RULES (Etsy: ~10,000 chars allowed but only first 160 chars show in search snippet — use them well):
- Write 5-8 flowing sentences in a human shop voice. Target 600-1,200 characters total.
- OPEN with the buyer hook and the moment they imagine themselves in. Use the AIDA pattern (Attention, Interest, Desire, Action): the first sentence grabs attention with the identity/emotion, the next two build interest with image-led detail, the next two create desire via the gift/use moment, and the close gently nudges action.
- The first 160 characters must contain 3-5 of the primary keywords naturally — this is what appears in search snippets and decides click-through.
- Describe the EXACT visible slogan and concrete artwork details (colors, motifs, layout) — Etsy buyers want to verify the design before they buy.
- Name the specific recipient or buyer identity (e.g. "for retiring librarians", "for plant-mom Sundays") — gifting and personalization searches grew 22% in 2026 and convert at the highest rates.
- No HTML tags (Etsy strips them via the Printify API). Plain text and line breaks only.
- No generic filler ("share a laugh", "looking for a unique"), no trend-research language ("trendy design"), no unverified material claims, no contact info or URLs.

BULLET POINT RULES (Etsy doesn't have a dedicated bullets field, but Printify maps these into the description's body — they need to read as natural sentences when listed together):
- COUNT FIVE. Return exactly 5 bullet objects in the bullet_points array. Not 3, not 4, not 6 — five. Each bullet adds a different angle to the listing; under-producing weakens conversion.
- Each bullet MUST be a single, complete, FINISHED sentence ending with a period (.), exclamation (!), or question mark (?). Never leave a bullet hanging mid-thought, mid-clause, or mid-word.
- Target 80-160 characters per bullet. HARD MAX 180 characters. NEVER exceed 185. Printify rejects bullets over 190 chars at publish time, and the normalizer will DROP any bullet that can't complete a sentence inside 185 chars.
- Before finalizing a bullet: count the characters. If the sentence would exceed 170 chars, simplify by removing one phrase. Make it tight and complete, not long and cut off.
- Each bullet leads with a concrete Feature, then states the Advantage to the buyer (FAB structure). "Vintage Distressed Floral Crest — the muted burgundy and olive palette gives the design an heirloom feel that works in both a casual library day and a quiet retirement brunch."
- The 5 bullets cover DIFFERENT angles:
  1. Visible artwork + exact slogan (what they're buying)
  2. Target buyer/identity (who feels seen by this)
  3. Gift moment / recipient (when to give it / who'd love it)
  4. Style, color palette, vibe from the image (the feeling)
  5. A specific use moment that makes the listing feel real ("perfect for the first weekend after retirement when the library calls and they politely say no")
- Never echo internal app labels like "giftable apparel angle" or any word ending in "angle". Bullets are buyer copy.
- No filler ("perfect for anyone who", "this design is great"), no comfort/fit claims unless image-supported.
- Within a single bullet, no word (4+ letters) and no word-stem may appear twice. "Humorous Librarian Humor" is broken — pick one form. Same for "Garden Gardener" or "Inspire Inspirational" inside one bullet.
- FORBIDDEN PHRASES in bullets and description — these get auto-rejected: "perfect for any", "perfect for anyone", "for anyone who", "ideal for anyone", "excellent and memorable gift", "thoughtful and humorous present", "in your life", "standout look", "this hilarious", "search-ready", "trendy design", "generic merch". Write specific buyer references instead ("for plant-mom Sundays", "for retiring librarians", "for the friend who collects vintage cameras").

TAG RULES (Etsy: exactly 13 tag slots, each tag MAX 20 characters including spaces):
- Each tag must be a COMPLETE multi-word phrase that fits in 20 characters. NEVER write a tag that would be truncated — count the characters before writing it. "dog mom shirt" = 13 chars ✓. "therapeutic gardening shirt" = 27 chars ✗ (too long, write "garden therapy tee" instead).
- All lowercase. No brand names. No single-word junk tags ("blue", "gift", "shirt" alone are useless).
- Distribute the 13 tags across these angles to capture all buyer intents:
  · 3-4 product/variation phrases (e.g. "funny garden tee", "plant lover top")
  · 3 buyer-intent phrases starting with "gift for" or recipient ("gift for gardener", "mom garden gift")
  · 2-3 style or occasion terms ("retro garden art", "spring gift idea")
  · 2-3 material/technique or visual terms ("worm watercolor", "vintage botanical")
- No two tags should share more than 2 root words. "octopus art" + "octopus print" wastes a slot — use "octopus art print" + "sea creature decor" instead.
- No punctuation inside tags (Etsy only permits ™ and © as symbols).`,
    };
  }
  if (normalized === "amazon") {
    return {
      marketplace: "amazon" as const,
      tagCap: 10,
      prompt: `You are writing high-converting Amazon Seller Central SEO for a print-on-demand Apparel listing. Amazon's A10 algorithm (rolled out late 2025) weights CONVERSION RATE and CLICK-THROUGH RATE above keyword density — listings that read naturally to shoppers outrank keyword-stuffed competitors. Rufus and COSMO AI shopper assistants now read these listings to answer buyer questions, so the copy must be both keyword-rich AND human-readable.

TITLE RULES (Amazon Seller Central Apparel — 125 character hard cap, January 2025 policy):
- Write ONE readable, retail-style title between 90 and 125 characters. Never exceed 125.
- Front-load the highest-intent shopper search phrase in the FIRST 80 CHARACTERS. 53-70% of Amazon shoppers are on mobile, where titles truncate around 80 chars. A10 weights keywords appearing in the first 80 chars far more than later ones.
- Order: primary shopper phrase first → visible slogan/artwork hook → product type ("T-Shirt" or "Tee") → recipient or use angle if explicit in the image. Never start with brand or audience-bucket.
- The title must read like a sentence a real seller wrote — not a keyword chain. A title that reads naturally with the primary keyword early will outrank a stuffed title.
- No word may appear more than twice (articles, prepositions, conjunctions are exempt).
- No ampersand. Use the word "and". No special characters !, $, ?, _, {, }, ^, ¬, ¦.
- No ALL CAPS words longer than three letters. Use Title Case.
- No promotional language: no "best seller", "#1", "top rated", "free shipping", "limited time", "discount", "sale", "money-back".
- No medical/health claims: no cure, treat, heal, prevent, diagnose, anti-bacterial, anti-viral, anti-inflammatory, weight loss.
- No eco-friendly, environmentally friendly, anti-microbial claims (Amazon auto-flags these).
- No subjective superlatives like "amazing", "perfect", "unique", "beautiful".
- Never start with generic audience labels alone ("Enthusiasts", "Lovers", "Fans"). Pair them with a sharper noun: "Dog Lovers Tee" is fine; "Enthusiasts Shirt" is not.
- Never end with a dangling fragment ("gift for", "for", "with", trailing comma).
- Good Amazon title example: "Funny Cat Lover T-Shirt, Caffeinated Miracle Worker Coffee Shop Tee, Birthday Gift for Cat Moms" (96 chars, primary phrase first, clear product type, recipient at end).

DESCRIPTION RULES (Amazon Seller Central — 2000 character plain-text limit, HTML deprecated July 2021):
- Write 5-8 plain-text sentences, target 1,200-1,900 characters. Use only line breaks. No HTML tags, no bullets inside, no dash lists.
- Open with a conversion-focused hook that names the buyer and the moment ("For [buyer], the [product] that says [slogan]"). Then describe the visible artwork in concrete image-only detail. Then the use case or gift moment.
- Sandwich logic between emotion: open emotional, prove with visual detail, close emotional.
- No links, URLs, social handles, reviews, testimonials, pricing language, or contact info.
- No unverified fabric/material/comfort-specific claims. Adjectives like "comfortable" and "soft" are fine in moderation; specific claims like "100% cotton" or "moisture-wicking" require provided spec.
- No filler ("perfect for anyone", "in your life", "ideal gift", "standout look").

BULLET POINT RULES (Amazon Apparel — EXACTLY 5 bullets is non-negotiable; HARD limit 185 characters per bullet; A9 only indexes the first 1,000 bytes across all 5 combined):
- COUNT FIVE. Return exactly 5 bullet objects in the bullet_points array. Not 3, not 4, not 6 — five. The downstream publish flow expects 5 distinct selling points; under-producing means lower conversion.
- Each bullet MUST be a single, complete, FINISHED sentence ending with a period (.), exclamation (!), or question mark (?). Never leave a bullet hanging mid-thought, mid-clause, or mid-word.
- Target 120-170 characters per bullet. HARD MAX 180 characters. NEVER exceed 185. Printify rejects bullets over 190 chars at publish time, and the normalizer will DROP any bullet that can't complete a sentence inside 185 chars — losing a bullet hurts the listing.
- Before finalizing a bullet: count the characters. If the sentence would exceed 170 chars, simplify by removing one phrase. Make it tight and complete, not long and cut off.
- Each bullet uses a Feature-Advantage-Benefit (FAB) structure: lead with the concrete feature, follow with the advantage, close with the buyer benefit. Conversion research shows this beats pure feature lists by a wide margin.
- Each of the 5 must cover a DIFFERENT conversion angle:
  1. Visible artwork + exact slogan (the "what" they're buying)
  2. Target buyer/wearer (the "who it's for")
  3. Gift moment or recipient occasion (the "when to buy")
  4. Style, mood, color palette from the image (the "vibe")
  5. Variant differentiation — why this specific item, not a generic version
- Bullet leads can be Title Case mini-headlines, NOT ALL CAPS. Example: "Funny Cat Lover Slogan — The 'Caffeinated Miracle Worker' line lands the joke at a glance, while the espresso-cup graphic ties it to coffee-shop culture for a daily-wear conversation starter."
- No emojis, no ALL CAPS words, no promotional language, no medical claims.
- No "&" — use "and". No banned special characters.
- Never echo internal app labels like "giftable apparel angle", "wearable identity angle", or any word ending in "angle". Bullets are buyer-facing copy, not metadata.
- Within a single bullet, no word (4+ letters) and no word-stem may appear twice. "Humorous Librarian Humor" is broken — pick one form ("Humorous Librarian Wit"). Same for "Garden Gardener", "Design Designer", "Inspire Inspirational" within one bullet.
- FORBIDDEN PHRASES in bullets and description — these are AI-cliché fillers that get auto-rejected by our quality gate. Never use any variant: "perfect for any", "perfect for anyone", "for anyone who", "ideal for anyone", "excellent and memorable gift", "thoughtful and humorous present", "in your life", "standout look", "this hilarious", "search-ready", "trendy design", "generic merch", "identity cue clear at a glance". Write specific buyer references instead ("for plant-mom Sundays", "for retiring librarians", "for the friend who collects vintage cameras").

SEARCH TAG RULES (Amazon: 10 shopper-query phrases; we map these to Amazon's hidden backend search terms field, 249-byte total budget):
- Exactly 10 lowercase shopper search phrases, each 2-5 words.
- Pretend each tag is a buyer typing into the Amazon search bar. "funny cat lover shirt for moms" is what a real shopper types. "shirt design" is not.
- No brand names. No repeated word roots across tags. No words already in the title (Amazon indexes title and backend keywords separately — repeating wastes budget).
- No commas inside tags. No punctuation other than hyphens.`,
    };
  }
  return {
    marketplace: "generic" as const,
    tagCap: 10,
    prompt: `You are writing channel-safe marketplace SEO for print-on-demand listings.

TITLE RULES:
- Write ONE readable title that balances discoverability with buyer clarity and product type.
- Lead with the strongest shopper phrase, then the visible hook/theme, then the product type.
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
  // Cache by (designId, templateId, storeId, marketplace) so back-to-back refreshes
  // during quality debugging don't burn Gemini quota. Each call costs up to ~7 slots
  // (vision + 3 model fallbacks × repair pass), so the 5-minute TTL is the single
  // biggest quota-saver in the pipeline.
  //
  // Marketplace is in the key because flipping a store from Amazon → Etsy changes
  // every aspect of the output (prompts, tag caps, banned chars, length targets).
  // Without it, a marketplace flip on a cached store/template would serve the old
  // marketplace's draft for up to 5 minutes — a real correctness bug.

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
  // Resolve the active marketplace BEFORE the cache lookup so a flip from amazon
  // to etsy on the same store/template misses the cache and regenerates the SEO.
  const activeMarketplace = String(previewStore?.marketplace || templateRow?.marketplace || "generic");
  const cacheKey = buildSeoPreviewCacheKey(
    designId,
    Number(templateId || 0) || null,
    Number(storeId || 0) || null,
    activeMarketplace,
  );
  const cached = getCachedSeoPreview(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const publishedTargets = loadPublishedTemplateTargetsForDesign(designId);
  const { seo, intentPack, productTypeLabel, templateId: resolvedTemplateId, templateName, storeId: resolvedStoreId, marketplace } = await deps.generateSeo(
    designData,
    templateRow,
    signalBreakdown,
    {
      store: previewStore,
      siblingSeoRows: publishedTargetsToSiblingSeoRows(publishedTargets),
      previewMode: true,
    },
  );
  const result = {
    designId,
    templateId: resolvedTemplateId,
    templateName,
    storeId: resolvedStoreId,
    marketplace,
    productType: productTypeLabel,
    seo,
    intentPack,
  };
  setCachedSeoPreview(cacheKey, result);
  return result;
}

async function generateSeo(
  designData: any,
  template: any,
  signalBreakdown: any,
  options: GenerateSeoOptions | undefined,
  deps: GenerateSeoDeps,
) {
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
  const isPreviewMode = options?.previewMode === true;
  const visionFacts = await resolveSeoVisionFacts({
    designId: Number(designData.id || 0),
    imageUrl: designData.image_url,
    imageBuffer: options?.imageBuffer,
    imageMimeType: options?.imageMimeType,
    // Vision needs more time for complex/large reference images (e.g. an apparel-density
    // illustration with multiple animals + dense typography). 40s preview/default 60s
    // publish gives slow-but-working vision models a real chance instead of aborting
    // at 25s and forcing a model-fallback that won't necessarily be faster.
    timeoutMs: isPreviewMode ? 40000 : undefined,
  });
  if (!visionFacts || (!String(visionFacts.visibleText || "").trim() && !String(visionFacts.mainMotif || "").trim())) {
    throw new Error("Image SEO analysis unavailable right now. Retry later.");
  }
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
    recentMemory,
    designFacts,
  });
  const siblingTitleSignatures = (options?.siblingSeoRows || [])
    .map((row) => deps.normalizeSeoSignature(row?.title))
    .filter(Boolean);
  const siblingTagSignatures = (options?.siblingSeoRows || [])
    .flatMap((row) => Array.isArray(row?.tags) ? row.tags : safeJsonParse(row?.tags || "[]", []))
    .map((tag: unknown) => deps.normalizeSeoSignature(tag))
    .filter(Boolean);
  const buildPrompt = (repairOf?: unknown) => `You are a senior ecommerce SEO expert writing marketplace-native print-on-demand listings. Write high-conversion SEO that sounds like a real ${marketplacePolicy.marketplace} listing, not app metadata.
PRODUCT TYPE: ${productTypeLabel}
TARGET MARKETPLACE: ${marketplacePolicy.marketplace}

${buildSeoDesignFactsPromptBlock(designFacts)}

${buildSeoIntentPackPromptBlock(intentPack)}

${marketplacePolicy.prompt}

GLOBAL RULES:
- Use the actual artwork and visible text as the source of truth.
- Ignore internal filenames, upload labels, trend labels, niche labels, generated prompt text, app metadata, and pipeline labels. Base the listing only on the image, its visible text, and the marketplace/product constraints above.
- Prefer concrete image-derived buyer/search language over abstract placeholders like "design buyer", "identity shopper", "graphic design", "people with a sense of irony", or generic category filler.
- Infer the audience intelligently from the artwork and slogan. Use compact shopper phrases like "funny skunk aromatherapy shirt", "retired librarian humor mug", or "cottagecore animal graphic tee" instead of broad labels or literal scene inventory.
- Sound like a strong human marketplace listing, not a prompt response. Prefer concise retail language over broad adjectives and filler.
- Match the exact product type. Never use shirt, tee, hoodie, mug, sticker, poster, phone case, or hat language for the wrong product.
- Do not invent comfort, softness, fit, fabric, material, or construction claims unless they were explicitly provided. Stay image-led.
- Mention the exact visible slogan/text and the actual artwork concept naturally in title, description, or bullets. Do not invent a different slogan.
- Reuse the image-aware buyer/search phrases already provided, but do not make the listing sound like trend research or internal metadata.
- Avoid empty filler like "apparel", "merch", "trendy design", "perfect gift", "gift idea", "this hilarious", "ideal for anyone", "in your life", "standout look", or generic keyword salad.
- Avoid broad audience buckets like "enthusiasts", "lovers", and "fans" unless they are paired with a sharper noun phrase that shoppers would actually type.
- Never end the title with a dangling fragment like "gift for", "for", "with", or a trailing comma.
- Never write phrases like "built for X shoppers", "around the visible", "identity cue clear at a glance", or "without relying on generic trend wording".
- Bullet points must sound like finished marketplace bullets, not internal notes. Never write "main visible text hook", "buyer angle", "visual signal", "buyers with intent", or any other meta phrasing.
- Write complete marketplace-ready copy. No half-written titles, no abrupt endings, no placeholder phrasing.
- Keep the title and bullets keyword-smart, but descriptions should read like a real listing paragraph, not a keyword bucket.
- Do not claim fabric, cotton, softness, handmade production, shipping, price, discounts, or quality certifications unless provided above.
- Avoid exact duplicates of the recent catalog titles and duplicate-prone tags listed above.
- This listing is part of a sibling batch. Make its title and tags meaningfully different from sibling listings created from the same design.
- If a strong recipient or occasion is not obvious from the image, omit it instead of inventing one.
- Etsy quality target: readable title first, strongest long-tail phrase first, distinct non-repetitive tags, no keyword stuffing.
- Amazon quality target: retail title first, product type once, bullets that each add a different concrete reason to buy.
- Better examples of strong lead phrases: "funny skunk aromatherapy shirt", "retired librarian humor mug", "cottagecore tea party graphic tee".
- Bad lead phrases: "aromatherapy enthusiasts", "gift idea", "funny present", "unique apparel", "graphic design lovers".
${repairOf ? `\nREPAIR NOTE: Your previous draft was too generic, repetitive, malformed, unfinished, or not marketplace-native. Rewrite it using only the image/design facts above. Previous draft: ${JSON.stringify(repairOf).slice(0, 1200)}` : ""}

Return only valid JSON:
{ "title": string, "description": string, "bullet_points": string[5], "tags": string[${marketplacePolicy.tagCap}] }`;

  const normalizeSeo = (seoContent: { title?: unknown; description?: unknown; bullet_points?: unknown; tags?: unknown }) => normalizeSeoContentForListing(seoContent, {
    niche: designFacts.visionBuyerSignal || designFacts.visionToneHook || designFacts.visualDescription || productTypeLabel,
    nicheBranch: chooseSeoSourceText([
      ...(Array.isArray(designFacts.visionSearchPhrases) ? designFacts.visionSearchPhrases : []),
      designFacts.visionBuyerSignal,
      designFacts.visionToneHook,
      designFacts.visualDescription,
      productTypeLabel,
    ], 90) || productTypeLabel,
    productType: productTypeLabel,
    marketplace: marketplacePolicy.marketplace,
    tagCap: marketplacePolicy.tagCap,
    slogan: chooseSeoSourceText([
      designFacts.visionVisibleText,
      designFacts.visibleText,
    ], 90),
    style: designFacts.visionStyle || designFacts.style || "graphic",
    buyerPersona: designFacts.visionAudience || designFacts.visionGiftRecipient || designFacts.visionBuyerSignal || "",
    emotionalHook: designFacts.visionToneHook || designFacts.visionBuyerSignal || designFacts.visualDescription || "",
    giftingIntent: "",
    primaryAngle: designFacts.differentiationRole || "image-led",
    visualDescription: designFacts.visualDescription,
    creativeDirection: designFacts.visualDescription,
    compositionLayout: designFacts.compositionLayout,
    visualColors: designFacts.visionColors,
    visionBuyerSignal: designFacts.visionBuyerSignal,
    visionAudience: designFacts.visionAudience,
    visionGiftRecipient: designFacts.visionGiftRecipient,
    visionToneHook: designFacts.visionToneHook,
    buyerTruth: "",
    humorMechanism: "",
    purchaseReason: "",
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

  const collectWeakSeoReasons = (draft: any) => {
    const title = String(draft?.title || "").toLowerCase();
    const description = String(draft?.description || "").toLowerCase();
    const bullets = Array.isArray(draft?.bullet_points) ? draft.bullet_points.map((item: unknown) => String(item || "").toLowerCase()) : [];
    const tags = Array.isArray(draft?.tags) ? draft.tags.map((tag: unknown) => String(tag || "").toLowerCase()) : [];
    const reasons: string[] = [];
    const visibleTextKnown = String(designFacts.visibleText || "").trim().length > 0;
    if (!draft) reasons.push("empty draft");
    if (!String(draft?.title || "").trim()) reasons.push("missing title");
    if (!String(draft?.description || "").trim()) reasons.push("missing description");
    // Marketplace drafts must keep all five bullets. If normalization drops one,
    // repair or rotate models instead of passing incomplete listing copy.
    if (!Array.isArray(draft?.bullet_points) || draft.bullet_points.length !== 5) reasons.push("requires exactly 5 bullet points");
    if (!Array.isArray(draft?.tags) || draft.tags.length < marketplacePolicy.tagCap) reasons.push("missing tags");
    if (/^unisex\s+(?:t[-\s]?shirt|tee)\s+for\b/.test(title)) reasons.push("robotic title");
    if (/\b(?:gift for|for|with)\s*$/.test(title)) reasons.push("dangling title");
    if (/^(.+?)\s+\1\b/.test(title)) reasons.push("repeated title phrase");
    if (/\b(?:design buyer|identity shopper|graphic design|people with a sense of irony|people with)\b/.test(title)) reasons.push("generic title phrase");
    if (/\bgift shirt\b/.test(title)) reasons.push("weak title phrase");
    if (/\b(?:gift idea|perfect gift)\b/.test(title)) reasons.push("generic title tail");
    // Reject "lovers / enthusiasts / fans" only when it stands alone or pairs with a generic
    // filler word — but allow "dog lovers tee", "coffee lovers mug" etc, which ARE valid
    // long-tail buyer phrases. The dangling tail check below still kills it if it's the last word.
    if (/^\s*(?:enthusiasts?|lovers?|fans?)\b/i.test(title)) reasons.push("audience word leads title");
    if (/\b(?:enthusiasts?|lovers?|fans?)\s+(?:apparel|merch|gear|wear|stuff|items?|products?)\b/i.test(title)) reasons.push("audience word paired with generic noun");
    if (/^(?:enthusiasts?|lovers?|fans?)(?:\s+gift)?\s*$/i.test(title)) reasons.push("audience word dangling at end");
    if (title.length < 45) reasons.push("title too short");
    if (!/\b(?:shirt|tee|hoodie|mug|sticker|poster|case|hat|cap)\b/i.test(title)) reasons.push("missing product type");
    if (/\b(?:this hilarious|perfect gift|search-ready|trendy design|generic merch|identity cue clear at a glance|ideal for anyone|in your life|standout look|thoughtful and humorous present)\b/.test(description)) reasons.push("generic description filler");
    if (/\bbuilt for .+ shoppers around the visible\b/.test(description)) reasons.push("robotic description");
    if (/\b(?:humorous|funny)\s+for\s+.+\b/.test(description)) reasons.push("awkward description");
    if (/\bwithout relying on generic trend wording\b/.test(description)) reasons.push("template description tail");
    if (/\baround the visible\b/.test(description)) reasons.push("image-meta wording");
    if (/\b(?:strong fit for|works well as gift for|shaped for)\b/.test(description)) reasons.push("weak description phrasing");
    // Only reject the audience word in description if it stands alone or follows a stopword
    // (no noun in front). "Coffee lovers love this design" is fine; "for lovers everywhere" is not.
    if (/(?:^|[^a-z])(?:for|to|with|the|a|an|of)\s+(?:enthusiasts?|lovers?|fans?)\b/i.test(description)) reasons.push("description audience after stopword");
    // Same principle as bullets: only block specific verifiable fabric/care claims.
    // "comfortable" / "soft" / "breathable" alone are normal retail words sellers use.
    if (/\b(?:relaxed fit|classic fit|soft cotton|softness rating|100%\s*cotton|premium fabric|moisture[\s-]?wicking|machine washable|dishwasher safe)\b/i.test(description)) reasons.push("unsupported description claims");
    if (/\b(?:share a laugh|looking for a unique|it'?s the perfect top)\b/.test(description)) reasons.push("generic retail opener");
    // Medical and promotional claims are auto-rejected on BOTH marketplaces:
    //   - Etsy: medical claims can cause delisting (policy at etsy.com/legal/policy/medical-claims)
    //   - Amazon: explicit list of banned promotional + eco-friendly + medical terms
    // The marketplace param tells the helper to add the Amazon-only extras (bamboo/soy/eco).
    const marketplaceForClaim = marketplacePolicy.marketplace;
    if (containsBannedMarketplaceClaim(title, marketplaceForClaim)) reasons.push(`${marketplaceForClaim} banned claim in title`);
    if (containsBannedMarketplaceClaim(description, marketplaceForClaim)) reasons.push(`${marketplaceForClaim} banned claim in description`);
    if (bullets.some((bullet: string) => containsBannedMarketplaceClaim(bullet, marketplaceForClaim))) reasons.push(`${marketplaceForClaim} banned claim in bullets`);

    if (marketplacePolicy.marketplace === "amazon") {
      // Amazon Jan 2025 policy: non-stopword may not appear more than twice in the title.
      // This IS a real content issue (not a length one) — keep as reject so the model
      // gets a chance to rewrite without the duplicate.
      if (exceedsAmazonWordRepetition(title)) reasons.push("title word repeats >2x (Amazon Jan 2025 policy)");
      // Title length is a NORMALIZER concern (it clips to 125 chars). Don't reject pre-
      // normalize for length — that causes unnecessary model rotation. If after clipping
      // the title is still problematic, the empty-title or robotic-title checks will catch it.
    }
    // Etsy title/description length used to reject here; removed for the same reason.
    // The normalizer handles length, and downstream gates ("missing title", "title too
    // short" at <45 chars) catch real problems.
    if (bullets.some((bullet: string) => /\b(?:main visible text hook|buyers with .+ intent|product-correct|marketplace-specific|visual signal:|buyer angle:|artwork focus:|(?:giftable|wearable|graphic|cozy|coffee|laptop|family) (?:apparel|tee|t[-\s]?shirt|hoodie|mug|sticker|poster|gift|identity) angle)\b/i.test(bullet))) reasons.push("template bullets");
    // NOTE: bullet length and sentence-completeness used to be hard rejects here, but
    // they caused unnecessary model rotation. The normalizer's clipBulletToSentenceBoundary
    // already clips overlong bullets at the last complete sentence (or drops them if no
    // clean sentence fits). If after normalization we still have <4 bullets, the
    // "missing bullet points" gate catches it. Length is a normalizer concern, not a
    // model-rotation trigger — rotating on every long bullet wastes quota and time.
    if (bullets.some((bullet: string) => bullet.length > 185)) reasons.push("overlong bullet points");
    if (bullets.some((bullet: string) => !/[.!?]["']?\s*$/.test(String(bullet || "").trim()))) reasons.push("unfinished bullet points");
    if (bullets.some((bullet: string) => /\bdesigned for .+ buyers\b/.test(bullet))) reasons.push("robotic bullets");
    // Block ONLY specific verifiable fabric/care claims (Amazon will reject these without
    // a real material spec). General comfort words like "comfortable" / "soft" / "everyday
    // wear" are used by every real seller on both marketplaces — banning them rejects
    // almost every model output.
    if (bullets.some((bullet: string) => /\b(?:fits true to size|regular fit|classic fit|soft cotton|high-quality fabric|100%\s*cotton|moisture[\s-]?wicking|dishwasher safe|machine washable|breathable fabric)\b/i.test(bullet))) reasons.push("unsupported bullet claims");
    if (bullets.some((bullet: string) => /\bshows the phrase\b.+\bmain design hook\b/.test(bullet))) reasons.push("fallback bullet");
    if (bullets.some((bullet: string) => /\b(?:excellent and memorable gift|perfect for any|for anyone who)\b/.test(bullet))) reasons.push("generic bullets");
    if (bullets.some((bullet: string) => /\b(?:this design|this shirt|this mug|this hoodie)\s+is\s+(?:perfect|great)\b/.test(bullet))) reasons.push("template bullets");
    if (visibleTextKnown && bullets.some((bullet: string) => /\b(?:no text|wordless)\b/.test(bullet))) reasons.push("bullet contradicts visible text");
    if (tags.some((tag: string) => /\b(?:design buyer|artistic apparel|typography design|gift shirt|apparel merch|trendy design)\b/.test(tag))) reasons.push("generic tags");
    return reasons;
  };

  // Per-attempt timeout: preview = 45s, publish = 60s.
  // Raised from 30s/45s after live failure logs (May 2026) showed Gemma 4 models
  // legitimately needing 30-40 seconds during Google's busy periods. The old 30s
  // cap was killing valid in-flight responses (logs surface as "This operation
  // was aborted" — that's our AbortSignal firing, NOT a Google 504). With 45s
  // each model gets enough room to finish; the fallback chain only rotates on
  // real Google errors or quality-gate rejections, not on impatient clients.
  const perAttemptTimeoutMs = isPreviewMode ? 45000 : 60000;
  // Outer budget calculation (worst case, with 4 models in the user's list):
  //   vision (40s preview / 60s publish) + 4 models × 2 attempts (raw + repair) × per-attempt.
  //   Preview: 40 + 4 × 2 × 45 = 400s. Publish: 60 + 4 × 2 × 60 = 540s.
  // We give 420s preview and 600s publish so the pipeline always runs to
  // completion (or to an explicit "all models failed" error) instead of being
  // cut off mid-fallback by the outer timer.
  const outerTimeoutMs = isPreviewMode ? 420000 : 600000;

  let seo;
  try {
    seo = await callSeoGemini(async (ai) => {
      const seoModels = getStoredSeoTextModels();
      const requestSeo = async (promptText: string, modelName: string) => {
        const resp = await ai.models.generateContent({
          model: modelName,
          contents: [{ role: "user", parts: [{ text: promptText }] }],
          config: {
            responseMimeType: "application/json",
            // Each individual model call gets its OWN abortable budget so a slow
            // first model cannot starve the fallback list — that was the previous
            // bug that made multimodel "feel like" it didn't work.
            httpOptions: { timeout: perAttemptTimeoutMs },
            abortSignal: AbortSignal.timeout(perAttemptTimeoutMs),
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
      const modelErrors: string[] = [];

      // Transient Google-side errors that benefit from a same-model retry rather
      // than immediately rotating to a (possibly weaker) fallback model. These are
      // infra blips ("model warm-up" 504s, brief 500 INTERNAL spikes) where the
      // exact same call usually succeeds on the immediate retry. Quality
      // rejections are NOT included here — if a model produced bad content once,
      // a same-model retry typically produces equally bad content.
      const TRANSIENT_GEMINI_ERROR =
        /(?:\b504\b|\b500\b|INTERNAL|DEADLINE_EXCEEDED|deadline expired|internal error|temporary server error|UNAVAILABLE|503)/i;

      // One model attempt = raw call → if quality-rejected, repair call → normalize
      // → final quality gate. Extracted so a transient-error retry below can rerun
      // the whole attempt without duplicating the body.
      const runOneAttempt = async (
        modelName: string,
      ): Promise<
        | { kind: "success"; normalized: any }
        | { kind: "quality-reject"; reason: string; stage: "raw" | "normalized"; rawBulletCount?: number; normalizedBulletCount?: number }
        | { kind: "thrown"; error: any }
      > => {
        try {
          let parsed = await requestSeo(buildPrompt(), modelName);
          let weakReasons = collectWeakSeoReasons(parsed);
          if (weakReasons.length > 0) {
            const repaired = await requestSeo(
              buildPrompt({ reasons: weakReasons, draft: parsed || { error: "empty or malformed JSON" } }),
              modelName,
            );
            if (repaired) {
              parsed = repaired;
              weakReasons = collectWeakSeoReasons(parsed);
            }
          }
          if (weakReasons.length > 0) {
            return { kind: "quality-reject", reason: weakReasons.join(", "), stage: "raw" };
          }
          const normalized = normalizeSeo(parsed);
          const normalizedWeakReasons = collectWeakSeoReasons(normalized);
          if (normalizedWeakReasons.length > 0) {
            const rawBulletCount = Array.isArray((parsed as any)?.bullet_points) ? (parsed as any).bullet_points.length : 0;
            const normalizedBulletCount = (normalized as any)?.bullet_points?.length ?? 0;
            return {
              kind: "quality-reject",
              reason: normalizedWeakReasons.join(", "),
              stage: "normalized",
              rawBulletCount,
              normalizedBulletCount,
            };
          }
          return { kind: "success", normalized };
        } catch (error: any) {
          return { kind: "thrown", error };
        }
      };

      for (const modelName of seoModels) {
        let result = await runOneAttempt(modelName);

        // If the throw was a transient Google-side error, give the SAME model one
        // more chance before falling through to a weaker model. This is the fix
        // for the "all 4 models hit 504/500 in the same minute" pattern that
        // surfaced as a 500 in the UI.
        if (result.kind === "thrown") {
          const message = String(result.error?.message || result.error);
          if (TRANSIENT_GEMINI_ERROR.test(message)) {
            log(
              "info",
              "PRINTIFY_SEO",
              `${modelName} transient error for design ${designData.id}, retrying once: ${message.slice(0, 120)}`,
            );
            result = await runOneAttempt(modelName);
          }
        }

        if (result.kind === "success") {
          return result.normalized;
        }
        if (result.kind === "quality-reject") {
          if (result.stage === "normalized") {
            log(
              "warn",
              "PRINTIFY_SEO",
              `${modelName} normalized draft rejected for design ${designData.id}: ${result.reason} (raw bullets=${result.rawBulletCount}, kept=${result.normalizedBulletCount})`,
            );
            modelErrors.push(`${modelName}: normalized draft rejected (${result.reason})`);
          } else {
            log("warn", "PRINTIFY_SEO", `${modelName} rejected for design ${designData.id}: ${result.reason}`);
            modelErrors.push(`${modelName}: weak draft (${result.reason})`);
          }
          continue;
        }
        // kind === "thrown" — either the original throw was non-transient, or the
        // transient retry also failed. Either way, log + try the next model.
        const message = String(result.error?.message || result.error);
        log("warn", "PRINTIFY_SEO", `${modelName} threw for design ${designData.id}: ${message.slice(0, 200)}`);
        modelErrors.push(`${modelName}: ${message}`);
      }

      throw new Error(modelErrors[modelErrors.length - 1] || "High-quality SEO draft unavailable right now. Retry later.");
    }, 0, { timeoutMs: outerTimeoutMs });
  } catch (error: any) {
    const message = String(error?.message || error);
    log("warn", "PRINTIFY_SEO", `Gemini SEO failed without fallback: ${message}`);
    throw new Error(message || "High-quality SEO draft unavailable right now. Retry later.");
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
