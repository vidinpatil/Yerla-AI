import { Router } from "express";
import { db } from "../services/db.ts";
import { emitDataUpdate } from "../services/dataEvents.ts";
import { log } from "../services/logger.ts";
import { serializeTrendMerchBrief } from "../services/merchBrief.ts";
import { researchService } from "../services/researchService.ts";
import { MIN_BROAD_SCAN_BUDGET_MS } from "../services/research/constants.ts";
import { assessTrendBatch as assessTrendBatchPure } from "../services/researchQualifiers.ts";
import {
  computeLegacyTrendQualification as computeLegacyTrendQualificationPure,
  normalizeBuyerPersonaText as normalizeBuyerPersonaTextPure,
  normalizeTrendRecord as normalizeTrendRecordPure,
  normalizeTrendSourceLabel as normalizeTrendSourceLabelPure,
} from "../services/trendHelpers.ts";

const router = Router();

export function normalizeBuyerPersonaText(value: any) {
  return normalizeBuyerPersonaTextPure(value);
}

export function normalizeSourceLabel(rawSource: any, signalBreakdown: Record<string, string>) {
  return normalizeTrendSourceLabelPure(rawSource, signalBreakdown);
}

export function computeLegacyTrendQualification(trend: any) {
  return computeLegacyTrendQualificationPure(trend);
}

export function normalizeTrendRecord(trend: any) {
  return normalizeTrendRecordPure(trend);
}

router.post("/generate/trends", async (req: any, res) => {
  const reqId = req.requestId || 'unknown';
  const { topic, productType = 't-shirt', mode = 'broad', trendId, force = false } = req.body;
  const requestedBudgetMs = Number(req.body?.budgetMs || 0);
  const broadScanBudgetMs = Number.isFinite(requestedBudgetMs) && requestedBudgetMs >= MIN_BROAD_SCAN_BUDGET_MS
    ? Math.round(requestedBudgetMs)
    : undefined;
  
  log('info', 'TRENDS', `[${reqId}] ${mode.toUpperCase()} scan requested for ${topic || 'general'} (force: ${force})`);
  
  try {
    const result = await researchService.scanTrends(topic, productType, mode, trendId, force, {
      broadScanBudgetMs,
    });
    const assessment = Array.isArray(result) ? assessTrendBatchPure(result) : null;
    emitDataUpdate({
      stats: true,
      trends: true,
      reason: mode === "deep" ? "trend_deep_dive_completed" : "trend_scan_completed",
    });
    res.json({ success: true, data: result, assessment });
  } catch (error: any) {
    log('error', 'TRENDS', `Error in trends generation: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

router.get("/trends", (req, res) => {
  const trends = db.prepare(`
    SELECT *
    FROM trends
    WHERE COALESCE(status, 'approved') != 'hidden'
    ORDER BY is_deep_dive DESC, sell_probability DESC, evidence_quality DESC, opportunity_score DESC, last_researched_at DESC, created_at DESC
    LIMIT 50
  `).all();
  const normalizedTrends = trends.map((trend: any) => normalizeTrendRecord(trend));
  res.json(normalizedTrends);
});

router.delete("/trends/:id", (req, res) => {
  try {
    const id = req.params.id;
    // Cascade: delete designs → keywords → trend
    const keywords = db.prepare("SELECT id FROM keywords WHERE trend_id = ?").all(id) as any[];
    for (const kw of keywords) {
      db.prepare("DELETE FROM designs WHERE keyword_id = ?").run(kw.id);
    }
    db.prepare("DELETE FROM keywords WHERE trend_id = ?").run(id);
    db.prepare("DELETE FROM trends WHERE id = ?").run(id);
    emitDataUpdate({ stats: true, trends: true, keywords: true, designs: true, publishedDesigns: true, reason: "trend_deleted" });
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/trends", (req, res) => {
  const { topics } = req.body;
  const insert = db.prepare(`
    INSERT INTO trends (
      topic, canonical_topic, source, sell_reason, buyer_persona, sell_probability,
      signal_breakdown, demand_score, competition_score, momentum_score, opportunity_score,
      evidence_quality, source_count, merchability_score, expandability_score, topic_strength_score,
      merch_brief_json, merch_brief_score, merch_brief_generated_at, risk_flags, last_researched_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
  `);
  const transaction = db.transaction((topics) => {
    for (const t of topics) {
      if (!t.topic) {
        log('warn', 'TRENDS', 'Skipping trend with missing topic');
        continue;
      }
      const canonicalTopic = String(t.topic).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
      insert.run(
        t.topic?.trim() || null,
        canonicalTopic || null,
        t.source || 'AI Discovery',
        t.sell_reason || null,
        t.buyer_persona || null,
        t.sell_probability || 0,
        t.signal_breakdown ? JSON.stringify(t.signal_breakdown) : null,
        t.demand_score || 0,
        t.competition_score || 0,
        t.momentum_score || 0,
        t.opportunity_score || 0,
        t.evidence_quality || 0,
        t.source_count || 0,
        t.merchability_score || 0,
        t.expandability_score || 0,
        t.topic_strength_score || 0,
        serializeTrendMerchBrief(t.merch_brief || null) || t.merch_brief_json || null,
        Number(t.merch_brief?.briefScore || t.merch_brief_score || 0) || 0,
        t.merch_brief?.generatedAt || t.merch_brief_generated_at || null,
        t.risk_flags ? JSON.stringify(t.risk_flags) : null
      );
    }
  });
  transaction(topics);
  emitDataUpdate({ stats: true, trends: true, reason: "trends_saved" });
  res.json({ success: true });
});

export default router;
