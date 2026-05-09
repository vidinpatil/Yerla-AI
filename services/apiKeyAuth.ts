/**
 * services/apiKeyAuth.ts
 * Yerla AI — External API key management.
 * Keys are stored as SHA-256 hashes; the plaintext is only shown once on creation.
 */

import { createHash, randomBytes } from "crypto";
import { db } from "./db.ts";
import { log } from "./logger.ts";

export interface YerlaApiKey {
  id: number;
  key_prefix: string;      // first 8 chars of plaintext key, shown for identification
  key_hash: string;        // SHA-256 of full key — never expose this
  label: string;
  scopes: string;          // comma-separated: "read", "write", "admin" or "*"
  is_active: number;
  created_at: string;
  last_used_at: string | null;
  request_count: number;
  rate_limit_per_min: number;
}

export interface CreateApiKeyResult {
  id: number;
  key: string;             // full plaintext — shown ONCE only
  key_prefix: string;
  label: string;
  scopes: string;
  created_at: string;
}

// ── Schema init (called from schema.ts) ─────────────────────────────────────

export function initApiKeyAuthSchema() {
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

// ── Key generation ───────────────────────────────────────────────────────────

function hashKey(plaintext: string): string {
  return createHash("sha256").update(plaintext).digest("hex");
}

function generatePlaintextKey(): string {
  // Format: yerla_<32 random hex chars>
  return `yerla_${randomBytes(16).toString("hex")}`;
}

// ── CRUD ─────────────────────────────────────────────────────────────────────

export function createApiKey(params: {
  label: string;
  scopes?: string;
  rate_limit_per_min?: number;
}): CreateApiKeyResult {
  const plaintext = generatePlaintextKey();
  const prefix = plaintext.slice(0, 12); // "yerla_" + 6 chars
  const hash = hashKey(plaintext);

  const scopes = params.scopes || "*";
  const rate = params.rate_limit_per_min ?? 120;

  const result = db.prepare(`
    INSERT INTO yerla_api_keys (key_prefix, key_hash, label, scopes, rate_limit_per_min)
    VALUES (?, ?, ?, ?, ?)
  `).run(prefix, hash, params.label.trim(), scopes, rate);

  log("info", "API_AUTH", `Created API key "${params.label}" (id=${result.lastInsertRowid})`);

  return {
    id: Number(result.lastInsertRowid),
    key: plaintext,   // shown once
    key_prefix: prefix,
    label: params.label.trim(),
    scopes,
    created_at: new Date().toISOString(),
  };
}

export function listApiKeys(): Omit<YerlaApiKey, "key_hash">[] {
  return db.prepare(`
    SELECT id, key_prefix, label, scopes, is_active, created_at, last_used_at, request_count, rate_limit_per_min
    FROM yerla_api_keys
    ORDER BY created_at DESC
  `).all() as Omit<YerlaApiKey, "key_hash">[];
}

export function getApiKeyById(id: number): Omit<YerlaApiKey, "key_hash"> | null {
  return db.prepare(`
    SELECT id, key_prefix, label, scopes, is_active, created_at, last_used_at, request_count, rate_limit_per_min
    FROM yerla_api_keys WHERE id = ?
  `).get(id) as Omit<YerlaApiKey, "key_hash"> | null;
}

export function revokeApiKey(id: number): boolean {
  const r = db.prepare(`UPDATE yerla_api_keys SET is_active = 0 WHERE id = ?`).run(id);
  if (r.changes > 0) log("info", "API_AUTH", `Revoked API key id=${id}`);
  return r.changes > 0;
}

export function deleteApiKey(id: number): boolean {
  const r = db.prepare(`DELETE FROM yerla_api_keys WHERE id = ?`).run(id);
  if (r.changes > 0) log("info", "API_AUTH", `Deleted API key id=${id}`);
  return r.changes > 0;
}

export function updateApiKey(id: number, params: {
  label?: string;
  scopes?: string;
  is_active?: number;
  rate_limit_per_min?: number;
}): boolean {
  const row = db.prepare(`SELECT id FROM yerla_api_keys WHERE id = ?`).get(id);
  if (!row) return false;
  const sets: string[] = [];
  const values: any[] = [];
  if (params.label !== undefined) { sets.push("label = ?"); values.push(params.label.trim()); }
  if (params.scopes !== undefined) { sets.push("scopes = ?"); values.push(params.scopes); }
  if (params.is_active !== undefined) { sets.push("is_active = ?"); values.push(params.is_active ? 1 : 0); }
  if (params.rate_limit_per_min !== undefined) { sets.push("rate_limit_per_min = ?"); values.push(params.rate_limit_per_min); }
  if (!sets.length) return false;
  values.push(id);
  db.prepare(`UPDATE yerla_api_keys SET ${sets.join(", ")} WHERE id = ?`).run(...values);
  return true;
}

// ── Validation (called per-request) ─────────────────────────────────────────

export interface ValidatedKey {
  id: number;
  label: string;
  scopes: string;
  rate_limit_per_min: number;
}

export function validateApiKey(plaintext: string): ValidatedKey | null {
  if (!plaintext || !plaintext.startsWith("yerla_")) return null;
  const hash = hashKey(plaintext);
  const row = db.prepare(`
    SELECT id, label, scopes, is_active, rate_limit_per_min
    FROM yerla_api_keys
    WHERE key_hash = ?
  `).get(hash) as any;

  if (!row || !row.is_active) return null;

  // Update usage stats (fire-and-forget — don't block request)
  db.prepare(`
    UPDATE yerla_api_keys
    SET last_used_at = CURRENT_TIMESTAMP, request_count = request_count + 1
    WHERE id = ?
  `).run(row.id);

  return { id: row.id, label: row.label, scopes: row.scopes, rate_limit_per_min: row.rate_limit_per_min };
}

// ── Scope helpers ────────────────────────────────────────────────────────────

export function hasScope(key: ValidatedKey, required: string): boolean {
  if (key.scopes === "*") return true;
  return key.scopes.split(",").map(s => s.trim()).includes(required);
}

initApiKeyAuthSchema();
