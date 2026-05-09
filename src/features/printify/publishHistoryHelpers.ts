import type { PrintifyJob, PrintifyTemplateSeoResult } from "../../types";
import { safeJsonParse } from "../../utils/safeJsonParse";

export type PrintifyTemplateResultGroup = {
  key: string;
  storeName: string;
  marketplace: string;
  results: PrintifyTemplateSeoResult[];
};

export function parseTemplateResults(value: PrintifyJob["template_results"]): PrintifyTemplateSeoResult[] {
  const parsed = Array.isArray(value) ? value : safeJsonParse(value || "[]", []);
  if (!Array.isArray(parsed)) return [];

  return parsed.filter((item): item is PrintifyTemplateSeoResult => Boolean(item) && typeof item === "object");
}

export function parseStringList(value: unknown): string[] {
  const parsed = Array.isArray(value) ? value : safeJsonParse(value || "[]", []);
  if (!Array.isArray(parsed)) return [];

  return parsed
    .map((item) => String(item || "").trim())
    .filter(Boolean);
}

export function parseProductIds(value: unknown): string[] {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function groupTemplateResults(results: PrintifyTemplateSeoResult[]): PrintifyTemplateResultGroup[] {
  const groups = new Map<string, PrintifyTemplateResultGroup>();

  for (const result of results) {
    const storeName = String(result.store_name || "Store").trim() || "Store";
    const marketplace = String(result.marketplace || "generic").trim() || "generic";
    const storeId = Number(result.store_id || 0);
    const key = `${storeId}:${storeName}:${marketplace}`;
    const existing = groups.get(key);

    if (existing) {
      existing.results.push(result);
      continue;
    }

    groups.set(key, {
      key,
      storeName,
      marketplace,
      results: [result],
    });
  }

  return Array.from(groups.values());
}
