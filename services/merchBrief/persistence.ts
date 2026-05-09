import { db } from "../db.ts";
import { normalizeProductType } from "../../src/constants/productProfiles.ts";
import { buildFallbackTrendMerchBrief, getTrendMerchBriefState, normalizeText, parseTrendMerchBrief } from "./core.ts";
import { generateTrendMerchBriefBatch } from "./generation.ts";
import type {
  TrendBriefInput,
  TrendMerchBrief,
  TrendMerchBriefSourceMode,
  TrendWithAttachedMerchBrief,
} from "./types.ts";

const MERCH_BRIEF_GENERATION_CHUNK_SIZE = 3;

function chunkItems<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [items];
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function saveBriefForTrendId(trendId: number, brief: TrendMerchBrief) {
  db.prepare(`
    UPDATE trends
    SET merch_brief_json = ?,
        merch_brief_score = ?,
        merch_brief_generated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(JSON.stringify(brief), brief.briefScore, trendId);
}

function resolveTrendId(input: TrendBriefInput) {
  const directId = Number(input.id || 0);
  if (directId > 0) return directId;
  const topic = normalizeText(input.topic);
  const productType = normalizeProductType(input.product_type || "t-shirt");
  if (!topic) return 0;
  const row = db.prepare(`
    SELECT id
    FROM trends
    WHERE topic = ?
      AND product_type = ?
    ORDER BY id DESC
    LIMIT 1
  `).get(topic, productType) as any;
  return Number(row?.id || 0);
}

export function shouldReuseTrendMerchBrief(brief: TrendMerchBrief | null | undefined) {
  return Boolean(brief && brief.sourceMode !== "fallback");
}

export async function attachMerchBriefsToTrends<T extends TrendBriefInput>(
  trends: T[],
  sourceMode: Exclude<TrendMerchBriefSourceMode, "fallback">,
  options: { generationTimeoutMs?: number } = {},
): Promise<Array<TrendWithAttachedMerchBrief<T>>> {
  if (!Array.isArray(trends) || trends.length === 0) return [];

  const normalizedInputs = trends.map((trend) => ({
    ...trend,
    topic: normalizeText(trend.topic),
    product_type: normalizeProductType(trend.product_type || "t-shirt"),
  })).filter((trend) => trend.topic) as T[];

  const existing = normalizedInputs.map((trend) => parseTrendMerchBrief(trend.merch_brief_json || (trend as any).merch_brief));
  const missingIndexes = existing
    .map((brief, index) => ({ brief, index }))
    .filter((entry) => !shouldReuseTrendMerchBrief(entry.brief))
    .map((entry) => entry.index);

  const generatedMap = new Map<number, TrendMerchBrief>();
  if (missingIndexes.length > 0) {
    const chunks = chunkItems(missingIndexes, MERCH_BRIEF_GENERATION_CHUNK_SIZE);
    for (const indexes of chunks) {
      const briefs = await generateTrendMerchBriefBatch(
        indexes.map((index) => normalizedInputs[index]),
        sourceMode,
        { timeoutMs: options.generationTimeoutMs },
      );

      for (let generatedIndex = 0; generatedIndex < indexes.length; generatedIndex += 1) {
        const index = indexes[generatedIndex];
        let brief = briefs[generatedIndex];
        if (brief?.sourceMode === "fallback") {
          const retryBriefs = await generateTrendMerchBriefBatch(
            [normalizedInputs[index]],
            sourceMode,
            { timeoutMs: options.generationTimeoutMs },
          );
          if (retryBriefs[0]?.sourceMode !== "fallback") {
            brief = retryBriefs[0];
          }
        }
        if (brief) generatedMap.set(index, brief);
      }
    }
  }

  return normalizedInputs.map((trend, index) => {
    const reusableExisting = shouldReuseTrendMerchBrief(existing[index]) ? existing[index] : null;
    const brief = reusableExisting || generatedMap.get(index) || existing[index] || buildFallbackTrendMerchBrief(trend, "fallback");
    const trendId = resolveTrendId(trend);
    if (trendId > 0 && generatedMap.has(index)) {
      saveBriefForTrendId(trendId, brief);
    }
    return {
      ...trend,
      merch_brief_json: JSON.stringify(brief),
      merch_brief_score: brief.briefScore,
      merch_brief_generated_at: brief.generatedAt,
      merch_brief: brief,
      merch_brief_state: getTrendMerchBriefState(brief),
    };
  }) as Array<TrendWithAttachedMerchBrief<T>>;
}

export async function ensureTrendMerchBriefForTrend<T extends TrendBriefInput>(
  trend: T | null | undefined,
  sourceMode: Exclude<TrendMerchBriefSourceMode, "fallback"> = "lazy_backfill",
): Promise<TrendWithAttachedMerchBrief<T> | null> {
  if (!trend?.topic) return null;
  const attached = await attachMerchBriefsToTrends([trend], sourceMode);
  return attached[0] || null;
}

export { MERCH_BRIEF_GENERATION_CHUNK_SIZE, chunkItems as chunkMerchBriefItems };
