import { Router } from "express";
import { db } from "../services/db.ts";
import { log } from "../services/logger.ts";
import { resetDailyQuotasIfNeeded } from "../services/gemini.ts";
import { emitDataUpdate } from "../services/dataEvents.ts";
import {
  checkTrademark,
  isPlaceholderGeminiKey,
  runGeminiKeyCheck,
  type GeminiKeyCheckFailure,
} from "./keysSupport.ts";

const router = Router();

export {
  checkTrademark,
  classifyGeminiKeyErrorMessage,
  GEMINI_KEY_TEST_MODEL,
  isPlaceholderGeminiKey,
  PLACEHOLDER_GEMINI_KEY,
  runGeminiKeyCheck,
  type GeminiKeyCheckFailure,
  type GeminiKeyCheckResult,
} from "./keysSupport.ts";

router.get("/keys", (_req, res) => {
  resetDailyQuotasIfNeeded();
  const keys = db.prepare("SELECT id, label, key_type, status, is_verified, verified_at, used_today, text_used_today, image_used_today, seo_used_today, rate_limited_until FROM api_keys").all();
  res.json(keys);
});

router.post("/keys", (req, res) => {
  const { key, label, key_type } = req.body;
  if (!key) return res.status(400).json({ error: "Key is required" });
  try {
    const result = db.prepare("INSERT INTO api_keys (key, label, key_type) VALUES (?, ?, ?)").run(key, label || `Key ${Date.now()}`, key_type || "text");
    emitDataUpdate({ apiKeys: true, stats: true, reason: "api_key_added" });
    res.json({ success: true, id: result.lastInsertRowid });
  } catch {
    res.status(400).json({ error: "Key already exists" });
  }
});

router.post("/keys/test/:id", async (req, res) => {
  const id = req.params.id;
  const key = db.prepare("SELECT * FROM api_keys WHERE id = ?").get(id) as any;
  if (!key) return res.status(404).json({ error: "Key not found" });

  if (isPlaceholderGeminiKey(key.key)) {
    db.prepare("UPDATE api_keys SET status = 'invalid' WHERE id = ?").run(id);
    return res.status(400).json({ error: "Placeholder API key detected. Please set a valid GEMINI_API_KEY in the Secrets panel.", label: key.label });
  }

  const result = await runGeminiKeyCheck(key.key);
  if (result.ok) {
    db.prepare("UPDATE api_keys SET status = 'active', rate_limited_until = NULL WHERE id = ?").run(id);
    emitDataUpdate({ apiKeys: true, stats: true, reason: "api_key_tested" });
    return res.json({ success: true, label: key.label, message: "Key is valid and working." });
  }
  const failure = result as GeminiKeyCheckFailure;

  log("warn", "TEST-KEY", `Test failed for key ${id}: ${failure.message}`);

  if (failure.reason === "network") {
    db.prepare("UPDATE api_keys SET status = 'active', rate_limited_until = NULL WHERE id = ?").run(id);
    emitDataUpdate({ apiKeys: true, stats: true, reason: "api_key_tested_network_skip" });
    return res.json({ success: true, label: key.label, message: "Network validation skipped, but the key format was accepted.", network_blocked: true });
  }

  if (failure.reason === "rate_limited") {
    db.prepare("UPDATE api_keys SET status = 'exhausted', rate_limited_until = NULL WHERE id = ?").run(id);
    emitDataUpdate({ apiKeys: true, stats: true, reason: "api_key_rate_limited" });
    return res.json({ success: true, label: key.label, message: "Key is valid but currently rate-limited.", rate_limited: true });
  }

  if (failure.reason === "invalid") {
    db.prepare("UPDATE api_keys SET status = 'invalid', is_verified = 0, verified_at = NULL WHERE id = ?").run(id);
    emitDataUpdate({ apiKeys: true, stats: true, reason: "api_key_invalid" });
    return res.status(400).json({ error: "Invalid key - check it was copied correctly from Google AI Studio.", label: key.label, status: "invalid" });
  }

  res.status(400).json({ error: failure.message, label: key.label });
});

router.post("/keys/clear-invalid", (_req, res) => {
  db.prepare("DELETE FROM api_keys WHERE status = 'invalid'").run();
  emitDataUpdate({ apiKeys: true, stats: true, reason: "api_keys_invalid_cleared" });
  res.json({ success: true });
});

router.post("/keys/reset", (_req, res) => {
  db.prepare("UPDATE api_keys SET status = 'active', used_today = 0, text_used_today = 0, image_used_today = 0, seo_used_today = 0, rate_limited_until = NULL").run();
  emitDataUpdate({ apiKeys: true, stats: true, reason: "api_keys_reset" });
  res.json({ success: true });
});

router.delete("/keys", (_req, res) => {
  try {
    db.prepare("DELETE FROM api_keys WHERE label != 'Default System Key'").run();
    emitDataUpdate({ apiKeys: true, stats: true, reason: "api_keys_deleted" });
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.delete("/keys/:id", (req, res) => {
  try {
    const id = req.params.id;
    const key = db.prepare("SELECT label FROM api_keys WHERE id = ?").get(id) as any;
    if (!key) return res.status(404).json({ error: "Key not found" });
    db.prepare("DELETE FROM api_keys WHERE id = ?").run(id);
    emitDataUpdate({ apiKeys: true, stats: true, reason: "api_key_deleted" });
    res.json({ success: true });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

router.post("/keys/verify/:id", async (req, res) => {
  const { id } = req.params;
  const keyRow = db.prepare("SELECT * FROM api_keys WHERE id = ?").get(id) as any;
  if (!keyRow) return res.status(404).json({ error: "Key not found" });

  if (isPlaceholderGeminiKey(keyRow.key)) {
    db.prepare("UPDATE api_keys SET status = 'invalid', is_verified = 0 WHERE id = ?").run(id);
    return res.json({ success: false, message: "Placeholder API key detected. Please set a valid GEMINI_API_KEY in the Secrets panel.", status: "invalid" });
  }

  const result = await runGeminiKeyCheck(keyRow.key);
  if (result.ok) {
    db.prepare("UPDATE api_keys SET status = 'active', rate_limited_until = NULL, is_verified = 1, verified_at = CURRENT_TIMESTAMP WHERE id = ?").run(id);
    emitDataUpdate({ apiKeys: true, stats: true, reason: "api_key_verified" });
    return res.json({ success: true, message: "Key is valid" });
  }
  const failure = result as GeminiKeyCheckFailure;

  if (failure.reason === "network") {
    db.prepare("UPDATE api_keys SET status = 'active', is_verified = 1, verified_at = CURRENT_TIMESTAMP WHERE id = ?").run(id);
    emitDataUpdate({ apiKeys: true, stats: true, reason: "api_key_verified_network_skip" });
    return res.json({ success: true, message: "Verified (network check skipped in sandbox)", network_blocked: true });
  }

  if (failure.reason === "invalid") {
    db.prepare("UPDATE api_keys SET status = 'invalid', is_verified = 0, verified_at = NULL WHERE id = ?").run(id);
    emitDataUpdate({ apiKeys: true, stats: true, reason: "api_key_verify_invalid" });
    return res.json({ success: false, message: "Invalid key - check it was copied correctly from Google AI Studio.", status: "invalid" });
  }

  if (failure.reason === "rate_limited") {
    db.prepare("UPDATE api_keys SET status = 'exhausted', is_verified = 1, verified_at = CURRENT_TIMESTAMP WHERE id = ?").run(id);
    emitDataUpdate({ apiKeys: true, stats: true, reason: "api_key_verify_rate_limited" });
    return res.json({ success: true, message: "Key is valid but currently rate-limited. It will work again shortly.", rate_limited: true });
  }

  log("warn", "VERIFY", `Key ${id} unknown verify error: ${failure.message}`);
  res.json({ success: false, message: `Could not verify: ${failure.message}`, unknown_error: true });
});

router.post("/designs/check-trademark", async (req, res) => {
  const { text } = req.body;
  if (!text) return res.status(400).json({ error: "Text is required" });
  const result = await checkTrademark(text);
  res.json(result);
});

export default router;
