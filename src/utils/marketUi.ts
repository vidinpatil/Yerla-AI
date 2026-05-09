export type MarketBatchState = "strong" | "workable" | "thin";

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export function normalizePercentLike(value: any): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  if (numeric > 0 && numeric <= 1) return Math.round(numeric * 100);
  if (numeric > 1 && numeric <= 10) return Math.round(numeric * 10);
  return Math.max(0, Math.min(100, Math.round(numeric)));
}

export function normalizeFractionLike(value: any): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  if (numeric > 1 && numeric <= 10) return clamp01(numeric / 10);
  if (numeric > 10) return clamp01(numeric / 100);
  return clamp01(numeric);
}

export function getBatchStatePresentation(
  state: MarketBatchState,
  scope: "trend" | "keyword" | "idea"
) {
  const labels = {
    trend: {
      strong: "High-Confidence Batch",
      workable: "Workable Batch",
      thin: "Thin Batch",
      strongSummary: "This batch has enough strong candidates to explore confidently without leaning on filler trends.",
      workableSummary: "This batch is usable, but a few entries still need more judgment before scaling them hard.",
      thinSummary: "This batch is thinner than ideal. Treat it as exploratory and rescan if you want more depth.",
    },
    keyword: {
      strong: "Strong Branch Mix",
      workable: "Workable Branch Mix",
      thin: "Thin Branch Mix",
      strongSummary: "You have enough strong, diverse branches here to generate concepts without overusing filler phrases.",
      workableSummary: "This set is usable, but some branches are softer and need a more careful eye before scaling.",
      thinSummary: "This keyword set is still exploratory. It is better for testing than for treating as a final shortlist.",
    },
    idea: {
      strong: "Strong Concept Mix",
      workable: "Workable Concept Mix",
      thin: "Thin Concept Mix",
      strongSummary: "This concept set has enough commercially grounded options to review with confidence.",
      workableSummary: "This concept set is usable, but some options still need judgment before approval.",
      thinSummary: "This concept set is still thin, so treat it as exploratory rather than final.",
    },
  }[scope];

  if (state === "strong") {
    return {
      label: labels.strong,
      summary: labels.strongSummary,
      chipClass: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20",
      panelClass: "bg-emerald-500/5 border-emerald-500/15",
      metricClass: "bg-emerald-500/8 border-emerald-500/15 text-emerald-200",
    };
  }

  if (state === "workable") {
    return {
      label: labels.workable,
      summary: labels.workableSummary,
      chipClass: "bg-amber-500/10 text-amber-300 border-amber-500/20",
      panelClass: "bg-amber-500/5 border-amber-500/15",
      metricClass: "bg-amber-500/8 border-amber-500/15 text-amber-100",
    };
  }

  return {
    label: labels.thin,
    summary: labels.thinSummary,
    chipClass: "bg-zinc-500/10 text-zinc-300 border-zinc-500/20",
    panelClass: "bg-white/3 border-white/8",
    metricClass: "bg-white/3 border-white/8 text-zinc-200",
  };
}

export function assessTrendBatchUi(items: any[], targetCount = 10) {
  const trends = Array.isArray(items) ? items : [];
  const actualCount = trends.length;
  const normalized = trends.map((trend) => ({
    sellProbability: normalizeFractionLike(trend?.sell_probability),
    merchability: normalizeFractionLike(trend?.merchability_score),
    expandability: normalizeFractionLike(trend?.expandability_score),
  }));

  const averageSellProbability = normalized.length > 0
    ? normalized.reduce((sum, item) => sum + item.sellProbability, 0) / normalized.length
    : 0;
  const strongCount = normalized.filter((trend) =>
    trend.sellProbability >= 0.74 &&
    trend.merchability >= 0.62 &&
    trend.expandability >= 0.58
  ).length;
  const workableCount = normalized.filter((trend) =>
    trend.sellProbability >= 0.62 &&
    trend.merchability >= 0.5 &&
    trend.expandability >= 0.48
  ).length;

  let state: MarketBatchState = "thin";
  if (
    actualCount >= Math.min(targetCount, 8) &&
    strongCount >= 4 &&
    averageSellProbability >= 0.7
  ) {
    state = "strong";
  } else if (
    actualCount >= 5 &&
    workableCount >= 3 &&
    averageSellProbability >= 0.6
  ) {
    state = "workable";
  }

  return { state, actualCount, strongCount, workableCount };
}

export function assessKeywordBatchUi(items: any[], targetCount = 12) {
  const keywords = Array.isArray(items) ? items : [];
  const actualCount = keywords.length;
  const uniqueBranches = new Set(
    keywords.map((item) => String(item?.niche_branch || item?.phrase || "").toLowerCase()).filter(Boolean)
  ).size;
  const uniqueAngles = new Set(
    keywords.map((item) => String(item?.commercial_angle || "").toLowerCase()).filter(Boolean)
  ).size;

  const normalized = keywords.map((item) => ({
    opportunity: normalizeFractionLike(item?.opportunity_score),
    branchSellability: normalizeFractionLike(item?.branch_sellability_score || item?.opportunity_score),
    exploratory: Boolean(item?.exploratory_flag),
  }));
  const averageOpportunity = normalized.length > 0
    ? normalized.reduce((sum, item) => sum + item.opportunity, 0) / normalized.length
    : 0;
  const strongCount = normalized.filter((item) =>
    !item.exploratory &&
    item.opportunity >= 0.68 &&
    item.branchSellability >= 0.66
  ).length;

  let state: MarketBatchState = "thin";
  if (
    actualCount >= Math.min(targetCount, 12) &&
    uniqueBranches >= 5 &&
    uniqueAngles >= 4 &&
    strongCount >= 4 &&
    averageOpportunity >= 0.65
  ) {
    state = "strong";
  } else if (
    actualCount >= 8 &&
    uniqueBranches >= 3 &&
    uniqueAngles >= 2 &&
    averageOpportunity >= 0.58
  ) {
    state = "workable";
  }

  return { state, actualCount, uniqueBranches, uniqueAngles, strongCount };
}

export function getTrendQualification(
  merchabilityPct: number,
  expandabilityPct: number,
  topicStrengthPct: number,
  riskFlags: string[]
) {
  const riskPenalty = riskFlags.length >= 2 ? 12 : riskFlags.length === 1 ? 6 : 0;
  const composite = Math.max(
    0,
    Math.round((merchabilityPct * 0.35) + (expandabilityPct * 0.35) + (topicStrengthPct * 0.3) - riskPenalty)
  );

  if (composite >= 78 && merchabilityPct >= 70 && expandabilityPct >= 65 && riskFlags.length === 0) {
    return {
      tone: "strong" as const,
      shortCode: "A",
      label: "Strong Fit",
      summary: "Clear buyer identity, good merchability, and enough room to branch into multiple sellable concepts.",
      chipClass: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20",
      panelClass: "bg-emerald-500/5 border-emerald-500/15",
      cardClass: "border-emerald-500/15 hover:border-emerald-400/30",
    };
  }

  if (composite >= 58) {
    return {
      tone: "watch" as const,
      shortCode: "B",
      label: "Worth Testing",
      summary: "There is real signal here, but the niche needs tighter execution or deeper validation before scaling hard.",
      chipClass: "bg-amber-500/10 text-amber-300 border-amber-500/20",
      panelClass: "bg-amber-500/5 border-amber-500/15",
      cardClass: "border-amber-500/15 hover:border-amber-400/30",
    };
  }

  return {
    tone: "risk" as const,
    shortCode: "C",
    label: "High Caution",
    summary: "Interesting signal exists, but this topic looks narrow, risky, or too weak to trust as a main design lane yet.",
    chipClass: "bg-red-500/10 text-red-300 border-red-500/20",
    panelClass: "bg-red-500/5 border-red-500/15",
    cardClass: "border-red-500/15 hover:border-red-400/30",
  };
}

export function getBranchPresentation(oppPct: number, branchSellability: number, exploratory: boolean) {
  if (!exploratory && oppPct >= 72 && branchSellability >= 0.68) {
    return {
      label: "Strong Branch",
      summary: "Clear buyer fit, healthy competition gap, and enough momentum to justify generating multiple concepts.",
      chipClass: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20",
      cardClass: "border-emerald-500/15 hover:border-emerald-400/30",
      panelClass: "bg-emerald-500/5 border-emerald-500/15",
    };
  }

  if (exploratory) {
    return {
      label: "Exploratory Branch",
      summary: "Fresh angle worth testing, but it is intentionally less proven than the safer branches.",
      chipClass: "bg-amber-500/10 text-amber-300 border-amber-500/20",
      cardClass: "border-amber-500/15 hover:border-amber-400/30",
      panelClass: "bg-amber-500/5 border-amber-500/15",
    };
  }

  return {
    label: "Watch Branch",
    summary: "Potential exists, but this lane is weaker or less differentiated and needs tighter execution.",
    chipClass: "bg-zinc-500/10 text-zinc-300 border-zinc-500/20",
    cardClass: "border-white/8 hover:border-white/18",
    panelClass: "bg-white/3 border-white/8",
  };
}

export function getConceptPresentation(briefScoreRaw: number | undefined, trademarkRisk: string) {
  const normalizedBrief = briefScoreRaw
    ? (briefScoreRaw > 1 ? briefScoreRaw / 100 : briefScoreRaw)
    : 0;

  if (trademarkRisk === "High") {
    return {
      label: "Risk Review",
      chipClass: "bg-red-500/10 text-red-300 border-red-500/20",
      cardClass: "border-red-500/15",
      panelClass: "bg-red-500/5 border-red-500/15",
      summary: "The concept may still be visually strong, but the current wording or IP signal needs caution before treating it as a serious publishing candidate.",
    };
  }

  if (normalizedBrief >= 0.72 && trademarkRisk === "Low") {
    return {
      label: "Strong Concept",
      chipClass: "bg-emerald-500/10 text-emerald-300 border-emerald-500/20",
      cardClass: "border-emerald-500/15",
      panelClass: "bg-emerald-500/5 border-emerald-500/15",
      summary: "This concept keeps a clear buyer hook and stronger commercial brief, so it is a better candidate for approval and publishing.",
    };
  }

  return {
    label: "Watch Concept",
    chipClass: "bg-amber-500/10 text-amber-300 border-amber-500/20",
    cardClass: "border-amber-500/15",
    panelClass: "bg-amber-500/5 border-amber-500/15",
    summary: "There is a usable angle here, but it needs more judgment before treating it as one of the strongest sellers.",
  };
}
