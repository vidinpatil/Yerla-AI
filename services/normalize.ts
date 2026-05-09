/**
 * Shared score normalization utilities used by both frontend and backend.
 * 
 * These functions handle the common case where AI models return scores
 * in different ranges (0-1, 0-10, 0-100) and normalize them consistently.
 */

/**
 * Normalize a value to the 0..1 range.
 * - Values already in [0, 1] are kept as-is
 * - Values in (1, 10] are divided by 10
 * - Values in (10, 100] are divided by 100
 * - NaN/null/undefined fall back to the given default
 */
export function normalizeUnitScore(value: number | null | undefined, fallback = 0): number {
  const parsed = Number(value ?? fallback);
  if (Number.isNaN(parsed)) return fallback;
  if (parsed > 1 && parsed <= 10) return Math.max(0, Math.min(1, parsed / 10));
  if (parsed > 10 && parsed <= 100) return Math.max(0, Math.min(1, parsed / 100));
  return Math.max(0, Math.min(1, parsed));
}

/**
 * Normalize a value to a 0..100 percentage.
 * - Values in [0, 1] are multiplied by 100
 * - Values already in (1, 100] are rounded and clamped
 */
export function normalizePercent(value: number | null | undefined, fallback = 0): number {
  const parsed = Number(value ?? fallback);
  if (Number.isNaN(parsed)) return fallback;
  if (parsed >= 0 && parsed <= 1) return Math.round(parsed * 100);
  return Math.max(0, Math.min(100, Math.round(parsed)));
}

/**
 * Normalize a risk level string to one of the three valid values.
 */
export function normalizeRiskLevel(value: any): "Low" | "Medium" | "High" {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "high") return "High";
  if (normalized === "medium") return "Medium";
  return "Low";
}

/**
 * Get a numeric rank for risk levels (useful for sorting/comparison).
 */
export function getRiskRank(value: any): number {
  const risk = normalizeRiskLevel(value);
  if (risk === "Low") return 0;
  if (risk === "Medium") return 1;
  return 2;
}
