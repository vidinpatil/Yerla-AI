import { normalizeUnitScore } from "@/services/normalize";

function sortTrendsByChance(trends: any[]) {
  return [...trends].sort((a, b) => {
    const sellA = normalizeUnitScore(a.sell_probability, 0);
    const sellB = normalizeUnitScore(b.sell_probability, 0);
    const evidenceA = normalizeUnitScore(a.evidence_quality, 0);
    const evidenceB = normalizeUnitScore(b.evidence_quality, 0);
    const oppA = normalizeUnitScore(a.opportunity_score, 0);
    const oppB = normalizeUnitScore(b.opportunity_score, 0);
    return sellB - sellA || evidenceB - evidenceA || oppB - oppA;
  });
}

function sortKeywordsByChance(keywords: any[]) {
  return [...keywords].sort((a, b) => {
    const branchA = normalizeUnitScore(a.branch_sellability_score, 0);
    const branchB = normalizeUnitScore(b.branch_sellability_score, 0);
    const oppA = normalizeUnitScore(a.opportunity_score, 0);
    const oppB = normalizeUnitScore(b.opportunity_score, 0);
    const demandA = normalizeUnitScore(a.demand_score, 0);
    const demandB = normalizeUnitScore(b.demand_score, 0);
    const momentumA = normalizeUnitScore(a.momentum_score, 0);
    const momentumB = normalizeUnitScore(b.momentum_score, 0);
    return branchB - branchA || oppB - oppA || demandB - demandA || momentumB - momentumA;
  });
}

export { sortKeywordsByChance, sortTrendsByChance };
