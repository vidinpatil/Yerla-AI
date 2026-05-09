import { db } from "../db.ts";
import { safeJsonParse } from "../utils.ts";

export type PublishedTemplateTarget = {
  key: string;
  storeId: number;
  templateId: number;
  productId: string;
  jobId: number;
  storeName: string;
  templateName: string;
  marketplace: string;
  seoTitle: string;
  seoTags: unknown;
  legacyTemplateOnly: boolean;
};

export function buildPublishTargetKey(storeId: unknown, templateId: unknown) {
  const sid = Number(storeId || 0);
  const tid = Number(templateId || 0);
  return `${Number.isFinite(sid) && sid > 0 ? sid : 0}:${Number.isFinite(tid) && tid > 0 ? tid : 0}`;
}

export function loadPublishedTemplateTargetsForDesign(designId: number, excludeJobId?: number) {
  const rows = db.prepare(`
    SELECT id, template_results
    FROM printify_jobs
    WHERE design_id = ?
      AND status = 'complete'
      ${excludeJobId ? "AND id != ?" : ""}
    ORDER BY id DESC
  `).all(...(excludeJobId ? [designId, excludeJobId] : [designId])) as any[];

  const byTarget = new Map<string, PublishedTemplateTarget>();
  const legacyTemplateIds = new Set<number>();

  for (const row of rows) {
    const results = safeJsonParse(row?.template_results || "[]", []) as any[];
    for (const result of Array.isArray(results) ? results : []) {
      if (String(result?.status || "") !== "success") continue;

      const templateId = Number(result?.template_id || 0);
      const storeId = Number(result?.store_id || 0);
      const productId = String(result?.product_id || "").trim();
      if (!Number.isFinite(templateId) || templateId <= 0 || !productId) continue;

      if (!Number.isFinite(storeId) || storeId <= 0) {
        legacyTemplateIds.add(templateId);
        continue;
      }

      const key = buildPublishTargetKey(storeId, templateId);
      if (byTarget.has(key)) continue;
      byTarget.set(key, {
        key,
        storeId,
        templateId,
        productId,
        jobId: Number(row?.id || 0),
        storeName: String(result?.store_name || ""),
        templateName: String(result?.template_name || ""),
        marketplace: String(result?.marketplace || ""),
        seoTitle: String(result?.seo_title || ""),
        seoTags: result?.seo_tags || [],
        legacyTemplateOnly: false,
      });
    }
  }

  return { byTarget, legacyTemplateIds };
}

export function getPublishedTargetForTemplate(
  template: any,
  targets: ReturnType<typeof loadPublishedTemplateTargetsForDesign>,
) {
  const templateId = Number(template?.id || 0);
  const storeId = Number(template?.store_id || template?.storeId || 0);
  if (!Number.isFinite(templateId) || templateId <= 0) return null;

  const exact = targets.byTarget.get(buildPublishTargetKey(storeId, templateId));
  if (exact) return exact;

  if (targets.legacyTemplateIds.has(templateId)) {
    return {
      key: buildPublishTargetKey(storeId, templateId),
      storeId,
      templateId,
      productId: "",
      jobId: 0,
      storeName: String(template?.store_name || template?.storeName || ""),
      templateName: String(template?.name || ""),
      marketplace: String(template?.marketplace || ""),
      seoTitle: "",
      seoTags: [],
      legacyTemplateOnly: true,
    } satisfies PublishedTemplateTarget;
  }

  return null;
}

export function filterPublishableTemplates(
  templates: any[],
  targets: ReturnType<typeof loadPublishedTemplateTargetsForDesign>,
) {
  return templates.filter((template) => !getPublishedTargetForTemplate(template, targets));
}

export function publishedTargetsToSiblingSeoRows(targets: ReturnType<typeof loadPublishedTemplateTargetsForDesign>) {
  return Array.from(targets.byTarget.values())
    .filter((target) => target.seoTitle || (Array.isArray(target.seoTags) && target.seoTags.length > 0))
    .map((target) => ({
      title: target.seoTitle,
      tags: target.seoTags,
      slogan: "",
    }));
}
