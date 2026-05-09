import path from "path";
import { db } from "../services/db.ts";
import { normalizeUnitScore as normalizeScore } from "../services/normalize.ts";
import { approvedDesignsDir, uploadsDir } from "../services/paths.ts";
import { styleNames } from "../src/constants/styleGuide.ts";
import {
  buildCommercialAnglePromptList,
  getCommercialAngleLabel,
  normalizeCommercialAngle,
} from "../src/constants/commercialAngles.ts";
import { checkTrademark } from "./keys.ts";

const INSPIRE_LABEL = "Inspire Lab";
const INSPIRE_SOURCE = "Inspire Lab";

const AESTHETIC_RULES = `
SELLING DESIGN GOAL:
- This is a premium apparel graphic, not poster art.
- Prioritize shirt-market readability and strong hierarchy.
- Make the slogan clear, intentional, and easy to read at thumbnail size.
- Keep the composition commercially clean and wearable.
- Centered for apparel print placement.
- Background must be pure white RGB(255,255,255) hex #FFFFFF - no off-white, no cream, no light grey, no shadows or gradients behind the artwork.
- No t-shirt shape, mockup frame, people, or photographic scene.
- Avoid generic AI clutter, random extra text, muddy detail, distorted type, or decorative overkill.
`.trim();

export function normalizeWhitespace(value: any) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

export function canonicalizeTopic(value: any) {
  return normalizeWhitespace(value)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getRiskRank(risk: string | null | undefined) {
  const ranks: Record<string, number> = { Low: 0, Medium: 1, High: 2 };
  return ranks[String(risk || "Low")] ?? 0;
}

export function buildInspireVisualStyleGuide(analysis: any) {
  return JSON.stringify({
    overall_vibe: normalizeWhitespace(analysis?.emotional_angle || analysis?.style_match || analysis?.sell_reason || ""),
    typography: normalizeWhitespace(analysis?.typography_feel || ""),
    colors: Array.isArray(analysis?.color_palette) ? analysis.color_palette : [],
    composition: normalizeWhitespace(analysis?.composition_layout || analysis?.composition || ""),
    graphics: normalizeWhitespace(analysis?.visual_style || ""),
  });
}

export function normalizeInspiredIdea(idea: any, analysis: any) {
  const nicheBranch = normalizeWhitespace(idea?.niche_branch || analysis?.niche || "Inspired niche");
  const commercialAngle = normalizeCommercialAngle(idea?.commercial_angle || "pride_identity");
  const secondaryCommercialAngle = idea?.secondary_commercial_angle
    ? normalizeCommercialAngle(idea.secondary_commercial_angle, commercialAngle)
    : null;
  const commercialAngleReason = normalizeWhitespace(
    idea?.commercial_angle_reason || idea?.commercial_logic || `${getCommercialAngleLabel(commercialAngle)} is the clearest buyer hook for this direction.`
  );
  const buyerPersona = normalizeWhitespace(idea?.buyer_hook || analysis?.buyer_persona || `Designed for ${nicheBranch}`);

  return {
    ...idea,
    slogan: normalizeWhitespace(idea?.slogan),
    niche_branch: nicheBranch,
    commercial_angle: commercialAngle,
    secondary_commercial_angle: secondaryCommercialAngle,
    commercial_angle_reason: commercialAngleReason,
    buyer_hook: buyerPersona,
    visual_description: normalizeWhitespace(idea?.visual_description),
    creative_direction: normalizeWhitespace(idea?.creative_direction || idea?.visual_description),
    style_reason: normalizeWhitespace(idea?.style_reason || `Use ${idea?.style || "the chosen style"} to make the design feel premium, readable, and shirt-ready.`),
    commercial_logic: normalizeWhitespace(idea?.commercial_logic || commercialAngleReason),
  };
}

export function resolveInspireApprovedPaths(imageUrl: string) {
  const fileName = path.basename(normalizeWhitespace(imageUrl));
  const sourceRoot = String(imageUrl || "").startsWith("/approved/") ? approvedDesignsDir : uploadsDir;
  const sourcePath = path.join(sourceRoot, fileName);
  const destPath = path.join(approvedDesignsDir, fileName);
  return { fileName, sourcePath, destPath };
}

export function estimateGiftingPotential(analysis: any, idea: any) {
  const combined = [
    normalizeWhitespace(analysis?.buyer_persona || ""),
    normalizeWhitespace(analysis?.sell_reason || ""),
    normalizeWhitespace(idea?.commercial_angle || ""),
    normalizeWhitespace(idea?.secondary_commercial_angle || ""),
    normalizeWhitespace(idea?.commercial_angle_reason || ""),
    normalizeWhitespace(idea?.buyer_hook || ""),
  ].join(" ").toLowerCase();

  if (!combined) return 0;
  if (combined.includes("gifting")) return 1;
  return /(gift|mom|dad|wife|husband|boyfriend|girlfriend|friend|teacher|for her|for him|present)/.test(combined) ? 1 : 0;
}

export function getInspireAnalysisConfidence(analysis: any) {
  const hasExplicitConfidence = analysis?.confidence !== undefined && analysis?.confidence !== null && analysis?.confidence !== "";
  if (hasExplicitConfidence) {
    return normalizeScore(analysis?.confidence, 0);
  }

  const completenessChecks = [
    normalizeWhitespace(analysis?.visual_style),
    normalizeWhitespace(analysis?.composition_layout),
    normalizeWhitespace(analysis?.buyer_persona),
    normalizeWhitespace(analysis?.niche),
    normalizeWhitespace(analysis?.sell_reason),
    Array.isArray(analysis?.color_palette) && analysis.color_palette.length > 0 ? "palette" : "",
  ];
  const completeness = completenessChecks.filter(Boolean).length / completenessChecks.length;
  return clamp01(0.35 + (completeness * 0.45));
}

export function buildInspireKeywordScores(analysis: any, idea: any) {
  const confidence = getInspireAnalysisConfidence(analysis);
  const originality = normalizeScore(idea?.originality_score, 0.4);
  const gifting = estimateGiftingPotential(analysis, idea);

  const demand_score = clamp01(0.2 + (confidence * 0.45) + (originality * 0.1) + (gifting * 0.1));
  const momentum_score = clamp01(0.2 + (confidence * 0.4) + (originality * 0.15));
  const competition_score = clamp01(0.7 - (originality * 0.25) - (confidence * 0.15));
  const opportunity_score = clamp01((demand_score * 0.4) + ((1 - competition_score) * 0.4) + (momentum_score * 0.2));

  return {
    demand_score,
    momentum_score,
    competition_score,
    opportunity_score,
  };
}

export async function applyTrademarkChecksToIdeas(ideas: any[]) {
  const checked: any[] = [];
  for (let i = 0; i < ideas.length; i += 3) {
    const chunk = ideas.slice(i, i + 3);
    const results = await Promise.all(chunk.map(async (idea) => {
      try {
        const trademark = await checkTrademark(idea.slogan);
        const existingRisk = String(idea.trademark_risk || "Low");
        const checkedRisk = String(trademark?.risk_level || "Low");
        const finalRisk = getRiskRank(checkedRisk) > getRiskRank(existingRisk) ? checkedRisk : existingRisk;
        return {
          ...idea,
          trademark_risk: finalRisk,
          trademark_reason: normalizeWhitespace(trademark?.reason || ""),
        };
      } catch {
        return idea;
      }
    }));
    checked.push(...results);
  }
  return checked;
}

export function ensureInspireKeywordContext(analysis: any, idea: any) {
  const topic = normalizeWhitespace(analysis?.niche || idea?.niche_branch || INSPIRE_LABEL) || INSPIRE_LABEL;
  const canonicalTopic = canonicalizeTopic(topic) || canonicalizeTopic(INSPIRE_LABEL);
  const existingTrend = db.prepare(`
    SELECT id FROM trends
    WHERE canonical_topic = ? AND status = 'hidden'
    ORDER BY id DESC
    LIMIT 1
  `).get(canonicalTopic) as any;

  let trendId = existingTrend?.id as number | undefined;
  const inspireConfidence = getInspireAnalysisConfidence(analysis);
  if (trendId) {
    db.prepare(`
      UPDATE trends
      SET topic = ?, source = ?, sell_reason = ?, buyer_persona = ?, product_type = 't-shirt',
          visual_style_guide = ?, confidence_score = ?, last_researched_at = CURRENT_TIMESTAMP, status = 'hidden'
      WHERE id = ?
    `).run(
      topic,
      INSPIRE_SOURCE,
      normalizeWhitespace(analysis?.sell_reason || idea?.commercial_logic || ""),
      normalizeWhitespace(analysis?.buyer_persona || idea?.buyer_hook || ""),
      buildInspireVisualStyleGuide(analysis),
      inspireConfidence,
      trendId
    );
  } else {
    trendId = Number(db.prepare(`
      INSERT INTO trends (
        topic, canonical_topic, source, sell_reason, buyer_persona, product_type,
        visual_style_guide, confidence_score, status, last_researched_at
      ) VALUES (?, ?, ?, ?, ?, 't-shirt', ?, ?, 'hidden', CURRENT_TIMESTAMP)
    `).run(
      topic,
      canonicalTopic,
      INSPIRE_SOURCE,
      normalizeWhitespace(analysis?.sell_reason || idea?.commercial_logic || ""),
      normalizeWhitespace(analysis?.buyer_persona || idea?.buyer_hook || ""),
      buildInspireVisualStyleGuide(analysis),
      inspireConfidence
    ).lastInsertRowid);
  }

  const inspireKeywordScores = buildInspireKeywordScores(analysis, idea);
  const normalizedCommercialAngle = normalizeCommercialAngle(idea?.commercial_angle || "pride_identity");
  const branchFamily = getCommercialAngleLabel(normalizedCommercialAngle);
  const buyerHook = normalizeWhitespace(idea?.buyer_hook || analysis?.buyer_persona || topic);
  const briefScore = inspireKeywordScores.opportunity_score;

  return Number(db.prepare(`
    INSERT INTO keywords (
      trend_id, phrase, niche_branch, commercial_angle, secondary_commercial_angle, commercial_angle_reason,
      competition_level, competition_reason, demand_score, momentum_score, competition_score,
      opportunity_score, originality_score, trademark_risk, gifting_potential,
      best_design_angle, branch_family, buyer_hook, branch_sellability_score, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'Medium', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'hidden', CURRENT_TIMESTAMP)
  `).run(
    trendId,
    normalizeWhitespace(analysis?.niche || idea?.niche_branch || topic),
    normalizeWhitespace(idea?.niche_branch || analysis?.niche || topic),
    normalizedCommercialAngle,
    idea?.secondary_commercial_angle || null,
    normalizeWhitespace(idea?.commercial_angle_reason || idea?.commercial_logic || ""),
    normalizeWhitespace(`Inspired reference opportunity. ${analysis?.sell_reason || idea?.commercial_logic || ""}`),
    inspireKeywordScores.demand_score,
    inspireKeywordScores.momentum_score,
    inspireKeywordScores.competition_score,
    inspireKeywordScores.opportunity_score,
    Number(idea?.originality_score || 0),
    String(idea?.trademark_risk || "Low"),
    estimateGiftingPotential(analysis, idea),
    normalizeWhitespace(
      idea?.commercial_logic ||
      idea?.commercial_angle_reason ||
      `${getCommercialAngleLabel(normalizedCommercialAngle)} for ${buyerHook || topic}`
    ),
    branchFamily,
    buyerHook,
    briefScore
  ).lastInsertRowid);
}

export function buildInspireAnalysisPrompt() {
  return `You are an expert POD (Print-on-Demand) design analyst. Analyze this successful competitor design.
              
Extract these specific insights for original recreation:
1. VISUAL STYLE: Illustration style (vintage, minimalist, etc.)
2. COLOR PALETTE: Main colors.
3. TYPOGRAPHY: Font personality and thickness.
4. COMPOSITION: Visual hierarchy and layout weight.
5. COMPOSITION LAYOUT: Specific structural layout (e.g., Circular Badge, Vertical Stack, Minimalist Line Art, Heavy Typography Stack).
6. HUMOR/EMOTION: The psychological trigger.
7. WHAT MAKES IT SELL: Core commercial appeal.
8. BUYER PERSONA: Who specifically bought this?

Return valid JSON:
{
  "visual_style": string,
  "color_palette": string[],
  "typography_feel": string,
  "composition": string,
  "composition_layout": string,
  "humor_type": string,
  "emotional_angle": string,
  "buyer_persona": string,
  "niche": string,
  "slogan_style": string,
  "sell_reason": string,
  "style_match": string,
  "protected_elements_to_avoid": string,
  "reference_ip_risk": string,
  "copyright_safety_notes": string,
  "confidence": number
}`;
}

export function buildInspiredIdeasPrompt(analysis: any, userIdea: string, quantity: number) {
  const ideaPrompt = userIdea
    ? `MANDATORY USER DIRECTION: "${userIdea}". This instruction has highest priority. Every idea must clearly follow it while still preserving the analyzed commercial spirit. Do not ignore, dilute, or generalize it.`
    : "Based purely on the analysis, generate fresh original design ideas with the same commercial soul.";

  return `You are a professional POD designer. Create ORIGINAL designs inspired by:
- Style: ${analysis.visual_style}
- Vibe: ${analysis.emotional_angle}
- Niche: ${analysis.niche}
- Buyer: ${analysis.buyer_persona}
- Protected elements to avoid: ${analysis.protected_elements_to_avoid || "No obvious protected elements detected, but keep it clearly original."}
- Reference IP risk note: ${analysis.reference_ip_risk || "No clear IP flags found."}

DIRECTION: ${ideaPrompt}

RULES:
- 100% original slogans. Never copy the wording of the base image.
- Capture the "feeling" but create a new story.
- Choose a clear niche branch and commercial angle before writing each design.
- Keep the buyer persona central when deciding slogan voice, emotional hook, gifting intent, and commercial logic.
- When useful, add a SECONDARY commercial angle so the buyer motivation stays sharp instead of generic.
- Make the slogan, buyer hook, and visual direction feel wearable for this exact buyer, not just for the broad niche.
- Avoid brand names, character names, team names, song lyrics, movie titles, or anything that sounds like protected IP.
- Available styles: ${styleNames.join(", ")}
- Commercial angles:
${buildCommercialAnglePromptList()}
 
Return JSON array of ${quantity} objects with slogan, niche_branch, commercial_angle, secondary_commercial_angle, commercial_angle_reason, buyer_hook, visual_description, creative_direction, style, style_reason, commercial_logic, originality_score, trademark_risk.`;
}

export function buildPrimaryInspireImagePrompt(params: {
  idea: string;
  style: string;
  analysis: any;
  visual_description?: string;
  creative_direction?: string;
  style_reason?: string;
  userDirection?: string;
  refinementText?: string;
  niche_branch?: string;
  commercial_angle?: string;
  secondary_commercial_angle?: string;
  commercial_angle_reason?: string;
  buyer_hook?: string;
}) {
  const palette = params.analysis?.color_palette || [];
  const layout = params.analysis?.composition_layout || "Centered Apparel Graphic";

  return `
Create a premium apparel graphic for the design idea: "${params.idea}"
STYLE: ${params.style}
LAYOUT STRUCTURE: ${layout}
NICHE BRANCH: ${params.niche_branch || params.analysis?.niche || "Inspired niche"}
COMMERCIAL ANGLE: ${params.commercial_angle ? getCommercialAngleLabel(params.commercial_angle) : "Commercial POD winner"}
SECONDARY ANGLE: ${params.secondary_commercial_angle ? getCommercialAngleLabel(params.secondary_commercial_angle) : "None"}
COMMERCIAL ANGLE REASON: ${params.commercial_angle_reason || params.analysis?.sell_reason || "Make it commercially wearable and giftable."}
BUYER PERSONA: ${params.buyer_hook || params.analysis?.buyer_persona || "General POD buyer"}
VISUAL DESCRIPTION: ${params.visual_description}
CREATIVE DIRECTION: ${params.creative_direction}
STYLE REASON: ${params.style_reason || "Use the chosen style only if it strengthens apparel readability and commercial appeal."}
COLOR PALETTE: ${palette.join(", ")} (Strictly adhere to these colors)
REFERENCE SAFETY NOTE: ${params.analysis?.protected_elements_to_avoid || "Avoid copying any protected symbols, brand references, or recognizable IP."}
${params.userDirection ? `MANDATORY USER DIRECTION: ${params.userDirection}` : ""}
${params.refinementText ? `MANDATORY USER REFINEMENT: ${params.refinementText}` : ""}

${AESTHETIC_RULES}

CRITICAL OUTPUT RULES:
- Keep the artwork crisp, sharp, and production-ready.
- Use the uploaded image as a structural reference for composition, balance, and mood, but create a clearly original graphic.
- Make the visual tone, icon choices, and typography feel tailored to the stated buyer persona and commercial angle.
- Obey the user refinement exactly when provided.
- Obey the user direction exactly when provided.
- Preserve a clean transparent-ready silhouette with simple separation from the background.
`.trim();
}

export function buildFallbackInspireImagePrompts(params: {
  idea: string;
  style: string;
  analysis: any;
  visual_description?: string;
  userDirection?: string;
  refinementText?: string;
  niche_branch?: string;
  buyer_hook?: string;
}) {
  return [
    `Premium t-shirt graphic: "${params.idea}". ${params.visual_description}. ${params.style} style. Niche branch: ${params.niche_branch || params.analysis?.niche || "inspired niche"}. Buyer: ${params.buyer_hook || params.analysis?.buyer_persona || "apparel buyer"}. ${params.userDirection ? `Mandatory user direction: ${params.userDirection}.` : ""} ${params.refinementText ? `Mandatory refinement: ${params.refinementText}.` : ""} Use the uploaded image only as structural reference, not for direct copying. Isolated on pure white RGB(255,255,255) background. Commercial quality. Crisp edges. ${AESTHETIC_RULES}`,
    `${params.style} design with text "${params.idea}". Branch: ${params.niche_branch || params.analysis?.niche || "general"}. ${params.userDirection ? `Mandatory user direction: ${params.userDirection}.` : ""} ${params.refinementText ? `Mandatory refinement: ${params.refinementText}.` : ""} Clean typography, professional apparel graphic, isolated on pure white #FFFFFF background. Crisp and sharp. ${AESTHETIC_RULES}`,
    `Simple t-shirt design: "${params.idea}" ${params.refinementText ? `with this mandatory tweak: ${params.refinementText}` : ""} --style commercial apparel graphic --sharp clean isolated`,
  ];
}
