import {
  assessTopicQuality,
  computeBroadScanSellProbability,
  computeEvidenceQuality,
  containsBrandRisk,
  normalizeBuyerPersona,
  normalizeSourceLabel,
} from "./researchQualifiers.ts";
import { scanBroadTrends } from "./research/broadScan.ts";
import { performDeepDive } from "./research/deepDive.ts";
import { BROAD_SCAN_SIGNAL_KEYS } from "./research/constants.ts";
import { selectBestTrendResults } from "./research/ranking.ts";
import {
  buildBroadSearchTarget,
  buildTopicFreshnessGuidance,
  buildTopicFreshnessProfile,
  dedupeTopicList,
  extractTopicSignalTokens,
  normalizeSearchTopic,
  scoreTopicFreshnessPenalty,
} from "./research/topicHelpers.ts";
import {
  saveDeepDiveToDb as saveDeepDiveToDbSupport,
  saveTrendsToDb as saveTrendsToDbSupport,
} from "./research/storage.ts";
import type { DeepDiveRecord, TrendRecord } from "./research/types.ts";
import {
  validateAndHealDeepDiveData as validateAndHealDeepDiveDataSupport,
  validateAndHealTrendData as validateAndHealTrendDataSupport,
} from "./research/validators.ts";

export {
  assessTopicQuality,
  buildBroadSearchTarget,
  buildTopicFreshnessGuidance,
  buildTopicFreshnessProfile,
  computeBroadScanSellProbability,
  computeEvidenceQuality,
  containsBrandRisk,
  dedupeTopicList,
  extractTopicSignalTokens,
  normalizeBuyerPersona,
  normalizeSearchTopic,
  normalizeSourceLabel,
  scoreTopicFreshnessPenalty,
  selectBestTrendResults,
};

async function scanTrends(
  topic?: string,
  productType = "t-shirt",
  mode: "broad" | "deep" = "broad",
  trendId?: number,
  force = false,
  options: { broadScanBudgetMs?: number } = {},
) {
  if (mode === "deep") {
    return performDeepDive(normalizeSearchTopic(topic) || "", productType, trendId);
  }
  return scanBroadTrends(topic, productType, force, options.broadScanBudgetMs);
}

export const researchService = {
  scanTrends,

  performDeepDive,

  saveTrendsToDb(niches: any[], productType: string) {
    return saveTrendsToDbSupport(niches as TrendRecord[], productType);
  },

  saveDeepDiveToDb(deepData: DeepDiveRecord, productType: string, trendId?: number, topic?: string) {
    return saveDeepDiveToDbSupport(deepData, productType, trendId, topic);
  },

  validateAndHealTrendData(data: any): TrendRecord | null {
    return validateAndHealTrendDataSupport(data, BROAD_SCAN_SIGNAL_KEYS);
  },

  validateAndHealDeepDiveData(data: any): DeepDiveRecord {
    return validateAndHealDeepDiveDataSupport(data);
  }
};
