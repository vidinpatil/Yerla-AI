import { getProductProfile } from "../../src/constants/productProfiles.ts";
import { BUYER_TRUTH_HUMOR_MECHANISMS } from "../../src/constants/merchPromptRules.ts";
import { normalizePromptMode, type PromptMode } from "../../src/constants/promptModes.ts";
import type { ImageExecutionPlan } from "./imageQuality.ts";

type ProductProfile = ReturnType<typeof getProductProfile>;

type ImagePromptVariantParams = {
  prompt: string;
  styleGuide?: string;
  aspectRatio: string;
  productType?: string;
  slogan?: string;
  style?: string;
  niche?: string;
  nicheBranch?: string;
  buyerPersona?: string;
  creativeDirection?: string;
  compositionLayout?: string;
  refinementText?: string;
  visualLanes?: string[];
  humorAngles?: string[];
  emotionalHooks?: string[];
  commercialAngle?: string;
  usedStylesInRun?: string[];
  executionPlan?: ImageExecutionPlan;
  recommendedStyle?: string;
  primaryPhraseLane?: string;
  buyerRoleFocus?: string;
  copyGuardrails?: string[];
  visualAvoids?: string[];
  commercialAngleReason?: string;
  commercialMode?: string;
  humorMode?: string;
  humorIntensity?: "safe" | "strong" | "weird";
  buyerTension?: string;
  insiderTruth?: string;
  giftTrigger?: string;
  purchaseTrigger?: string;
  thumbnailHook?: string;
  shirtTest?: string;
  thumbnailTest?: string;
  visualMetaphor?: string;
  weirdnessCeiling?: string;
  buyerTruthUsed?: string;
  humorMechanism?: string;
  purchaseReason?: string;
  promptMode?: PromptMode;
};

type ImagePromptFacts = {
  productLabel: string;
  productGuidance: string;
  designGoal: string;
  marketLabel: string;
  aspectRatio: string;
  quotedSlogan: string;
  buyerContext: string;
  visualConcept: string;
  creativeDirection: string;
  style: string;
  styleCorrection: string;
  niche: string;
  buyer: string;
  buyerTruth: string;
  humorMechanism: string;
  graphicRole: string;
  purchaseReason: string;
  commercialAngleReason: string;
  commercialMode: string;
  humorMode: string;
  humorIntensity: string;
  composition: string;
  compactComposition: string;
  renderFinish: string;
  palette: string;
  visualLane: string;
  phraseLane: string;
  thumbnailHook: string;
  shirtTest: string;
  visualMetaphor: string;
  readability: string;
  guardrails: string[];
  avoids: string[];
  refinement: string;
  diversity: string;
};

// Maps commercial angle to suggested palette for niche-appropriate color direction.
function buildPaletteBlock(commercialAngle?: string, niche?: string, nicheBranch?: string): string {
  const context = `${niche || ""} ${nicheBranch || ""}`.toLowerCase();
  const angle = (commercialAngle || "").toLowerCase();

  if (/nurse|medical|hospital|healthcare/.test(context)) {
    return "Teal or soft navy dominant, warm white support details, one coral or gold accent; clean professional warmth.";
  }
  if (/teacher|classroom|school|education/.test(context)) {
    return "Apple red or chalkboard green dominant, warm white support details, black support; classic teaching recognition.";
  }
  if (/hiking|camping|trail|outdoor|mountain|nature|fishing|hunting/.test(context)) {
    return "Forest green or slate dominant, rust orange or earthy tan accent, charcoal or warm white support; outdoorsy but readable.";
  }
  if (/disc golf|golf/.test(context)) {
    return "Forest green or navy dominant, white support details, gold or orange accent; classic sport palette.";
  }
  if (/vinyl|music|band|concert|record/.test(context)) {
    return "Black dominant, white support details, one bold red, gold, or electric blue accent; record-sleeve energy.";
  }
  if (/plant|garden|botanical|flower/.test(context)) {
    return "Sage green or muted olive dominant, warm white support details, terracotta or dusty rose accent.";
  }
  if (/retire|retirement/.test(context)) {
    return "Warm navy or deep burgundy dominant, gold or warm cream accent, white support; dignified and celebratory.";
  }
  if (/dog|cat|pet|puppy/.test(context)) {
    return "Warm tan or golden brown dominant, warm white support details, one forest green or navy accent.";
  }
  if (/grandpa|grandma|grandparent/.test(context)) {
    return "Warm navy or deep green dominant, gold or warm cream accent, white support; warm and trustworthy.";
  }

  if (angle === "humor_sarcasm") {
    return "High contrast: black or deep navy dominant, white support details, one bold red, gold, or bright green accent.";
  }
  if (angle === "emotional_sentimental" || angle === "gifting") {
    return "Warm controlled palette: dusty rose, sage green, warm cream, or soft gold; avoid harsh random primaries.";
  }
  if (angle === "pride_identity" || angle === "profession_tribe") {
    return "Bold confident palette: deep navy, forest green, or burgundy dominant with gold or white accent.";
  }
  if (angle === "aesthetic_lifestyle") {
    return "Refined palette: one muted hero color with warm white support and one minimal accent.";
  }

  return "Use 2-3 intentional screen-print colors: one dominant, one support, one accent; avoid random multi-color scatter.";
}

function buildGraphicRoleFallback(commercialAngle?: string, productType?: string): string {
  const angle = String(commercialAngle || "").toLowerCase();
  const product = String(productType || "").toLowerCase();

  if (product === "hat") {
    return "Keep graphics patch-friendly and secondary to the headline wording.";
  }
  if (angle === "humor_sarcasm") {
    return "Any icon or illustration must amplify the punchline without repeating it literally.";
  }
  if (angle === "pride_identity" || angle === "profession_tribe") {
    return "Use supporting iconography only when it signals insider identity or buyer-world recognition.";
  }
  if (angle === "emotional_sentimental" || angle === "gifting") {
    return "Use one meaningful supporting symbol that deepens warmth without turning generic.";
  }
  return "Use supporting graphic elements only when they sharpen the buyer identity or focal idea.";
}

const HUMOR_MECHANISM_COPY_BY_ID = new Map<string, string>([
  ["self_own", "a self-own where the buyer admits a real habit, limit, or contradiction"],
  ["daily_frustration", "relatable everyday frustration from the buyer's world"],
  ["insider_truth", "an insider truth the niche recognizes immediately"],
  ["giftable_identity", "a giftable identity line that nails the recipient"],
  ["profession_hobby_burnout", "tired-but-proud truth from repeated work or hobby effort"],
  ["cute_plus_adult_truth", "a friendly setup with a grown-up honest twist"],
  ["recipient_joke", "a wearer-focused gift joke aimed directly at the recipient"],
  ["deadpan_identity", "dry identity truth stated plainly and confidently"],
]);

// Idempotent slogan-quoter. Gemini image generation responds more reliably
// to exact text when the literal phrase is wrapped in single quotes.
function quoteSlogan(slogan?: string | null): string {
  const value = String(slogan || "").trim();
  if (!value) return "";
  const first = value.charAt(0);
  const last = value.charAt(value.length - 1);
  if (first === "'" && last === "'") return value;
  if (first === '"' && last === '"') return `'${value.slice(1, -1).trim()}'`;
  return `'${value}'`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function applySloganQuotingToPrompt(prompt: string, slogan?: string | null): string {
  const promptText = String(prompt || "");
  const sloganText = String(slogan || "").trim();
  if (!promptText || !sloganText) return promptText;
  const inner = sloganText.replace(/^['"]+|['"]+$/g, "").trim();
  if (!inner) return promptText;
  const escaped = escapeRegExp(inner);
  let result = promptText.replace(new RegExp(`"${escaped}"`, "g"), `'${inner}'`);
  result = result.replace(new RegExp(`(^|[^'"\\w])(${escaped})(?=[^'"\\w]|$)`, "g"), (_match, before, body) => `${before}'${body}'`);
  return result;
}

function buildRenderFinishBlock(compositionLayout?: string): string {
  if (!compositionLayout) return "";
  const layout = compositionLayout.toLowerCase();

  if (/bold typographic stack/i.test(layout)) {
    return "heavy condensed solid-fill typography, deliberate ink-trap details, slightly imperfect screen-print edges, no gloss or 3D depth";
  }
  if (/simple centered text/i.test(layout)) {
    return "bold solid-fill type, clean confident edges, flat screen-print finish, no gradients or faux 3D";
  }
  if (/vintage sunset silhouette/i.test(layout)) {
    return "halftone dot texture, distressed sun bands, 1970s screen-print color separation, no smooth digital gradients";
  }
  if (/half object half text/i.test(layout)) {
    return "sharp split-edge composition, solid color blocks, deliberate stroke weight, no soft transition";
  }
  if (/illustrated scene/i.test(layout)) {
    return "confident hand-drawn line weight, flat color fills, at most one shadow tone, no AI gloss or faux 3D";
  }
  if (/retro horizontal banner/i.test(layout)) {
    return "bold retro lettering, solid fills, screen-print finish, lightly weathered edges allowed, no chrome";
  }
  if (/collection grid/i.test(layout)) {
    return "consistent line weight and flat-fill style across icons, clean screen-print aesthetic";
  }
  if (/asymmetric character/i.test(layout)) {
    return "flat-fill character illustration with one shadow tone, solid typography beside it, no glossy depth";
  }
  if (/heartbeat line/i.test(layout)) {
    return "single clean vector heartbeat stroke, monoline weight, sharp spike corners, flat finish";
  }
  if (/stacked arch/i.test(layout)) {
    return "classic varsity or college-sport lettering, solid weights, screen-print finish, no chrome";
  }
  if (/badge|crest/i.test(layout)) {
    return "tight enamel-pin or college-crest aesthetic, solid color blocks, deliberate stroke weight, no gradient halos";
  }
  return "flat screen-print aesthetic with solid fills, clean intentional edges, no AI gloss, no fake highlights, no faux 3D";
}

function buildCompositionStructureBlock(compositionLayout?: string): string {
  if (!compositionLayout) return "";
  const layout = compositionLayout.toLowerCase();

  if (/bold typographic stack/i.test(layout)) {
    return "pure typographic stack; no circular frame or badge border; biggest word 2-3x supporting text; generous white space";
  }
  if (/simple centered text/i.test(layout)) {
    return "simple centered text only; no frame or badge; 1-2 bold solid-fill lines; maximum 3 colors";
  }
  if (/vintage sunset silhouette/i.test(layout)) {
    return "horizontal sunset bands with a centered silhouette; text above or below in condensed retro type; no circular badge border";
  }
  if (/half object half text/i.test(layout)) {
    return "split canvas: one bold graphic half and one strong typography half with a hard split edge; no circular enclosure";
  }
  if (/illustrated scene/i.test(layout)) {
    return "small vignette with one character or object in context; text naturally above, below, or integrated; not a circular badge";
  }
  if (/retro horizontal banner/i.test(layout)) {
    return "wide horizontal layout with bold retro lettering and one small flanking icon; no circular border";
  }
  if (/collection grid/i.test(layout)) {
    return "grid or cluster of 4-9 niche-specific icons with text above or below; reads as a rectangle or loose oval";
  }
  if (/asymmetric character/i.test(layout)) {
    return "character or mascot off-center; typography fills open space beside it; intentionally unbalanced; no enclosing circle";
  }
  if (/heartbeat line/i.test(layout)) {
    return "single horizontal EKG line with one niche silhouette at the spike; slogan above or below in bold type";
  }
  if (/stacked arch/i.test(layout)) {
    return "classic arch-word-arch: short curved top, massive center word, short curved bottom, chest-print sized";
  }
  if (/badge|crest/i.test(layout)) {
    return "compact circular or shield badge with one clear headline and tightly controlled supporting elements";
  }
  return compositionLayout;
}

const UNSAFE_TRAILING_WORDS = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "by",
  "depicting",
  "featuring",
  "for",
  "from",
  "if",
  "in",
  "including",
  "indicating",
  "of",
  "on",
  "or",
  "showing",
  "that",
  "the",
  "then",
  "this",
  "to",
  "using",
  "where",
  "while",
  "with",
]);

const LOW_QUALITY_BUYER_PATTERNS = [
  /\bor\s+their\b/i,
  /\btheir\s+retireds?\b/i,
  /\bretireds\b/i,
];

const INCOMPLETE_TRAILING_CLAUSE_PATTERNS = [
  /,\s*(?:and|with|plus|or)\s+(?:a|an|one)\s+(?:tiny|small|subtle|minimal|minimalist|simple|clean|compact|stylized|little)\.?$/i,
  /,\s*(?:and|with|plus|or)\s+(?:a|an|one)\s*$/i,
  /,\s*(?:featuring|showing|using)\s+(?:a|an|one)\s*$/i,
];

function normalizeRawText(value?: string | null): string {
  return String(value || "")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-:*"']+|[\s"']+$/g, "")
    .trim();
}

function trimUnsafeTrailingWords(text: string): string {
  let result = String(text || "").trim();
  if (!result) return "";

  while (result) {
    const trimmedPunctuation = result.replace(/[\s,;:\-]+$/g, "").trim();
    if (trimmedPunctuation !== result) {
      result = trimmedPunctuation;
      continue;
    }

    const match = result.match(/\b([a-z']+)\b$/i);
    if (!match) break;
    const trailingWord = match[1].toLowerCase();
    if (!UNSAFE_TRAILING_WORDS.has(trailingWord)) break;
    result = result.slice(0, result.length - match[1].length).replace(/[\s,;:\-]+$/g, "").trim();
  }

  return result;
}

function trimIncompleteTrailingClause(text: string): string {
  let result = String(text || "").trim();
  if (!result) return "";

  let changed = true;
  while (changed) {
    changed = false;
    for (const pattern of INCOMPLETE_TRAILING_CLAUSE_PATTERNS) {
      if (pattern.test(result)) {
        result = result.replace(pattern, "").replace(/[\s,;:\-]+$/g, "").trim();
        changed = true;
      }
    }
  }

  return result;
}

function ensureSentenceEnding(text: string): string {
  const result = String(text || "").trim();
  if (!result) return "";
  return /[.!?]$/.test(result) ? result : `${result}.`;
}

function findSentenceSafeBoundary(text: string, maxLength: number): number {
  const segment = text.slice(0, Math.min(text.length, maxLength + 1));
  const punctuationMatches = [...segment.matchAll(/[.!?](?=\s|$)|[;:](?=\s|$)|,(?=\s|$)/g)];
  const minimumBoundary = Math.min(80, Math.floor(maxLength * 0.45));

  for (let index = punctuationMatches.length - 1; index >= 0; index -= 1) {
    const matchIndex = punctuationMatches[index].index ?? -1;
    if (matchIndex >= minimumBoundary) {
      return matchIndex + 1;
    }
  }

  return -1;
}

function cleanText(value?: string | null, maxLength = 220): string {
  const text = normalizeRawText(value);
  if (!text) return "";
  if (text.length <= maxLength) {
    return trimIncompleteTrailingClause(text);
  }

  const sentenceBoundary = findSentenceSafeBoundary(text, maxLength);
  if (sentenceBoundary > 0) {
    return ensureSentenceEnding(trimIncompleteTrailingClause(trimUnsafeTrailingWords(text.slice(0, sentenceBoundary))));
  }

  const clipped = text.slice(0, maxLength - 1);
  const lastSpace = clipped.lastIndexOf(" ");
  const safeSlice = clipped.slice(0, lastSpace > 80 ? lastSpace : clipped.length);
  return ensureSentenceEnding(trimIncompleteTrailingClause(trimUnsafeTrailingWords(safeSlice)));
}

function extractPromptLabel(prompt: string, label: string, maxLength = 220): string {
  const match = String(prompt || "").match(new RegExp(`^\\s*${escapeRegExp(label)}\\s*:\\s*(.+)$`, "im"));
  return cleanText(match?.[1], maxLength);
}

function firstText(values: Array<string | undefined | null>, maxLength = 220): string {
  for (const value of values) {
    const cleaned = cleanText(value, maxLength);
    if (cleaned) return cleaned;
  }
  return "";
}

function uniqueTexts(values: Array<string | undefined | null>, limit: number, maxLength = 150): string[] {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const value of values) {
    const cleaned = cleanText(value, maxLength);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(cleaned);
    if (output.length >= limit) break;
  }
  return output;
}

function compactStyleGuide(styleGuide?: string): string {
  const raw = String(styleGuide || "")
    .replace(/^STYLE:\s*/i, "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*\s]+/, "").trim())
    .filter(Boolean)
    .slice(0, 2)
    .join("; ");
  return cleanText(raw, 180);
}

function normalizeComparisonText(value?: string | null): string {
  return normalizeRawText(value)
    .toLowerCase()
    .replace(/\bor\s+their\b.*$/i, "")
    .replace(/\btheir\s+retireds?\b/ig, "retirees")
    .replace(/\bretireds\b/ig, "retirees")
    .replace(/\b(of|for|with|and|or|the)\b$/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizeBuyerContextPart(value?: string | null) {
  let cleaned = normalizeRawText(value);
  if (!cleaned) return "";
  cleaned = cleaned
    .replace(/\bor\s+their\b.*$/i, "")
    .replace(/\btheir\s+retireds?\b/ig, "retirees")
    .replace(/\bretireds\b/ig, "retirees")
    .replace(/\s+\|\s+/g, " ")
    .trim();
  cleaned = trimIncompleteTrailingClause(trimUnsafeTrailingWords(cleanText(cleaned, 140)));
  if (!cleaned) return "";
  if (LOW_QUALITY_BUYER_PATTERNS.some((pattern) => pattern.test(cleaned))) return "";
  return cleaned;
}

function dedupeBuyerContextParts(values: Array<string | undefined | null>) {
  const parts: string[] = [];

  for (const value of values) {
    const cleaned = normalizeBuyerContextPart(value);
    if (!cleaned) continue;

    const normalized = normalizeComparisonText(cleaned);
    if (!normalized) continue;

    const existingIndex = parts.findIndex((current) => {
      const currentNormalized = normalizeComparisonText(current);
      return currentNormalized === normalized ||
        currentNormalized.includes(normalized) ||
        normalized.includes(currentNormalized);
    });

    if (existingIndex >= 0) {
      if (cleaned.length > parts[existingIndex].length) {
        parts[existingIndex] = cleaned;
      }
      continue;
    }

    parts.push(cleaned);
  }

  return parts.slice(0, 2);
}

function buildBuyerContextLine(niche?: string, buyer?: string) {
  return dedupeBuyerContextParts([niche, buyer]).join(" | ");
}

function buildPromptHumorMechanism(value?: string | null): string {
  const normalized = normalizeRawText(value);
  if (!normalized) return "";
  const exact = HUMOR_MECHANISM_COPY_BY_ID.get(normalized.toLowerCase());
  if (exact) return exact;

  const fromCatalog = BUYER_TRUTH_HUMOR_MECHANISMS.find((mechanism) => mechanism.id === normalized.toLowerCase());
  if (fromCatalog?.cue) return fromCatalog.cue;

  if (/^[a-z0-9_ -]+$/i.test(normalized) && /[_-]/.test(normalized)) {
    return normalized.replace(/[_-]+/g, " ");
  }
  return normalized;
}

function buildCompactStyleCorrection(
  reason?: string | null,
  style?: string | null,
  niche?: string | null,
  buyer?: string | null,
  compositionLayout?: string | null,
) {
  const normalized = String(reason || "").toLowerCase();
  const styleText = String(style || "").toLowerCase();
  const audienceText = `${niche || ""} ${buyer || ""}`.toLowerCase();
  const composition = String(compositionLayout || "").toLowerCase();

  if (/gorpcore utility/i.test(styleText) && /(photo|photograph|camera|film|lens|darkroom)/i.test(audienceText)) {
    return "keep the utility cues analog-camera led, not outdoor-gear led";
  }
  if (/vintage hobby badge/i.test(styleText) && /simple centered text|bold typographic stack/i.test(composition)) {
    return "keep the hobby-badge flavor in the type treatment, not a literal crest frame";
  }
  if (!normalized) return "";
  if (normalized.includes("thin and gallery-like")) return "keep the lettering bold and merch-readable";
  if (normalized.includes("mystical framed card treatment")) return "keep framing secondary to the slogan";
  if (normalized.includes("dramatic collage energy")) return "keep collage detail secondary to warmth";
  if (normalized.includes("dry typographic treatment")) return "keep the type warmer and less blunt";
  if (normalized.includes("playful mascot treatment")) return "keep the design cleaner and less mascot-led";
  if (normalized.includes("hobby-badge treatment")) return "keep the layout cleaner and less identity-led";
  return "keep merch readability ahead of style flourish";
}

function buildImagePromptFacts(params: ImagePromptVariantParams, productProfile: ProductProfile): ImagePromptFacts {
  const promptText = applySloganQuotingToPrompt(params.prompt || "", params.slogan);
  const executionPlan = params.executionPlan;
  const recommendedStyle = executionPlan?.recommendedStyle || params.recommendedStyle || params.style;
  const phraseLane = executionPlan?.primaryPhraseLane || params.primaryPhraseLane;
  const buyerRoleFocus = executionPlan?.buyerRoleFocus || params.buyerRoleFocus;
  const composition = firstText([
    executionPlan?.layoutRule,
    buildCompositionStructureBlock(params.compositionLayout),
    productProfile.visualGuidance,
  ], 260);
  const compactComposition = firstText([
    buildCompositionStructureBlock(params.compositionLayout),
    productProfile.visualGuidance,
    executionPlan?.layoutRule,
  ], 180);
  const renderFinish = firstText([
    buildRenderFinishBlock(params.compositionLayout),
    executionPlan?.styleGuardrails?.[0],
    "flat screen-print finish with solid fills and crisp intentional edges",
  ], 180);
  const promptSlogan = extractPromptLabel(promptText, "SLOGAN TEXT TO INCLUDE", 120);
  const quotedSlogan = quoteSlogan(params.slogan || promptSlogan);
  const visualConcept = firstText([
    extractPromptLabel(promptText, "VISUAL CONCEPT", 260),
    params.creativeDirection,
    extractPromptLabel(promptText, "CREATIVE DIRECTION", 260),
    promptText,
  ], 260);
  const creativeDirection = firstText([
    params.creativeDirection,
    extractPromptLabel(promptText, "CREATIVE DIRECTION", 220),
    extractPromptLabel(promptText, "WHY THIS STYLE SELLS", 180),
  ], 220);
  const buyerTruth = firstText([
    params.buyerTruthUsed,
    extractPromptLabel(promptText, "BUYER TRUTH BEHIND THE DESIGN", 220),
    params.insiderTruth,
    params.buyerTension,
  ], 220);
  const humorMechanism = firstText([
    buildPromptHumorMechanism(params.humorMechanism),
    extractPromptLabel(promptText, "HUMOR MECHANISM", 140),
    buildPromptHumorMechanism(params.humorMode),
    ...(params.humorAngles || []),
  ], 140);
  const purchaseReason = firstText([
    params.purchaseReason,
    extractPromptLabel(promptText, "PURCHASE REASON", 240),
    params.purchaseTrigger,
    params.commercialAngleReason,
  ], 240);
  const commercialAngleReason = firstText([
    params.commercialAngleReason,
    extractPromptLabel(promptText, "WHY THIS ANGLE CAN SELL", 220),
    extractPromptLabel(promptText, "COMMERCIAL ANGLE REASON", 220),
  ], 220);
  const niche = firstText([
    params.nicheBranch,
    extractPromptLabel(promptText, "NICHE BRANCH", 180),
    params.niche,
    extractPromptLabel(promptText, "NICHE / BUYER CONTEXT", 180),
  ], 180);
  const buyer = firstText([
    buyerRoleFocus,
    params.buyerPersona,
    extractPromptLabel(promptText, "TARGET BUYER", 200),
  ], 200);
  const style = firstText([
    recommendedStyle,
    compactStyleGuide(params.styleGuide),
    extractPromptLabel(promptText, "STYLE", 160),
    params.style,
  ], 160);
  const styleCorrection = cleanText(
    buildCompactStyleCorrection(
      executionPlan?.styleMismatchReason,
      style,
      niche,
      buyer,
      params.compositionLayout,
    ),
    80,
  );
  const palette = buildPaletteBlock(params.commercialAngle, params.niche, params.nicheBranch);
  const visualLane = firstText([
    params.visualLanes?.[0],
    params.thumbnailHook,
    params.visualMetaphor,
  ], 160);
  const readability = firstText([
    executionPlan?.heroTextStrategy,
    params.thumbnailTest,
    params.shirtTest,
    "slogan readable at 200x200 thumbnail with one clear focal hierarchy",
  ], 180);
  const avoids = uniqueTexts([
    ...(executionPlan?.disallowedPatterns || []),
    ...(params.visualAvoids || []),
    "garment mockup, shirt silhouette, product photo, extra repeated slogan text, muddy detail, warped lettering",
  ], 4, 150);
  const guardrails = uniqueTexts([
    ...(executionPlan?.copyGuardrailFocus || []),
    ...(params.copyGuardrails || []),
    "keep the phrase natural and wearable, not SEO-stuffed",
    "graphic supports the punchline without explaining it literally",
  ], 3, 150);
  const diversity = Array.isArray(params.usedStylesInRun) && params.usedStylesInRun.length > 0
    ? `Visually distinct from recent styles: ${params.usedStylesInRun.slice(-3).join(", ")}.`
    : "";
  const buyerContext = buildBuyerContextLine(niche, buyer);
  const graphicRole = cleanText(
    executionPlan?.graphicRole || buildGraphicRoleFallback(params.commercialAngle, params.productType),
    180,
  );

  return {
    productLabel: productProfile.singularLabel,
    productGuidance: productProfile.visualGuidance,
    designGoal: productProfile.designGoal,
    marketLabel: productProfile.marketLabel,
    aspectRatio: params.aspectRatio,
    quotedSlogan,
    buyerContext,
    visualConcept,
    creativeDirection,
    style,
    styleCorrection,
    niche,
    buyer,
    buyerTruth,
    humorMechanism,
    graphicRole,
    purchaseReason,
    commercialAngleReason,
    commercialMode: cleanText(params.commercialMode, 140),
    humorMode: cleanText(params.humorMode, 140),
    humorIntensity: cleanText(params.humorIntensity, 80),
    composition,
    compactComposition,
    renderFinish,
    palette,
    visualLane,
    phraseLane: cleanText(phraseLane, 140),
    thumbnailHook: cleanText(params.thumbnailHook, 160),
    shirtTest: cleanText(params.shirtTest, 160),
    visualMetaphor: cleanText(params.visualMetaphor, 160),
    readability,
    guardrails,
    avoids,
    refinement: cleanText(params.refinementText, 160),
    diversity: cleanText(diversity, 160),
  };
}

function sloganLine(facts: ImagePromptFacts): string {
  if (!facts.quotedSlogan) {
    return "Text: no extra words unless the brief requires them; keep any text short and clean.";
  }
  return `Exact slogan text: ${facts.quotedSlogan}. Render it once, spelled exactly, in clean real letterforms.`;
}

function joinLine(label: string, value?: string): string {
  return value ? `${label}: ${value}` : "";
}

function joinListLine(label: string, values: string[]): string {
  return values.length > 0 ? `${label}: ${values.join("; ")}` : "";
}

function buildCompactPrompt(facts: ImagePromptFacts): string {
  const styleLine = [facts.style, facts.styleCorrection].filter(Boolean).join("; ");
  const layoutLine = `${facts.aspectRatio}; ${facts.productGuidance} ${facts.compactComposition}`.trim();
  const qualityLine = "Quality: one clear focal hierarchy, 2-3 solid screen-print colors, crisp edges, strong contrast, thumbnail-readable type. The graphic supports the buyer truth without literal clip-art, repeated slogan text, or extra copy.";
  return [
    `Create isolated flat print-ready ${facts.productLabel} artwork on a pure white RGB(255,255,255) #FFFFFF background. Output artwork only: no garment, shirt outline, hoodie, hanger, mannequin, model, folded product, mockup, product photo, frame, shadow, gradient, cream, grey, or off-white background.`,
    sloganLine(facts),
    joinLine("Buyer/niche", facts.buyerContext),
    joinLine("Buyer truth", facts.buyerTruth),
    joinLine("Humor mechanism", facts.humorMechanism),
    joinLine("Graphic role", facts.graphicRole),
    joinLine("Visual concept", facts.visualConcept),
    joinLine("Style", styleLine),
    joinLine("Layout", layoutLine),
    joinLine("Palette", facts.palette),
    joinLine("Render finish", facts.renderFinish),
    joinLine("Readability", facts.readability),
    qualityLine,
  ].filter(Boolean).join("\n");
}

function buildFullPrompt(facts: ImagePromptFacts): string {
  return [
    "FINAL GEMINI IMAGE PROMPT - CLEAN FULL MODE",
    `Create ${facts.designGoal} for a ${facts.productLabel}, optimized for ${facts.marketLabel}. Isolated printable art only on pure white RGB(255,255,255) #FFFFFF; no garment, shirt silhouette, hoodie, hanger, mannequin, model, folded product, mockup, product photo, frame, cast shadow, gradient, cream, grey, or off-white background.`,
    sloganLine(facts),
    joinLine("Buyer/niche", facts.buyerContext),
    joinLine("Buyer truth to visualize", facts.buyerTruth),
    joinLine("Humor mechanism", facts.humorMechanism),
    joinLine("Purchase trigger", facts.purchaseReason || facts.commercialAngleReason),
    joinLine("Commercial mode", [facts.commercialMode, facts.humorMode, facts.humorIntensity ? `intensity ${facts.humorIntensity}` : ""].filter(Boolean).join("; ")),
    joinLine("Visual concept", facts.visualConcept),
    joinLine("Creative direction", facts.creativeDirection),
    joinLine("Style lane", facts.style),
    joinLine("Composition", `${facts.aspectRatio}; ${facts.productGuidance} ${facts.composition}`.trim()),
    joinLine("Best visual lane", facts.visualLane),
    joinLine("Phrase lane", facts.phraseLane),
    joinLine("Visual metaphor", facts.visualMetaphor),
    joinLine("Palette", facts.palette),
    joinLine("Render finish", facts.renderFinish),
    joinLine("Thumbnail/readability goal", facts.thumbnailHook || facts.readability),
    joinLine("Shirt test", facts.shirtTest),
    joinListLine("Wearability guardrails", facts.guardrails),
    joinListLine("Avoid", facts.avoids),
    joinLine("User refinement", facts.refinement),
    joinLine("Run diversity", facts.diversity),
    `Final quality rule: make the slogan or focal hook instantly readable, use one clear focal hierarchy, keep edges sharp and intentional, use solid fills instead of AI gloss or faux 3D, and remove repeated slogan text, extra copy, or decorative clutter that does not strengthen the buyer truth.`,
  ].filter(Boolean).join("\n");
}

function buildRepairFallbackPrompt(facts: ImagePromptFacts): string {
  const slogan = facts.quotedSlogan ? `using exact slogan ${facts.quotedSlogan}` : "with no extra text unless required";
  return [
    `Repair-safe ${facts.productLabel} prompt ${slogan}.`,
    `Keep the same buyer truth: ${facts.buyerTruth || facts.niche || "the target buyer identity"}.`,
    `Use ${facts.style || "a clean merch style"}, ${facts.composition || facts.productGuidance}, palette: ${facts.palette}.`,
    `Output isolated flat printable artwork on pure white RGB(255,255,255) #FFFFFF only; no garment, mockup, model, product photo, shirt outline, frame, shadow, repeated slogan text, warped letters, muddy detail, glossy AI effects, or fuzzy edges.`,
    `Make the result sharper, more readable, and more commercially wearable than the failed attempt.`,
  ].filter(Boolean).join(" ");
}

function buildMinimalFallbackPrompt(facts: ImagePromptFacts): string {
  const slogan = facts.quotedSlogan ? ` Exact slogan: ${facts.quotedSlogan}.` : "";
  return `Minimal safe prompt: isolated flat print-ready ${facts.productLabel} artwork for ${facts.niche || "this buyer niche"} on pure white RGB(255,255,255) #FFFFFF.${slogan} ${facts.visualConcept || facts.buyerTruth || ""} Style: ${facts.style || "clean screen-print merch"}; layout: ${facts.composition || facts.productGuidance}; palette: ${facts.palette}; crisp solid fills, readable typography, no mockup, no garment, no product photo, no extra text.`;
}

export function buildImagePromptVariants(params: ImagePromptVariantParams) {
  const productProfile = getProductProfile(params.productType || "t-shirt");
  const promptMode = normalizePromptMode(params.promptMode);
  const facts = buildImagePromptFacts(params, productProfile);
  const primaryPrompt = promptMode === "compact" ? buildCompactPrompt(facts) : buildFullPrompt(facts);

  return [
    primaryPrompt.trim(),
    buildRepairFallbackPrompt(facts).trim(),
    buildMinimalFallbackPrompt(facts).trim(),
  ];
}
