import { safeJsonParse } from "../utils.ts";
import { normalizeProductType, getProductProfile } from "../../src/constants/productProfiles.ts";
import { styleNames } from "../../src/constants/styleGuide.ts";
import type {
  TrendBriefInput,
  TrendMerchBrief,
  TrendMerchBriefSourceMode,
  TrendMerchBriefState,
} from "./types.ts";

const BUYER_ROLE_TERMS = [
  "mom",
  "moms",
  "dad",
  "dads",
  "nana",
  "nanas",
  "grandma",
  "grandmas",
  "grandpa",
  "grandpas",
  "teacher",
  "teachers",
  "nurse",
  "nurses",
  "wife",
  "wives",
  "husband",
  "husbands",
  "retired",
  "retiree",
  "gamer",
  "gamers",
  "player",
  "players",
  "dog",
  "dogs",
  "cat",
  "cats",
  "owner",
  "owners",
  "lover",
  "lovers",
] as const;

const CORE_NOISE_TERMS = [
  "life",
  "era",
  "club",
  "crew",
  "team",
  "tribe",
  "society",
  "community",
  "vibes",
  "vibe",
  "aesthetic",
  "style",
  "obsessed",
  "obsession",
  "funny",
  "gift",
  "gifts",
  "retro",
  "vintage",
  "official",
  "responsibly",
  "because",
  "please",
  "powered",
  "lover",
  "lovers",
  "for",
  "the",
  "and",
  "with",
  "my",
  "our",
  "your",
  "favorite",
  "weekend",
  "daily",
  "nightly",
  "off",
  "duty",
  "on",
  "duty",
  "wife",
  "wives",
  "husband",
  "husbands",
] as const;

const GENERIC_VISUAL_TERMS = [
  "good design",
  "clean design",
  "nice colors",
  "aesthetic art",
  "merch-ready",
  "wearable design",
] as const;

const COMPOUND_BUYER_ROLES = [
  "dog mom", "dog dad", "dog owner", "dog lover",
  "cat mom", "cat dad", "cat owner", "cat lover",
  "pet parent", "pet owner", "pet lover",
  "coffee lover", "book lover", "wine lover", "plant mom", "plant dad",
  "boy mom", "girl mom", "soccer mom", "hockey mom",
  "gym rat", "fitness enthusiast",
  "new mom", "new dad", "expecting mom", "expecting dad",
] as const;

// Phase 1.3 — validation rules derived from the broken DB strings we found:
// "primarily likely women retireds", "of teenagers who moms",
// "individuals who actively", "librarians or their retireds",
// "hobbyist or professional lovers", "new grandparents or",
// "hobbyist photographers of"
const CORE_BUYER_WORLD_INVALID_PATTERNS: ReadonlyArray<{ id: string; pattern: RegExp }> = [
  { id: "starts_with_adverb", pattern: /^(?:primarily|likely|typically|actively|regularly|usually|mostly|generally|absolutely|literally)\b/i },
  { id: "contains_relative_clause", pattern: /\b(?:who|that|which)\b/i },
  { id: "contains_connector_phrase", pattern: /\b(?:or their|of the|of a)\b/i },
  { id: "vague_persona_template", pattern: /\b(?:individuals|hobbyist|enthusiasts?)\s+(?:or|who|of)\b/i },
  { id: "broken_pluralization", pattern: /\bretireds\b/i },
  { id: "fragment_of_clause", pattern: /^of\s+\w+\s+(?:who|or|that)\b/i },
  { id: "trailing_or_of", pattern: /\b(?:or|of)\s*$/i },
];

export function validateCoreBuyerWorld(value: any): { ok: boolean; reason?: string } {
  const text = normalizeText(value);
  if (!text) return { ok: false, reason: "empty" };

  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return { ok: false, reason: "empty" };
  if (words.length > 12) return { ok: false, reason: "too_long" };

  for (const { id, pattern } of CORE_BUYER_WORLD_INVALID_PATTERNS) {
    if (pattern.test(text)) return { ok: false, reason: id };
  }

  return { ok: true };
}

const TOPIC_RELATIVE_CLAUSE_SPLIT = /\s+(?:who|that|which)\s+/i;
const TOPIC_VERB_PHRASE_OPENERS = [
  "fueled", "powered", "running", "runs", "captures", "captured",
  "judges", "judging", "judged", "spends", "spending", "spent",
  "prefers", "preferring", "preferred", "kneads", "kneading", "kneaded",
  "shushes", "shushing", "shushed", "coordinates", "coordinating", "coordinated",
  "brews", "brewing", "brewed", "saves", "saving", "saved",
  "believes", "believing", "believed", "rediscovering", "rediscovers",
  "out-hikes", "outhikes",
];
const TOPIC_VERB_PHRASE_SPLIT = new RegExp(`\\s+(?:${TOPIC_VERB_PHRASE_OPENERS.join("|")})\\s+`, "i");

// Phase 1.4 — extract the noun-phrase head of a sentence-shaped topic.
// "Retired Nurse who prefers plants over people" -> "retired nurse".
// Exported so the brief-matching layer (generation.ts) can compare AI's
// shortened heads against full sentence-like inputs.
export function deriveTopicFirstCoreBuyerWorld(topic: string): string {
  const cleanTopic = normalizeText(topic);
  if (!cleanTopic) return "";
  const beforeRelative = cleanTopic.split(TOPIC_RELATIVE_CLAUSE_SPLIT)[0];
  const beforeVerb = beforeRelative.split(TOPIC_VERB_PHRASE_SPLIT)[0];
  return normalizeText(beforeVerb).toLowerCase();
}

// Phase 1.6 — content-quality poison detection.
// Even when scoreTrendMerchBrief() is high (>= 0.42), the brief can still
// contain template strings the model regurgitated, e.g.:
//   "insider truth only retired nurses would text a friend about"
// These come from buildFallbackTrendMerchBrief()'s humorAngles defaults
// (see fallback templates above). When AI brief content matches these
// templates, the brief should be demoted to "fallback" so the retry path
// fires and the UI tells the truth.
const FALLBACK_HUMOR_TEMPLATE_PREFIXES = [
  "insider truth only ",
  "self-own about the daily reality",
  "dry honesty about what",
  "intersection crossover:",
  "profession-burnout or hobby-money punchline",
] as const;

function arrayContainsFallbackHumorTemplate(values: any): boolean {
  if (!Array.isArray(values)) return false;
  for (const value of values) {
    const text = String(value || "").toLowerCase().trim();
    if (!text) continue;
    if (FALLBACK_HUMOR_TEMPLATE_PREFIXES.some((prefix) => text.startsWith(prefix))) return true;
  }
  return false;
}

export function detectPoisonedBriefContent(brief: {
  coreBuyerWorld?: string;
  humorAngles?: string[];
  insiderJokes?: string[];
}): { poisoned: boolean; reason?: string } {
  if (!validateCoreBuyerWorld(brief?.coreBuyerWorld).ok) {
    return { poisoned: true, reason: "invalid_core_buyer_world" };
  }
  if (arrayContainsFallbackHumorTemplate(brief?.humorAngles)) {
    return { poisoned: true, reason: "fallback_template_humor_angles" };
  }
  if (arrayContainsFallbackHumorTemplate(brief?.insiderJokes)) {
    return { poisoned: true, reason: "fallback_template_insider_jokes" };
  }
  return { poisoned: false };
}

export function normalizeText(value: any) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

export function normalizeRecommendedStyle(value: any) {
  const normalized = normalizeText(value);
  if (!normalized) return undefined;
  const exact = styleNames.find((style) => style === normalized);
  if (exact) return exact;
  const caseInsensitive = styleNames.find((style) => style.toLowerCase() === normalized.toLowerCase());
  return caseInsensitive || undefined;
}

export function normalizeList(values: any, limit = 6) {
  const raw = Array.isArray(values)
    ? values
    : typeof values === "string"
      ? values.split(/[\n,;|]+/)
      : [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const entry of raw) {
    const item = normalizeText(entry);
    if (!item) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(item);
    if (normalized.length >= limit) break;
  }
  return normalized;
}

export function normalizeBriefArray(values: any, fallback: string[] = [], limit = 6) {
  const merged = [...normalizeList(values, limit), ...fallback];
  return normalizeList(merged, limit);
}

function toWordTokens(value: string) {
  return normalizeText(value)
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.replace(/[^a-z0-9-]/g, "").trim())
    .filter(Boolean);
}

function extractBuyerRoles(topic: string, buyerPersona: string) {
  const combined = normalizeText(`${topic} ${buyerPersona}`).toLowerCase();
  const roles: string[] = [];

  for (const compound of COMPOUND_BUYER_ROLES) {
    if (combined.includes(compound) && !roles.includes(compound)) {
      roles.push(compound);
    }
    if (roles.length >= 4) break;
  }

  const tokens = [...toWordTokens(topic), ...toWordTokens(buyerPersona)];
  for (const token of tokens) {
    if (BUYER_ROLE_TERMS.includes(token as any)) {
      const alreadyCovered = roles.some((role) => role.includes(token));
      if (!alreadyCovered && !roles.includes(token)) {
        roles.push(token);
      }
    }
    if (roles.length >= 4) break;
  }

  return normalizeList(roles, 4);
}

function singularizeRole(role: string) {
  const normalized = normalizeText(role).toLowerCase();
  if (!normalized) return "";
  if (normalized === "moms") return "mom";
  if (normalized === "dads") return "dad";
  if (normalized === "grandmas") return "grandma";
  if (normalized === "grandpas") return "grandpa";
  if (normalized === "teachers") return "teacher";
  if (normalized === "nurses") return "nurse";
  if (normalized === "wives") return "wife";
  if (normalized === "husbands") return "husband";
  if (normalized === "gamers") return "gamer";
  if (normalized === "players") return "player";
  if (normalized.endsWith("s")) return normalized.slice(0, -1);
  return normalized;
}

function pluralizeRole(role: string) {
  const normalized = singularizeRole(role);
  if (!normalized) return "";
  if (normalized === "mom") return "moms";
  if (normalized === "dad") return "dads";
  if (normalized === "grandma") return "grandmas";
  if (normalized === "grandpa") return "grandpas";
  if (normalized === "teacher") return "teachers";
  if (normalized === "nurse") return "nurses";
  if (normalized === "wife") return "wives";
  if (normalized === "husband") return "husbands";
  if (normalized === "gamer") return "gamers";
  if (normalized === "player") return "players";
  if (normalized.endsWith("s")) return normalized;
  return `${normalized}s`;
}

function extractCoreWorldTokens(topic: string, buyerPersona: string) {
  const buyerTokens = toWordTokens(buyerPersona).filter((token) => !CORE_NOISE_TERMS.includes(token as any));
  const topicTokens = toWordTokens(topic).filter((token) => !CORE_NOISE_TERMS.includes(token as any));
  const withoutRoles = [...buyerTokens, ...topicTokens].filter((token) => !BUYER_ROLE_TERMS.includes(token as any));
  const unique = normalizeList(withoutRoles, 4).map((token) => token.toLowerCase());
  return unique;
}

// Phase 1.4 — topic-first extractor.
// Old behavior used persona word-salad ("primarily likely women retireds").
// New order: topic-head (relative clauses + verb phrases stripped) ->
// rolePlural alone -> normalized topic -> role. Each step is validated by
// validateCoreBuyerWorld so we never return shapes we know are broken.
// Signature is unchanged so every existing call site keeps working.
function deriveCoreBuyerWorld(topic: string, buyerPersona: string, buyerRoles: string[]) {
  const role = buyerRoles[0] ? pluralizeRole(buyerRoles[0]) : "";

  const topicFirst = deriveTopicFirstCoreBuyerWorld(topic);
  if (topicFirst && validateCoreBuyerWorld(topicFirst).ok) return topicFirst;

  if (role && validateCoreBuyerWorld(role).ok) return role;

  const fallbackTopic = normalizeText(topic).toLowerCase();
  if (fallbackTopic && validateCoreBuyerWorld(fallbackTopic).ok) return fallbackTopic;

  // Absolute last resort: prefer rolePlural (always a clean noun phrase) over
  // raw persona blurbs. We accept that rolePlural may be empty when the topic
  // truly carries no role signal — callers already handle empty coreBuyerWorld.
  return role || fallbackTopic || normalizeText(buyerPersona) || normalizeText(topic);
}

export function extractSignalHighlights(signalBreakdown: any) {
  const parsed = typeof signalBreakdown === "string"
    ? safeJsonParse(signalBreakdown, {})
    : (signalBreakdown || {});
  if (!parsed || typeof parsed !== "object") return [];
  return Object.entries(parsed)
    .map(([key, value]) => {
      const text = normalizeText(value);
      if (!text) return "";
      const label = key.replace(/_/g, " ");
      return `${label}: ${text}`;
    })
    .filter(Boolean)
    .slice(0, 5);
}

export function summarizeDeepDiveEvidence(value: any) {
  const parsed = typeof value === "string" ? safeJsonParse(value, value) : value;
  if (!parsed) return "";
  if (typeof parsed === "string") return normalizeText(parsed).slice(0, 800);
  if (typeof parsed !== "object") return "";
  return normalizeText(
    [
      parsed.amazon,
      parsed.etsy,
      parsed.social,
      parsed.google_trends,
      parsed.source_proof,
    ].filter(Boolean).join(" | "),
  ).slice(0, 900);
}

export function summarizeVisualGuide(value: any) {
  const parsed = typeof value === "string" ? safeJsonParse(value, value) : value;
  if (!parsed) return "";
  if (typeof parsed === "string") return normalizeText(parsed).slice(0, 400);
  if (typeof parsed !== "object") return "";
  return normalizeText(
    [
      parsed.overall_vibe ? `Vibe: ${parsed.overall_vibe}` : "",
      parsed.typography ? `Typography: ${parsed.typography}` : "",
      parsed.colors ? `Colors: ${Array.isArray(parsed.colors) ? parsed.colors.join(", ") : parsed.colors}` : "",
      parsed.composition ? `Composition: ${parsed.composition}` : "",
      parsed.graphics ? `Graphics: ${parsed.graphics}` : "",
    ].filter(Boolean).join(" | "),
  ).slice(0, 500);
}

export function extractWinningPatternLines(value: any, limit = 6) {
  const parsed = typeof value === "string" ? safeJsonParse(value, value) : value;
  if (!parsed) return [];
  if (typeof parsed === "string") return normalizeList(parsed.split(/\n+/), limit);

  const rawItems = Array.isArray(parsed) ? parsed : [parsed];
  const lines = rawItems.flatMap((pattern: any) => {
    if (!pattern || typeof pattern !== "object") {
      const text = normalizeText(pattern);
      return text ? [text] : [];
    }

    const name = normalizeText(pattern.pattern_name || pattern.patternName);
    const description = normalizeText(pattern.description);
    const evidence = normalizeText(pattern.evidence);
    return [
      normalizeText([name, description].filter(Boolean).join(": ")),
      evidence,
    ].filter(Boolean);
  });

  return normalizeList(lines, limit);
}

export function deriveRecommendedStyle(input: TrendBriefInput, visualGuideText: string, coreBuyerWorld: string) {
  const combined = normalizeText(`${visualGuideText} ${input.topic} ${input.buyer_persona} ${coreBuyerWorld}`).toLowerCase();
  if (!combined) return undefined;

  if (/(camp|hiking|hiker|trail|mountain|outdoor|national park|topographic|contour|gear|park ranger|fishing|angler|overland|summit)/i.test(combined)) {
    return "Gorpcore Utility";
  }
  if (/(tarot|celestial|moon phase|moon|star map|witchy|witch|oracle|mystic|mystical|astrology|cosmic|bookish|introvert reader|crystal)/i.test(combined)) {
    return "Tarot Card";
  }
  if (/(bootleg|tour tee|concert tee|magazine collage|photo collage|dramatic identity|tech nostalgia|floppy disk|retro tech|90s|1990s|vhs|cassette|arcade|internet nostalgia)/i.test(combined)) {
    return "90s Bootleg";
  }
  if (/(wavy retro|groovy teacher|groovy nurse|retro teacher|retro nurse|positive retro|sunshine era|happy vibes|feel good retro|daisy retro)/i.test(combined)) {
    return "70s Wavy Retro";
  }
  if (/(mascot|coffee club|sleep deprived|spooky cute|gym rat|cultish|monster club|playful badge|rubber hose|team spirit|chaos goblin)/i.test(combined)) {
    return "Vintage Mascot";
  }
  if (/(hand drawn|hand-drawn|sketch|doodle|inked|imperfect|zine|notebook)/i.test(combined)) return "Hand-Drawn Imperfect";
  if (/(y2k|pixel|chrome|holographic|internet|cyber|loading bar|bubble letter)/i.test(combined)) return "Y2K Nostalgia";
  if (/(botanical|floral|wildflower|lavender|sunflower|eucalyptus|boho)/i.test(combined)) return "Boho Wildflower";
  if (/(cottage|woodland|mushroom|fern|storybook|fairy)/i.test(combined)) return "Cottagecore";
  if (/(retro sunrise|sunrise|adventure|silhouette|national park poster)/i.test(combined)) return "Retro Sunrise";
  if (/(distressed|vintage|worn|washed|badge|crest|athletic|collegiate)/i.test(combined)) return "Vintage Distressed";
  if (/(continuous line|line art|minimal line|elegant line)/i.test(combined)) return "Line Art";
  if (/(comic|halftone|pop art|bold graphic)/i.test(combined)) return "Pop Art";
  if (/(typography|word art|lettering|text-first|statement)/i.test(combined)) return "Typographic";

  if (/(dog|cat|pet|animal|paw|rescue|puppy|kitten|fur baby|pet parent)/i.test(combined)) return "Vintage Mascot";
  if (/(gym|fitness|workout|muscle|gains|lift|crossfit|bodybuilding|running|marathon|athlete)/i.test(combined)) return "Bold Retro";
  if (/(music|band|guitar|drum|vinyl|record|concert|dj|rap|hip hop|punk|metal)/i.test(combined)) return "90s Bootleg";
  if (/(car|truck|automotive|mechanic|racing|jdm|drift|classic car|hot rod|motorcycle|biker)/i.test(combined)) return "Bold Retro";
  if (/(cook|chef|baking|kitchen|food|bbq|grill|recipe|baker|pizza)/i.test(combined)) return "Vintage Mascot";
  if (/(garden|plant|succulent|cactus|farming|ranch|homestead|greenhouse)/i.test(combined)) return "Boho Wildflower";
  if (/(craft|knitting|crochet|sewing|quilting|diy|maker|woodworking)/i.test(combined)) return "Hand-Drawn Imperfect";
  if (/(sports|football|baseball|basketball|soccer|hockey|tennis|golf|softball|volleyball)/i.test(combined)) return "Bold Retro";
  if (/(parent|toddler|newborn|baby|motherhood|fatherhood|pregnant|expecting)/i.test(combined)) return "70s Wavy Retro";
  if (/(science|chemistry|biology|physics|engineer|programming|developer|coder|data|math)/i.test(combined)) return "Clean Typography";
  if (/(wine|beer|cocktail|whiskey|bourbon|drinking|brunch|happy hour)/i.test(combined)) return "Vintage Distressed";

  if (/(teacher|nurse|positive|uplifting|cheerful|sunshine|groovy)/i.test(combined)) return "70s Wavy Retro";
  if (/(introvert|reader|book lover|witchy|moon|stars|cosmic|celestial)/i.test(combined)) return "Tarot Card";
  if (/(identity|tribe|club|crew|brotherhood|sisterhood|techie|gamer|nostalgia)/i.test(combined)) return "90s Bootleg";
  if (/(coffee|sarcasm|spooky|chaos|feral|exhausted|gym|mascot)/i.test(combined)) return "Vintage Mascot";
  if (/(minimal|minimalist|clean|premium|simple|badge layout|icon \+ phrase)/i.test(combined)) return "Clean Typography";

  return undefined;
}

function fallbackVisualLanes(input: TrendBriefInput, coreBuyerWorld: string) {
  const productProfile = getProductProfile(normalizeProductType(input.product_type || "t-shirt"));
  const guide = summarizeVisualGuide(input.visual_style_guide);
  const fromGuide = normalizeList(guide.split("|"), 4)
    .filter((item) => !GENERIC_VISUAL_TERMS.some((term) => item.toLowerCase().includes(term)));
  const defaults = [
    `${coreBuyerWorld} badge layout`,
    `${productProfile.singularLabel.toLowerCase()}-ready typography`,
    `${coreBuyerWorld} icon + phrase composition`,
    "clean limited-color POD graphic",
  ];
  return normalizeBriefArray(fromGuide, defaults, 4);
}

function fallbackPhraseLanes(input: TrendBriefInput, coreBuyerWorld: string, buyerRoles: string[]) {
  const primaryRole = buyerRoles[0] ? pluralizeRole(buyerRoles[0]) : "";
  const roleSingular = buyerRoles[0] ? singularizeRole(buyerRoles[0]) : "";
  const defaults = [
    coreBuyerWorld,
    primaryRole ? `funny ${coreBuyerWorld}` : "",
    primaryRole ? `gift for ${coreBuyerWorld}` : "",
    roleSingular ? `retro ${roleSingular}` : "",
    `${coreBuyerWorld} club`,
  ].filter(Boolean);
  return normalizeBriefArray([], defaults, 5);
}

function fallbackKeywordSeeds(input: TrendBriefInput, coreBuyerWorld: string, phraseLanes: string[]) {
  return normalizeBriefArray(
    [],
    [
      coreBuyerWorld,
      ...phraseLanes,
      normalizeText(input.topic),
      normalizeText(input.buyer_persona),
    ].filter(Boolean),
    6,
  );
}

function pickPatternSignals(patternLines: string[], pattern: RegExp, limit = 3) {
  return normalizeList(patternLines.filter((line) => pattern.test(line)), limit);
}

function fallbackBuyerTensions(patternLines: string[]) {
  return pickPatternSignals(
    patternLines,
    /\b(?:feel|feels|seen|recognition|belong|identity|pride|wearable|signal|express|self-expression|understood)\b/i,
    3,
  );
}

function fallbackInsiderJokes(patternLines: string[], humorAngles: string[]) {
  return normalizeBriefArray(
    pickPatternSignals(
      patternLines,
      /\b(?:inside|insider|if you know|self-aware|occupational|chaos|survival|dry humor|deadpan|knowing wink|relatable)\b/i,
      3,
    ),
    humorAngles.slice(0, 2),
    3,
  );
}

function fallbackGiftMoments(patternLines: string[], giftAngles: string[]) {
  return normalizeBriefArray(
    pickPatternSignals(
      patternLines,
      /\b(?:gift|birthday|mother'?s day|father'?s day|christmas|retirement|anniversary|present|surprise|appreciation)\b/i,
      3,
    ),
    giftAngles.slice(0, 2),
    3,
  );
}

function fallbackPurchaseTriggers(input: TrendBriefInput, patternLines: string[]) {
  return normalizeBriefArray(
    pickPatternSignals(
      patternLines,
      /\b(?:click|thumbnail|recognizable|readable|wearable|instant|fast|seen|giftable|identity|self-expression|buyer)\b/i,
      3,
    ),
    [normalizeText(input.sell_reason)].filter(Boolean),
    3,
  );
}

function fallbackThumbnailHooks(patternLines: string[], visualLanes: string[]) {
  return normalizeBriefArray(
    pickPatternSignals(
      patternLines,
      /\b(?:bold|readable|readability|contrast|badge|stack|silhouette|icon|thumbnail|typography|clean|simple|single focal|focal)\b/i,
      3,
    ),
    visualLanes.slice(0, 2),
    3,
  );
}

function fallbackCommercialModes(input: TrendBriefInput, patternLines: string[], buyerRoles: string[]) {
  return normalizeBriefArray(
    pickPatternSignals(
      patternLines,
      /\b(?:identity|insider|gift|humor|sarcasm|cute|nostalgia|wearable|pride|tribe)\b/i,
      3,
    ),
    [
      buyerRoles[0] ? `insider truth for ${buyerRoles[0]} buyers` : "insider buyer truth",
      "buyable before clever",
      "giftable without losing wearability",
    ],
    3,
  );
}

function fallbackHumorModes(patternLines: string[], input: TrendBriefInput) {
  return normalizeBriefArray(
    pickPatternSignals(
      patternLines,
      /\b(?:humor|sarcasm|deadpan|playful|cute|self-aware|relatable|inside joke)\b/i,
      3,
    ),
    [
      `insider humor for ${normalizeText(input.topic).toLowerCase() || "the niche"}`,
      "deadpan self-aware humor",
      "cute plus adult truth when the niche supports it",
    ],
    3,
  );
}

function fallbackVisualMetaphors(patternLines: string[], visualLanes: string[]) {
  return normalizeBriefArray(
    pickPatternSignals(
      [...patternLines, ...visualLanes],
      /\b(?:badge|mascot|character|silhouette|icon|crest|scene|retro|cute|minimal|symbol)\b/i,
      3,
    ),
    [
      "one clean symbol or mascot that sharpens the buyer truth",
      "one badge or silhouette that still wins at thumbnail size",
    ],
    3,
  );
}

function fallbackShirtTests(patternLines: string[], input: TrendBriefInput, buyerRoles: string[]) {
  return normalizeBriefArray(
    pickPatternSignals(
      patternLines,
      /\b(?:wearable|readable|giftable|identity|thumbnail|clear|simple|bold|instant)\b/i,
      3,
    ),
    [
      `Feels like something a real ${buyerRoles[0] || normalizeText(input.topic).toLowerCase() || "buyer"} would actually wear`,
      "Works without explanation",
      "Still feels giftable when the niche supports gifting",
    ],
    3,
  );
}

function fallbackThumbnailTests(patternLines: string[], thumbnailHooks: string[], visualLanes: string[]) {
  return normalizeBriefArray(
    pickPatternSignals(
      [...patternLines, ...thumbnailHooks, ...visualLanes],
      /\b(?:thumbnail|readable|readability|contrast|badge|stack|silhouette|icon|clean|simple|instant|focal)\b/i,
      3,
    ),
    [
      "The hero phrase should land in two seconds",
      "One focal hook should win immediately",
      "Still reads clearly at marketplace thumbnail size",
    ],
    3,
  );
}

function deriveHumorIntensityDefault(input: TrendBriefInput, patternLines: string[]) {
  const combined = normalizeText(`${input.topic} ${input.sell_reason || ""} ${patternLines.join(" | ")}`).toLowerCase();
  if (!combined) return undefined;
  if (/\b(?:feral|goblin|unhinged|absurd|spooky cute|campy)\b/.test(combined)) return "weird" as const;
  if (/\b(?:cute|sweet|whimsy|playful|gentle|cozy|nostalgia)\b/.test(combined)) return "safe" as const;
  if (/\b(?:chaos|sarcasm|self-aware|insider|relatable|deadpan|obsessed)\b/.test(combined)) return "strong" as const;
  return undefined;
}

function deriveWeirdnessCeiling(input: TrendBriefInput, patternLines: string[]) {
  const combined = normalizeText(
    `${summarizeVisualGuide(input.visual_style_guide)} ${patternLines.join(" | ")} ${input.topic} ${input.buyer_persona}`,
  );
  if (!combined) return undefined;
  if (/\b(?:chaos|feral|goblin|mascot|spooky cute|campy)\b/i.test(combined)) {
    return "Keep the weirdness playful, graphic, and instantly readable.";
  }
  if (/\b(?:witch|witchy|tarot|mystic|celestial|cosmic)\b/i.test(combined)) {
    return "Keep it niche and atmospheric without becoming dense or hard to read.";
  }
  return undefined;
}

export function scoreTrendMerchBrief(brief: Omit<TrendMerchBrief, "briefScore">) {
  const completeness =
    (brief.coreBuyerWorld ? 1 : 0) +
    (brief.keywordSeeds.length >= 3 ? 1 : 0) +
    (brief.phraseLanes.length >= 3 ? 1 : 0) +
    (brief.visualLanes.length >= 2 ? 1 : 0) +
    (brief.copyGuardrails.length >= 2 ? 1 : 0);
  const buyerClarity = Math.min(1, ((brief.buyerRoles.length > 0 ? 0.4 : 0) + (brief.identityHooks.length > 0 ? 0.3 : 0) + (brief.emotionalHooks.length > 0 ? 0.3 : 0)));
  const laneDiversity = Math.min(1, (brief.phraseLanes.length / 4) * 0.6 + (brief.visualLanes.length / 3) * 0.4);
  const keywordUsefulness = Math.min(1, brief.keywordSeeds.filter((seed) => seed.split(/\s+/).length >= 2).length / 4);
  const visualSpecificity = Math.min(1, brief.visualLanes.filter((lane) => lane.length >= 12).length / 3);
  const rawScore =
    (Math.min(1, completeness / 5) * 0.28) +
    (buyerClarity * 0.22) +
    (laneDiversity * 0.2) +
    (keywordUsefulness * 0.18) +
    (visualSpecificity * 0.12);
  return Math.max(0, Math.min(1, Number(rawScore.toFixed(3))));
}

export function buildFallbackTrendMerchBrief(input: TrendBriefInput, sourceMode: TrendMerchBriefSourceMode = "fallback"): TrendMerchBrief {
  const productType = normalizeProductType(input.product_type || "t-shirt");
  const buyerRoles = extractBuyerRoles(input.topic, normalizeText(input.buyer_persona));
  const coreBuyerWorld = deriveCoreBuyerWorld(input.topic, normalizeText(input.buyer_persona), buyerRoles);
  const productProfile = getProductProfile(productType);
  const visualGuideText = summarizeVisualGuide(input.visual_style_guide);
  const winningPatternLines = extractWinningPatternLines(input.winning_patterns);
  const emotionalHooks = normalizeBriefArray([], [
    `Belonging around ${coreBuyerWorld}`,
    `Personal pride in ${normalizeText(input.topic).toLowerCase() || coreBuyerWorld}`,
    `Giftable recognition for ${coreBuyerWorld}`,
  ], 3);
  const identityHooks = normalizeBriefArray([], [
    coreBuyerWorld,
    buyerRoles[0] ? `${pluralizeRole(buyerRoles[0])} identity` : "",
    `${productProfile.singularLabel} buyer self-expression`,
  ], 3);
  const phraseLanes = fallbackPhraseLanes(input, coreBuyerWorld, buyerRoles);
  const visualLanes = fallbackVisualLanes(input, coreBuyerWorld);
  const keywordSeeds = fallbackKeywordSeeds(input, coreBuyerWorld, phraseLanes);
  const giftAngles = normalizeBriefArray([], [
    `gift for ${coreBuyerWorld}`,
    `${coreBuyerWorld} birthday gift`,
    `${coreBuyerWorld} surprise`,
  ], 3);
  const humorAngles = normalizeBriefArray([], [
    `insider truth only ${coreBuyerWorld} would text a friend about`,
    `self-own about the daily reality of being ${coreBuyerWorld}`,
    `dry honesty about what ${coreBuyerWorld} actually does vs. what people think they do`,
    `intersection crossover: ${coreBuyerWorld} meets an unrelated identity the same buyer also holds`,
    `profession-burnout or hobby-money punchline specific to ${coreBuyerWorld}`,
  ], 5);
  const buyerTensions = fallbackBuyerTensions(winningPatternLines);
  const insiderJokes = fallbackInsiderJokes(winningPatternLines, humorAngles);
  const giftMoments = fallbackGiftMoments(winningPatternLines, giftAngles);
  const purchaseTriggers = fallbackPurchaseTriggers(input, winningPatternLines);
  const thumbnailHooks = fallbackThumbnailHooks(winningPatternLines, visualLanes);
  const commercialModes = fallbackCommercialModes(input, winningPatternLines, buyerRoles);
  const humorModes = fallbackHumorModes(winningPatternLines, input);
  const visualMetaphors = fallbackVisualMetaphors(winningPatternLines, visualLanes);
  const shirtTests = fallbackShirtTests(winningPatternLines, input, buyerRoles);
  const thumbnailTests = fallbackThumbnailTests(winningPatternLines, thumbnailHooks, visualLanes);
  const copyGuardrails = normalizeBriefArray([], [
    `Keep phrasing natural and wearable for ${productProfile.singularLabel.toLowerCase()} shoppers.`,
    "Prefer human identity, gifting, or belonging hooks over generic SEO stuffing.",
    "Avoid sounding like a finished poster quote unless the buyer intent clearly supports it.",
  ], 3);
  const avoidList = normalizeBriefArray([], [
    "Brand names and protected franchises",
    "Literal copyrighted titles or slogans",
    "Overly abstract vibe wording without a buyer anchor",
  ], 3);

  const baseBrief: Omit<TrendMerchBrief, "briefScore"> = {
    version: 1,
    productType,
    coreBuyerWorld: coreBuyerWorld || normalizeText(input.topic),
    buyerRoles,
    emotionalHooks,
    identityHooks,
    phraseLanes,
    visualLanes,
    keywordSeeds,
    giftAngles,
    humorAngles,
    buyerTensions,
    insiderJokes,
    giftMoments,
    purchaseTriggers,
    thumbnailHooks,
    commercialModes,
    humorModes,
    visualMetaphors,
    shirtTests,
    thumbnailTests,
    humorIntensityDefault: deriveHumorIntensityDefault(input, winningPatternLines),
    weirdnessCeiling: deriveWeirdnessCeiling(input, winningPatternLines),
    copyGuardrails,
    avoidList,
    recommendedStyle: deriveRecommendedStyle(input, visualGuideText, coreBuyerWorld),
    generatedAt: new Date().toISOString(),
    sourceMode,
  };

  return {
    ...baseBrief,
    briefScore: scoreTrendMerchBrief(baseBrief),
  };
}

export function parseTrendMerchBrief(value: any): TrendMerchBrief | null {
  const parsed = typeof value === "string" ? safeJsonParse(value, null) : value;
  if (!parsed || typeof parsed !== "object") return null;
  const input = parsed as any;
  const baseBrief: Omit<TrendMerchBrief, "briefScore"> = {
    version: Number(input.version || 1),
    productType: normalizeProductType(input.productType || "t-shirt"),
    coreBuyerWorld: normalizeText(input.coreBuyerWorld),
    buyerRoles: normalizeList(input.buyerRoles, 4),
    emotionalHooks: normalizeList(input.emotionalHooks, 4),
    identityHooks: normalizeList(input.identityHooks, 4),
    phraseLanes: normalizeList(input.phraseLanes, 5),
    visualLanes: normalizeList(input.visualLanes, 4),
    keywordSeeds: normalizeList(input.keywordSeeds, 6),
    giftAngles: normalizeList(input.giftAngles, 4),
    humorAngles: normalizeList(input.humorAngles, 4),
    buyerTensions: normalizeList(input.buyerTensions, 3),
    insiderJokes: normalizeList(input.insiderJokes, 3),
    giftMoments: normalizeList(input.giftMoments, 3),
    purchaseTriggers: normalizeList(input.purchaseTriggers, 3),
    thumbnailHooks: normalizeList(input.thumbnailHooks, 3),
    commercialModes: normalizeList(input.commercialModes, 4),
    humorModes: normalizeList(input.humorModes, 4),
    visualMetaphors: normalizeList(input.visualMetaphors, 4),
    shirtTests: normalizeList(input.shirtTests, 4),
    thumbnailTests: normalizeList(input.thumbnailTests, 4),
    humorIntensityDefault: ["safe", "strong", "weird"].includes(String(input.humorIntensityDefault))
      ? (String(input.humorIntensityDefault) as any)
      : undefined,
    weirdnessCeiling: normalizeText(input.weirdnessCeiling) || undefined,
    copyGuardrails: normalizeList(input.copyGuardrails, 4),
    avoidList: normalizeList(input.avoidList, 4),
    recommendedStyle: normalizeRecommendedStyle(input.recommendedStyle),
    generatedAt: normalizeText(input.generatedAt) || new Date().toISOString(),
    sourceMode: ["scan", "deep_dive", "lazy_backfill", "fallback"].includes(String(input.sourceMode))
      ? (String(input.sourceMode) as TrendMerchBriefSourceMode)
      : "fallback",
  };
  return {
    ...baseBrief,
    briefScore: scoreTrendMerchBrief(baseBrief),
  };
}

export function getTrendMerchBriefState(brief: TrendMerchBrief | null): TrendMerchBriefState {
  if (!brief) return "brief_missing";
  if (brief.sourceMode === "fallback") return "fallback_brief";
  if (brief.sourceMode === "lazy_backfill") return "lazy_backfilled";
  return "brief_ready";
}

export function buildMerchBriefPromptBlock(brief: TrendMerchBrief | null) {
  if (!brief) return "";
  return [
    "MERCH STRATEGY BRIEF:",
    `- Core buyer world: ${brief.coreBuyerWorld}`,
    brief.buyerRoles.length > 0 ? `- Buyer roles: ${brief.buyerRoles.join(", ")}` : "",
    brief.emotionalHooks.length > 0 ? `- Emotional hooks: ${brief.emotionalHooks.slice(0, 3).join(" | ")}` : "",
    brief.identityHooks.length > 0 ? `- Identity hooks: ${brief.identityHooks.slice(0, 3).join(" | ")}` : "",
    brief.phraseLanes.length > 0 ? `- Phrase lanes: ${brief.phraseLanes.slice(0, 4).join(" | ")}` : "",
    brief.keywordSeeds.length > 0 ? `- Keyword seeds: ${brief.keywordSeeds.slice(0, 5).join(" | ")}` : "",
    brief.visualLanes.length > 0 ? `- Visual lanes: ${brief.visualLanes.slice(0, 3).join(" | ")}` : "",
    brief.giftAngles.length > 0 ? `- Gift angles: ${brief.giftAngles.slice(0, 2).join(" | ")}` : "",
    brief.humorAngles.length > 0 ? `- Humor angles: ${brief.humorAngles.slice(0, 2).join(" | ")}` : "",
    brief.buyerTensions.length > 0 ? `- Buyer tensions: ${brief.buyerTensions.slice(0, 2).join(" | ")}` : "",
    brief.insiderJokes.length > 0 ? `- Insider truths: ${brief.insiderJokes.slice(0, 2).join(" | ")}` : "",
    brief.giftMoments.length > 0 ? `- Gift moments: ${brief.giftMoments.slice(0, 2).join(" | ")}` : "",
    brief.purchaseTriggers.length > 0 ? `- Purchase triggers: ${brief.purchaseTriggers.slice(0, 2).join(" | ")}` : "",
    brief.thumbnailHooks.length > 0 ? `- Thumbnail hooks: ${brief.thumbnailHooks.slice(0, 2).join(" | ")}` : "",
    brief.commercialModes && brief.commercialModes.length > 0 ? `- Commercial modes: ${brief.commercialModes.slice(0, 3).join(" | ")}` : "",
    brief.humorModes && brief.humorModes.length > 0 ? `- Humor modes: ${brief.humorModes.slice(0, 3).join(" | ")}` : "",
    brief.visualMetaphors && brief.visualMetaphors.length > 0 ? `- Visual metaphors: ${brief.visualMetaphors.slice(0, 2).join(" | ")}` : "",
    brief.shirtTests && brief.shirtTests.length > 0 ? `- Shirt tests: ${brief.shirtTests.slice(0, 3).join(" | ")}` : "",
    brief.thumbnailTests && brief.thumbnailTests.length > 0 ? `- Thumbnail tests: ${brief.thumbnailTests.slice(0, 3).join(" | ")}` : "",
    brief.humorIntensityDefault ? `- Default humor intensity: ${brief.humorIntensityDefault}` : "",
    brief.weirdnessCeiling ? `- Weirdness ceiling: ${brief.weirdnessCeiling}` : "",
    brief.copyGuardrails.length > 0 ? `- Copy guardrails: ${brief.copyGuardrails.slice(0, 3).join(" | ")}` : "",
    brief.avoidList.length > 0 ? `- Avoid: ${brief.avoidList.slice(0, 3).join(" | ")}` : "",
    brief.recommendedStyle ? `- Recommended style: ${brief.recommendedStyle}` : "",
  ].filter(Boolean).join("\n");
}

export function serializeTrendMerchBrief(brief: TrendMerchBrief | null) {
  return brief ? JSON.stringify(brief) : null;
}
