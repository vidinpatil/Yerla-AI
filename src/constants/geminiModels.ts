export const GEMINI_IMAGE_MODEL_OPTIONS = [
  {
    id: "gemini-2.5-flash-image",
    label: "Nano Banana",
    shortLabel: "NB",
  },
  {
    id: "gemini-3.1-flash-image-preview",
    label: "Nano Banana 2",
    shortLabel: "NB2",
  },
] as const;

export type GeminiImageModel = (typeof GEMINI_IMAGE_MODEL_OPTIONS)[number]["id"];

export const DEFAULT_GEMINI_IMAGE_MODEL: GeminiImageModel = "gemini-2.5-flash-image";

export function normalizeGeminiImageModel(value: unknown): GeminiImageModel {
  return GEMINI_IMAGE_MODEL_OPTIONS.some((option) => option.id === value)
    ? value as GeminiImageModel
    : DEFAULT_GEMINI_IMAGE_MODEL;
}

export function getGeminiImageModelResource(value: unknown): string {
  return `models/${normalizeGeminiImageModel(value)}`;
}

export function getGeminiImageModelLabel(value: unknown): string {
  const normalized = normalizeGeminiImageModel(value);
  return GEMINI_IMAGE_MODEL_OPTIONS.find((option) => option.id === normalized)?.label || "Nano Banana";
}

export const GEMINI_IMAGE_MODEL = DEFAULT_GEMINI_IMAGE_MODEL;
export const GEMINI_IMAGE_MODEL_RESOURCE = getGeminiImageModelResource(DEFAULT_GEMINI_IMAGE_MODEL);
