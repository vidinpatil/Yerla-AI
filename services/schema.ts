import { db } from "./db.ts";
import { canonicalizeSloganForDedupe } from "./utils.ts";

function parseJsonArray(value: unknown) {
  if (value === undefined || value === null || value === "") return [];
  try {
    const parsed = JSON.parse(String(value));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS trends (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      topic TEXT NOT NULL,
      canonical_topic TEXT,
      source TEXT,
      sell_reason TEXT,
      buyer_persona TEXT,
      sell_probability REAL DEFAULT 0,
      amazon_clothing_score REAL DEFAULT 0,
      etsy_apparel_score REAL DEFAULT 0,
      merch_bsr_score REAL DEFAULT 0,
      redbubble_score REAL DEFAULT 0,
      google_trends_score REAL DEFAULT 0,
      pinterest_score REAL DEFAULT 0,
      reddit_score REAL DEFAULT 0,
      tiktok_youtube_score REAL DEFAULT 0,
      seasonal_score REAL DEFAULT 0,
      signal_breakdown TEXT,
      demand_score REAL DEFAULT 0,
      competition_score REAL DEFAULT 0,
      momentum_score REAL DEFAULT 0,
      opportunity_score REAL DEFAULT 0,
      product_type TEXT DEFAULT 't-shirt',
      is_deep_dive INTEGER DEFAULT 0,
      deep_dive_evidence TEXT,
      visual_style_guide TEXT,
      confidence_score REAL DEFAULT 0,
      evidence_quality REAL DEFAULT 0,
      source_count INTEGER DEFAULT 0,
      merchability_score REAL DEFAULT 0,
      expandability_score REAL DEFAULT 0,
      topic_strength_score REAL DEFAULT 0,
      humor_potential REAL DEFAULT 0.6,
      buyer_intent_score REAL DEFAULT 0.5,
      gift_score REAL DEFAULT 0.5,
      identity_score REAL DEFAULT 0.5,
      merch_brief_json TEXT,
      merch_brief_score REAL DEFAULT 0,
      merch_brief_generated_at DATETIME,
      risk_flags TEXT,
      winning_patterns TEXT,
      last_researched_at DATETIME,
      status TEXT DEFAULT 'approved',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS keywords (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trend_id INTEGER,
      phrase TEXT NOT NULL,
      niche_branch TEXT,
      commercial_angle TEXT,
      secondary_commercial_angle TEXT,
      commercial_angle_reason TEXT,
      amazon_listings INTEGER DEFAULT 0,
      competition_level TEXT, -- Low, Medium, High
      competition_reason TEXT,
      demand_score REAL DEFAULT 0,
      momentum_score REAL DEFAULT 0,
      competition_score REAL DEFAULT 0,
      opportunity_score REAL DEFAULT 0,
      originality_score REAL DEFAULT 0,
      trademark_risk TEXT DEFAULT 'Low', -- Low, Medium, High
      gifting_potential INTEGER DEFAULT 0,
      best_design_angle TEXT,
      branch_family TEXT,
      buyer_hook TEXT,
      branch_sellability_score REAL DEFAULT 0,
      exploratory_flag INTEGER DEFAULT 0,
      trend_merch_brief_json TEXT,
      status TEXT DEFAULT 'pending', -- pending, approved, rejected
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(trend_id) REFERENCES trends(id)
    );

    CREATE TABLE IF NOT EXISTS designs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      keyword_id INTEGER,
      idea TEXT NOT NULL,
      niche_branch TEXT,
      commercial_angle TEXT,
      style TEXT,
      creative_direction TEXT,
      style_reason TEXT,
      prompt TEXT NOT NULL,
      image_url TEXT,
      aspect_ratio TEXT DEFAULT '1:1',
      status TEXT DEFAULT 'pending', -- pending, approved, rejected
      originality_score REAL DEFAULT 0,
      trademark_risk TEXT DEFAULT 'Low',
      exported_path TEXT,
      critic_score REAL DEFAULT NULL,
      branch_family TEXT,
      buyer_hook TEXT,
      buyer_truth_used TEXT,
      humor_mechanism TEXT,
      purchase_reason TEXT,
      brief_score REAL DEFAULT 0,
      image_quality_state TEXT,
      image_quality_score REAL DEFAULT 0,
      image_quality_review_json TEXT,
      image_quality_retry_count INTEGER DEFAULT 0,
      background_editor_applied INTEGER DEFAULT 0,
      slogan_canonical TEXT,
      is_saturated INTEGER DEFAULT 0,
      critic_improved_slogan TEXT,
      relatability_score REAL,
      wearability_score REAL,
      humor_naturalness_score REAL,
      instant_clarity_score REAL,
      competition_summary TEXT,
      selection_note TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(keyword_id) REFERENCES keywords(id)
    );

    CREATE TABLE IF NOT EXISTS batch_image_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      design_id INTEGER NOT NULL,
      automation_run_id INTEGER,
      batch_job_id TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      completed_at DATETIME,
      error_message TEXT,
      FOREIGN KEY(design_id) REFERENCES designs(id),
      FOREIGN KEY(automation_run_id) REFERENCES automation_runs(id)
    );

    CREATE TABLE IF NOT EXISTS quota (
      date TEXT PRIMARY KEY,
      used INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS research_cache (
      query TEXT NOT NULL,
      type TEXT NOT NULL,
      data TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (query, type)
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      label TEXT,
      key_type TEXT DEFAULT 'text', -- text | image | all
      status TEXT DEFAULT 'active', -- active, exhausted, invalid
      is_verified INTEGER DEFAULT 0, -- 0 = unverified, 1 = verified
      verified_at DATETIME,
      used_today INTEGER DEFAULT 0,
      text_used_today INTEGER DEFAULT 0,
      image_used_today INTEGER DEFAULT 0,
      seo_used_today INTEGER DEFAULT 0,
      last_used DATETIME,
      rate_limited_until DATETIME
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS printify_stores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      api_key TEXT NOT NULL,
      shop_id TEXT NOT NULL,
      shop_name TEXT,
      marketplace TEXT DEFAULT 'generic',
      is_active INTEGER DEFAULT 1,
      is_default INTEGER DEFAULT 0,
      updated_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS automation_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      status TEXT NOT NULL,
      stage TEXT NOT NULL,
      completion_mode TEXT DEFAULT 'attempt_target',
      completion_reason TEXT,
      product_type TEXT NOT NULL,
      seed_topic TEXT NOT NULL,
      settings_json TEXT NOT NULL,
      scanned_trends INTEGER DEFAULT 0,
      explored_keywords INTEGER DEFAULT 0,
      saved_ideas INTEGER DEFAULT 0,
      generated_images INTEGER DEFAULT 0,
      attempted_images INTEGER DEFAULT 0,
      ready_images INTEGER DEFAULT 0,
      weak_review_images INTEGER DEFAULT 0,
      broken_images INTEGER DEFAULT 0,
      approved_designs INTEGER DEFAULT 0,
      queued_publishes INTEGER DEFAULT 0,
      duplicate_skips INTEGER DEFAULT 0,
      next_trend_index INTEGER DEFAULT 0,
      generated_design_ids TEXT DEFAULT '[]',
      manual_upload_queue TEXT DEFAULT '[]',
      queued_design_ids TEXT DEFAULT '[]',
      published_design_ids TEXT DEFAULT '[]',
      selected_trend_topics TEXT DEFAULT '[]',
      latest_trend_topic TEXT,
      latest_keyword_phrase TEXT,
      latest_idea_text TEXT,
      stage_message TEXT,
      last_error TEXT,
      started_at DATETIME,
      completed_at DATETIME,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS automation_run_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id INTEGER NOT NULL,
      level TEXT DEFAULT 'info',
      message TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(run_id) REFERENCES automation_runs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS printify_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      design_id INTEGER NOT NULL,
      template_filter_ids TEXT,
      store_filter_ids TEXT,
      printify_product_id TEXT,
      printify_image_id TEXT,
      status TEXT DEFAULT 'pending',
      seo_title TEXT,
      seo_description TEXT,
      seo_bullet_points TEXT,
      seo_tags TEXT,
      seo_overrides_json TEXT,
      template_results TEXT,
      error_message TEXT,
      started_at DATETIME,
      completed_at DATETIME,
      updated_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(design_id) REFERENCES designs(id)
    );

    CREATE TABLE IF NOT EXISTS printify_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      store_id INTEGER,
      name TEXT NOT NULL,
      blueprint_id INTEGER,
      print_provider_id INTEGER,
      variant_ids TEXT DEFAULT '[]',
      price_markup TEXT DEFAULT '{"type":"margin","value":40}',
      design_settings TEXT DEFAULT '{}',
      placement TEXT DEFAULT 'front',
      placement_preset TEXT DEFAULT 'large_front',
      manual_costs TEXT DEFAULT '{}',
      mockup_ids TEXT DEFAULT '[]',
      aspect_ratio TEXT DEFAULT '1:1',
      base_cost INTEGER DEFAULT 1500,
      is_active INTEGER DEFAULT 1,
      updated_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(store_id) REFERENCES printify_stores(id)
    );

    CREATE TABLE IF NOT EXISTS pipeline_runtime_counters (
      metric TEXT PRIMARY KEY,
      value INTEGER NOT NULL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Run migrations
  const migrations = [
    "ALTER TABLE trends ADD COLUMN demand_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN competition_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN momentum_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN opportunity_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN status TEXT DEFAULT 'approved'",
    "ALTER TABLE trends ADD COLUMN sell_reason TEXT",
    "ALTER TABLE trends ADD COLUMN sell_probability REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN amazon_clothing_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN etsy_apparel_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN merch_bsr_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN redbubble_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN google_trends_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN pinterest_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN reddit_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN tiktok_youtube_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN seasonal_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN signal_breakdown TEXT",
    "ALTER TABLE trends ADD COLUMN buyer_persona TEXT",
    "ALTER TABLE keywords ADD COLUMN amazon_listings INTEGER DEFAULT 0",
    "ALTER TABLE keywords ADD COLUMN demand_score REAL DEFAULT 0",
    "ALTER TABLE keywords ADD COLUMN momentum_score REAL DEFAULT 0",
    "ALTER TABLE keywords ADD COLUMN opportunity_score REAL DEFAULT 0",
    "ALTER TABLE keywords ADD COLUMN originality_score REAL DEFAULT 0",
    "ALTER TABLE keywords ADD COLUMN trademark_risk TEXT DEFAULT 'Low'",
    "ALTER TABLE keywords ADD COLUMN competition_level TEXT",
    "ALTER TABLE keywords ADD COLUMN competition_reason TEXT",
    "ALTER TABLE keywords ADD COLUMN competition_score REAL DEFAULT 0",
    "ALTER TABLE keywords ADD COLUMN gifting_potential INTEGER DEFAULT 0",
    "ALTER TABLE keywords ADD COLUMN best_design_angle TEXT",
    "ALTER TABLE keywords ADD COLUMN niche_branch TEXT",
    "ALTER TABLE keywords ADD COLUMN commercial_angle TEXT",
    "ALTER TABLE keywords ADD COLUMN secondary_commercial_angle TEXT",
    "ALTER TABLE keywords ADD COLUMN commercial_angle_reason TEXT",
    "ALTER TABLE designs ADD COLUMN originality_score REAL DEFAULT 0",
    "ALTER TABLE designs ADD COLUMN trademark_risk TEXT DEFAULT 'Low'",
    "ALTER TABLE designs ADD COLUMN niche_branch TEXT",
    "ALTER TABLE designs ADD COLUMN commercial_angle TEXT",
    "ALTER TABLE designs ADD COLUMN creative_direction TEXT",
    "ALTER TABLE designs ADD COLUMN style_reason TEXT",
    "ALTER TABLE trends ADD COLUMN source TEXT",
    "ALTER TABLE api_keys ADD COLUMN key_type TEXT DEFAULT 'text'",
    "ALTER TABLE api_keys ADD COLUMN is_verified INTEGER DEFAULT 0",
    "ALTER TABLE api_keys ADD COLUMN verified_at DATETIME",
    "ALTER TABLE api_keys ADD COLUMN text_used_today INTEGER DEFAULT 0",
    "ALTER TABLE api_keys ADD COLUMN image_used_today INTEGER DEFAULT 0",
    "ALTER TABLE api_keys ADD COLUMN seo_used_today INTEGER DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN product_type TEXT DEFAULT 't-shirt'",
    "ALTER TABLE trends ADD COLUMN is_deep_dive INTEGER DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN deep_dive_evidence TEXT",
    "ALTER TABLE trends ADD COLUMN visual_style_guide TEXT",
    "ALTER TABLE trends ADD COLUMN confidence_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN canonical_topic TEXT",
    "ALTER TABLE trends ADD COLUMN evidence_quality REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN source_count INTEGER DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN merchability_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN expandability_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN topic_strength_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN humor_potential REAL DEFAULT 0.6",
    "ALTER TABLE trends ADD COLUMN buyer_intent_score REAL DEFAULT 0.5",
    "ALTER TABLE trends ADD COLUMN gift_score REAL DEFAULT 0.5",
    "ALTER TABLE trends ADD COLUMN identity_score REAL DEFAULT 0.5",
    "ALTER TABLE trends ADD COLUMN merch_brief_json TEXT",
    "ALTER TABLE trends ADD COLUMN merch_brief_score REAL DEFAULT 0",
    "ALTER TABLE trends ADD COLUMN merch_brief_generated_at DATETIME",
    "ALTER TABLE trends ADD COLUMN risk_flags TEXT",
    "ALTER TABLE trends ADD COLUMN winning_patterns TEXT",
    "ALTER TABLE trends ADD COLUMN last_researched_at DATETIME",
    "ALTER TABLE printify_jobs ADD COLUMN seo_bullet_points TEXT",
    "ALTER TABLE printify_jobs ADD COLUMN seo_overrides_json TEXT",
    "ALTER TABLE printify_jobs ADD COLUMN template_results TEXT",
    "ALTER TABLE printify_jobs ADD COLUMN started_at DATETIME",
    "ALTER TABLE printify_jobs ADD COLUMN completed_at DATETIME",
    "ALTER TABLE printify_jobs ADD COLUMN updated_at DATETIME",
    "ALTER TABLE printify_jobs ADD COLUMN template_filter_ids TEXT",
    "ALTER TABLE printify_jobs ADD COLUMN store_filter_ids TEXT",
    "ALTER TABLE printify_templates ADD COLUMN store_id INTEGER",
    "ALTER TABLE printify_templates ADD COLUMN placement TEXT DEFAULT 'front'",
    "ALTER TABLE printify_templates ADD COLUMN mockup_ids TEXT DEFAULT '[]'",
    "ALTER TABLE printify_templates ADD COLUMN base_cost INTEGER DEFAULT 1500",
    "ALTER TABLE printify_templates ADD COLUMN placement_preset TEXT DEFAULT 'large_front'",
    "ALTER TABLE printify_templates ADD COLUMN manual_costs TEXT DEFAULT '{}'",
    "ALTER TABLE printify_templates ADD COLUMN aspect_ratio TEXT DEFAULT '1:1'",
    "ALTER TABLE printify_templates ADD COLUMN updated_at DATETIME",
    "ALTER TABLE designs ADD COLUMN aspect_ratio TEXT DEFAULT '1:1'",
    "ALTER TABLE designs ADD COLUMN critic_score REAL DEFAULT NULL",
    "ALTER TABLE designs ADD COLUMN refinement_text TEXT",
    "ALTER TABLE designs ADD COLUMN composition_layout TEXT",
    "ALTER TABLE keywords ADD COLUMN created_at DATETIME",
    "ALTER TABLE keywords ADD COLUMN branch_family TEXT",
    "ALTER TABLE keywords ADD COLUMN buyer_hook TEXT",
    "ALTER TABLE keywords ADD COLUMN branch_sellability_score REAL DEFAULT 0",
    "ALTER TABLE keywords ADD COLUMN exploratory_flag INTEGER DEFAULT 0",
    "ALTER TABLE keywords ADD COLUMN trend_merch_brief_json TEXT",
    "ALTER TABLE designs ADD COLUMN branch_family TEXT",
    "ALTER TABLE designs ADD COLUMN buyer_hook TEXT",
    "ALTER TABLE designs ADD COLUMN buyer_truth_used TEXT",
    "ALTER TABLE designs ADD COLUMN humor_mechanism TEXT",
    "ALTER TABLE designs ADD COLUMN purchase_reason TEXT",
    "ALTER TABLE designs ADD COLUMN brief_score REAL DEFAULT 0",
    "ALTER TABLE designs ADD COLUMN image_quality_state TEXT",
    "ALTER TABLE designs ADD COLUMN image_quality_score REAL DEFAULT 0",
    "ALTER TABLE designs ADD COLUMN image_quality_review_json TEXT",
    "ALTER TABLE designs ADD COLUMN image_quality_retry_count INTEGER DEFAULT 0",
    "ALTER TABLE designs ADD COLUMN background_editor_applied INTEGER DEFAULT 0",
    "ALTER TABLE automation_runs ADD COLUMN completion_mode TEXT DEFAULT 'attempt_target'",
    "ALTER TABLE automation_runs ADD COLUMN completion_reason TEXT",
    "ALTER TABLE automation_runs ADD COLUMN attempted_images INTEGER DEFAULT 0",
    "ALTER TABLE automation_runs ADD COLUMN ready_images INTEGER DEFAULT 0",
    "ALTER TABLE automation_runs ADD COLUMN weak_review_images INTEGER DEFAULT 0",
    "ALTER TABLE automation_runs ADD COLUMN broken_images INTEGER DEFAULT 0",
    "ALTER TABLE automation_runs ADD COLUMN next_trend_index INTEGER DEFAULT 0",
    "ALTER TABLE automation_runs ADD COLUMN manual_upload_queue TEXT DEFAULT '[]'",
    // Phase 3.1 — additive column for trend-scoped slogan dedupe.
    // Default NULL on existing rows; populated by the JS-side backfill below
    // and on every new INSERT into designs (see routes/ideas.ts).
    "ALTER TABLE designs ADD COLUMN slogan_canonical TEXT",
    // Phase 4.1 — additive columns for persisting the critic verdict so the
    // ranker / saturation filter / re-rank tooling can use it later. Every
    // column is nullable / default 0 so existing rows stay valid and current
    // INSERTs keep working unchanged.
    "ALTER TABLE designs ADD COLUMN is_saturated INTEGER DEFAULT 0",
    "ALTER TABLE designs ADD COLUMN critic_improved_slogan TEXT",
    "ALTER TABLE designs ADD COLUMN relatability_score REAL",
    "ALTER TABLE designs ADD COLUMN wearability_score REAL",
    "ALTER TABLE designs ADD COLUMN humor_naturalness_score REAL",
    "ALTER TABLE designs ADD COLUMN instant_clarity_score REAL",
    "ALTER TABLE designs ADD COLUMN competition_summary TEXT",
    "ALTER TABLE designs ADD COLUMN selection_note TEXT",
    "UPDATE keywords SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL"
  ];

  for (const m of migrations) {
    try {
      db.prepare(m).run();
    } catch (e: any) {
      if (!e.message?.includes('duplicate column name')) {
        console.error('[MIGRATION] Unexpected error:', m, '|', e.message);
      }
    }
  }

  db.exec(`
    UPDATE trends
    SET canonical_topic = LOWER(TRIM(topic))
    WHERE canonical_topic IS NULL OR canonical_topic = '';

    UPDATE trends
    SET last_researched_at = COALESCE(last_researched_at, created_at)
    WHERE last_researched_at IS NULL;

    CREATE INDEX IF NOT EXISTS idx_trends_lookup ON trends(canonical_topic, product_type);
    CREATE INDEX IF NOT EXISTS idx_trends_recency ON trends(last_researched_at DESC);
    CREATE INDEX IF NOT EXISTS idx_research_cache_created ON research_cache(type, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_automation_runs_created ON automation_runs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_automation_runs_status ON automation_runs(status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_automation_run_events_run_id ON automation_run_events(run_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_printify_jobs_status ON printify_jobs(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_printify_jobs_store_filters ON printify_jobs(status, created_at DESC, design_id);
    CREATE INDEX IF NOT EXISTS idx_printify_stores_default ON printify_stores(is_default, is_active, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_printify_templates_store_id ON printify_templates(store_id, is_active, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_api_keys_active ON api_keys(status, is_verified, rate_limited_until);
    CREATE INDEX IF NOT EXISTS idx_batch_image_jobs_status ON batch_image_jobs(status, submitted_at ASC);
    CREATE INDEX IF NOT EXISTS idx_batch_image_jobs_run ON batch_image_jobs(automation_run_id, status, submitted_at ASC);
    CREATE INDEX IF NOT EXISTS idx_batch_image_jobs_design ON batch_image_jobs(design_id, status);
    -- Phase 3.1 — index supports the trend-scoped dedupe lookup.
    -- The dedupe query joins designs to keywords by keyword_id and filters by
    -- (k.trend_id, d.slogan_canonical, d.status); a slogan_canonical index
    -- alone is enough because keyword_id JOIN narrows the result first.
    CREATE INDEX IF NOT EXISTS idx_designs_slogan_canonical ON designs(slogan_canonical);
  `);

  // Phase 3.1 — one-shot backfill of slogan_canonical for rows inserted
  // before this column existed. We do the canonicalization in JS (not SQL)
  // so it matches the runtime canonicalizeSloganForDedupe exactly. New rows
  // get their canonical written at INSERT time by routes/ideas.ts.
  // Non-destructive: only fills NULLs, never overwrites existing values.
  // Volume-safe: never deletes rows.
  try {
    const designsNeedingCanonical = db.prepare(
      "SELECT id, idea FROM designs WHERE slogan_canonical IS NULL AND idea IS NOT NULL"
    ).all() as Array<{ id: number; idea: string | null }>;
    if (designsNeedingCanonical.length > 0) {
      const updateCanonical = db.prepare("UPDATE designs SET slogan_canonical = ? WHERE id = ?");
      const backfillTx = db.transaction(() => {
        for (const row of designsNeedingCanonical) {
          const canonical = canonicalizeSloganForDedupe(row.idea || "");
          updateCanonical.run(canonical || null, row.id);
        }
      });
      backfillTx();
      console.log(`[MIGRATION] Backfilled slogan_canonical on ${designsNeedingCanonical.length} existing design row(s).`);
    }
  } catch (e: any) {
    console.warn(`[MIGRATION] slogan_canonical backfill skipped: ${e?.message || e}`);
  }

  const legacyPreviewRows = db
    .prepare("SELECT id, mockup_ids FROM printify_templates WHERE mockup_ids IS NOT NULL AND mockup_ids != '' AND mockup_ids != '[]'")
    .all() as Array<{ id: number; mockup_ids: string }>;
  let cleanedLegacyPreviewRows = 0;
  for (const row of legacyPreviewRows) {
    const ids = parseJsonArray(row.mockup_ids)
      .map((item) => String(item || "").trim())
      .filter(Boolean);
    if (ids.length === 0) continue;
    if (!ids.every((item) => item.startsWith("blueprint-image-"))) continue;

    db.prepare("UPDATE printify_templates SET mockup_ids = '[]', updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(row.id);
    cleanedLegacyPreviewRows += 1;
  }
  if (cleanedLegacyPreviewRows > 0) {
    console.log(`[MIGRATION] Cleared legacy blueprint fallback preview refs on ${cleanedLegacyPreviewRows} Printify template(s).`);
  }

  const existingStoreCount = (db.prepare("SELECT COUNT(*) as c FROM printify_stores").get() as any)?.c || 0;
  if (existingStoreCount === 0) {
    const legacyApiKey = String((db.prepare("SELECT value FROM settings WHERE key = 'printify_api_key'").get() as any)?.value || "").trim();
    const legacyShopId = String((db.prepare("SELECT value FROM settings WHERE key = 'printify_shop_id'").get() as any)?.value || "").trim();
    if (legacyApiKey && legacyShopId) {
      db.prepare(`
        INSERT INTO printify_stores (name, api_key, shop_id, marketplace, is_active, is_default, updated_at)
        VALUES (?, ?, ?, 'generic', 1, 1, CURRENT_TIMESTAMP)
      `).run("Default Store", legacyApiKey, legacyShopId);
      console.log("[MIGRATION] Created default Printify store from legacy settings.");
    }
  }

  const defaultStore = db.prepare(`
    SELECT * FROM printify_stores
    ORDER BY is_default DESC, created_at ASC, id ASC
    LIMIT 1
  `).get() as any;

  if (defaultStore) {
    db.prepare(`
      UPDATE printify_stores
      SET is_default = CASE WHEN id = ? THEN 1 ELSE 0 END,
          updated_at = COALESCE(updated_at, CURRENT_TIMESTAMP)
    `).run(defaultStore.id);

    db.prepare(`
      UPDATE printify_templates
      SET store_id = ?
      WHERE store_id IS NULL
    `).run(defaultStore.id);
  }

  // External API key auth table (separate from Gemini api_keys)
  db.prepare(`
    CREATE TABLE IF NOT EXISTS yerla_api_keys (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      key_prefix        TEXT NOT NULL,
      key_hash          TEXT NOT NULL UNIQUE,
      label             TEXT NOT NULL,
      scopes            TEXT NOT NULL DEFAULT '*',
      is_active         INTEGER NOT NULL DEFAULT 1,
      created_at        DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_used_at      DATETIME,
      request_count     INTEGER NOT NULL DEFAULT 0,
      rate_limit_per_min INTEGER NOT NULL DEFAULT 120
    )
  `).run();
  db.prepare(`CREATE INDEX IF NOT EXISTS idx_yerla_api_keys_hash ON yerla_api_keys(key_hash)`).run();
}
