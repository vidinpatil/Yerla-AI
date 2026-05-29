// Drive the SEO preview endpoint in a loop. For each design+marketplace pair,
// keep retrying until we get a successful response (or MAX_OUTER_RETRIES per
// design is hit, which would be a real defect we'd surface). Cache hits count
// as success.
//
// This is the test harness the user asked for: "run in loop until we get full
// high quality seo for both marketplaces."
import Database from "better-sqlite3";

const MAX_OUTER_RETRIES = 4;
const PER_REQUEST_TIMEOUT_MS = 240_000;

function flipMarketplace(value) {
  const db = new Database("data/pod_system.db");
  db.prepare("UPDATE printify_stores SET marketplace = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1").run(value);
  const row = db.prepare("SELECT marketplace FROM printify_stores WHERE id = 1").get();
  db.close();
  return row?.marketplace;
}

async function fetchSeo(designId) {
  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), PER_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(
      `http://localhost:3000/api/printify/seo-preview/${designId}?storeId=1&templateId=7`,
      { signal: controller.signal },
    );
    const text = await response.text();
    let json;
    try { json = JSON.parse(text); } catch { json = { error: text }; }
    return { status: response.status, json };
  } finally {
    clearTimeout(tid);
  }
}

async function runOneDesign(label, designId) {
  console.log(`\n--- ${label} (design ${designId}) ---`);
  for (let attempt = 1; attempt <= MAX_OUTER_RETRIES; attempt++) {
    const start = Date.now();
    let result;
    try {
      result = await fetchSeo(designId);
    } catch (error) {
      console.log(`  attempt ${attempt}: client error → ${error.message}`);
      continue;
    }
    const elapsed = Math.round((Date.now() - start) / 1000);
    if (result.status === 200 && result.json?.seo?.title) {
      console.log(`  attempt ${attempt}: SUCCESS in ${elapsed}s (cached=${Boolean(result.json.cached)})`);
      return result.json;
    }
    console.log(`  attempt ${attempt}: HTTP ${result.status} in ${elapsed}s → ${String(result.json?.error || "").slice(0, 140)}`);
  }
  console.log(`  GAVE UP after ${MAX_OUTER_RETRIES} attempts`);
  return null;
}

const results = {};

console.log(`\n=== flipping marketplace to amazon ===`);
console.log(`current: ${flipMarketplace("amazon")}`);
results.amazon1 = await runOneDesign("AMAZON 1", 4265);
results.amazon2 = await runOneDesign("AMAZON 2", 4266);

console.log(`\n=== flipping marketplace to etsy ===`);
console.log(`current: ${flipMarketplace("etsy")}`);
results.etsy1 = await runOneDesign("ETSY 1", 4101);
results.etsy2 = await runOneDesign("ETSY 2", 4291);

console.log(`\n=== restoring marketplace to amazon ===`);
console.log(`current: ${flipMarketplace("amazon")}`);

// Write each result to disk so a separate printer script can render them all.
import { writeFileSync } from "node:fs";
for (const [key, value] of Object.entries(results)) {
  if (value) writeFileSync(`${key}.result.json`, JSON.stringify(value, null, 2));
}

const successCount = Object.values(results).filter(Boolean).length;
console.log(`\n=== SUMMARY: ${successCount}/4 succeeded ===`);
if (successCount < 4) {
  console.log("Some designs failed all retry attempts. Their .result.json files are absent.");
  process.exit(1);
}
