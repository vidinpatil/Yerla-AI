import { Router } from "express";
import { db } from "../services/db.ts";
import { emitDataUpdate } from "../services/dataEvents.ts";
import { log } from "../services/logger.ts";
import {
  generateKeywordBatch,
  normalizeKeywordRecord,
} from "./keywordsSupport.ts";

export {
  buildKeywordExpansionGuidance,
  buildRecoverableKeywordFallbackResult,
  containsBrandRisk,
  curateKeywordBatchForQuality,
  diversifyKeywordOrder,
  normalizeBranch,
  normalizeCompetitionLevel,
  normalizeFreeText,
  normalizeKeywordRecord,
  synthesizeCoverageKeywordFallbacks,
} from "./keywordsSupport.ts";

const router = Router();

router.post("/generate/keywords", async (req: any, res) => {
  try {
    const result = await generateKeywordBatch(req.body, req.requestId || "unknown");
    res.json(result);
  } catch (error: any) {
    const message = String(error?.message || error || "");
    const statusCode = message.toLowerCase().includes("topic or topics is required") ? 400 : 500;
    res.status(statusCode).json({ error: message });
  }
});

router.get("/keywords", (_req, res) => {
  const keywords = db.prepare(`
    SELECT k.*, t.topic as parent_topic, t.buyer_persona, t.product_type
    FROM keywords k
    LEFT JOIN trends t ON k.trend_id = t.id
    WHERE COALESCE(k.status, 'approved') != 'hidden'
      AND COALESCE(t.status, 'approved') != 'hidden'
    ORDER BY k.branch_sellability_score DESC, k.opportunity_score DESC, k.demand_score DESC, k.momentum_score DESC, k.created_at DESC
  `).all();
  res.json(keywords.map((keyword: any) => normalizeKeywordRecord(keyword)));
});

router.post("/keywords", (req, res) => {
  try {
    const { trendId, phrases } = req.body;
    if (!trendId) return res.status(400).json({ error: "trendId is required" });
    if (!Array.isArray(phrases) || phrases.length === 0) return res.status(400).json({ error: "phrases array is required" });
    const trendRow = db.prepare(`
      SELECT merch_brief_json
      FROM trends
      WHERE id = ?
      LIMIT 1
    `).get(trendId) as any;
    const insert = db.prepare(`
      INSERT INTO keywords (
      trend_id, phrase, niche_branch, commercial_angle, secondary_commercial_angle, commercial_angle_reason, competition_level, competition_reason,
        demand_score, momentum_score, competition_score, opportunity_score,
        gifting_potential, best_design_angle, branch_family, buyer_hook, branch_sellability_score, exploratory_flag, trend_merch_brief_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const transaction = db.transaction((inputPhrases: any[]) => {
      for (const phrase of inputPhrases) {
        if (!phrase.phrase) {
          log("warn", "KEYWORDS", `Skipping keyword with missing phrase for trend ${trendId}`);
          continue;
        }
        insert.run(
          trendId,
          phrase.phrase,
          phrase.niche_branch || phrase.phrase,
          phrase.commercial_angle || null,
          phrase.secondary_commercial_angle || null,
          phrase.commercial_angle_reason || null,
          phrase.competition_level || "Medium",
          phrase.competition_reason || null,
          phrase.demand_score || 0,
          phrase.momentum_score || 0,
          phrase.competition_score || 0,
          phrase.opportunity_score || 0,
          phrase.gifting_potential ? 1 : 0,
          phrase.best_design_angle || null,
          phrase.branch_family || null,
          phrase.buyer_hook || null,
          phrase.branch_sellability_score || 0,
          phrase.exploratory_flag ? 1 : 0,
          trendRow?.merch_brief_json || null,
        );
      }
    });
    transaction(phrases);
    emitDataUpdate({ stats: true, keywords: true, reason: "keywords_saved" });
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
