import { DEFAULT_PROMPT_MODE, normalizePromptMode, type PromptMode } from "../../src/constants/promptModes.ts";
import { db } from "../db.ts";

const PROMPT_MODE_SETTING_KEY = "image_prompt_mode";

export function getStoredPromptMode(): PromptMode {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(PROMPT_MODE_SETTING_KEY) as { value?: string } | undefined;
  return normalizePromptMode(row?.value || DEFAULT_PROMPT_MODE);
}

export function setStoredPromptMode(value: unknown): PromptMode {
  const mode = normalizePromptMode(value);
  db.prepare(`
    INSERT INTO settings (key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(PROMPT_MODE_SETTING_KEY, mode);
  return mode;
}
