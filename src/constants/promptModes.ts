export const PROMPT_MODES = ["full", "compact"] as const;

export type PromptMode = typeof PROMPT_MODES[number];

export const DEFAULT_PROMPT_MODE: PromptMode = "full";

export function normalizePromptMode(value: unknown): PromptMode {
  return value === "compact" ? "compact" : DEFAULT_PROMPT_MODE;
}
