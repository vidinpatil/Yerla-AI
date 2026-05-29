import fs from "fs";
import path from "path";
import { db } from "../services/db.ts";
import { log, logBuffer } from "../services/logger.ts";
import { dataRootDir, uploadsDir, approvedDesignsDir, generatedDesignsDir, thumbnailsDir } from "../services/paths.ts";

export const BACKUP_APP_NAME = "YERLA AI";
export const LEGACY_BACKUP_APPS = ["NANA POD APP"] as const;
export const FULL_RESET_CONFIRMATION = "FULL RESET";
export const FULL_RESET_TABLES = [
  "batch_image_jobs",
  "printify_jobs",
  "designs",
  "keywords",
  "trends",
  "research_cache",
  "api_keys",
  "yerla_api_keys",
  "settings",
  "printify_templates",
  "quota",
] as const;

const FULL_RESET_AUTOINCREMENT_TABLES = [
  "batch_image_jobs",
  "trends",
  "keywords",
  "designs",
  "api_keys",
  "yerla_api_keys",
  "printify_jobs",
  "printify_templates",
] as const;

const FULL_RESET_RUNTIME_DIRS = [uploadsDir, generatedDesignsDir] as const;
const FULL_RESET_REQUIRED_DIRS = [uploadsDir, generatedDesignsDir, approvedDesignsDir, thumbnailsDir] as const;

export type FullResetPreview = {
  tableCounts: Record<string, number>;
  activePublishJobs: number;
  runtimeFiles: number;
  runtimeFolders: number;
  canRunNow: boolean;
  confirmationText: string;
  willClear: string[];
  willKeep: string[];
  baselineAfterReset: string[];
};

export function isAcceptedBackupApp(value: unknown) {
  const app = String(value || "");
  return app === BACKUP_APP_NAME || LEGACY_BACKUP_APPS.includes(app as (typeof LEGACY_BACKUP_APPS)[number]);
}

export async function countDirectoryEntries(dir: string): Promise<{ filesRemoved: number; directoriesRemoved: number }> {
  if (!fs.existsSync(dir)) {
    return { filesRemoved: 0, directoriesRemoved: 0 };
  }

  let filesRemoved = 0;
  let directoriesRemoved = 0;
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const entryPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await countDirectoryEntries(entryPath);
      filesRemoved += nested.filesRemoved;
      directoriesRemoved += nested.directoriesRemoved + 1;
    } else {
      filesRemoved += 1;
    }
  }

  return { filesRemoved, directoriesRemoved };
}

export function isPathWithinDataRoot(targetPath: string) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedRoot = path.resolve(dataRootDir);
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`);
}

function assertSafeResetPath(targetPath: string) {
  if (!isPathWithinDataRoot(targetPath)) {
    throw new Error(`Unsafe reset path rejected: ${targetPath}`);
  }
}

async function clearDirectoryContents(dir: string) {
  assertSafeResetPath(dir);
  await fs.promises.mkdir(dir, { recursive: true });
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const entryPath = path.join(dir, entry.name);
    assertSafeResetPath(entryPath);
    await fs.promises.rm(entryPath, { recursive: true, force: true, maxRetries: 2 });
  }
}

function getTableRowCount(tableName: (typeof FULL_RESET_TABLES)[number]) {
  try {
    return Number((db.prepare(`SELECT COUNT(*) as count FROM ${tableName}`).get() as any)?.count || 0);
  } catch (error: any) {
    if (String(error?.message || "").toLowerCase().includes("no such table")) {
      return 0;
    }
    throw error;
  }
}

function restoreFreshSystemBaseline() {
  db.prepare(`
    INSERT INTO settings (key, value) VALUES ('speed_mode', 'free')
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run();
  db.prepare(`
    INSERT INTO settings (key, value) VALUES ('printify_safe_mode', '1')
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run();

  const defaultKey = String(process.env.GEMINI_API_KEY || "").trim();
  if (defaultKey && defaultKey !== "MY_GEMINI_API_KEY") {
    db.prepare(`
      INSERT INTO api_keys (key, label, key_type, status, is_verified, verified_at)
      VALUES (?, 'Default System Key', 'all', 'active', 1, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET
        label = excluded.label,
        key_type = excluded.key_type,
        status = excluded.status,
        is_verified = excluded.is_verified,
        verified_at = excluded.verified_at
    `).run(defaultKey);
  }
}

export async function buildFullResetPreview(): Promise<FullResetPreview> {
  const tableCounts = Object.fromEntries(
    FULL_RESET_TABLES.map((table) => [table, getTableRowCount(table)])
  ) as Record<string, number>;

  const activePublishJobs = Number((db.prepare(`
    SELECT COUNT(*) as count
    FROM printify_jobs
    WHERE status NOT IN ('complete', 'error')
  `).get() as any)?.count || 0);

  let runtimeFiles = 0;
  let runtimeFolders = 0;
  for (const dir of FULL_RESET_RUNTIME_DIRS) {
    const counts = await countDirectoryEntries(dir);
    runtimeFiles += counts.filesRemoved;
    runtimeFolders += counts.directoriesRemoved;
  }

  return {
    tableCounts,
    activePublishJobs,
    runtimeFiles,
    runtimeFolders,
    canRunNow: activePublishJobs === 0,
    confirmationText: FULL_RESET_CONFIRMATION,
    willClear: [
      "All trends, keywords, designs, research cache, publish jobs, templates, quota, and saved config keys/settings",
      "Generated artwork, approved exports, and thumbnail/media cache files inside the app data folders",
      "Remembered local app state after the client reload step",
    ],
    willKeep: [
      "App source code and installed dependencies",
      "Build/runtime files required to launch the app",
      "The partial reset feature and the normal backup/restore feature",
    ],
    baselineAfterReset: [
      "Runtime folders are recreated empty",
      "Database schema stays intact and IDs reset",
      "Safe publish mode returns to on and speed mode returns to free",
      "If an environment Gemini key exists, the default system key is reattached automatically",
    ],
  };
}

export const serializeJsonField = (value: unknown, fallback: string) => {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return fallback;
  }
};

export function buildBackupPayload() {
  const apiKeys = db.prepare(`
    SELECT key, label, key_type, status, is_verified
    FROM api_keys
    WHERE label != 'Default System Key'
  `).all();
  const externalApiKeys = db.prepare(`
    SELECT key_prefix, key_hash, label, scopes, is_active, created_at, last_used_at, request_count, rate_limit_per_min
    FROM yerla_api_keys
    ORDER BY created_at ASC
  `).all();

  // Includes SEO model preference keys (seo_text_models, seo_vision_models),
  // speed_mode, printify_safe_mode, ai_access public base URL, etc.
  // Everything that lives in the settings table gets one-shot backup.
  const settings = db.prepare("SELECT key, value FROM settings").all();

  // Printify stores (api_key + shop_id per marketplace). We back this up
  // explicitly because the previous payload only included templates, which
  // forced the user to re-paste every store's credentials after a restore.
  // Templates carry a store_id foreign key, so stores must be restored first
  // for templates to bind correctly to the right marketplace.
  const printifyStores = db.prepare(`
    SELECT name, api_key, shop_id, shop_name, marketplace, is_active, is_default
    FROM printify_stores
    ORDER BY created_at ASC
  `).all();

  const templates = db.prepare(`
    SELECT name, blueprint_id, print_provider_id, variant_ids, price_markup, design_settings,
           placement, placement_preset, manual_costs, mockup_ids, base_cost, is_active, aspect_ratio
    FROM printify_templates
    ORDER BY created_at ASC
  `).all();

  return {
    version: 3,
    created_at: new Date().toISOString(),
    app: BACKUP_APP_NAME,
    legacy_apps: [...LEGACY_BACKUP_APPS],
    api_keys: apiKeys,
    external_api_keys: externalApiKeys,
    settings,
    printify_stores: printifyStores,
    templates,
  };
}

export function restoreBackupPayload(backup: any) {
  const results = {
    keys_restored: 0,
    external_api_keys_restored: 0,
    printify_stores_restored: 0,
    templates_restored: 0,
    settings_restored: 0,
    skipped: 0,
  };

  const restoreTransaction = db.transaction(() => {
    if (Array.isArray(backup.api_keys)) {
      for (const k of backup.api_keys) {
        if (!k.key?.trim() || k.label === "Default System Key") continue;
        try {
          db.prepare(`
            INSERT INTO api_keys (key, label, key_type, status, is_verified)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET
              label = excluded.label,
              key_type = excluded.key_type,
              status = excluded.status,
              is_verified = excluded.is_verified
          `).run(
            k.key.trim(),
            k.label || "Restored Key",
            k.key_type || "all",
            k.status || "active",
            k.is_verified || 0
          );
          results.keys_restored++;
        } catch {
          results.skipped++;
        }
      }
    }

    if (Array.isArray(backup.external_api_keys)) {
      for (const key of backup.external_api_keys) {
        if (!key?.key_hash || !key?.key_prefix) continue;
        try {
          db.prepare(`
            INSERT INTO yerla_api_keys (
              key_prefix, key_hash, label, scopes, is_active, created_at, last_used_at, request_count, rate_limit_per_min
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(key_hash) DO UPDATE SET
              key_prefix = excluded.key_prefix,
              label = excluded.label,
              scopes = excluded.scopes,
              is_active = excluded.is_active,
              created_at = excluded.created_at,
              last_used_at = excluded.last_used_at,
              request_count = excluded.request_count,
              rate_limit_per_min = excluded.rate_limit_per_min
          `).run(
            String(key.key_prefix),
            String(key.key_hash),
            String(key.label || "Restored External API Key"),
            String(key.scopes || "*"),
            key.is_active ? 1 : 0,
            String(key.created_at || new Date().toISOString()),
            key.last_used_at ?? null,
            Number(key.request_count ?? 0),
            Number(key.rate_limit_per_min ?? 120),
          );
          results.external_api_keys_restored++;
        } catch {
          results.skipped++;
        }
      }
    }

    if (Array.isArray(backup.settings)) {
      for (const s of backup.settings) {
        if (!s.key) continue;
        db.prepare(`
          INSERT INTO settings (key, value) VALUES (?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value
        `).run(s.key, s.value ?? "");
        results.settings_restored++;
      }
    }

    // Restore Printify stores BEFORE templates so template.store_id foreign
    // keys (if we ever add them to the template restore loop) can resolve.
    // Match by `name` for idempotent upsert so the user can re-import the
    // same backup without duplicate store rows.
    // Older backups (version <= 2) won't have this field — the Array.isArray
    // guard makes that case a no-op so legacy NANA POD APP backups still load.
    if (Array.isArray(backup.printify_stores)) {
      for (const s of backup.printify_stores) {
        const storeName = String(s?.name || "").trim();
        const apiKey = String(s?.api_key || "").trim();
        const shopId = String(s?.shop_id || "").trim();
        if (!storeName || !apiKey || !shopId) {
          results.skipped++;
          continue;
        }
        try {
          const existing = db.prepare("SELECT id FROM printify_stores WHERE name = ?").get(storeName) as any;
          const storeParams = [
            storeName,
            apiKey,
            shopId,
            String(s?.shop_name || ""),
            String(s?.marketplace || "generic").toLowerCase() || "generic",
            s?.is_active === 0 ? 0 : 1,
            s?.is_default === 1 ? 1 : 0,
          ];
          if (existing) {
            db.prepare(`
              UPDATE printify_stores
              SET name = ?, api_key = ?, shop_id = ?, shop_name = ?, marketplace = ?,
                  is_active = ?, is_default = ?, updated_at = CURRENT_TIMESTAMP
              WHERE id = ?
            `).run(...storeParams, existing.id);
          } else {
            db.prepare(`
              INSERT INTO printify_stores (name, api_key, shop_id, shop_name, marketplace, is_active, is_default, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            `).run(...storeParams);
          }
          results.printify_stores_restored++;
        } catch {
          results.skipped++;
        }
      }
    }

    if (Array.isArray(backup.templates)) {
      for (const t of backup.templates) {
        if (!t.name?.trim()) continue;
        try {
          const templateParams = [
            t.name.trim(),
            t.blueprint_id,
            t.print_provider_id,
            serializeJsonField(t.variant_ids, "[]"),
            serializeJsonField(t.price_markup, "{}"),
            serializeJsonField(t.design_settings, "{}"),
            t.placement || "front",
            t.placement_preset || "large_front",
            serializeJsonField(t.manual_costs, "{}"),
            serializeJsonField(t.mockup_ids, "[]"),
            Number(t.base_cost ?? 1500),
            t.is_active ?? 1,
            t.aspect_ratio || "1:1",
          ];
          const existing = db.prepare("SELECT id FROM printify_templates WHERE name = ?").get(t.name) as any;
          if (existing) {
            db.prepare(`
              UPDATE printify_templates
              SET name=?, blueprint_id=?, print_provider_id=?, variant_ids=?, price_markup=?, design_settings=?,
                  placement=?, placement_preset=?, manual_costs=?, mockup_ids=?, base_cost=?, is_active=?, aspect_ratio=?
              WHERE id=?
            `).run(...templateParams, existing.id);
          } else {
            db.prepare(`
              INSERT INTO printify_templates
                (name, blueprint_id, print_provider_id, variant_ids, price_markup, design_settings,
                 placement, placement_preset, manual_costs, mockup_ids, base_cost, is_active, aspect_ratio)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(...templateParams);
          }
          results.templates_restored++;
        } catch {
          results.skipped++;
        }
      }
    }
  });

  restoreTransaction();
  return results;
}

export async function performFullSystemReset(preview: FullResetPreview) {
  const startedAt = Date.now();
  const tableCounts = preview.tableCounts;

  const resetTransaction = db.transaction(() => {
    for (const table of FULL_RESET_TABLES) {
      db.prepare(`DELETE FROM ${table}`).run();
    }

    for (const table of FULL_RESET_AUTOINCREMENT_TABLES) {
      db.prepare("DELETE FROM sqlite_sequence WHERE name = ?").run(table);
    }

    restoreFreshSystemBaseline();
  });

  resetTransaction();

  let filesRemoved = 0;
  let directoriesRemoved = 0;
  for (const dir of FULL_RESET_RUNTIME_DIRS) {
    const counts = await countDirectoryEntries(dir);
    filesRemoved += counts.filesRemoved;
    directoriesRemoved += counts.directoriesRemoved;
    await clearDirectoryContents(dir);
  }

  for (const dir of FULL_RESET_REQUIRED_DIRS) {
    assertSafeResetPath(dir);
    await fs.promises.mkdir(dir, { recursive: true });
  }

  logBuffer.length = 0;
  db.pragma("wal_checkpoint(TRUNCATE)");
  db.exec("VACUUM");

  const durationMs = Date.now() - startedAt;
  log("warn", "SYSTEM", "Full system reset completed safely.", {
    filesRemoved,
    directoriesRemoved,
    durationMs,
  });

  return {
    success: true,
    durationMs,
    confirmationText: FULL_RESET_CONFIRMATION,
    tableCounts,
    filesRemoved,
    directoriesRemoved,
    baselineRestored: [
      "speed_mode=free",
      "printify_safe_mode=1",
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY"
        ? "default_system_key"
        : "no_default_system_key",
    ],
    message: "Full reset complete. Runtime data was wiped, cache files were cleared, and the app baseline was rebuilt safely.",
  };
}

export async function performPartialSystemReset() {
  // Power Refresh — clears research/design work AND log/media cache, but
  // preserves Printify shop + templates + Gemini keys + app settings so the
  // user can resume work immediately without reconfiguring anything.
  db.prepare("DELETE FROM printify_jobs").run();
  db.prepare("DELETE FROM designs").run();
  db.prepare("DELETE FROM keywords").run();
  db.prepare("DELETE FROM trends").run();
  // research_cache + batch_image_jobs are tied to designs/keywords, so clear
  // them in lockstep otherwise the user sees stale cached AI analysis after
  // the next scan.
  try { db.prepare("DELETE FROM research_cache").run(); } catch { /* table optional on older installs */ }
  try { db.prepare("DELETE FROM batch_image_jobs").run(); } catch { /* table optional */ }

  // Clear the in-memory log buffer so the dashboard log feed starts fresh too.
  logBuffer.length = 0;

  // Use the same safe assert-within-data-root helper as the full reset so we
  // never accidentally rm something outside the app data folder.
  for (const dir of [uploadsDir, generatedDesignsDir]) {
    assertSafeResetPath(dir);
    await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 2 });
    await fs.promises.mkdir(dir, { recursive: true });
  }

  // Recreate the required subdirectories so the next image/export call doesn't
  // crash with ENOENT. (uploadsDir+generatedDesignsDir already recreated above;
  // approvedDesignsDir + thumbnailsDir are nested inside.)
  for (const dir of [approvedDesignsDir, thumbnailsDir]) {
    assertSafeResetPath(dir);
    await fs.promises.mkdir(dir, { recursive: true });
  }
}

export async function clearMediaCache() {
  const startedAt = Date.now();
  const { filesRemoved, directoriesRemoved } = await countDirectoryEntries(thumbnailsDir);
  await fs.promises.rm(thumbnailsDir, { recursive: true, force: true, maxRetries: 2 });
  await fs.promises.mkdir(thumbnailsDir, { recursive: true });
  const durationMs = Date.now() - startedAt;
  log("info", "CACHE", `Thumbnail cache cleared (${filesRemoved} files, ${directoriesRemoved} folders)`);
  return {
    success: true,
    cache: "media",
    scope: "thumbnails",
    filesRemoved,
    directoriesRemoved,
    durationMs,
    message: "Thumbnail cache cleared. Approved designs, generated artwork, keys, and templates were left untouched.",
  };
}
