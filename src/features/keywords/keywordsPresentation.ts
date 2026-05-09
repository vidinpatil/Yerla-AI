import type { Keyword } from "../../types";
import { getBranchPresentation } from "../../utils/marketUi";

export function normalizeKeywordScore(value: number | null | undefined) {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric)) return 0;
  if (numeric > 1 && numeric <= 10) return numeric / 10;
  if (numeric > 10) return numeric / 100;
  return numeric;
}

export function sortKeywordsForDisplay(keywords: Keyword[]) {
  return [...keywords].sort((a, b) => {
    const branchA = normalizeKeywordScore(a.branch_sellability_score || 0) - (a.weak_creative_seed ? 0.08 : 0);
    const branchB = normalizeKeywordScore(b.branch_sellability_score || 0) - (b.weak_creative_seed ? 0.08 : 0);
    const oppA = normalizeKeywordScore(a.opportunity_score || 0);
    const oppB = normalizeKeywordScore(b.opportunity_score || 0);
    const demandA = normalizeKeywordScore(a.demand_score || 0);
    const demandB = normalizeKeywordScore(b.demand_score || 0);
    const momentumA = normalizeKeywordScore(a.momentum_score || 0);
    const momentumB = normalizeKeywordScore(b.momentum_score || 0);
    return branchB - branchA || oppB - oppA || demandB - demandA || momentumB - momentumA;
  });
}

export function getKeywordCardPresentation(keyword: Keyword) {
  const opp = normalizeKeywordScore(keyword.opportunity_score || 0);
  const oppPct = Math.round(opp * 100);
  const branchSellability = normalizeKeywordScore(keyword.branch_sellability_score || opp);
  const demand = normalizeKeywordScore(keyword.demand_score || 0);
  const momentum = normalizeKeywordScore(keyword.momentum_score || 0);
  const competition = normalizeKeywordScore(keyword.competition_score || 0);
  const lowCompetition = Math.max(0, 1 - competition);
  const isGift = keyword.gifting_potential === true || keyword.gifting_potential === 1;
  const exploratory = keyword.exploratory_flag === true || keyword.exploratory_flag === 1;
  const weakCreativeSeed = keyword.weak_creative_seed === true;
  const highPotential = oppPct >= 55;
  const branchState = weakCreativeSeed
    ? {
        label: "Coverage Branch",
        summary: "Useful for buyer-search coverage, but weaker as a creative seed. Use it carefully and prefer stronger human phrases when generating ideas.",
        chipClass: "bg-zinc-500/10 text-zinc-300 border-zinc-500/20",
        cardClass: "border-white/8 hover:border-white/18",
        panelClass: "bg-white/3 border-white/8",
      }
    : getBranchPresentation(oppPct, branchSellability, exploratory);

  const oppColor = oppPct >= 75 ? "text-emerald-400" : oppPct >= 55 ? "text-yellow-400" : "text-red-400";
  const oppBg =
    oppPct >= 75
      ? "bg-emerald-500/10 border-emerald-500/20"
      : oppPct >= 55
        ? "bg-yellow-500/10 border-yellow-500/20"
        : "bg-red-500/10 border-red-500/20";
  const oppBar = oppPct >= 75 ? "bg-emerald-500" : oppPct >= 55 ? "bg-yellow-500" : "bg-red-500";
  const compColor =
    keyword.competition_level === "Low"
      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
      : keyword.competition_level === "Medium"
        ? "bg-orange-500/10 text-orange-400 border-orange-500/20"
        : "bg-red-500/10 text-red-400 border-red-500/20";
  const compDot =
    keyword.competition_level === "Low"
      ? "bg-emerald-500"
      : keyword.competition_level === "Medium"
        ? "bg-orange-500"
        : "bg-red-500";
  const actionLabel = weakCreativeSeed ? "Generate Carefully" : highPotential ? "Generate Ideas" : exploratory ? "Test Branch" : "Generate Carefully";
  const showDetails = Boolean(
    keyword.competition_reason ||
      keyword.best_design_angle ||
      keyword.commercial_angle_reason ||
      keyword.buyer_hook ||
      keyword.branch_sellability_score != null ||
      !highPotential,
  );

  return {
    actionLabel,
    branchSellability,
    branchState,
    compColor,
    compDot,
    demand,
    exploratory,
    highPotential,
    isGift,
    lowCompetition,
    momentum,
    oppBar,
    oppBg,
    oppColor,
    oppPct,
    showDetails,
    weakCreativeSeed,
  };
}

export const keywordBranchLegend = [
  {
    label: "Strong Branch",
    summary: "Safest branches to turn into multiple concepts.",
    chipClass: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20",
  },
  {
    label: "Exploratory Branch",
    summary: "Fresh angles worth testing without treating them as proven winners.",
    chipClass: "bg-amber-500/10 text-amber-300 border-amber-500/20",
  },
  {
    label: "Watch Branch",
    summary: "Usable lanes that need tighter execution before scaling.",
    chipClass: "bg-zinc-500/10 text-zinc-300 border-zinc-500/20",
  },
  {
    label: "Coverage Branch",
    summary: "Coverage-preserving search lanes that stay available, but should not drive premium idea anchoring.",
    chipClass: "bg-zinc-500/10 text-zinc-300 border-zinc-500/20",
  },
] as const;
