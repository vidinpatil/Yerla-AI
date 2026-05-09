import { db } from "../db.ts";
import { log } from "../logger.ts";
import { safeJsonParse } from "../utils.ts";
import { canonicalizeTopic } from "./topicHelpers.ts";
import type { DeepDiveRecord, TrendRecord } from "./types.ts";
import { serializeTrendMerchBrief } from "../merchBrief.ts";

function readCachedJson(query: string, type: string, hours: number) {
  try {
    const row = db.prepare(
      "SELECT data FROM research_cache WHERE query = ? AND type = ? AND datetime(created_at, '+' || ? || ' hours') > CURRENT_TIMESTAMP"
    ).get(query, type, String(hours)) as { data?: string } | undefined;
    return row?.data ? safeJsonParse(row.data, null) : null;
  } catch (error: any) {
    log("warn", "RESEARCH", `Cache read skipped for ${type}:${query} - ${error.message}`);
    return null;
  }
}

function writeCachedJson(query: string, type: string, data: unknown) {
  try {
    db.prepare(`
      INSERT INTO research_cache (query, type, data, created_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(query, type) DO UPDATE SET
        data = excluded.data,
        created_at = CURRENT_TIMESTAMP
    `).run(query, type, JSON.stringify(data));
  } catch (error: any) {
    log("warn", "RESEARCH", `Cache write skipped for ${type}:${query} - ${error.message}`);
  }
}

function findExistingTrend(canonicalTopic: string, productType: string) {
  return db.prepare(`
    SELECT id, is_deep_dive
    FROM trends
    WHERE canonical_topic = ? AND product_type = ?
    ORDER BY is_deep_dive DESC, last_researched_at DESC, created_at DESC
    LIMIT 1
  `).get(canonicalTopic, productType) as { id: number; is_deep_dive: number } | undefined;
}

function buildDeepDiveEvidencePayload(deepData: DeepDiveRecord) {
  return {
    ...deepData.deep_dive_evidence,
    source_proof: deepData.source_proof,
  };
}

function saveTrendsToDb(niches: TrendRecord[], productType: string) {
  const insert = db.prepare(`
    INSERT INTO trends (
      topic, canonical_topic, source, sell_reason, buyer_persona, sell_probability,
      signal_breakdown, demand_score, competition_score, momentum_score, opportunity_score,
      product_type, evidence_quality, source_count, merchability_score, expandability_score,
      topic_strength_score, humor_potential, buyer_intent_score, gift_score, identity_score,
      merch_brief_json, merch_brief_score, merch_brief_generated_at, risk_flags, last_researched_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
  `);
  const update = db.prepare(`
    UPDATE trends
    SET topic = ?,
        canonical_topic = ?,
        source = ?,
        sell_reason = ?,
        buyer_persona = ?,
        sell_probability = ?,
        signal_breakdown = ?,
        demand_score = ?,
        competition_score = ?,
        momentum_score = ?,
        opportunity_score = ?,
        product_type = ?,
        evidence_quality = ?,
        source_count = ?,
        merchability_score = ?,
        expandability_score = ?,
        topic_strength_score = ?,
        humor_potential = ?,
        buyer_intent_score = ?,
        gift_score = ?,
        identity_score = ?,
        merch_brief_json = COALESCE(?, merch_brief_json),
        merch_brief_score = CASE WHEN ? IS NULL THEN merch_brief_score ELSE ? END,
        merch_brief_generated_at = CASE WHEN ? IS NULL THEN merch_brief_generated_at ELSE CURRENT_TIMESTAMP END,
        risk_flags = ?,
        last_researched_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `);

  const transaction = db.transaction((items: TrendRecord[]) => {
    for (const item of items) {
      if (!item?.topic || !item.canonical_topic) continue;

      const existing = findExistingTrend(item.canonical_topic, productType);
      const serializedBrief = serializeTrendMerchBrief(item.merch_brief || null) || item.merch_brief_json || null;
      const merchBriefScore = item.merch_brief ? item.merch_brief.briefScore : (item.merch_brief_score ?? null);
      const merchBriefGeneratedAt =
        item.merch_brief_generated_at ||
        item.merch_brief?.generatedAt ||
        (serializedBrief ? new Date().toISOString() : null);
      const humorPotentialValue = Number.isFinite(Number(item.humor_potential))
        ? Math.max(0, Math.min(1, Number(item.humor_potential)))
        : 0.6;
      // Commercial-evidence scores. Default 0.5 = neutral when missing,
      // matching the validator default.
      const buyerIntentValue = Number.isFinite(Number((item as any).buyer_intent_score))
        ? Math.max(0, Math.min(1, Number((item as any).buyer_intent_score)))
        : 0.5;
      const giftValue = Number.isFinite(Number((item as any).gift_score))
        ? Math.max(0, Math.min(1, Number((item as any).gift_score)))
        : 0.5;
      const identityValue = Number.isFinite(Number((item as any).identity_score))
        ? Math.max(0, Math.min(1, Number((item as any).identity_score)))
        : 0.5;
      const basePayload = [
        item.topic,
        item.canonical_topic,
        item.source || "AI Discovery",
        item.sell_reason || null,
        item.buyer_persona || null,
        item.sell_probability || 0,
        JSON.stringify(item.signal_breakdown || {}),
        item.demand_score || 0,
        item.competition_score || 0,
        item.momentum_score || 0,
        item.opportunity_score || 0,
        productType,
        item.evidence_quality || 0,
        item.source_count || 0,
        item.merchability_score || 0,
        item.expandability_score || 0,
        item.topic_strength_score || 0,
        humorPotentialValue,
        buyerIntentValue,
        giftValue,
        identityValue,
        serializedBrief,
        merchBriefScore,
        merchBriefGeneratedAt,
        JSON.stringify(item.risk_flags || []),
      ] as const;

      if (existing) {
        // The UPDATE statement uses base columns (positions 0..20 = 21 fields)
        // followed by the merch-brief CASE columns. The brief score appears
        // twice in the SQL (CASE WHEN x IS NULL THEN brief_score ELSE x END),
        // so we pass merchBriefScore twice. risk_flags and existing.id close
        // out the parameter list.
        update.run(
          ...basePayload.slice(0, 21),
          serializedBrief,
          merchBriefScore,
          merchBriefScore,
          merchBriefGeneratedAt,
          JSON.stringify(item.risk_flags || []),
          existing.id,
        );
      } else {
        insert.run(...basePayload);
      }
    }
  });

  transaction(niches);
}

function saveDeepDiveToDb(deepData: DeepDiveRecord, productType: string, trendId?: number, topic?: string) {
  const deepDivePayload = JSON.stringify(buildDeepDiveEvidencePayload(deepData));
  const visualStylePayload = JSON.stringify(deepData.visual_style_guide);
  const winningPatternsPayload = JSON.stringify(deepData.winning_patterns || []);
  const targetId = trendId || (() => {
    if (!topic) return undefined;
    const canonicalTopic = canonicalizeTopic(topic);
    return findExistingTrend(canonicalTopic, productType)?.id;
  })();

  if (!targetId) return;

  db.prepare(`
    UPDATE trends SET
      is_deep_dive = 1,
      deep_dive_evidence = ?,
      visual_style_guide = ?,
      winning_patterns = ?,
      confidence_score = ?,
      evidence_quality = MAX(evidence_quality, ?),
      source_count = MAX(source_count, ?),
      product_type = ?,
      last_researched_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    deepDivePayload,
    visualStylePayload,
    winningPatternsPayload,
    deepData.confidence_score,
    deepData.evidence_quality,
    deepData.source_count,
    productType,
    targetId
  );
}

export {
  buildDeepDiveEvidencePayload,
  findExistingTrend,
  readCachedJson,
  saveDeepDiveToDb,
  saveTrendsToDb,
  writeCachedJson,
};
