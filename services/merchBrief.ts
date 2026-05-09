export type {
  TrendBriefInput,
  TrendMerchBrief,
  TrendMerchBriefSourceMode,
  TrendMerchBriefState,
  TrendWithAttachedMerchBrief,
} from "./merchBrief/types.ts";

export {
  buildFallbackTrendMerchBrief,
  buildMerchBriefPromptBlock,
  getTrendMerchBriefState,
  parseTrendMerchBrief,
  serializeTrendMerchBrief,
} from "./merchBrief/core.ts";

export {
  attachMerchBriefsToTrends,
  chunkMerchBriefItems,
  ensureTrendMerchBriefForTrend,
  MERCH_BRIEF_GENERATION_CHUNK_SIZE,
  shouldReuseTrendMerchBrief,
} from "./merchBrief/persistence.ts";
