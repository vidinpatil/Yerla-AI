import { buildPublishTargetKey } from "./publishTargets.ts";
import { containsMismatchedProductTerm, containsSeoBrandRisk, normalizeSeoText } from "./seoNormalizer.ts";
import { getProductTypeLabel, normalizeMarketplace, type PrintifyMarketplace } from "./support.ts";

export type PrintifySeoContent = {
  title: string;
  description: string;
  bullet_points: string[];
  tags: string[];
};

export type PrintifySeoOverrideMap = Record<string, PrintifySeoContent>;

export type SeoOverrideValidationResult = {
  ok: boolean;
  seo?: PrintifySeoContent;
  errors: string[];
};

const PRINTIFY_TITLE_MAX_LENGTH = 140;
const PRINTIFY_DESCRIPTION_MAX_LENGTH = 10000;
const BULLET_MAX_LENGTH = 190;
const AMAZON_TAG_CAP = 10;
const ETSY_TAG_CAP = 13;
const GENERIC_TAG_CAP = 10;
const AMAZON_TAG_MAX_LENGTH = 48;
const ETSY_TAG_MAX_LENGTH = 20;
const GENERIC_TAG_MAX_LENGTH = 48;
const ETSY_TAG_ALLOWED_PATTERN = /^[a-z0-9 '\-]+$/i;

function splitList(value: unknown) {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeSeoText(item)).filter(Boolean);
  }

  return String(value || "")
    .split(/[\n,;|]+/)
    .map((item) => normalizeSeoText(item))
    .filter(Boolean);
}

function dedupePreservingCase(values: string[]) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const key = value.toLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

function getTagPolicy(marketplace: PrintifyMarketplace) {
  if (marketplace === "etsy") {
    return { cap: ETSY_TAG_CAP, maxLength: ETSY_TAG_MAX_LENGTH };
  }
  if (marketplace === "amazon") {
    return { cap: AMAZON_TAG_CAP, maxLength: AMAZON_TAG_MAX_LENGTH };
  }
  return { cap: GENERIC_TAG_CAP, maxLength: GENERIC_TAG_MAX_LENGTH };
}

export function normalizeEditableSeoInput(input: any): PrintifySeoContent {
  return {
    title: normalizeSeoText(input?.title),
    description: normalizeSeoText(input?.description),
    bullet_points: splitList(input?.bullet_points),
    tags: splitList(input?.tags),
  };
}

export function validateEditableSeoForTemplate(
  input: any,
  context: {
    marketplace?: string | null;
    productType: string;
    templateName?: string | null;
  },
): SeoOverrideValidationResult {
  const seo = normalizeEditableSeoInput(input);
  const marketplace = normalizeMarketplace(context.marketplace);
  const tagPolicy = getTagPolicy(marketplace);
  const label = context.templateName ? `${context.templateName}: ` : "";
  const errors: string[] = [];

  if (!seo.title) errors.push(`${label}SEO title is required.`);
  if (!seo.description) errors.push(`${label}SEO description is required.`);
  if (seo.title.length > PRINTIFY_TITLE_MAX_LENGTH) {
    errors.push(`${label}SEO title must be ${PRINTIFY_TITLE_MAX_LENGTH} characters or less.`);
  }
  if (seo.description.length > PRINTIFY_DESCRIPTION_MAX_LENGTH) {
    errors.push(`${label}SEO description must be ${PRINTIFY_DESCRIPTION_MAX_LENGTH} characters or less.`);
  }
  if (seo.bullet_points.length > 5) {
    errors.push(`${label}Use 5 bullet points or fewer.`);
  }
  for (const bullet of seo.bullet_points) {
    if (bullet.length > BULLET_MAX_LENGTH) {
      errors.push(`${label}Each bullet point must be ${BULLET_MAX_LENGTH} characters or less.`);
      break;
    }
  }

  if (seo.tags.length === 0) {
    errors.push(`${label}At least one SEO tag/search phrase is required.`);
  }
  if (seo.tags.length > tagPolicy.cap) {
    errors.push(`${label}${marketplace === "etsy" ? "Etsy" : marketplace === "amazon" ? "Amazon" : "Marketplace"} tags must be ${tagPolicy.cap} or fewer.`);
  }

  const uniqueTags = dedupePreservingCase(seo.tags);
  if (uniqueTags.length !== seo.tags.length) {
    errors.push(`${label}SEO tags must be unique.`);
  }

  for (const tag of seo.tags) {
    if (tag.length > tagPolicy.maxLength) {
      errors.push(`${label}Tag "${tag}" must be ${tagPolicy.maxLength} characters or less.`);
    }
    if (marketplace === "etsy" && !ETSY_TAG_ALLOWED_PATTERN.test(tag)) {
      errors.push(`${label}Etsy tag "${tag}" has unsupported characters.`);
    }
  }

  const combined = [seo.title, seo.description, ...seo.bullet_points, ...seo.tags].join(" ");
  if (containsSeoBrandRisk(combined)) {
    errors.push(`${label}SEO contains a protected brand or trademark-like term.`);
  }
  if (containsMismatchedProductTerm(combined, context.productType)) {
    errors.push(`${label}SEO mentions a different product type than ${context.productType}.`);
  }

  return {
    ok: errors.length === 0,
    seo: errors.length === 0 ? seo : undefined,
    errors,
  };
}

export function normalizeSeoOverridesForTemplates(
  rawOverrides: unknown,
  templates: any[],
): { overrides: PrintifySeoOverrideMap; errors: string[] } {
  const source = rawOverrides && typeof rawOverrides === "object" && !Array.isArray(rawOverrides)
    ? rawOverrides as Record<string, any>
    : {};
  const overrides: PrintifySeoOverrideMap = {};
  const errors: string[] = [];

  for (const template of templates) {
    const key = buildPublishTargetKey(template?.store_id, template?.id);
    const legacyTemplateKey = String(template?.id || "");
    const raw = source[key] ?? source[legacyTemplateKey];
    if (!raw) continue;

    const marketplace = normalizeMarketplace(template?.marketplace);
    const productType = getProductTypeLabel(template);
    const result = validateEditableSeoForTemplate(raw, {
      marketplace,
      productType,
      templateName: template?.name,
    });

    if (!result.ok || !result.seo) {
      errors.push(...result.errors);
      continue;
    }

    overrides[key] = result.seo;
  }

  return { overrides, errors };
}

export function getSeoOverrideForTemplate(overrides: unknown, template: any): PrintifySeoContent | null {
  if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) return null;
  const source = overrides as Record<string, PrintifySeoContent>;
  const key = buildPublishTargetKey(template?.store_id, template?.id);
  const legacyTemplateKey = String(template?.id || "");
  return source[key] || source[legacyTemplateKey] || null;
}
