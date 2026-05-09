import fs from "fs";
import path from "path";
import { approvedDesignsDir, dataRootDir, uploadsDir } from "../paths.ts";
import { calculateVariantPrice, resolveTemplateCost as resolvePricingCost } from "../printifyPricing.ts";
import { getProductProfile, normalizeProductType } from "../../src/constants/productProfiles.ts";

export const PRINTIFY_USER_AGENT = "YERLA AI";
const PRINTIFY_PRODUCT_DESCRIPTION_MAX_LENGTH = 10000;
export type PrintifyMarketplace = "generic" | "etsy" | "amazon";

export function normalizeMarketplace(value: unknown): PrintifyMarketplace {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "etsy" || normalized === "amazon") return normalized;
  return "generic";
}

export function normalizeStoreRow(store: any) {
  return {
    ...store,
    id: Number(store?.id || 0),
    name: String(store?.name || "").trim(),
    api_key: String(store?.api_key || "").trim(),
    shop_id: String(store?.shop_id || "").trim(),
    shop_name: String(store?.shop_name || "").trim(),
    marketplace: normalizeMarketplace(store?.marketplace),
    is_active: Boolean(store?.is_active),
    is_default: Boolean(store?.is_default),
  };
}

const PRODUCT_TYPE_BY_BLUEPRINT: Record<number, string> = {
  5: "Unisex T-Shirt",
  6: "Unisex Heavy Cotton T-Shirt",
  9: "Women's Favorite Tee",
  10: "Women's Racerback Tank",
  12: "Unisex T-Shirt",
};

export function inferProductTypeFromName(name: string) {
  const normalized = String(name || "").toLowerCase();
  if (!normalized) return "Apparel";
  if (normalized.includes("phone case") || normalized.includes("phone-case") || normalized.includes("iphone") || normalized.includes("samsung")) return "Phone Case";
  if (normalized.includes("kids") && (normalized.includes("tee") || normalized.includes("t-shirt") || normalized.includes("shirt"))) return "Kids T-Shirt";
  if (normalized.includes("hat") || normalized.includes("cap") || normalized.includes("snapback") || normalized.includes("trucker")) return "Hat";
  if (normalized.includes("hoodie")) return "Pullover Hoodie";
  if (normalized.includes("sweatshirt") || normalized.includes("crewneck")) return "Crewneck Sweatshirt";
  if (normalized.includes("tank")) return "Tank Top";
  if (normalized.includes("long sleeve")) return "Long Sleeve Shirt";
  if (normalized.includes("v-neck")) return "V-Neck T-Shirt";
  if (normalized.includes("tee") || normalized.includes("t-shirt") || normalized.includes("shirt")) return "Unisex T-Shirt";
  if (normalized.includes("mug")) return "Ceramic Mug";
  if (normalized.includes("tote")) return "Tote Bag";
  if (normalized.includes("poster")) return "Poster";
  return "Apparel";
}

export function getProductTypeLabel(template: any) {
  const blueprintId = Number(template?.blueprint_id);
  if (Number.isFinite(blueprintId) && PRODUCT_TYPE_BY_BLUEPRINT[blueprintId]) {
    return PRODUCT_TYPE_BY_BLUEPRINT[blueprintId];
  }

  return inferProductTypeFromName(template?.name || "");
}

export function resolveSeoProductContext(template: any, designProductType?: string | null) {
  const templateProductTypeLabel = template ? getProductTypeLabel(template) : "";
  const productTypeKey = normalizeProductType(templateProductTypeLabel || designProductType || "t-shirt");
  const productTypeLabel = templateProductTypeLabel || getProductProfile(productTypeKey).singularLabel;

  return {
    productTypeKey,
    productTypeLabel,
    templateId: Number(template?.id || 0) > 0 ? Number(template.id) : null,
    templateName: String(template?.name || "").trim(),
    storeId: Number(template?.store_id || 0) > 0 ? Number(template.store_id) : null,
  };
}

export function collectTemplateScopedPublishedSeoRows(rows: any[], productTypeKey: string) {
  const scopedRows: Array<{ title?: string | null; tags?: unknown; slogan?: string | null }> = [];

  for (const row of Array.isArray(rows) ? rows : []) {
    const templateResults = parseStoredJson<any[]>(row?.template_results, []);
    const slogan = String(row?.slogan || row?.idea || "").trim();

    if (Array.isArray(templateResults) && templateResults.length > 0) {
      for (const result of templateResults) {
        if (normalizeProductType(result?.product_type || "") !== productTypeKey) continue;
        if (!result?.seo_title && !result?.seo_tags) continue;
        scopedRows.push({
          title: result?.seo_title || null,
          tags: result?.seo_tags || [],
          slogan,
        });
      }
      continue;
    }

    const fallbackTitle = row?.title ?? row?.seo_title ?? null;
    const fallbackTags = row?.tags ?? row?.seo_tags ?? [];
    const hasFallbackTitle = String(fallbackTitle || "").trim().length > 0;
    const hasFallbackTags = Array.isArray(fallbackTags)
      ? fallbackTags.length > 0
      : String(fallbackTags || "").trim().length > 0;

    if (normalizeProductType(row?.design_product_type || row?.product_type || "") !== productTypeKey) continue;
    if (!hasFallbackTitle && !hasFallbackTags) continue;
    scopedRows.push({
      title: fallbackTitle,
      tags: fallbackTags,
      slogan,
    });
  }

  return scopedRows;
}

export function buildProductDescription(seoContent: { bullet_points?: string[]; description?: string }) {
  const description = String(seoContent?.description || "").trim();
  const bullets = Array.isArray(seoContent?.bullet_points)
    ? seoContent.bullet_points
        .map((bullet) => String(bullet || "").trim())
        .filter(Boolean)
    : [];
  const parts: string[] = [];
  if (description) {
    parts.push(`<p>${escapeHtml(description)}</p>`);
  }
  if (bullets.length > 0) {
    parts.push(`<ul>${bullets.map((bullet) => `<li>${escapeHtml(bullet)}</li>`).join("")}</ul>`);
  }
  return parts.join("").substring(0, PRINTIFY_PRODUCT_DESCRIPTION_MAX_LENGTH);
}

export function escapeHtml(value: unknown) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function parseStoredJson<T>(value: unknown, fallback: T): T {
  if (value === undefined || value === null || value === "") return fallback;

  let current: unknown = value;
  for (let i = 0; i < 2; i++) {
    if (typeof current !== "string") break;
    try {
      current = JSON.parse(current);
    } catch {
      return fallback;
    }
  }

  return (current as T) ?? fallback;
}

export function isLegacyBlueprintFallbackMockupId(value: unknown) {
  return String(value || "").trim().startsWith("blueprint-image-");
}

export function normalizeStoredMockupIds(value: unknown) {
  const parsed = parseStoredJson<unknown[]>(value, []);
  const normalized = Array.isArray(parsed)
    ? parsed
        .map((item) => String(item || "").trim())
        .filter(Boolean)
    : [];

  if (normalized.length > 0 && normalized.every((item) => isLegacyBlueprintFallbackMockupId(item))) {
    return [];
  }

  return normalized;
}

export function buildBlueprintImageFallbackMockups(blueprintImages: unknown, providerVariantIds: number[]) {
  if (!Array.isArray(blueprintImages)) return [];

  return blueprintImages
    .map((image, index) => {
      const src = typeof image === "string" ? image.trim() : "";
      if (!src) return null;

      return {
        id: `blueprint-image-${index + 1}`,
        label: `Catalog Image ${index + 1}`,
        position: "preview",
        is_default: index === 0,
        source: "blueprint_image_fallback",
        files: [
          {
            src,
            variant_ids: providerVariantIds,
          },
        ],
      };
    })
    .filter(Boolean);
}

export function normalizeTemplateRow(template: any) {
  return {
    ...template,
    store_id: Number(template.store_id || 0) || null,
    variant_ids: parseStoredJson<number[]>(template.variant_ids, []),
    mockup_ids: normalizeStoredMockupIds(template.mockup_ids),
    price_markup: parseStoredJson(template.price_markup, { type: "margin", value: 40 }),
    design_settings: parseStoredJson(template.design_settings, {}),
    manual_costs: parseStoredJson<Record<string, number>>(template.manual_costs, {}),
    base_cost: Number(template.base_cost ?? 1500),
    is_active: Boolean(template.is_active),
    aspect_ratio: template.aspect_ratio || "1:1",
  };
}

export function resolvePlacement(placement: string, printAreas: any[]) {
  const desired = String(placement || "front").trim().toLowerCase();
  if (!printAreas.length) return placement || "front";

  const exact = printAreas.find((area) => {
    const title = String(area?.title || area?.position || "").trim().toLowerCase();
    return title === desired;
  });
  if (exact) return exact.title || exact.position || placement || "front";

  const directional = printAreas.find((area) => {
    const title = String(area?.title || area?.position || "").trim().toLowerCase();
    return desired && title.includes(desired);
  });
  if (directional) return directional.title || directional.position || placement || "front";

  const fallback = printAreas[0];
  return fallback?.title || fallback?.position || placement || "front";
}

function clampNumber(value: unknown, fallback: number, min: number, max: number) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(min, Math.min(max, numeric));
}

function normalizeLayoutIntent(value: unknown) {
  return String(value || "").trim().toLowerCase();
}

export function resolvePublishPlacementConfig(params: {
  template: any;
  printAreas: any[];
  designSettings?: Record<string, number> | null;
  designData?: any;
}) {
  const placement = resolvePlacement(params.template?.placement || "front", params.printAreas || []);
  const placementLower = String(placement || "").trim().toLowerCase();
  const designSettings = {
    x: clampNumber(params.designSettings?.x, 0.5, 0, 1),
    y: clampNumber(params.designSettings?.y, 0.5, 0, 1),
    scale: clampNumber(params.designSettings?.scale, 1, 0.2, 1.5),
    angle: clampNumber(params.designSettings?.angle, 0, -180, 180),
  };

  const templateProductTypeLabel = getProductTypeLabel(params.template);
  const templateProductType = normalizeProductType(templateProductTypeLabel);
  // P22: fallback to designData.product_type when template label is generic "Apparel"
  const resolvedProductType = (templateProductTypeLabel === "Apparel" && params.designData?.product_type)
    ? normalizeProductType(params.designData.product_type)
    : templateProductType;
  const apparelLike =
    ["t-shirt", "hoodie", "kids-t-shirt"].includes(resolvedProductType);
  const compositionLayout = normalizeLayoutIntent(params.designData?.composition_layout);

  if (!apparelLike || !compositionLayout || !/front/.test(placementLower)) {
    return {
      placement,
      designSettings,
      overrideApplied: false,
      overrideReason: "",
    };
  }

  if (/pocket|left chest|left-chest/.test(compositionLayout)) {
    return {
      placement,
      designSettings: {
        ...designSettings,
        x: 0.34,
        y: 0.27,
        scale: Math.min(designSettings.scale, 0.42),
      },
      overrideApplied: true,
      overrideReason: "Pocket / left-chest composition detected, so publish placement is tightened to a compact chest area.",
    };
  }

  if (/badge|crest|emblem|patch/.test(compositionLayout)) {
    return {
      placement,
      designSettings: {
        ...designSettings,
        x: 0.5,
        y: 0.38,
        scale: Math.min(designSettings.scale, 0.62),
      },
      overrideApplied: true,
      overrideReason: "Badge / crest composition detected, so publish placement is kept smaller and more centered.",
    };
  }

  if (/minimal/.test(compositionLayout)) {
    return {
      placement,
      designSettings: {
        ...designSettings,
        x: 0.5,
        y: 0.36,
        scale: Math.min(designSettings.scale, 0.56),
      },
      overrideApplied: true,
      overrideReason: "Minimal composition detected, so publish placement is scaled down to preserve negative space.",
    };
  }

  return {
    placement,
    designSettings,
    overrideApplied: false,
    overrideReason: "",
  };
}

export function resolveLocalImagePath(imageUrl: string) {
  const normalized = String(imageUrl || "").split("?")[0].split("#")[0].trim();
  if (!normalized) return "";

  const relative = normalized.replace(/^[/\\]+/, "");
  if (normalized.startsWith("/approved/") || normalized.startsWith("approved/")) {
    return path.join(approvedDesignsDir, path.basename(relative));
  }
  if (normalized.startsWith("/generated/") || normalized.startsWith("generated/")) {
    return path.join(uploadsDir, path.basename(relative));
  }

  return path.resolve(dataRootDir, relative);
}

export function loadImageBuffer(imageUrl: string, designId: number) {
  const fallbackName = `design-${designId}.png`;

  if (String(imageUrl || "").startsWith("http")) {
    return { exists: true, isRemote: true, fileName: fallbackName, fullPath: "", imageBuffer: null as Buffer | null };
  }

  const fullPath = resolveLocalImagePath(imageUrl);
  if (!fullPath) {
    return { exists: false, isRemote: false, fileName: fallbackName, fullPath: "", imageBuffer: null as Buffer | null };
  }

  if (!fs.existsSync(fullPath)) {
    return { exists: false, isRemote: false, fileName: path.basename(fullPath) || fallbackName, fullPath, imageBuffer: null as Buffer | null };
  }

  return {
    exists: true,
    isRemote: false,
    fileName: path.basename(fullPath) || fallbackName,
    fullPath,
    imageBuffer: fs.readFileSync(fullPath),
  };
}

export function summarizePricePreview(variants: any[], template: any, markup: any) {
  const manualCosts = parseStoredJson<Record<string, number>>(template.manual_costs, {});
  const bySize = new Map<string, any>();

  for (const variant of variants) {
    const size = String(variant?.options?.size || variant?.title || `Variant ${variant?.id || ""}`).trim();
    if (!size || bySize.has(size)) continue;

    const manualCost = Number(manualCosts[size] || 0);
    const liveCost = Number(variant?.cost ?? variant?.price ?? 0);
    const baseCost = Number(template.base_cost || 0);
    const cost = resolvePricingCost(variant, manualCosts, baseCost);
    const price = calculateVariantPrice(cost, markup);

    let costSource = "unknown";
    if (manualCost > 0) costSource = "manual";
    else if (liveCost > 0) costSource = "live";
    else if (baseCost > 0) costSource = "base";

    bySize.set(size, {
      variantId: Number(variant.id),
      size,
      color: variant?.options?.color || "Default",
      cost,
      price,
      profit: Math.max(0, price - cost),
      costSource,
    });

    if (bySize.size >= 8) break;
  }

  return Array.from(bySize.values());
}
