import { db } from "./db.ts";
import {
  DEFAULT_GEMINI_IMAGE_MODEL,
  getGeminiImageModelResource,
  normalizeGeminiImageModel,
  type GeminiImageModel,
} from "../src/constants/geminiModels.ts";

const IMAGE_MODEL_SETTING_KEY = "image_generation_model";

export function getStoredImageModel(): GeminiImageModel {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(IMAGE_MODEL_SETTING_KEY) as { value?: string } | undefined;
  return normalizeGeminiImageModel(row?.value || DEFAULT_GEMINI_IMAGE_MODEL);
}

export function getStoredImageModelResource(): string {
  return getGeminiImageModelResource(getStoredImageModel());
}

export function setStoredImageModel(value: unknown): GeminiImageModel {
  const model = normalizeGeminiImageModel(value);
  db.prepare(`
    INSERT INTO settings (key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(IMAGE_MODEL_SETTING_KEY, model);
  return model;
}
