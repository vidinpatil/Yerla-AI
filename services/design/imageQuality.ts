import sharp from "sharp";
import { getProductProfile, normalizeProductType } from "../../src/constants/productProfiles.ts";
import { normalizeCommercialAngle } from "../../src/constants/commercialAngles.ts";
import type { TrendMerchBrief } from "../merchBrief.ts";
import { computeTextRenderReadinessScore, getTextRenderRiskLevel } from "../designHelpers.ts";

export type ImageQualityState = "ready" | "weak_review" | "broken";

export type ImageExecutionPlan = {
  recommendedStyle?: string;
  primaryPhraseLane?: string;
  buyerRoleFocus?: string;
  angleReasonFocus?: string;
  commercialModeFocus?: string;
  humorModeFocus?: string;
  humorIntensityFocus?: "safe" | "strong" | "weird";
  shirtTestFocus?: string;
  thumbnailTestFocus?: string;
  visualMetaphorFocus?: string;
  copyGuardrailFocus: string[];
  visualAvoidFocus: string[];
  heroTextStrategy: string;
  graphicRole: string;
  layoutRule: string;
  styleGuardrails: string[];
  disallowedPatterns: string[];
  textRenderReadiness: number;
  textRenderRisk: "low" | "moderate" | "high";
  styleMismatchRisk: boolean;
  styleMismatchReason?: string;
};

export type ImageQualityReview = {
  overallScore: number;
  state: ImageQualityState;
  reasons: string[];
  repairPrompt: string;
};

type BuildImageExecutionPlanParams = {
  productType?: string | null;
  slogan?: string | null;
  style?: string | null;
  niche?: string | null;
  nicheBranch?: string | null;
  buyerPersona?: string | null;
  buyerHook?: string | null;
  commercialAngle?: string | null;
  commercialAngleReason?: string | null;
  compositionLayout?: string | null;
  usedStylesInRun?: string[] | null;
  merchBrief?: TrendMerchBrief | null;
};

type ReviewGeneratedImageParams = {
  imagePath: string;
  productType?: string | null;
  style?: string | null;
  slogan?: string | null;
  executionPlan: ImageExecutionPlan;
};

function normalizeText(value: any) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normalizeList(values: any, limit = 4) {
  const raw = Array.isArray(values)
    ? values
    : typeof values === "string"
      ? values.split(/[\n,;|]+/)
      : [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const value of raw) {
    const item = normalizeText(value);
    if (!item) continue;
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(item);
    if (normalized.length >= limit) break;
  }
  return normalized;
}

function tokenize(value: string) {
  return normalizeText(value)
    .toLowerCase()
    .split(/[^a-z0-9']+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3);
}

function pickPrimaryPhraseLane(slogan: string, phraseLanes: string[]) {
  const sloganTokens = tokenize(slogan);
  if (phraseLanes.length === 0) return undefined;
  if (sloganTokens.length === 0) return phraseLanes[0];
  const scored = phraseLanes
    .map((lane) => ({
      lane,
      score: tokenize(lane).filter((token) => sloganTokens.includes(token)).length,
    }))
    .sort((a, b) => b.score - a.score);
  return scored[0]?.lane || phraseLanes[0];
}

function buildHeroTextStrategy(
  productType: string,
  commercialAngle: string,
  slogan: string,
  textRenderRisk: "low" | "moderate" | "high",
  compositionLayout: string,
) {
  const wordCount = normalizeText(slogan).split(/\s+/).filter(Boolean).length;
  if (productType === "hat") {
    return "Use an ultra-clear front-of-hat hierarchy with very short wording, bold solid fills, and no thin detail work.";
  }
  if (productType === "mug" || productType === "sticker" || productType === "phone-case") {
    return "Keep the focal phrase concise, bold, and readable at arm's length with thick solid-fill letterforms.";
  }
  if (textRenderRisk === "high") {
    if (/badge|crest|emblem|patch/i.test(compositionLayout)) {
      return "Treat the slogan as a high-complexity text render: use a chunky badge-style lockup, keep it to two or three thick lines, and avoid tiny secondary wording.";
    }
    if (/bold typographic stack|simple centered text|stacked arch/i.test(compositionLayout)) {
      return "Treat the slogan as a high-complexity text render: break it into at most three chunky stacked bands with bold solid-fill letters. The biggest word or phrase gets 3x the visual weight of the supporting text. No thin lines, no tiny secondary copy.";
    }
    if (/vintage sunset silhouette|illustrated scene|asymmetric character/i.test(compositionLayout)) {
      return "Treat the slogan as a high-complexity text render: keep the text portion compact and bold - two lines maximum, thick solid fills. Let the illustration carry the visual complexity so the text stays clean.";
    }
    return "Treat the slogan as a high-complexity text render: keep the lockup compact, use thick solid-fill lettering, avoid delicate line work, and let the supporting graphic reduce text strain instead of adding more copy.";
  }
  if (textRenderRisk === "moderate") {
    return "Keep the phrase on a compact readable lockup with bold fills, limited secondary copy, and no fragile or over-stacked text treatment.";
  }
  if (commercialAngle === "humor_sarcasm" || commercialAngle === "pride_identity" || commercialAngle === "profession_tribe") {
    return wordCount <= 6
      ? "Make the hero phrase dominant with bold solid-fill key words and immediate two-second readability."
      : "Use one dominant hero phrase with solid-fill key words and a clear weight hierarchy that still reads instantly.";
  }
  if (commercialAngle === "emotional_sentimental" || commercialAngle === "gifting") {
    return "Use warm but still substantial typography with clear headline emphasis and supportive secondary wording only if it helps the message.";
  }
  return "Use a strong merch-first hierarchy with a dominant focal phrase, solid-fill key words, and reliable thumbnail readability.";
}

function buildGraphicRole(commercialAngle: string, productType: string) {
  if (productType === "hat") {
    return "Keep graphics patch-friendly and secondary to the headline wording.";
  }
  if (commercialAngle === "humor_sarcasm") {
    return "Any icon or illustration must amplify the punchline without repeating it literally or floating below the text like filler.";
  }
  if (commercialAngle === "pride_identity" || commercialAngle === "profession_tribe") {
    return "Use supporting iconography only when it signals insider identity or buyer-world recognition.";
  }
  if (commercialAngle === "emotional_sentimental" || commercialAngle === "gifting") {
    return "Use one meaningful supporting symbol that deepens warmth; avoid generic sentimental clip art.";
  }
  return "Use supporting graphic elements only when they sharpen the buyer identity or improve the focal idea.";
}

function buildLayoutRule(productType: string, commercialAngle: string, compositionLayout: string, textRenderRisk: "low" | "moderate" | "high") {
  if (productType === "phone-case") {
    return "Use a vertical layout that protects the camera cutout zone and keeps the key phrase visually dominant.";
  }
  if (productType === "mug") {
    return "Use a wrap-friendly horizontal or centered layout with strong readability from a short distance.";
  }
  if (productType === "poster") {
    return "Poster depth is allowed, but hierarchy must still feel commercial rather than like generic wall art.";
  }
  if (/pocket|left chest|left-chest/.test(compositionLayout)) {
    return "Use a compact left-chest / pocket-style composition - small, tight, and readable with no oversized poster stack.";
  }

  // Per-layout structural instructions
  if (/bold typographic stack/i.test(compositionLayout)) {
    return "LAYOUT: Bold Typographic Stack. Typography IS the entire design - no circular frame, no badge border. Stack the key words with deliberate size contrast: the most important word dominates at 2-3x the size of the supporting line. No illustrations required; if any icon is used it must be tiny and subordinate. Leave generous white space around the type cluster. The result should look like a premium streetwear statement, not a sports badge.";
  }
  if (/simple centered text/i.test(compositionLayout)) {
    return "LAYOUT: Simple Centered Text. Pure typography, centered, no frame or enclosing shape. One or two lines of bold solid-fill text. Maximum 3 colors. No illustration. The words carry all the visual weight. Clean, confident, and instantly readable at thumbnail size.";
  }
  if (/vintage sunset silhouette/i.test(compositionLayout)) {
    return "LAYOUT: Vintage Sunset Silhouette. Build 3-4 horizontal color bands radiating from a horizon line (the classic retro sunrise/sunset arc). Place ONE strong silhouette centered against the sun - a person, animal, or hobby object. Text appears above the horizon in bold condensed retro type, or curves along the bottom arc below the silhouette. NO circular badge border enclosing the whole design. The horizon bands ARE the structural frame.";
  }
  if (/half object half text/i.test(compositionLayout)) {
    return "LAYOUT: Half Object Half Text. Split the canvas vertically or diagonally: one half holds a bold graphic element (hobby object, animal, icon) and the other half holds strong typography. The hard split edge creates visual tension. The graphic and text must feel like they belong together, not like two separate designs pasted side by side. No circular enclosure.";
  }
  if (/illustrated scene/i.test(compositionLayout)) {
    return "LAYOUT: Illustrated Scene. Build a small but detailed scene or vignette - a character or object in a recognizable context (on a trail, in a kitchen, at a desk). The scene is the hero; text appears naturally above, below, or integrated into the scene. NOT centered in a circular badge. The scene should feel like a moment, not a logo. Typography is secondary and placed to complement the scene, not dominate it.";
  }
  if (/retro horizontal banner/i.test(compositionLayout)) {
    return "LAYOUT: Retro Horizontal Banner. Wide landscape composition. The main phrase reads left-to-right in bold retro lettering. A supporting icon or small illustration flanks the text on one or both sides. No circular border enclosing the composition. Think vintage bumper sticker or old-school team banner - horizontal, punchy, and easy to read.";
  }
  if (/collection grid/i.test(compositionLayout)) {
    return "LAYOUT: Collection Grid. Arrange 4-9 small related icons or objects in an evenly spaced grid or loose cluster. The grid IS the design - text above or below names the collection. No circular badge frame. Each icon should be recognizable and niche-specific. The overall shape reads as a rectangle or slight oval, not a circle with text arched around it.";
  }
  if (/asymmetric character/i.test(compositionLayout)) {
    return "LAYOUT: Asymmetric Character Layout. Place the illustrated character or mascot off-center (left or right third of canvas). The typography fills the open space beside it with strong weight and deliberate hierarchy. The composition is intentionally unbalanced - the tension between the character and the text IS the design. No circular enclosing border.";
  }
  if (/heartbeat line/i.test(compositionLayout)) {
    return "LAYOUT: Heartbeat Line Design. A single horizontal heartbeat/EKG line runs across the center of the canvas. At the peak of the spike, replace the spike shape with a niche-specific silhouette (disc, guitar, dog, leaf - whatever fits the niche). The main slogan text appears above or below the line in bold type. Simple, minimal, and instantly recognizable.";
  }
  if (/stacked arch typography/i.test(compositionLayout)) {
    return "LAYOUT: Stacked Arch Typography. The main slogan is split into 3 parts: a short arched top phrase curving upward, a massive center word at 3-4x the size of everything else, and a short curved bottom phrase. This creates a classic arch-word-arch structure. If a supporting graphic is used it sits inside the arch or above/below the stack. Keep it tight and chest-print sized.";
  }
  if (/badge|crest|emblem|patch/i.test(compositionLayout)) {
    return "LAYOUT: Badge / Crest. Use a compact circular or shield-shaped badge with one clear headline and tightly controlled supporting elements. Arched text at top and bottom arcs is allowed but must not crowd the center focal element. Keep it tight and chest-print sized - not a large poster circle.";
  }

  // Fallback by angle
  if (textRenderRisk !== "low") {
    return "Use a compact chest-print composition with two or three strong text bands at most; avoid tall poster stacking and tiny supporting copy.";
  }
  if (commercialAngle === "humor_sarcasm" || commercialAngle === "pride_identity") {
    return "Prefer chest-print hierarchy over poster stacking: one dominant focal phrase, supporting line below or around it, and no tall narrow poster layout.";
  }
  return "Use a chest-print composition with strong hierarchy, balanced negative space, and no poster-like vertical stacking.";
}

function buildStyleGuardrails(params: BuildImageExecutionPlanParams, commercialAngle: string) {
  const style = normalizeText(params.style);
  const recommendedStyle = normalizeText(params.merchBrief?.recommendedStyle);
  const usedStyles = normalizeList(params.usedStylesInRun, 3);
  const textRenderRisk = getTextRenderRiskLevel({
    slogan: params.slogan,
    product_type: params.productType,
    composition_layout: params.compositionLayout,
  });
  const guardrails: string[] = [];

  if (recommendedStyle) {
    guardrails.push(`Lean toward ${recommendedStyle} styling unless the final composition clearly improves by departing from it.`);
  }
  if (usedStyles.length > 0) {
    guardrails.push(`Avoid repeating the last run's exact formula from ${usedStyles.join(", ")}.`);
  }
  if ((commercialAngle === "humor_sarcasm" || commercialAngle === "pride_identity" || commercialAngle === "profession_tribe") && /line art/i.test(style)) {
    guardrails.push("Do not let the typography drift into thin gallery-style line art; keep the merch statement visually substantial.");
  }
  if (/clean typography/i.test(style)) {
    guardrails.push("Keep the icon or accent secondary; the premium typographic hierarchy has to remain the main reason the design works.");
  }
  if (/deadpan bold type/i.test(style)) {
    guardrails.push("Let the line do most of the work: one dominant headline, one tiny supporting accent at most, and zero filler clutter.");
  }
  if (/typographic/i.test(style)) {
    guardrails.push("Let the lettering feel custom, but do not fragment the slogan into too many competing type personalities.");
  }
  if (/retro groovy/i.test(style)) {
    guardrails.push("Keep the groovy movement broad and readable; avoid psychedelic clutter or novelty symbols taking over the slogan.");
  }
  if (/vintage distressed/i.test(style)) {
    guardrails.push("Build the hierarchy first, then distress it; worn texture should never make the headline feel faded or muddy.");
  }
  if (/bold retro/i.test(style)) {
    guardrails.push("Keep the badge geometry strong and the headline immediate; supporting arcs or laurels must not crowd the main read.");
  }
  if (/minimalist/i.test(style)) {
    guardrails.push("Protect optical weight and thumbnail clarity; refined minimalism should not become faint, airy, or gallery-fragile.");
  }
  if (/pop art/i.test(style)) {
    guardrails.push("Keep the graphic punch bold but controlled; limit loud comic-book clutter so the slogan still wins first.");
  }
  if (/gorpcore utility/i.test(style)) {
    guardrails.push("Technical map cues should sharpen the identity, not make the design feel like a cold spec sheet with weak merch impact.");
  }
  if (commercialAngle === "aesthetic_lifestyle" && /vintage distressed|hand-drawn imperfect/i.test(style)) {
    guardrails.push("Keep the finish premium and intentional; do not over-distress a concept that should feel clean and elevated.");
  }
  if (commercialAngle === "emotional_sentimental" && /pop art|gorpcore utility/i.test(style)) {
    guardrails.push("Keep the warmth human and personal; do not let the style become cold, technical, or overly loud.");
  }
  if (/90s bootleg/i.test(style)) {
    guardrails.push("Keep the headline dominant and readable; nostalgia collage details can support the statement but must not bury it.");
  }
  if (/70s wavy retro/i.test(style)) {
    guardrails.push("Allow retro movement, but keep the lettering broad, thick, and readable instead of over-warped or overly decorative.");
  }
  if (/vintage mascot/i.test(style)) {
    guardrails.push("The mascot should feel like a genuine vintage character or patch emblem, not generic clip-art or a modern brand icon.");
  }
  if (/cute mascot truth/i.test(style)) {
    guardrails.push("Keep the mascot expressive and supportive, but the line still has to win first at thumbnail size.");
  }
  if (/vintage hobby badge/i.test(style)) {
    guardrails.push("Keep the badge structure tight and insider-specific; do not overfill the crest with extra text or symbols.");
  }
  if (/tarot card/i.test(style)) {
    guardrails.push("Keep the tarot-style frame merch-readable: one strong title area, limited secondary text, and no poster-like storytelling clutter.");
  }
  if (textRenderRisk === "high") {
    guardrails.push("The slogan is text-heavy for image rendering, so keep the hierarchy chunky, compact, and free of thin stacked filler wording.");
  } else if (textRenderRisk === "moderate") {
    guardrails.push("Keep the wording compact and bold enough that the design still reads clearly at thumbnail size.");
  }
  return normalizeList(guardrails, 5);
}

function getStyleMismatchReason(style: string, commercialAngle: string) {
  if ((commercialAngle === "humor_sarcasm" || commercialAngle === "pride_identity" || commercialAngle === "profession_tribe") && /line art/i.test(style)) {
    return "The chosen style is too thin and gallery-like for a slogan that needs bolder statement energy.";
  }
  if ((commercialAngle === "humor_sarcasm" || commercialAngle === "pride_identity" || commercialAngle === "profession_tribe") && /tarot card/i.test(style)) {
    return "The mystical framed card treatment is overpowering a slogan that needs immediate merch clarity and statement energy.";
  }
  if ((commercialAngle === "emotional_sentimental" || commercialAngle === "gifting") && /90s bootleg/i.test(style)) {
    return "The dramatic collage energy is too loud for a sentimental or gifting idea that should feel warmer and more personal.";
  }
  if ((commercialAngle === "emotional_sentimental" || commercialAngle === "gifting") && /deadpan bold type/i.test(style)) {
    return "The dry typographic treatment is too blunt for a warmer sentimental or gifting concept.";
  }
  if (commercialAngle === "aesthetic_lifestyle" && /vintage mascot/i.test(style)) {
    return "The playful mascot treatment is too character-driven for a concept that should feel cleaner and more elevated.";
  }
  if (commercialAngle === "aesthetic_lifestyle" && /vintage hobby badge/i.test(style)) {
    return "The hobby-badge treatment is too identity-led for a concept that should feel cleaner and more elevated.";
  }
  return "";
}

function buildDisallowedPatterns(productType: string, commercialAngle: string) {
  const patterns = [
    "Outline-only headline text",
    "Thin or low-fill hero text",
    "Weak contrast on the key selling words",
    "Generic icon floating below the text like filler",
    "Decorative clutter that does not support the slogan",
    "Garment mockup, t-shirt silhouette, or product photo instead of isolated artwork",
    "Repeated slogan text or decorative copy echoes",
  ];

  if (productType !== "poster") {
    patterns.push("Poster-like tall narrow layout that does not feel shirt-ready");
  }
  if (commercialAngle === "humor_sarcasm" || commercialAngle === "pride_identity" || commercialAngle === "profession_tribe") {
    patterns.push("Thin elegant line-art treatment for a slogan that needs bold statement energy");
  }

  return normalizeList(patterns, 8);
}

export function buildImageExecutionPlan(params: BuildImageExecutionPlanParams): ImageExecutionPlan {
  const productType = normalizeProductType(params.productType || "t-shirt");
  const commercialAngle = normalizeCommercialAngle(params.commercialAngle || "pride_identity");
  const buyerRoles = normalizeList(params.merchBrief?.buyerRoles, 3);
  const coreBuyerWorld = normalizeText(params.merchBrief?.coreBuyerWorld);
  const normalizedCompositionLayout = normalizeText(params.compositionLayout).toLowerCase();
  const textRenderReadiness = computeTextRenderReadinessScore({
    slogan: normalizeText(params.slogan),
    product_type: productType,
    composition_layout: normalizedCompositionLayout,
  });
  const textRenderRisk = getTextRenderRiskLevel({
    slogan: normalizeText(params.slogan),
    product_type: productType,
    composition_layout: normalizedCompositionLayout,
  });
  const buyerRoleFocus =
    coreBuyerWorld ||
    buyerRoles[0] ||
    normalizeText(params.buyerHook) ||
    normalizeText(params.buyerPersona) ||
    normalizeText(params.nicheBranch || params.niche) ||
    undefined;
  const primaryPhraseLane = pickPrimaryPhraseLane(
    normalizeText(params.slogan),
    normalizeList(params.merchBrief?.phraseLanes, 5),
  );
  const recommendedStyle = normalizeText(params.merchBrief?.recommendedStyle) || undefined;
  const actualStyle = normalizeText(params.style);
  const styleMismatchReason = actualStyle ? getStyleMismatchReason(actualStyle, commercialAngle) : "";
  const styleMismatchRisk = Boolean(styleMismatchReason);

  return {
    recommendedStyle,
    primaryPhraseLane,
    buyerRoleFocus,
    angleReasonFocus: normalizeText(params.commercialAngleReason) || undefined,
    commercialModeFocus: normalizeText(params.merchBrief?.commercialModes?.[0]) || undefined,
    humorModeFocus: normalizeText(params.merchBrief?.humorModes?.[0]) || undefined,
    humorIntensityFocus: ["safe", "strong", "weird"].includes(String(params.merchBrief?.humorIntensityDefault))
      ? (String(params.merchBrief?.humorIntensityDefault) as any)
      : undefined,
    shirtTestFocus: normalizeText(params.merchBrief?.shirtTests?.[0]) || undefined,
    thumbnailTestFocus: normalizeText(params.merchBrief?.thumbnailTests?.[0]) || undefined,
    visualMetaphorFocus: normalizeText(params.merchBrief?.visualMetaphors?.[0]) || undefined,
    copyGuardrailFocus: normalizeList(params.merchBrief?.copyGuardrails, 3),
    visualAvoidFocus: normalizeList(params.merchBrief?.avoidList, 3),
    heroTextStrategy: buildHeroTextStrategy(productType, commercialAngle, normalizeText(params.slogan), textRenderRisk, normalizedCompositionLayout),
    graphicRole: buildGraphicRole(commercialAngle, productType),
    layoutRule: buildLayoutRule(productType, commercialAngle, normalizedCompositionLayout, textRenderRisk),
    styleGuardrails: buildStyleGuardrails(params, commercialAngle),
    disallowedPatterns: buildDisallowedPatterns(productType, commercialAngle),
    textRenderReadiness,
    textRenderRisk,
    styleMismatchRisk,
    styleMismatchReason: styleMismatchReason || undefined,
  };
}

function buildRepairPromptFromReasons(reasons: string[], executionPlan: ImageExecutionPlan, productType: string) {
  const productProfile = getProductProfile(productType);
  const cleanedReasons = Array.isArray(reasons)
    ? reasons.map((r) => String(r || "").trim()).filter(Boolean)
    : [];
  const reasonText = cleanedReasons.length > 0
    ? cleanedReasons.join("; ")
    : "The previous result looked too weak or generic for merch.";
  const guardrailText = executionPlan.styleGuardrails.length > 0
    ? `STYLE GUARDRAILS: ${executionPlan.styleGuardrails.join(" ")}`
    : "";

  // Lift the most actionable failure reasons to the very top of the repair
  // block. The function already concatenated reasons after
  // `REPAIR THE DESIGN FOR ...:` but they got buried under a wall of
  // generic guidance (HERO TEXT RULE, GRAPHIC ROLE, etc.), and the model
  // often regenerated with the same defect. Promoting them as
  // `PRIMARY FIX:` / `SECONDARY FIX:` lines before any other instruction
  // keeps the same data but gives the actual defect the strongest
  // position in the prompt.
  //
  // Both are emitted only when a real reason exists — empty / nullish
  // input never produces a stub line. Same data, reordered.
  const primaryFix = cleanedReasons[0]
    ? `PRIMARY FIX: ${cleanedReasons[0]}`
    : "";
  const secondaryFix = cleanedReasons[1]
    ? `SECONDARY FIX: ${cleanedReasons[1]}`
    : "";

  return [
    primaryFix,
    secondaryFix,
    `REPAIR THE DESIGN FOR ${productProfile.marketLabel.toUpperCase()}: ${reasonText}`,
    "Keep the same buyer and slogan, but rebuild the composition so it feels like a real premium merch graphic.",
    `HERO TEXT RULE: ${executionPlan.heroTextStrategy}`,
    `GRAPHIC ROLE: ${executionPlan.graphicRole}`,
    `LAYOUT RULE: ${executionPlan.layoutRule}`,
    executionPlan.commercialModeFocus ? `COMMERCIAL MODE: ${executionPlan.commercialModeFocus}` : "",
    executionPlan.humorModeFocus ? `HUMOR MODE: ${executionPlan.humorModeFocus}` : "",
    executionPlan.humorIntensityFocus ? `HUMOR INTENSITY: ${executionPlan.humorIntensityFocus}` : "",
    executionPlan.shirtTestFocus ? `SHIRT TEST: ${executionPlan.shirtTestFocus}` : "",
    executionPlan.thumbnailTestFocus ? `THUMBNAIL TEST: ${executionPlan.thumbnailTestFocus}` : "",
    executionPlan.visualMetaphorFocus ? `VISUAL METAPHOR: ${executionPlan.visualMetaphorFocus}` : "",
    executionPlan.textRenderRisk !== "low"
      ? `TEXT RENDER RISK: ${executionPlan.textRenderRisk}. Keep the lockup compact, bold, and limited to the fewest strong text bands possible.`
      : "",
    guardrailText,
    `DO NOT ALLOW: ${executionPlan.disallowedPatterns.join("; ")}`,
    "Make the main phrase read clearly at thumbnail size with stronger weight, cleaner hierarchy, and a more deliberate focal decision.",
  ].filter(Boolean).join("\n");
}

export async function reviewGeneratedImage(params: ReviewGeneratedImageParams): Promise<ImageQualityReview> {
  const productType = normalizeProductType(params.productType || "t-shirt");
  const productProfile = getProductProfile(productType);
  const style = normalizeText(params.style);

  const { data, info } = await sharp(params.imagePath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width || 1;
  const height = info.height || 1;
  const totalPixels = width * height;
  let visiblePixels = 0;
  let solidPixels = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  const colorBuckets = new Map<string, number>();
  const rowVisibleCounts = new Array<number>(height).fill(0);
  let luminanceSum = 0;
  let luminanceSqSum = 0;
  let luminanceSamples = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixelIndex = ((y * width) + x) * info.channels;
      const alpha = data[pixelIndex + 3];
      // Alpha was previously skipped at <=24, which discarded the soft-edge halo
      // pixels that anti-aliasing and edge refinement intentionally produce. That
      // skew made post-cleanup designs look "thinner" to the gate than they are
      // and triggered false weak_review/broken classifications. Counting alpha >= 8
      // as visible recovers anti-aliased edges without admitting fully transparent
      // pixels.
      if (alpha < 8) continue;
      visiblePixels += 1;
      if (alpha >= 160) solidPixels += 1;
      rowVisibleCounts[y] += 1;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      const red = data[pixelIndex] ?? 0;
      const green = data[pixelIndex + 1] ?? 0;
      const blue = data[pixelIndex + 2] ?? 0;
      if (alpha >= 160) {
        const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
        luminanceSum += luminance;
        luminanceSqSum += luminance * luminance;
        luminanceSamples += 1;
      }
      const bucketKey = `${red >> 5}-${green >> 5}-${blue >> 5}`;
      colorBuckets.set(bucketKey, (colorBuckets.get(bucketKey) || 0) + 1);
    }
  }

  const reasons: string[] = [];
  if (visiblePixels === 0 || maxX < 0 || maxY < 0) {
    return {
      overallScore: 0,
      state: "broken",
      reasons: ["The generated image rendered empty or fully transparent artwork."],
      repairPrompt: buildRepairPromptFromReasons(["The previous result rendered as empty or fully transparent artwork."], params.executionPlan, productType),
    };
  }

  const bboxWidth = Math.max(1, maxX - minX + 1);
  const bboxHeight = Math.max(1, maxY - minY + 1);
  const bboxArea = bboxWidth * bboxHeight;
  const visibleRatio = visiblePixels / totalPixels;
  const solidRatio = solidPixels / Math.max(1, visiblePixels);
  const fillRatio = visiblePixels / Math.max(1, bboxArea);
  const bboxWidthRatio = bboxWidth / width;
  const bboxHeightRatio = bboxHeight / height;
  const dominantBucketRatio = Math.max(0, ...Array.from(colorBuckets.values())) / Math.max(1, visiblePixels);

  let edgeVisiblePixels = 0;
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      if (x !== minX && x !== maxX && y !== minY && y !== maxY) continue;
      const alpha = data[((y * width) + x) * info.channels + 3];
      if (alpha >= 8) edgeVisiblePixels += 1;
    }
  }
  const edgeVisibleRatio = edgeVisiblePixels / Math.max(1, visiblePixels);
  const averageLuminance = luminanceSamples > 0 ? luminanceSum / luminanceSamples : 0;
  const luminanceVariance = luminanceSamples > 0
    ? Math.max(0, (luminanceSqSum / luminanceSamples) - (averageLuminance * averageLuminance))
    : 0;
  const luminanceStdDev = Math.sqrt(luminanceVariance);
  const rowBandThreshold = Math.max(10, Math.floor(bboxWidth * 0.12));
  let textBandCount = 0;
  let inBand = false;
  for (let y = minY; y <= maxY; y += 1) {
    const rowVisible = rowVisibleCounts[y] || 0;
    const isBand = rowVisible >= rowBandThreshold;
    if (isBand && !inBand) {
      textBandCount += 1;
      inBand = true;
    } else if (!isBand) {
      inBand = false;
    }
  }

  let score = 0.76;

  if (visibleRatio < 0.018 || bboxWidthRatio < 0.18 || bboxHeightRatio < 0.14) {
    reasons.push("The design reads too small or faint to work as a strong product thumbnail.");
    score -= 0.42;
  } else if (visibleRatio < 0.07 && productType !== "poster") {
    reasons.push("The overall fill is too light for reliable thumbnail readability.");
    score -= 0.18;
  }

  if (fillRatio < 0.11) {
    reasons.push("The artwork is mostly outline-driven or too airy, so the hero treatment lacks commercial weight.");
    score -= 0.2;
  } else if (fillRatio < 0.16) {
    reasons.push("The hero treatment is still a bit light and could use stronger fill weight.");
    score -= 0.1;
  }

  if (solidRatio < 0.52) {
    reasons.push("Too much of the visible artwork relies on faint semi-transparent detail instead of strong readable fills.");
    score -= 0.12;
  }

  if (edgeVisibleRatio > 0.42 && fillRatio < 0.16) {
    reasons.push("The composition looks thin-stroked and outline-heavy rather than like a premium merch graphic.");
    score -= 0.12;
  }

  if (productType !== "poster" && bboxHeightRatio > 0.86 && bboxWidthRatio < 0.72) {
    reasons.push("The layout feels too tall and poster-like for chest-print merch.");
    score -= 0.14;
  }

  if (
    productType !== "poster" &&
    productType !== "phone-case" &&
    visibleRatio > 0.24 &&
    bboxWidthRatio > 0.58 &&
    bboxHeightRatio > 0.68 &&
    fillRatio > 0.26 &&
    dominantBucketRatio > 0.24 &&
    solidRatio > 0.9 &&
    textBandCount <= 2
  ) {
    reasons.push("The image looks like a garment mockup or product silhouette instead of isolated printable artwork.");
    score -= 0.34;
  }

  if (params.executionPlan.thumbnailTestFocus && visibleRatio < 0.055) {
    reasons.push("The design is not carrying enough visible weight to pass a real marketplace thumbnail test.");
    score -= 0.08;
  }

  if (params.executionPlan.shirtTestFocus && fillRatio < 0.12) {
    reasons.push("The artwork feels too light or fragile to pass a proud-to-wear shirt test.");
    score -= 0.08;
  }

  if (textBandCount >= 6) {
    reasons.push("The design stacks too many text bands or repeated copy, so the slogan feels duplicated and cluttered.");
    score -= 0.16;
  } else if (textBandCount >= 5 && fillRatio > 0.14) {
    reasons.push("There is too much repeated or stacked copy competing with the main slogan.");
    score -= 0.08;
  }

  if (params.executionPlan.textRenderRisk === "high" && textBandCount >= 4) {
    reasons.push("The slogan is too text-heavy to survive this many stacked bands cleanly, so the render still feels cramped.");
    score -= 0.1;
  }

  if (params.executionPlan.textRenderRisk !== "low" && fillRatio < 0.14) {
    reasons.push("The typography is not carrying enough visual weight for a longer slogan, so the message feels fragile.");
    score -= 0.08;
  }

  if (dominantBucketRatio > 0.55 && luminanceStdDev < 0.08 && averageLuminance > 0.28 && averageLuminance < 0.78) {
    reasons.push("The artwork leans too heavily on one muddy mid-tone, so it lacks the crisp contrast a merch graphic needs.");
    score -= 0.08;
  }

  if (params.executionPlan.styleMismatchRisk) {
    reasons.push(params.executionPlan.styleMismatchReason || "The chosen style is weakening the merch clarity of the slogan.");
    score -= 0.12;
  }

  if ((/line art/i.test(style) || /minimalist/i.test(style)) && (visibleRatio < 0.06 || fillRatio < 0.12)) {
    reasons.push("The styling pushed the artwork toward gallery minimalism instead of buyer-ready merch clarity.");
    score -= 0.08;
  }

  score = Math.max(0, Math.min(1, score));
  const state: ImageQualityState =
    score < 0.38
      ? "broken"
      : score < 0.67
        ? "weak_review"
        : "ready";

  const dedupedReasons = normalizeList(reasons, 5);
  return {
    overallScore: Number(score.toFixed(3)),
    state,
    reasons: dedupedReasons,
    repairPrompt: buildRepairPromptFromReasons(
      dedupedReasons.length > 0
        ? dedupedReasons
        : [`The previous result did not feel commercially strong enough for ${productProfile.marketLabel}.`],
      params.executionPlan,
      productType,
    ),
  };
}
