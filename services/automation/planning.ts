import {
  attachMerchBriefsToTrends,
  getTrendMerchBriefState,
  parseTrendMerchBrief,
  type TrendMerchBriefState,
} from "../merchBrief.ts";
import { rankAutomationTrendCandidates } from "./scoring.ts";
import { uniqueTrimmedTopics } from "./state.ts";
import type { AutomationSettings, AutomationTrendOrigin, AutomationTrendPlanItem } from "./types.ts";

export type AutomationTrendCandidate = {
  trend: any;
  origin: AutomationTrendOrigin;
  briefState: TrendMerchBriefState;
};

export async function prepareAutomationTrendCandidates(
  candidates: Array<{ trend: any; origin: AutomationTrendOrigin }>,
  sourceMode: "scan" | "lazy_backfill",
) {
  if (candidates.length === 0) return [] as AutomationTrendCandidate[];
  const enriched = await attachMerchBriefsToTrends(
    candidates.map((candidate) => candidate.trend),
    sourceMode,
  );

  return candidates.map((candidate, index) => {
    const trend = enriched[index] || candidate.trend;
    const brief = parseTrendMerchBrief((trend as any)?.merch_brief_json || (trend as any)?.merch_brief);
    return {
      trend,
      origin: candidate.origin,
      briefState: getTrendMerchBriefState(brief),
    };
  });
}

export function resolveSelectedTrendCandidates(
  settings: AutomationSettings,
  resolveTrendFromTopic: (topic: string, productType: string) => any,
) {
  return settings.selectedTrendTopics
    .map((topic) => {
      const saved = resolveTrendFromTopic(topic, settings.productType);
      if (!saved) return null;
      return {
        trend: saved,
        origin: "selected_from_trends" as const,
        briefState: getTrendMerchBriefState(parseTrendMerchBrief(saved?.merch_brief_json || saved?.merch_brief)),
      };
    })
    .filter(Boolean) as AutomationTrendCandidate[];
}

export function buildSelectedTrendPlanItems(candidates: AutomationTrendCandidate[], maxTrends: number) {
  return candidates.slice(0, maxTrends).map((candidate) => ({
    topic: String(candidate.trend.topic || "").trim(),
    trendId: Number(candidate.trend.id || 0) || null,
    origin: candidate.origin,
    briefState: candidate.briefState,
    status: "queued" as const,
    note: candidate.briefState === "brief_ready"
      ? "Chosen from the Trends Scanner selection with a saved merch brief."
      : candidate.briefState === "fallback_brief"
        ? "Chosen from the Trends Scanner selection with a fallback merch brief."
        : "Chosen from the Trends Scanner selection and backfilled with a merch brief.",
  }));
}

export function getCandidateTopics(candidates: AutomationTrendCandidate[]) {
  return new Set(candidates.map((candidate) => String(candidate.trend?.topic || "").trim().toLowerCase()));
}

export function rankMatchedTrendCandidates(candidates: AutomationTrendCandidate[], generalMode: boolean) {
  return rankAutomationTrendCandidates(
    candidates.map((candidate) => candidate.trend),
    generalMode,
  )
    .map((trend) => {
      const match = candidates.find((candidate) => Number(candidate.trend?.id || 0) === Number(trend?.id || 0))
        || candidates.find((candidate) => String(candidate.trend?.topic || "") === String(trend?.topic || ""));
      return match || null;
    })
    .filter(Boolean) as AutomationTrendCandidate[];
}

export function filterRecentTopicCandidates(
  candidates: AutomationTrendCandidate[],
  recentTopics: Set<string>,
  excludedTopics: Set<string>,
) {
  const filtered = candidates.filter((candidate) => {
    const topic = String(candidate.trend?.topic || "").trim();
    const normalized = topic.toLowerCase();
    return !recentTopics.has(topic) && !recentTopics.has(normalized) && !excludedTopics.has(normalized);
  });

  if (filtered.length === 0) {
    return {
      candidates,
      skipped: 0,
    };
  }

  return {
    candidates: filtered,
    skipped: candidates.length - filtered.length,
  };
}

export function filterExcludedTopicCandidates(
  candidates: AutomationTrendCandidate[],
  excludedTopics: Set<string>,
) {
  return candidates.filter((candidate) => !excludedTopics.has(String(candidate.trend?.topic || "").trim().toLowerCase()));
}

export function buildFreshTrendPlanItems(
  candidates: AutomationTrendCandidate[],
  maxTrends: number,
  excludedTopics: Set<string>,
  context: "run" | "refill",
) {
  const plan: AutomationTrendPlanItem[] = [];

  for (const candidate of candidates) {
    if (plan.length >= maxTrends) break;
    const topic = String(candidate.trend?.topic || "").trim();
    if (!topic || excludedTopics.has(topic.toLowerCase())) continue;
    plan.push({
      topic,
      trendId: Number(candidate.trend?.id || 0) || null,
      origin: candidate.origin,
      briefState: candidate.briefState,
      status: "queued",
      note: candidate.origin === "partial_live_recovery"
        ? context === "run"
          ? `Recovered from the same automation run after the broad scan only partially completed (${candidate.briefState.replace(/_/g, " ")}).`
          : `Recovered from the same refill wave after the broad scan only partially completed (${candidate.briefState.replace(/_/g, " ")}).`
        : context === "run"
          ? `Fresh live trend chosen during this automation run (${candidate.briefState.replace(/_/g, " ")}).`
          : `Fresh live refill trend appended during this automation campaign (${candidate.briefState.replace(/_/g, " ")}).`,
    });
  }

  return plan;
}

export function mergeTrackedTopics(existingTopics: string[], incomingTopics: string[], limit: number) {
  return uniqueTrimmedTopics([...existingTopics, ...incomingTopics], limit);
}
