/**
 * Daily broad trend scan — run once per day (via Task Scheduler, cron, or manually).
 * Calls the local server's trend endpoint with force=true and no topic, so it
 * discovers genuinely new niches across ALL categories, not just pickleball or
 * whatever was last searched.
 *
 * Usage:
 *   node scripts/daily-trend-scan.mjs
 *   node scripts/daily-trend-scan.mjs --port 3001
 *   node scripts/daily-trend-scan.mjs --product mug
 *
 * To schedule on Windows Task Scheduler:
 *   Action: node "C:\path\to\app\scripts\daily-trend-scan.mjs"
 *   Trigger: Daily at 6:00 AM
 */

import { requestBuffer } from "./long-http-client.mjs";

const args = process.argv.slice(2);
const portArg = args.find((a) => a.startsWith("--port=") || a === "--port");
const port = portArg
  ? portArg.includes("=")
    ? portArg.split("=")[1]
    : args[args.indexOf("--port") + 1]
  : "3000";
const productArg = args.find((a) => a.startsWith("--product=") || a === "--product");
const singleProduct = productArg
  ? productArg.includes("=")
    ? productArg.split("=")[1]
    : args[args.indexOf("--product") + 1]
  : null;

const BASE_URL = `http://localhost:${port}`;
const PRODUCT_SCAN_PAUSE_MS = 3000;
const TREND_SCAN_FETCH_TIMEOUT_MS = 10 * 60 * 1000;

// Run broad scans for these product types each day
const PRODUCT_TYPES = singleProduct ? [singleProduct] : ["t-shirt", "hoodie", "mug"];

async function scanProduct(productType) {
  const label = `[${productType.toUpperCase()}]`;
  console.log(`${label} Starting broad scan (force=true, no topic)...`);

  const response = await requestBuffer(`${BASE_URL}/api/generate/trends`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic: "",       // empty = discover completely new niches, not pickleball sub-niches
      productType,
      mode: "broad",
      force: true,     // bypass 12h cache so we always get fresh results
    }),
  }, TREND_SCAN_FETCH_TIMEOUT_MS);

  if (!response.ok) {
    const text = response.buffer.toString("utf8") || "(no body)";
    throw new Error(`HTTP ${response.status}: ${text.slice(0, 200)}`);
  }

  const json = JSON.parse(response.buffer.toString("utf8") || "null");
  const count = Array.isArray(json.data) ? json.data.length : 0;
  const state = json.assessment?.state ?? "unknown";
  const topics = Array.isArray(json.data)
    ? json.data.map((t) => t.topic).slice(0, 10).join(", ")
    : "none";

  console.log(`${label} Done — ${count} trends (${state})`);
  console.log(`${label} Top topics: ${topics}`);
  return { productType, count, state };
}

async function main() {
  console.log(`\n=== Daily Trend Scan — ${new Date().toLocaleString()} ===\n`);
  const results = [];

  for (const productType of PRODUCT_TYPES) {
    try {
      const result = await scanProduct(productType);
      results.push({ ...result, ok: true });
    } catch (err) {
      console.error(`[${productType.toUpperCase()}] FAILED: ${err.message}`);
      results.push({ productType, ok: false, error: err.message });
    }
    // brief pause between scans to avoid hammering the API
    if (PRODUCT_TYPES.indexOf(productType) < PRODUCT_TYPES.length - 1) {
      await new Promise((r) => setTimeout(r, PRODUCT_SCAN_PAUSE_MS));
    }
  }

  console.log("\n=== Summary ===");
  for (const r of results) {
    const status = r.ok ? `✓ ${r.count} trends (${r.state})` : `✗ ${r.error}`;
    console.log(`  ${r.productType.padEnd(10)} ${status}`);
  }

  const failed = results.filter((r) => !r.ok);
  process.exit(failed.length > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("Fatal:", err.message);
  process.exit(1);
});
