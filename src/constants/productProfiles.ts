export type ProductTypeId =
  | "t-shirt"
  | "hoodie"
  | "mug"
  | "sticker"
  | "poster"
  | "phone-case"
  | "hat"
  | "kids-t-shirt";

export type ProductProfile = {
  id: ProductTypeId;
  label: string;
  singularLabel: string;
  marketLabel: string;
  searchExample: string;
  trendResearchFocus: string;
  keywordFitGuidance: string;
  designGoal: string;
  visualGuidance: string;
  copyGuidance: string;
  seoGuidance: string;
  // Concrete shape/length rule for slogans on this product. Used by the
  // brief and idea stages to adapt slogans to the product's reading context
  // (mug = read while drinking coffee, t-shirt = identity statement read
  // across a room, poster = decoration with visual emphasis, etc.). Adding
  // this lets the same brief produce DIFFERENT slogans for different
  // products instead of one generic line that fits none of them well.
  sloganShape: string;
  // Brief-stage angle hint: which formula families from phraseFormulas.ts
  // tend to convert best on THIS product. Not enforced — just a nudge so
  // the brief stage knows which shapes to anchor to first.
  briefAngleHint: string;
};

const PRODUCT_PROFILES: Record<ProductTypeId, ProductProfile> = {
  "t-shirt": {
    id: "t-shirt",
    label: "T-Shirts",
    singularLabel: "T-Shirt",
    marketLabel: "t-shirts",
    searchExample: "retro gaming",
    trendResearchFocus: "buyer-ready apparel niches with strong identity, humor, gifting, and wearable chest-print potential",
    keywordFitGuidance: "Favor wearable shopper phrases, buyer identity, gift recipients, and hobby or lifestyle wording that feels natural on apparel.",
    designGoal: "a premium wearable apparel graphic",
    visualGuidance: "Use a centered chest-print composition with strong hierarchy, clear slogan readability, and shirt-ready balance.",
    copyGuidance: "Prefer natural wearable phrasing over literal SEO gift wording. The final concept should feel like something someone would proudly wear.",
    seoGuidance: "Lead with the niche and buyer angle, then keep the title readable and apparel-friendly.",
    sloganShape: "Identity statement, 4-7 words. Reads from across a room. Buyer wears it because it signals WHO THEY ARE to people they know.",
    briefAngleHint: "Lean on identity-led formulas: deadpan_identity, specific_truth_twist, two_truths_tension, insider_phrase. Crossover/intersection works strongly.",
  },
  hoodie: {
    id: "hoodie",
    label: "Hoodies",
    singularLabel: "Hoodie",
    marketLabel: "hoodies",
    searchExample: "college pride",
    trendResearchFocus: "comfort-first lifestyle niches with bold identity, cozy gifting, and larger front-print hoodie appeal",
    keywordFitGuidance: "Favor cozy, bold, identity-led phrases that feel strong from a distance and work for front-of-hoodie graphics.",
    designGoal: "a bold front-of-hoodie graphic",
    visualGuidance: "Keep the composition bold, readable, and slightly chunkier than a t-shirt design so it holds up on a hoodie front.",
    copyGuidance: "Prefer strong, comforting, wearable language with clear identity or humor.",
    seoGuidance: "Use hoodie-specific shopper phrasing with gift, cozy, and identity intent where relevant.",
    sloganShape: "Bold identity or tribe statement, 3-6 words. Reads from a distance. Slightly heftier word weight than a t-shirt — the canvas is bigger, the buyer is more committed.",
    briefAngleHint: "Lean on tribe/identity formulas: deadpan_identity, micro_local, insider_phrase. College/team/place pride lands hard.",
  },
  mug: {
    id: "mug",
    label: "Mugs",
    singularLabel: "Mug",
    marketLabel: "mugs",
    searchExample: "office humor",
    trendResearchFocus: "giftable desk-and-home niches with concise humor, recipient intent, and daily-use appeal",
    keywordFitGuidance: "Favor short, punchy, gift-friendly buyer phrases that work for a desk, kitchen, or morning-routine context.",
    designGoal: "a premium mug graphic",
    visualGuidance: "Keep the design simpler and bolder, with strong readability at arm's length and wrap-friendly composition.",
    copyGuidance: "Prefer concise, giftable, everyday language rather than long wearable slogans.",
    seoGuidance: "Use recipient, desk, coffee, home, and gift angles when they fit the niche.",
    sloganShape: "Witty one-liner, 3-6 words. Read while drinking coffee in 2 seconds. Punchy, gift-readable, makes the recipient smile every morning.",
    briefAngleHint: "Lean on humor / one-liner formulas: brutal_honest, deadpan_identity, gift_recipient_pov, hyper_specific_moment. Avoid long identity statements — wrong canvas.",
  },
  sticker: {
    id: "sticker",
    label: "Stickers",
    singularLabel: "Sticker",
    marketLabel: "stickers",
    searchExample: "cute pet art",
    trendResearchFocus: "high-clarity visual niches with playful identity, fandom-safe humor, and die-cut sticker potential",
    keywordFitGuidance: "Favor punchy, collectible, laptop-friendly, water-bottle-friendly phrases with clear identity or playful humor.",
    designGoal: "a premium die-cut sticker graphic",
    visualGuidance: "Keep the silhouette clean, the wording short, and the art punchy enough for a small sticker surface.",
    copyGuidance: "Prefer playful, punchy phrasing over long slogans.",
    seoGuidance: "Use collectible, laptop, water bottle, planner, and gift language when it fits.",
    sloganShape: "Tiny phrase, 2-4 words OR pure visual with no text. Reads at thumbnail and at sticker scale. Often visual-led with playful character work.",
    briefAngleHint: "Lean on visual + tiny-phrase formulas: cute_plus_truth, deadpan_identity, hyper_specific_moment. Visual-only concepts often outsell text on stickers.",
  },
  poster: {
    id: "poster",
    label: "Posters",
    singularLabel: "Poster",
    marketLabel: "posters",
    searchExample: "vintage travel",
    trendResearchFocus: "wall-art niches with strong aesthetic identity, collector intent, and frame-worthy display appeal",
    keywordFitGuidance: "Favor aesthetic, room-decor, collector, and statement-piece phrases that still feel buyer-readable.",
    designGoal: "a premium poster design",
    visualGuidance: "Allow a little more illustration depth and scene-building than apparel, but keep the composition commercially clear.",
    copyGuidance: "Prefer aesthetic, room-ready, statement-friendly phrasing with clear buyer intent.",
    seoGuidance: "Use decor, wall art, room aesthetic, and gift language naturally.",
    sloganShape: "Visual-led with optional short headline (0-5 words). The art carries the value, not the slogan. Frame-worthy composition over witty wording.",
    briefAngleHint: "Lean on visual / decoration formulas: micro_local, cute_plus_truth, hyper_specific_moment. Wall-art buyers shop for the IMAGE — keep text minimal or absent.",
  },
  "phone-case": {
    id: "phone-case",
    label: "Phone Cases",
    singularLabel: "Phone Case",
    marketLabel: "phone cases",
    searchExample: "girly coquette bows",
    trendResearchFocus: "accessory-first niches with style identity, giftability, repeat-view readability, and vertical phone-case appeal",
    keywordFitGuidance: "Favor style, aesthetic, identity, and gifting phrases that make sense on a phone case rather than a wearable shirt slogan.",
    designGoal: "a premium phone case design",
    visualGuidance: "Use a vertical composition, keep key elements clear around a camera cutout zone, and avoid overloading the surface with long text.",
    copyGuidance: "Prefer concise, stylish, accessory-friendly wording and visual hooks over long wearable slogans.",
    seoGuidance: "Use style, aesthetic, accessory, gift, and personalization-adjacent language when relevant.",
    sloganShape: "Visual-first or 1-3 word phrase. The buyer sees this 100x a day — must hold up to repeat viewing. Aesthetic wins over wit.",
    briefAngleHint: "Lean on aesthetic formulas: cute_plus_truth, micro_local, deadpan_identity. Pure visual concepts often win — text is optional.",
  },
  hat: {
    id: "hat",
    label: "Hats",
    singularLabel: "Hat",
    marketLabel: "hats",
    searchExample: "lake life dad",
    trendResearchFocus: "front-of-hat niches with ultra-clear identity, short wording, and patch-or-embroidery-ready appeal",
    keywordFitGuidance: "Favor short, punchy, identity-led buyer phrases that work on a small front-of-hat canvas.",
    designGoal: "a premium hat-front graphic",
    visualGuidance: "Keep the design very simple, bold, and embroidery-or-patch friendly with minimal wording.",
    copyGuidance: "Prefer extremely concise, confident phrasing that still feels human and wearable.",
    seoGuidance: "Use hat, cap, dad hat, trucker, gift, and lifestyle language when it fits.",
    sloganShape: "Ultra-short, 1-4 words. Embroidery-friendly. Confident identity declaration that fits a tiny front-of-hat canvas.",
    briefAngleHint: "Lean on micro_local and deadpan_identity formulas. Town names, lake names, profession × hobby short crossovers all win on hats.",
  },
  "kids-t-shirt": {
    id: "kids-t-shirt",
    label: "Kids T-Shirts",
    singularLabel: "Kids T-Shirt",
    marketLabel: "kids t-shirts",
    searchExample: "dinosaur birthday kid",
    trendResearchFocus: "kid-safe niches with playful gifting, birthday/occasion appeal, and parent-friendly buyer clarity",
    keywordFitGuidance: "Favor playful, age-appropriate, parent-friendly phrases with gifting or occasion intent and easy clarity.",
    designGoal: "a premium kids apparel graphic",
    visualGuidance: "Keep the composition playful, bright, simple, and easy for parents to understand at a glance.",
    copyGuidance: "Prefer fun, age-appropriate, parent-approved phrasing instead of edgy adult humor.",
    seoGuidance: "Use kids, toddler, youth, birthday, school, and gift language carefully when relevant.",
    sloganShape: "Playful, 2-5 words OR pure illustration. Parent-readable. Bright, friendly, no edgy adult humor or self-own jokes.",
    briefAngleHint: "Lean on cute_plus_truth (without the adult-truth half), hyper_specific_moment, deadpan_identity (kid-friendly). Avoid brutal_honest, two_truths_tension, profession-burnout — wrong audience.",
  },
};

const PRODUCT_TYPE_ALIASES: Record<string, ProductTypeId> = {
  "t-shirt": "t-shirt",
  "unisex t-shirt": "t-shirt",
  "unisex tee": "t-shirt",
  "t shirts": "t-shirt",
  "t-shirts": "t-shirt",
  tee: "t-shirt",
  tees: "t-shirt",
  shirt: "t-shirt",
  shirts: "t-shirt",
  hoodie: "hoodie",
  hoodies: "hoodie",
  "pullover hoodie": "hoodie",
  mug: "mug",
  mugs: "mug",
  "ceramic mug": "mug",
  sticker: "sticker",
  stickers: "sticker",
  poster: "poster",
  posters: "poster",
  "phone case": "phone-case",
  "phone cases": "phone-case",
  "phone-case": "phone-case",
  "phone-cases": "phone-case",
  case: "phone-case",
  cases: "phone-case",
  hat: "hat",
  hats: "hat",
  cap: "hat",
  caps: "hat",
  "kids t-shirt": "kids-t-shirt",
  "kids t-shirts": "kids-t-shirt",
  "kids tee": "kids-t-shirt",
  "kids tees": "kids-t-shirt",
  "kids shirt": "kids-t-shirt",
  "kids shirts": "kids-t-shirt",
  youth: "kids-t-shirt",
};

export const PRODUCT_TYPE_OPTIONS = (Object.values(PRODUCT_PROFILES) as ProductProfile[]).map((profile) => ({
  value: profile.id,
  label: profile.label,
}));

export function normalizeProductType(value: string | null | undefined): ProductTypeId {
  const raw = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[_]+/g, "-")
    .replace(/\s+/g, " ");

  if ((raw as ProductTypeId) in PRODUCT_PROFILES) {
    return raw as ProductTypeId;
  }

  return PRODUCT_TYPE_ALIASES[raw] || "t-shirt";
}

export function getProductProfile(value: string | null | undefined): ProductProfile {
  return PRODUCT_PROFILES[normalizeProductType(value)];
}
