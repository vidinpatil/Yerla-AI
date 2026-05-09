/**
 * Phase 1.5 — repair script for trends whose merch_brief_json was poisoned
 * before Phase 1 fixes landed (broken `coreBuyerWorld`, fallback-template
 * `humorAngles` shipped as `sourceMode: "scan"`, etc.).
 *
 * Usage:
 *   npx tsx scripts/repair_corrupt_merch_briefs.ts            # dry-run, prints report
 *   npx tsx scripts/repair_corrupt_merch_briefs.ts --apply    # writes fixes
 *
 * Safety:
 *   - Dry-run by default. Never writes without --apply.
 *   - --apply requires a recent backup file: data/pod_system.db.backup-*
 *     newer than 60 minutes. Refuses to run otherwise. To create one:
 *       PowerShell:
 *         Copy-Item data/pod_system.db ("data/pod_system.db.backup-{0}" -f (Get-Date -Format yyyyMMdd-HHmm))
 *       cmd.exe:
 *         for /f "tokens=1-5 delims=/:- " %a in ('echo %DATE% %TIME%') do copy data\pod_system.db data\pod_system.db.backup-%c%a%b-%d%e
 *       bash:
 *         cp data/pod_system.db data/pod_system.db.backup-$(date +%Y%m%d-%H%M)
 *   - Only updates merch_brief_json / merch_brief_score /
 *     merch_brief_generated_at on the trends table.
 *   - Never touches the keywords or designs tables. Old keyword/design rows
 *     stay as-is; only newly-generated artifacts benefit from the repair.
 *   - Trend rows are never deleted.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { db } from "../services/db.ts";
import {
  parseTrendMerchBrief,
  validateCoreBuyerWorld,
} from "../services/merchBrief/core.ts";
import { attachMerchBriefsToTrends } from "../services/merchBrief/persistence.ts";
import type { TrendMerchBrief } from "../services/merchBrief/types.ts";

const FALLBACK_TEMPLATE_HUMOR_MARKERS = [
  "insider truth only",
  "self-own about the daily reality",
  "dry honesty about what",
] as const;

type CorruptionReason =
  | "invalid_core_buyer_world"
  | "fallback_template_humor_angles"
  | "empty_buyer_tensions_with_scan_label";
type AdvisoryReason =
  | "honest_fallback_padding";

interface CorruptTrendRow {
  id: number;
  topic: string;
  product_type: string | null;
  sourceMode: string | null;
  coreBuyerWorld: string | null;
  reasons: CorruptionReason[];
  humorAnglesPreview: string | null;
}

interface AdvisoryTrendRow {
  id: number;
  topic: string;
  product_type: string | null;
  sourceMode: string | null;
  coreBuyerWorld: string | null;
  advisories: AdvisoryReason[];
  humorAnglesPreview: string | null;
}

function findFallbackTemplateHumorIndexes(brief: TrendMerchBrief | null): number[] {
  if (!brief || !Array.isArray(brief.humorAngles)) return [];
  return brief.humorAngles
    .map((value, index) => {
      const normalized = String(value || "").toLowerCase();
      return FALLBACK_TEMPLATE_HUMOR_MARKERS.some((marker) => normalized.includes(marker)) ? index : -1;
    })
    .filter((index) => index >= 0);
}

export function inspectMerchBriefHealth(brief: TrendMerchBrief | null): {
  corruptionReasons: CorruptionReason[];
  advisoryReasons: AdvisoryReason[];
} {
  if (!brief) return { corruptionReasons: [], advisoryReasons: [] };
  const corruptionReasons: CorruptionReason[] = [];
  const advisoryReasons: AdvisoryReason[] = [];

  if (!validateCoreBuyerWorld(brief.coreBuyerWorld).ok) {
    corruptionReasons.push("invalid_core_buyer_world");
  }

  const fallbackIndexes = findFallbackTemplateHumorIndexes(brief);
  if (fallbackIndexes.length > 0) {
    if (brief.sourceMode === "fallback") {
      advisoryReasons.push("honest_fallback_padding");
    } else {
      corruptionReasons.push("fallback_template_humor_angles");
    }
  }

  if (
    brief.sourceMode === "scan" &&
    Array.isArray(brief.buyerTensions) &&
    brief.buyerTensions.length === 0
  ) {
    corruptionReasons.push("empty_buyer_tensions_with_scan_label");
  }

  return { corruptionReasons, advisoryReasons };
}

function inspectStoredTrends(): { corrupt: CorruptTrendRow[]; advisory: AdvisoryTrendRow[] } {
  const rows = db.prepare(`
    SELECT id, topic, product_type, merch_brief_json
    FROM trends
    WHERE merch_brief_json IS NOT NULL
    ORDER BY id DESC
  `).all() as Array<{
    id: number;
    topic: string;
    product_type: string | null;
    merch_brief_json: string | null;
  }>;

  const corrupt: CorruptTrendRow[] = [];
  const advisory: AdvisoryTrendRow[] = [];
  for (const row of rows) {
    const brief = parseTrendMerchBrief(row.merch_brief_json);
    const { corruptionReasons, advisoryReasons } = inspectMerchBriefHealth(brief);
    if (corruptionReasons.length > 0) {
      corrupt.push({
        id: row.id,
        topic: row.topic,
        product_type: row.product_type,
        sourceMode: brief?.sourceMode || null,
        coreBuyerWorld: brief?.coreBuyerWorld || null,
        reasons: corruptionReasons,
        humorAnglesPreview: brief && brief.humorAngles && brief.humorAngles.length > 0
          ? brief.humorAngles.slice(0, 2).join(" | ")
          : null,
      });
    }
    if (advisoryReasons.length > 0) {
      advisory.push({
        id: row.id,
        topic: row.topic,
        product_type: row.product_type,
        sourceMode: brief?.sourceMode || null,
        coreBuyerWorld: brief?.coreBuyerWorld || null,
        advisories: advisoryReasons,
        humorAnglesPreview: brief && brief.humorAngles && brief.humorAngles.length > 0
          ? brief.humorAngles.slice(0, 2).join(" | ")
          : null,
      });
    }
  }
  return { corrupt, advisory };
}

function recentBackupFileExists(maxAgeMs = 60 * 60 * 1000): { ok: boolean; path?: string } {
  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) return { ok: false };
  const candidates = fs
    .readdirSync(dataDir)
    .filter((name) => name.startsWith("pod_system.db.backup"))
    .map((name) => {
      const full = path.join(dataDir, name);
      try {
        return { full, mtime: fs.statSync(full).mtimeMs };
      } catch {
        return null;
      }
    })
    .filter(Boolean) as Array<{ full: string; mtime: number }>;
  if (candidates.length === 0) return { ok: false };
  const newest = candidates.reduce((acc, item) => (item.mtime > acc.mtime ? item : acc), candidates[0]);
  if (Date.now() - newest.mtime > maxAgeMs) return { ok: false, path: newest.full };
  return { ok: true, path: newest.full };
}

function printReport(corrupt: CorruptTrendRow[], advisory: AdvisoryTrendRow[]) {
  console.log(`Found ${corrupt.length} corrupt trend brief(s).`);
  if (corrupt.length > 0) {
    for (const row of corrupt) {
      console.log("");
      console.log(`#${row.id} [${row.sourceMode || "?"}] ${JSON.stringify(row.topic)}`);
      console.log(`  reasons: ${row.reasons.join(", ")}`);
      if (row.coreBuyerWorld) {
        console.log(`  coreBuyerWorld: ${JSON.stringify(row.coreBuyerWorld)}`);
      }
      if (row.humorAnglesPreview) {
        console.log(`  humorAngles[0..1]: ${row.humorAnglesPreview}`);
      }
    }
  }
  if (advisory.length > 0) {
    console.log("");
    console.log(`Detected ${advisory.length} honest fallback brief(s) with residual template padding (reported only, not repaired).`);
    for (const row of advisory.slice(0, 5)) {
      console.log(`#${row.id} [${row.sourceMode || "?"}] ${JSON.stringify(row.topic)} -> ${row.advisories.join(", ")}`);
    }
  }
}

async function repairOne(row: CorruptTrendRow): Promise<{ ok: boolean; reason?: string; newSourceMode?: string; newCoreBuyerWorld?: string }> {
  try {
    const trendRow = db.prepare(`
      SELECT id, topic, product_type, sell_reason, buyer_persona, signal_breakdown,
             deep_dive_evidence, visual_style_guide, merch_brief_json
      FROM trends
      WHERE id = ?
      LIMIT 1
    `).get(row.id) as any;

    if (!trendRow) return { ok: false, reason: "row_disappeared" };

    // Force regeneration by clearing the existing brief (attach* reuses
    // non-fallback briefs otherwise). We only clear in-memory; the DB write
    // happens inside attachMerchBriefsToTrends -> saveBriefForTrendId.
    const trendInput = { ...trendRow, merch_brief_json: null };
    const attached = await attachMerchBriefsToTrends([trendInput], "scan");
    const newBrief = attached[0]?.merch_brief;
    if (!newBrief) return { ok: false, reason: "no_brief_returned" };

    return {
      ok: true,
      newSourceMode: newBrief.sourceMode,
      newCoreBuyerWorld: newBrief.coreBuyerWorld,
    };
  } catch (error: any) {
    return { ok: false, reason: error?.message || String(error) };
  }
}

async function main() {
  const apply = process.argv.includes("--apply");
  const { corrupt, advisory } = inspectStoredTrends();
  printReport(corrupt, advisory);

  if (!apply) {
    console.log("");
    console.log("DRY-RUN ONLY. Re-run with --apply to write the repairs.");
    console.log("Before --apply, create a backup. One-liners:");
    console.log("  PowerShell: Copy-Item data/pod_system.db (\"data/pod_system.db.backup-{0}\" -f (Get-Date -Format yyyyMMdd-HHmm))");
    console.log("  bash:       cp data/pod_system.db data/pod_system.db.backup-$(date +%Y%m%d-%H%M)");
    process.exit(0);
  }

  if (corrupt.length === 0) {
    console.log("Nothing to repair.");
    process.exit(0);
  }

  const backup = recentBackupFileExists();
  if (!backup.ok) {
    console.error("");
    console.error("REFUSING TO --apply: no recent (<60min) backup file found at data/pod_system.db.backup-*.");
    console.error("Create one first, then re-run.");
    process.exit(2);
  }
  console.log(`Backup OK: ${backup.path}`);
  console.log("");

  let repaired = 0;
  let failed = 0;
  for (const row of corrupt) {
    const result = await repairOne(row);
    if (result.ok) {
      repaired += 1;
      console.log(`OK   #${row.id} ${JSON.stringify(row.topic)} -> sourceMode=${result.newSourceMode} coreBuyerWorld=${JSON.stringify(result.newCoreBuyerWorld || "")}`);
    } else {
      failed += 1;
      console.log(`FAIL #${row.id} ${JSON.stringify(row.topic)} -> ${result.reason}`);
    }
  }

  console.log("");
  console.log(`Repaired ${repaired}, failed ${failed}, total scanned ${corrupt.length}.`);
  process.exit(failed > 0 ? 1 : 0);
}

const isDirectRun = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(path.resolve(entry)).href;
})();

if (isDirectRun) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
