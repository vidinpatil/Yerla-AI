import { Type } from "@google/genai";
import { normalizeUnitScore as normalizeScore } from "../normalize.ts";
import { buildCommercialAnglePromptList, getCommercialAngleLabel } from "../../src/constants/commercialAngles.ts";
import {
  buildPhraseFormulaShortList,
  PHRASE_FORMULA_VARIETY_RULE,
} from "../../src/constants/phraseFormulas.ts";
import { getProductProfile } from "../../src/constants/productProfiles.ts";
import { safeJsonParse } from "../utils.ts";
import {
  buildFallbackBriefs as buildFallbackBriefsHelper,
  normalizeBrief as normalizeBriefHelper,
  type CommercialBrief,
} from "../designHelpers.ts";

export function normalizeBrief(brief: any, fallback: {
  niche: string;
  nicheBranch?: string | null;
  branchFamily?: string | null;
  commercialAngle?: string | null;
  secondaryCommercialAngle?: string | null;
  bestDesignAngle?: string | null;
  buyerPersona?: string | null;
  buyerHook?: string | null;
  branchSellabilityScore?: number | null;
  exploratoryFlag?: boolean | null;
}): CommercialBrief {
  return normalizeBriefHelper(brief, fallback);
}

export function buildFallbackBriefs(params: {
  niche: string;
  nicheBranch?: string | null;
  branchFamily?: string | null;
  commercialAngle?: string | null;
  secondaryCommercialAngle?: string | null;
  bestDesignAngle?: string | null;
  buyerPersona?: string | null;
  buyerHook?: string | null;
  branchSellabilityScore?: number | null;
  exploratoryFlag?: boolean | null;
  isGiftable?: boolean;
}): CommercialBrief[] {
  return buildFallbackBriefsHelper(params);
}

export function buildCommercialBriefPrompt(params: {
  niche: string;
  marketData: string;
  trendContext: string;
  nicheBranch?: string | null;
  branchFamily?: string | null;
  commercialAngle?: string | null;
  secondaryCommercialAngle?: string | null;
  buyerPersona?: string | null;
  buyerHook?: string | null;
  branchSellabilityScore?: number | null;
  competitionReason?: string | null;
  isGiftable?: boolean;
  bestDesignAngle?: string | null;
  productLabel: string;
  marketLabel: string;
  keywordFitGuidance: string;
  designGoal: string;
  visualGuidance: string;
  sloganShape?: string;
  briefAngleHint?: string;
}) {
  return `You are a merch strategist for print-on-demand ${params.productLabel.toLowerCase()} products.
Build 4 commercial design briefs for the niche "${params.niche}" before any slogans are written.

MARKET RESEARCH:
${params.marketData}

${params.trendContext}

KNOWN CONTEXT:
- Existing niche branch: ${params.nicheBranch || "none yet"}
- Existing branch family: ${params.branchFamily || "none yet"}
- Primary angle hint: ${params.commercialAngle ? getCommercialAngleLabel(params.commercialAngle) : "none yet"}
- Secondary angle hint: ${params.secondaryCommercialAngle ? getCommercialAngleLabel(params.secondaryCommercialAngle) : "none"}
- Buyer persona: ${params.buyerPersona || `general ${params.productLabel.toLowerCase()} buyer`}
- Buyer hook: ${params.buyerHook || "not provided"}
- Branch sellability score: ${normalizeScore(params.branchSellabilityScore, 0.55).toFixed(2)}
- Competition gap: ${params.competitionReason || "not provided"}
- Giftable: ${params.isGiftable ? "yes" : "no"}
- Existing best design angle: ${params.bestDesignAngle || "none"}
- Product: ${params.productLabel}
- Product fit guidance: ${params.keywordFitGuidance}
- Design goal: ${params.designGoal}
- Visual guidance: ${params.visualGuidance}
${params.sloganShape ? `- Slogan shape for this product: ${params.sloganShape}` : ""}
${params.briefAngleHint ? `- Formula angles that convert best on ${params.productLabel.toLowerCase()}: ${params.briefAngleHint}` : ""}

PRODUCT-SPECIFIC SLOGAN ADAPTATION (mandatory):
A mug brief is NOT a t-shirt brief is NOT a poster brief. The buyer reads each product in a different context with different attention. Every slogan_direction MUST honor the product's slogan shape above. A long identity statement on a mug fails. A 1-word visual on a t-shirt fails. Match the wording length and energy to where the buyer's eyes actually land on this product.

SLOGAN DIRECTION RULES - critical for the slogan_direction field:
Each brief's slogan_direction must be a CONCRETE creative direction with a specific example of the FEELING or STRUCTURE that works, not a vague description.
It must point toward a line that lands immediately without setup phrases like "if you know you know", "let me explain", or "here's why".

PHRASE FORMULA MENU (each brief should anchor to ONE formula and name it in the slogan_direction so the idea stage knows which shape to follow):
${buildPhraseFormulaShortList()}

Across the 4 briefs you return, USE AT LEAST 3 DIFFERENT FORMULAS from the menu above. Do not anchor every brief to the same shape — same-shape briefs produce same-shape slogans, which kills batch variety. ${PHRASE_FORMULA_VARIETY_RULE}

VISUAL FOCUS RULES - critical for the visual_focus field:
visual_focus must name one strong graphic or layout move that amplifies the slogan or buyer signal.
It must not explain the copy literally with obvious stock icons, clip-art symbols, or by restating the sentence visually.
Avoid default filler visuals in humor-led briefs: coffee cup, battery icon, heart, lightning bolt, generic badge/seal, random arrows, or starbursts unless that exact object is the insider truth.
Prefer one tension-amplifying move: contradiction meter, warning strip, role-specific object in a failing state, paperwork stack, control panel, chaos map, or one scene/layout move that makes the buyer truth sharper.

By commercial angle:
- humor_sarcasm: Give the specific tension or contradiction inside the buyer's world. Example direction: "Capture the 'my body says stop but I'm already on court again' feeling - short, self-aware, funny because it's TRUE for this exact buyer, not a wordplay pun."
- pride_identity: Give the exact 'this is so me' declaration. Example direction: "A short, proud statement that ONLY someone deep in this niche would wear. Should feel earned, not explained."
- gifting: Give the recipient POV, not the gift-giver POV. Example direction: "Write as if the person receiving it reads it and thinks 'whoever gave me this GETS me' - specific enough that only this niche recipient would love it."
- profession_tribe: Give the insider language or shared knowledge. Example direction: "Use an insider observation that only people inside this world recognize as true - outsiders won't fully get it, insiders will love it."
- emotional_sentimental: Give the specific emotion, not generic warmth. Example direction: "Name the specific feeling of this niche at its best - the moment that made them fall in love with it."
- aesthetic_lifestyle: Give the vibe and look, not just the label. Example direction: "A short phrase that feels like a visual identity statement - something they'd put on a mood board."

BANNED slogan_direction patterns (never suggest these as direction):
- "Funny phrase about [X] and [Y]" - too vague, gives no direction
- "Something humorous related to [X]" - useless direction
- "A catchy slogan about [X]" - tells the model nothing
- "Only people in [X] would understand this" - still too meta; name the actual insider truth instead
- Any direction that ends in "...etc." or gives 3+ vague options

RULES:
1. Expand into buyer-minded niche branches, not random adjacent topics.
2. Every brief must choose one PRIMARY commercial angle from this list:
${buildCommercialAnglePromptList()}
3. Keep the set balanced: at least 1 brief should be a conservative, non-exploratory buyer-ready branch so the batch always includes a safe seller. Up to 2 briefs may be exploratory when the niche supports it.
4. HUMOR COVERAGE (read the MERCH STRATEGY BRIEF in the trend context above before answering):
   - If the brief lists ANY humorAngles, humorModes, buyerTensions, or insiderJokes, AT LEAST 2 of the 4 briefs you return MUST use humor_sarcasm or profession_tribe as their PRIMARY commercial angle, and their slogan_direction MUST encode one of those humor signals concretely (not as a generic "make it funny" instruction).
   - If "Default humor intensity" is "strong" or "weird", at least 3 of the 4 briefs MUST be humor-led (humor_sarcasm, profession_tribe, or a humor-led variant of pride_identity).
   - Humor is the differentiator on POD. Generic safe pride/identity/aesthetic briefs flood the market. When the trend has any humor signal, treat humor as the DEFAULT lane, not a side option.
5. If Giftable is yes, include at least 1 clear recipient or gifting branch unless the research strongly argues against it.
6. Make the briefs commercially strong for ${params.marketLabel}, not generic poster concepts unless the product itself is poster-focused.
7. Do not reject unconventional but plausible branches; just score them with clear logic.
8. Include a short branch_family label, a strong buyer_hook, a sellability_score (0-1), and whether the brief is exploratory.
9. Favor briefs with instant buyer clarity: the buyer should understand in 1-2 seconds who this is for and why they'd wear or gift it.
10. Make the branch naturally searchable or instantly self-identifying: think long-tail buyer phrases, recipient intent, hobby/profession identity, or clear lifestyle hooks.
11. Avoid meta branches like "people who love X vibes", "X energy", or "X aesthetic people" unless there is a real shopper phrase or identity behind them.
12. Keep the branch logic aligned to ${params.productLabel.toLowerCase()} shopping behavior, not a different product type.
13. slogan_direction must be a concrete creative direction with a SPECIFIC example feeling or structure, not a vague description like "funny phrase about X". When the brief is humor-led, the slogan_direction MUST quote or paraphrase one specific buyer tension or insider truth from the MERCH STRATEGY BRIEF.
14. visual_focus must strengthen the line with one clean graphic or layout move. It must not explain the joke literally, duplicate the copy, or fall back to stock-symbol filler like coffee cups, battery icons, hearts, lightning bolts, or generic badge seals unless the object is the point of the joke.
15. Also return commercial_mode, humor_mode, humor_intensity, shirt_test, thumbnail_test, and visual_metaphor when they sharpen commercial clarity. humor_intensity must match the MERCH STRATEGY BRIEF's "Default humor intensity" for any humor-led brief unless you have a specific reason to soften it.
16. Buyability and humor are not opposites. A specific, insider-true humor line beats a generic safe pride line on conversion. Do not water humor briefs down to play it safe — water down the COPY structure (length, readability) instead.
17. If humor is used, it should come from a repeatable joke family: insider truth, self-own, recipient joke, cute-plus-adult-truth, wholesome funny, or deadpan identity.

Return only JSON.`;
}

function buildPlannerConfig(timeoutMs?: number | null) {
  const config: any = {
    responseMimeType: "application/json",
    responseSchema: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          niche_branch: { type: Type.STRING },
          branch_family: { type: Type.STRING },
          commercial_angle: { type: Type.STRING },
          secondary_commercial_angle: { type: Type.STRING },
          angle_reason: { type: Type.STRING },
          buyer_hook: { type: Type.STRING },
          slogan_direction: { type: Type.STRING },
          visual_focus: { type: Type.STRING },
          commercial_mode: { type: Type.STRING },
          humor_mode: { type: Type.STRING },
          humor_intensity: { type: Type.STRING, enum: ["safe", "strong", "weird"] },
          shirt_test: { type: Type.STRING },
          thumbnail_test: { type: Type.STRING },
          visual_metaphor: { type: Type.STRING },
          sellability_score: { type: Type.NUMBER },
          exploratory_flag: { type: Type.BOOLEAN },
        },
        required: ["niche_branch", "branch_family", "commercial_angle", "angle_reason", "buyer_hook", "slogan_direction", "visual_focus", "sellability_score", "exploratory_flag"],
      },
    },
  };

  const safeTimeout = Number(timeoutMs);
  if (Number.isFinite(safeTimeout) && safeTimeout >= 5000) {
    config.httpOptions = { timeout: Math.round(safeTimeout) };
    config.abortSignal = AbortSignal.timeout(Math.round(safeTimeout));
  }

  return config;
}

export async function buildCommercialBriefs(params: {
  ai: any;
  niche: string;
  productType?: string | null;
  nicheBranch?: string | null;
  branchFamily?: string | null;
  commercialAngle?: string | null;
  secondaryCommercialAngle?: string | null;
  bestDesignAngle?: string | null;
  buyerPersona?: string | null;
  buyerHook?: string | null;
  branchSellabilityScore?: number | null;
  exploratoryFlag?: boolean | null;
  competitionReason?: string | null;
  isGiftable?: boolean;
  marketData: string;
  trendContext: string;
  requestTimeoutMs?: number | null;
  onStatus?: ((message: string) => void) | null;
}) {
  const {
    ai,
    niche,
    productType,
    nicheBranch,
    branchFamily,
    commercialAngle,
    secondaryCommercialAngle,
    bestDesignAngle,
    buyerPersona,
    buyerHook,
    branchSellabilityScore,
    exploratoryFlag,
    competitionReason,
    isGiftable,
    marketData,
    trendContext,
    requestTimeoutMs,
    onStatus,
  } = params;

  try {
    const productProfile = getProductProfile(productType || "t-shirt");
    onStatus?.("requesting commercial briefs");
    const plannerResponse = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{
        role: "user",
        parts: [{
          text: buildCommercialBriefPrompt({
            niche,
            marketData,
            trendContext,
            nicheBranch,
            branchFamily,
            commercialAngle,
            secondaryCommercialAngle,
            buyerPersona,
            buyerHook,
            branchSellabilityScore,
            competitionReason,
            isGiftable,
            bestDesignAngle,
            productLabel: productProfile.singularLabel,
            marketLabel: productProfile.marketLabel,
            keywordFitGuidance: productProfile.keywordFitGuidance,
            designGoal: productProfile.designGoal,
            visualGuidance: productProfile.visualGuidance,
            sloganShape: productProfile.sloganShape,
            briefAngleHint: productProfile.briefAngleHint,
          }),
        }],
      }],
      config: buildPlannerConfig(requestTimeoutMs),
    });

    const parsed = safeJsonParse(plannerResponse.text, []);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      onStatus?.("commercial brief request returned no briefs; using fallback briefs");
      return buildFallbackBriefs({ niche, nicheBranch, branchFamily, commercialAngle, secondaryCommercialAngle, bestDesignAngle, buyerPersona, buyerHook, branchSellabilityScore, exploratoryFlag, isGiftable });
    }

    return parsed
      .slice(0, 4)
      .map((brief) => normalizeBrief(brief, { niche, nicheBranch, branchFamily, commercialAngle, secondaryCommercialAngle, bestDesignAngle, buyerPersona, buyerHook, branchSellabilityScore, exploratoryFlag }))
      .filter((brief) => brief.niche_branch && brief.slogan_direction);
  } catch {
    onStatus?.("commercial brief request failed; using fallback briefs");
    return buildFallbackBriefs({ niche, nicheBranch, branchFamily, commercialAngle, secondaryCommercialAngle, bestDesignAngle, buyerPersona, buyerHook, branchSellabilityScore, exploratoryFlag, isGiftable });
  }
}
