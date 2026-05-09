// Canonical list of aspect ratios supported by Gemini 2.5 Flash Image
// (production tier, October 2025+). Source of truth for both server-side
// generation and the client-side picker so the two never drift.
//
// Reference:
//   https://developers.googleblog.com/gemini-2-5-flash-image-now-ready-for-production-with-new-aspect-ratios/
//   https://ai.google.dev/gemini-api/docs/image-generation
//
// If Google adds new ratios, extend this list and the rest of the codebase
// (UI picker, sanitizer, post-processing pipeline) will pick them up
// automatically.

export const SUPPORTED_ASPECT_RATIOS = [
  "1:1",
  "3:2",
  "2:3",
  "3:4",
  "4:3",
  "4:5",
  "5:4",
  "9:16",
  "16:9",
  "21:9",
] as const;

export type SupportedAspectRatio = (typeof SUPPORTED_ASPECT_RATIOS)[number];

export const DEFAULT_ASPECT_RATIO: SupportedAspectRatio = "1:1";

// Picker order: square first, then balanced, then portrait, then landscape.
// Tuned for the merch/POD common-cases up front so users can pick without
// scanning the full list.
export const ASPECT_RATIO_PICKER_ORDER: readonly SupportedAspectRatio[] = [
  "1:1",
  "3:4",
  "4:3",
  "4:5",
  "5:4",
  "2:3",
  "3:2",
  "9:16",
  "16:9",
  "21:9",
];

export function isSupportedAspectRatio(value: unknown): value is SupportedAspectRatio {
  return typeof value === "string" && (SUPPORTED_ASPECT_RATIOS as readonly string[]).includes(value);
}

// Coerce arbitrary input into a known-good ratio. Falls back to the default
// rather than throwing, so legacy DB rows or stale clients never break the
// pipeline.
export function normalizeAspectRatio(value: unknown, fallback: SupportedAspectRatio = DEFAULT_ASPECT_RATIO): SupportedAspectRatio {
  if (isSupportedAspectRatio(value)) return value;
  return fallback;
}

// Parse a "W:H" string into numeric width / height units. Returns null for
// malformed input so callers can fall back to a default canvas without
// crashing.
export function parseAspectRatioUnits(value: string): { w: number; h: number } | null {
  const match = String(value || "").trim().match(/^(\d+)\s*:\s*(\d+)$/);
  if (!match) return null;
  const w = Number(match[1]);
  const h = Number(match[2]);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return { w, h };
}

// Compute output canvas dimensions for a given aspect ratio, keeping the
// longer edge at `maxEdge`. Used by the post-processing pipeline so every
// ratio (including future Google-added ones) gets a correctly-shaped export
// canvas instead of being squashed into a hardcoded 4096² square.
export function computeCanvasForAspectRatio(value: string, maxEdge: number = 4096): { width: number; height: number } {
  const parsed = parseAspectRatioUnits(value);
  if (!parsed) return { width: maxEdge, height: maxEdge };
  const { w, h } = parsed;
  if (w === h) return { width: maxEdge, height: maxEdge };
  if (w > h) {
    return { width: maxEdge, height: Math.round((maxEdge * h) / w) };
  }
  return { width: Math.round((maxEdge * w) / h), height: maxEdge };
}
