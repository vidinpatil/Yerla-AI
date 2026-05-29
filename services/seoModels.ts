import { db } from "./db.ts";

// Shared defaults — both vision and listing use the same shortlist so the user can
// swap any of them in/out from the UI without remembering which list is which.
// `gemma-4-31b-it` is intentionally first because Gemma 4 31B is the highest-quality
// free-tier text model in the family as of April 2026.
export const DEFAULT_SEO_TEXT_MODELS = [
  "gemma-4-31b-it",
  "gemma-4-26b-a4b-it",
  "gemini-2.5-flash",
] as const;

export const DEFAULT_SEO_VISION_MODELS = [
  "gemma-4-31b-it",
  "gemma-4-26b-a4b-it",
  "gemini-2.5-flash",
] as const;

const TEXT_MODELS_KEY = "seo_generation_models";
const VISION_MODELS_KEY = "seo_vision_models";

const TEXT_MODELS_ENV = "YERLA_SEO_TEXT_MODELS";
const VISION_MODELS_ENV = "YERLA_SEO_VISION_MODELS";

const MAX_MODELS_PER_LIST = 10;
const MAX_MODEL_NAME_LENGTH = 80;

// Model IDs must match Google Generative AI's accepted resource names. We keep
// validation permissive (alphanumeric + dot + hyphen) so the user can add new
// models the moment Google ships them, without code changes.
const MODEL_NAME_PATTERN = /^[a-z0-9][a-z0-9._-]{0,79}$/i;

export function normalizeSeoModelList(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value.map((item) => String(item || ""))
    : String(value || "").split(/[\n,;|]+/);
  const seen = new Set<string>();
  const models: string[] = [];
  for (const item of raw) {
    const model = String(item || "").trim();
    if (!model) continue;
    if (model.length > MAX_MODEL_NAME_LENGTH) continue;
    if (!MODEL_NAME_PATTERN.test(model)) continue;
    if (seen.has(model)) continue;
    seen.add(model);
    models.push(model);
    if (models.length >= MAX_MODELS_PER_LIST) break;
  }
  return models;
}

function readSettingList(key: string, envName: string, fallback: readonly string[]): string[] {
  const storedRow = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value?: string } | undefined;
  const stored = normalizeSeoModelList(storedRow?.value || "");
  if (stored.length > 0) return stored;

  const envValue = process.env[envName] || "";
  const fromEnv = normalizeSeoModelList(envValue);
  if (fromEnv.length > 0) return fromEnv;

  return [...fallback];
}

function writeSettingList(key: string, value: unknown): string[] {
  const list = normalizeSeoModelList(value);
  // Persist the canonical comma-joined form so SELECT-AS-STRING ergonomics keep working
  // with the existing readSettingList parser.
  db.prepare(`
    INSERT INTO settings (key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, list.join(","));
  return list;
}

export function getStoredSeoTextModels(): string[] {
  return readSettingList(TEXT_MODELS_KEY, TEXT_MODELS_ENV, DEFAULT_SEO_TEXT_MODELS);
}

export function getStoredSeoVisionModels(): string[] {
  return readSettingList(VISION_MODELS_KEY, VISION_MODELS_ENV, DEFAULT_SEO_VISION_MODELS);
}

export function setStoredSeoTextModels(value: unknown): string[] {
  return writeSettingList(TEXT_MODELS_KEY, value);
}

export function setStoredSeoVisionModels(value: unknown): string[] {
  return writeSettingList(VISION_MODELS_KEY, value);
}

// "Make this model default" = move it to position 0 in the existing list (or insert
// at 0 if it wasn't there). The list ordering IS the priority — whichever model is
// first runs first, the rest are fallbacks on actual failure.
export function moveModelToTop(list: string[], model: string): string[] {
  const normalized = normalizeSeoModelList([model])[0];
  if (!normalized) return [...list];
  const rest = list.filter((existing) => existing !== normalized);
  return normalizeSeoModelList([normalized, ...rest]);
}
