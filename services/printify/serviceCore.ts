import axios from "axios";
import { normalizeProductType } from "../../src/constants/productProfiles.ts";
import { db } from "../db.ts";
import { normalizePrintifyMockups } from "../printifyMockups.ts";
import { getEnrichedVariants } from "../variantService.ts";
import { withRetry } from "../utils.ts";
import type { SeoListingMemory } from "./seoIntentPack.ts";
import {
  PRINTIFY_USER_AGENT,
  buildBlueprintImageFallbackMockups,
  collectTemplateScopedPublishedSeoRows,
  normalizeStoreRow,
  normalizeTemplateRow,
} from "./support.ts";
import type { PrintifyConnectionStatus, PrintifyTokenInfo } from "./serviceTypes.ts";

const PRINTIFY_BASE_URL = "https://api.printify.com/v1";
const PRINTIFY_CATALOG_BASE_URL = `${PRINTIFY_BASE_URL}/catalog`;
const PRINTIFY_TIMEOUT_MS = 30000;
const PRINTIFY_RETRY_BASE_DELAY_MS = 1000;
const PRINTIFY_RATE_LIMIT_FALLBACK_DELAY_MS = 60000;
const PRINTIFY_REQUIRED_CORE_SCOPES = ["shops.read", "catalog.read", "products.write", "uploads.write"] as const;
const PREFLIGHT_CACHE_TTL_MS = 5 * 60 * 1000;
const preflightVariantsCache = new Map<string, { expiresAt: number; value: { variants: any[]; printAreas: any[] } }>();
const preflightMockupsCache = new Map<string, { expiresAt: number; value: any[] }>();

function decodeBase64UrlSegment(segment: string) {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4 || 4)) % 4);
  return Buffer.from(padded, "base64").toString("utf8");
}

function sanitizeAccessibleShops(shops: any[]) {
  return (Array.isArray(shops) ? shops : [])
    .slice(0, 10)
    .map((shop: any) => ({
      id: String(shop?.id || ""),
      title: String(shop?.title || shop?.name || "").trim(),
    }))
    .filter((shop) => shop.id || shop.title);
}

function classifyPrintifyConnectionFailure(error: any, tokenInfo: PrintifyTokenInfo, timeoutMs = PRINTIFY_TIMEOUT_MS) {
  const status = Number(error?.response?.status || 0);
  const responseMessage = String(error?.response?.data?.message || error?.message || "").trim();
  const code = String(error?.code || "").trim();

  if (tokenInfo.expired) {
    return {
      keyValid: false,
      authFailureCode: "expired_api_key",
      failureStage: "token_inspection",
      authFailureHint: "This Printify token appears expired. Generate a fresh token in Printify and update the store.",
      connectionError: "Printify token appears expired before the connection request completed.",
    };
  }

  if (tokenInfo.missingCoreScopes.includes("shops.read")) {
    return {
      keyValid: false,
      authFailureCode: "missing_scope",
      failureStage: "token_inspection",
      authFailureHint: "This token does not advertise the required `shops.read` scope. Generate a Printify token with shop access.",
      connectionError: "Printify token is missing required shop-read access.",
    };
  }

  if (status === 401) {
    return {
      keyValid: false,
      authFailureCode: "unauthorized_token",
      failureStage: "shops_lookup",
      authFailureHint: "Printify rejected the Bearer token during shop lookup. Check whether the token is still active, belongs to the expected account, or was copied incorrectly.",
      connectionError: responseMessage || "Printify returned 401 Unauthorized while validating this token.",
    };
  }

  if (status === 403) {
    return {
      keyValid: false,
      authFailureCode: "forbidden_scope",
      failureStage: "shops_lookup",
      authFailureHint: "Printify accepted the request shape but denied access. Regenerate the token with the required Printify scopes and account permissions.",
      connectionError: responseMessage || "Printify returned 403 Forbidden while validating this token.",
    };
  }

  if (status === 404) {
    return {
      keyValid: false,
      authFailureCode: "endpoint_not_found",
      failureStage: "shops_lookup",
      authFailureHint: "Printify did not expose the expected endpoint. Re-check the API base URL/version or account environment.",
      connectionError: responseMessage || "Printify endpoint was not found during validation.",
    };
  }

  if (code === "ECONNABORTED") {
    return {
      keyValid: false,
      authFailureCode: "request_timeout",
      failureStage: "shops_lookup",
      authFailureHint: "The request timed out before Printify responded. Retry and check whether a proxy, firewall, or unstable network is slowing the request.",
      connectionError: `Printify shop lookup timed out after ${Math.max(1, Math.round(timeoutMs / 1000))} seconds.`,
    };
  }

  if (/(ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN)/i.test(code) || /(network|socket|dns|getaddrinfo)/i.test(responseMessage)) {
    return {
      keyValid: false,
      authFailureCode: "transport_error",
      failureStage: "shops_lookup",
      authFailureHint: "The request could not reach Printify reliably. Check network access, VPN/proxy settings, or local firewall rules.",
      connectionError: responseMessage || "Network transport error while contacting Printify.",
    };
  }

  return {
    keyValid: false,
    authFailureCode: "unknown_connection_error",
    failureStage: "shops_lookup",
    authFailureHint: "Printify validation failed for an unclassified reason. Re-test with the same token and inspect diagnostics for the exact response.",
    connectionError: responseMessage || "Unknown Printify connection error.",
  };
}

function parseRetryAfterToMs(value: unknown) {
  if (value === undefined || value === null) return 0;

  const raw = Array.isArray(value) ? String(value[0] || "") : String(value);
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.ceil(seconds * 1000);
  }

  const timestamp = Date.parse(raw);
  if (Number.isFinite(timestamp)) {
    return Math.max(0, timestamp - Date.now());
  }

  return 0;
}

function getCacheValue<T>(cache: Map<string, { expiresAt: number; value: T }>, key: string) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function setCacheValue<T>(cache: Map<string, { expiresAt: number; value: T }>, key: string, value: T) {
  cache.set(key, { expiresAt: Date.now() + PREFLIGHT_CACHE_TTL_MS, value });
  return value;
}

function inspectPrintifyToken(apiKey: string): PrintifyTokenInfo {
  const trimmed = String(apiKey || "").trim();
  if (!trimmed) {
    return {
      format: "unknown",
      expired: false,
      scopeCount: 0,
      hasShopsReadScope: false,
      hasCatalogReadScope: false,
      missingCoreScopes: [...PRINTIFY_REQUIRED_CORE_SCOPES],
    };
  }

  const parts = trimmed.split(".");
  if (parts.length !== 3) {
    return {
      format: "opaque",
      expired: false,
      scopeCount: 0,
      hasShopsReadScope: false,
      hasCatalogReadScope: false,
      missingCoreScopes: [],
    };
  }

  try {
    const payload = JSON.parse(decodeBase64UrlSegment(parts[1] || "")) as any;
    const scopes = Array.isArray(payload?.scopes)
      ? payload.scopes.map((scope: unknown) => String(scope || "").trim()).filter(Boolean)
      : [];
    const expirySeconds = Number(payload?.exp || 0);
    const expiresAt = Number.isFinite(expirySeconds) && expirySeconds > 0
      ? new Date(expirySeconds * 1000).toISOString()
      : undefined;
    const missingCoreScopes = PRINTIFY_REQUIRED_CORE_SCOPES.filter((scope) => !scopes.includes(scope));
    const subject = String(payload?.sub || "").trim();

    return {
      format: "jwt",
      expired: Boolean(expirySeconds && expirySeconds * 1000 <= Date.now()),
      expiresAt,
      scopeCount: scopes.length,
      hasShopsReadScope: scopes.includes("shops.read"),
      hasCatalogReadScope: scopes.includes("catalog.read"),
      missingCoreScopes: [...missingCoreScopes],
      subjectSuffix: subject ? subject.slice(-4) : undefined,
    };
  } catch {
    return {
      format: "unknown",
      expired: false,
      scopeCount: 0,
      hasShopsReadScope: false,
      hasCatalogReadScope: false,
      missingCoreScopes: [],
    };
  }
}

function getPrintifyRetryOptions() {
  return {
    delayMs: PRINTIFY_RETRY_BASE_DELAY_MS,
    getDelayMs: (error: any, attemptIndex: number, baseDelayMs: number) => {
      if (error?.response?.status === 429) {
        const retryAfterMs = parseRetryAfterToMs(error?.response?.headers?.["retry-after"]);
        if (retryAfterMs > 0) return retryAfterMs;
        return PRINTIFY_RATE_LIMIT_FALLBACK_DELAY_MS;
      }

      return baseDelayMs * Math.pow(2, attemptIndex);
    },
  };
}

async function getFirstWorkingPrintifyGet(urls: string[], auth: Record<string, unknown>) {
  let lastError: any = null;

  for (const url of urls) {
    try {
      return await withRetry(
        () => axios.get(url, auth),
        3,
        `printifyGet:${url}`,
        getPrintifyRetryOptions(),
      );
    } catch (error: any) {
      lastError = error;
      if (error?.response?.status === 404) continue;
      throw error;
    }
  }

  throw lastError || new Error("Printify resource not found.");
}

function getDesignData(designId: number) {
  return db.prepare(`
    SELECT
      d.*,
      k.phrase as keyword_phrase,
      k.niche_branch as keyword_niche_branch,
      k.branch_family as keyword_branch_family,
      k.buyer_hook as keyword_buyer_hook,
      k.commercial_angle as keyword_commercial_angle,
      k.competition_level,
      k.competition_reason,
      k.demand_score,
      k.momentum_score,
      k.opportunity_score,
      k.secondary_commercial_angle,
      k.commercial_angle_reason,
      k.gifting_potential,
      k.best_design_angle,
      k.trend_merch_brief_json,
      t.topic as trend_topic,
      COALESCE(t.product_type, 't-shirt') as product_type,
      t.sell_reason,
      t.buyer_persona,
      t.sell_probability,
      t.signal_breakdown,
      t.merch_brief_json
    FROM designs d
    LEFT JOIN keywords k ON d.keyword_id = k.id
    LEFT JOIN trends t ON k.trend_id = t.id
    WHERE d.id = ?
  `).get(designId) as any;
}

function getStores(activeOnly = false) {
  const query = activeOnly
    ? "SELECT * FROM printify_stores WHERE is_active = 1 ORDER BY is_default DESC, created_at ASC, id ASC"
    : "SELECT * FROM printify_stores ORDER BY is_default DESC, created_at ASC, id ASC";
  return (db.prepare(query).all() as any[]).map((row) => normalizeStoreRow(row));
}

function getDefaultStore() {
  return getStores(false)[0] || null;
}

function getStoreById(storeId?: number | string | null) {
  const numericStoreId = Number(storeId || 0);
  if (numericStoreId > 0) {
    const row = db.prepare("SELECT * FROM printify_stores WHERE id = ? LIMIT 1").get(numericStoreId) as any;
    if (row) return normalizeStoreRow(row);
  }
  return getDefaultStore();
}

function getRecentSeoMemory(productTypeKey: string, designId: number): SeoListingMemory {
  const rawPublishedRows = db.prepare(`
    SELECT
      j.template_results,
      j.seo_title as title,
      j.seo_tags as tags,
      d.idea as slogan,
      COALESCE(t.product_type, 't-shirt') as design_product_type
    FROM printify_jobs j
    INNER JOIN designs d ON d.id = j.design_id
    LEFT JOIN keywords k ON k.id = d.keyword_id
    LEFT JOIN trends t ON t.id = k.trend_id
    WHERE j.status = 'complete'
      AND d.id != ?
    ORDER BY j.id DESC
    LIMIT 36
  `).all(designId) as any[];
  const publishedRows = collectTemplateScopedPublishedSeoRows(rawPublishedRows, productTypeKey).slice(0, 24);

  const approvedRows = (db.prepare(`
    SELECT
      d.idea as slogan,
      COALESCE(t.product_type, 't-shirt') as product_type
    FROM designs d
    LEFT JOIN keywords k ON k.id = d.keyword_id
    LEFT JOIN trends t ON t.id = k.trend_id
    WHERE d.status = 'approved'
      AND d.id != ?
    ORDER BY d.id DESC
    LIMIT 60
  `).all(designId) as any[])
    .filter((row) => normalizeProductType(row?.product_type || "t-shirt") === productTypeKey)
    .slice(0, 24)
    .map((row) => ({ slogan: row?.slogan || "" }));

  return { publishedRows, approvedRows };
}

function getApiKey(): string {
  const store = getDefaultStore();
  return String(store?.api_key || process.env.PRINTIFY_API_KEY || "");
}

function getShopId(): string {
  const store = getDefaultStore();
  return String(store?.shop_id || process.env.PRINTIFY_SHOP_ID || "");
}

function isSafeModeEnabled(): boolean {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'printify_safe_mode'").get() as any;
  if (!row?.value) return true;
  return String(row.value) !== "0";
}

function getHeaders(apiKey?: string, timeoutMs = PRINTIFY_TIMEOUT_MS) {
  const key = String(apiKey || getApiKey()).trim();
  if (!key) throw new Error("Printify API key not configured.");
  return {
    timeout: Math.max(1, Number(timeoutMs || PRINTIFY_TIMEOUT_MS)),
    proxy: false as const,
    headers: {
      Authorization: `Bearer ${key}`,
      "User-Agent": PRINTIFY_USER_AGENT,
      Accept: "application/json",
    },
  };
}

function getHeadersForStore(storeOrId?: any, timeoutMs = PRINTIFY_TIMEOUT_MS) {
  const store = typeof storeOrId === "object" && storeOrId
    ? storeOrId
    : getStoreById(storeOrId);
  const key = String(store?.api_key || "").trim();
  if (!key) throw new Error("Printify API key not configured for this store.");
  return getHeaders(key, timeoutMs);
}

function getTemplates(activeOnly = false, storeIds: number[] = []) {
  const normalizedStoreIds = Array.from(new Set(
    (Array.isArray(storeIds) ? storeIds : [])
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value > 0),
  ));
  const activeClause = activeOnly ? "WHERE t.is_active = 1" : "";
  const storeClause = normalizedStoreIds.length > 0
    ? `${activeClause ? " AND" : " WHERE"} t.store_id IN (${normalizedStoreIds.map(() => "?").join(",")})`
    : "";
  const query = `
    SELECT
      t.*,
      s.name as store_name,
      s.shop_id as store_shop_id,
      s.shop_name as store_shop_name,
      s.marketplace as marketplace
    FROM printify_templates t
    LEFT JOIN printify_stores s ON s.id = t.store_id
    ${activeClause}${storeClause}
    ORDER BY t.created_at DESC, t.id DESC
  `;
  const rows = db.prepare(query).all(...normalizedStoreIds) as any[];
  return rows.map((row) => normalizeTemplateRow(row));
}

async function fetchBlueprints(storeId?: number | string | null) {
  const auth = getHeadersForStore(storeId);
  const resp = await getFirstWorkingPrintifyGet(
    [
      `${PRINTIFY_CATALOG_BASE_URL}/blueprints.json`,
      `${PRINTIFY_CATALOG_BASE_URL}/blueprints`,
      `${PRINTIFY_BASE_URL}/blueprints.json`,
    ],
    auth,
  );

  return Array.isArray(resp.data)
    ? resp.data
    : Array.isArray(resp.data?.data)
    ? resp.data.data
    : Array.isArray(resp.data?.blueprints)
    ? resp.data.blueprints
    : [];
}

async function fetchProviders(blueprintId: string | number, storeId?: number | string | null) {
  const auth = getHeadersForStore(storeId);
  const resp = await getFirstWorkingPrintifyGet(
    [
      `${PRINTIFY_CATALOG_BASE_URL}/blueprints/${blueprintId}/print_providers.json`,
      `${PRINTIFY_CATALOG_BASE_URL}/blueprints/${blueprintId}/print_providers`,
      `${PRINTIFY_BASE_URL}/blueprints/${blueprintId}/print_providers.json`,
    ],
    auth,
  );

  return Array.isArray(resp.data)
    ? resp.data
    : Array.isArray(resp.data?.data)
    ? resp.data.data
    : Array.isArray(resp.data?.print_providers)
    ? resp.data.print_providers
    : [];
}

async function fetchVariants(blueprintId: string | number, providerId: string | number, storeId?: number | string | null) {
  const auth = getHeadersForStore(storeId);
  const [variantsRes, variants] = await Promise.all([
    getFirstWorkingPrintifyGet(
      [
        `${PRINTIFY_CATALOG_BASE_URL}/blueprints/${blueprintId}/print_providers/${providerId}/variants.json`,
        `${PRINTIFY_CATALOG_BASE_URL}/blueprints/${blueprintId}/print_providers/${providerId}/variants`,
        `${PRINTIFY_BASE_URL}/blueprints/${blueprintId}/print_providers/${providerId}/variants.json`,
      ],
      auth,
    ),
    getEnrichedVariants(blueprintId, providerId, storeId),
  ]);

  return {
    variants,
    printAreas: Array.isArray(variantsRes.data?.print_areas) ? variantsRes.data.print_areas : [],
  };
}

async function fetchMockups(
  blueprintId: string | number,
  providerId: string | number,
  providerVariantIds: number[],
  storeId?: number | string | null,
) {
  const auth = getHeadersForStore(storeId);
  let rawMockups: any[] = [];

  try {
    const mockupsRes = await getFirstWorkingPrintifyGet(
      [
        `${PRINTIFY_CATALOG_BASE_URL}/blueprints/${blueprintId}/print_providers/${providerId}/mockups.json`,
        `${PRINTIFY_CATALOG_BASE_URL}/blueprints/${blueprintId}/print_providers/${providerId}/mockups`,
        `${PRINTIFY_BASE_URL}/blueprints/${blueprintId}/print_providers/${providerId}/mockups.json`,
      ],
      auth,
    );
    rawMockups = Array.isArray(mockupsRes.data)
      ? mockupsRes.data
      : Array.isArray(mockupsRes.data?.views)
      ? mockupsRes.data.views
      : Array.isArray(mockupsRes.data?.mockups)
      ? mockupsRes.data.mockups
      : Array.isArray(mockupsRes.data?.images)
      ? mockupsRes.data.images
      : [];
  } catch (error: any) {
    if (error?.response?.status !== 404) throw error;

    const blueprintRes = await getFirstWorkingPrintifyGet(
      [
        `${PRINTIFY_CATALOG_BASE_URL}/blueprints/${blueprintId}.json`,
        `${PRINTIFY_CATALOG_BASE_URL}/blueprints/${blueprintId}`,
      ],
      auth,
    );
    rawMockups = buildBlueprintImageFallbackMockups(blueprintRes.data?.images, providerVariantIds);
  }

  return normalizePrintifyMockups(rawMockups, providerVariantIds);
}

async function fetchPreflightVariants(
  blueprintId: string | number,
  providerId: string | number,
  storeId?: number | string | null,
  fetchVariantsFn: typeof fetchVariants = fetchVariants,
) {
  const key = `${storeId || "default"}:${blueprintId}:${providerId}`;
  const cached = getCacheValue(preflightVariantsCache, key);
  if (cached) return cached;

  const value = await fetchVariantsFn(blueprintId, providerId, storeId);
  return setCacheValue(preflightVariantsCache, key, value);
}

async function fetchPreflightMockups(
  blueprintId: string | number,
  providerId: string | number,
  providerVariantIds: number[],
  storeId?: number | string | null,
  fetchMockupsFn: typeof fetchMockups = fetchMockups,
) {
  const sortedVariantIds = [...providerVariantIds].sort((a, b) => a - b);
  const key = `${storeId || "default"}:${blueprintId}:${providerId}:${sortedVariantIds.join(",")}`;
  const cached = getCacheValue(preflightMockupsCache, key);
  if (cached) return cached;

  const value = await fetchMockupsFn(blueprintId, providerId, sortedVariantIds, storeId);
  return setCacheValue(preflightMockupsCache, key, value);
}

async function validateConnection(apiKey: string, shopId: string, timeoutMs = PRINTIFY_TIMEOUT_MS): Promise<PrintifyConnectionStatus> {
  const trimmedKey = String(apiKey || "").trim();
  const tokenInfo = inspectPrintifyToken(trimmedKey);
  if (!trimmedKey) {
    return {
      keyValid: false,
      connected: false,
      shopName: "",
      shops: [],
      shopFound: false,
      accessibleShops: [],
      connectionError: "Printify API key is missing.",
      authFailureCode: "missing_api_key",
      authFailureHint: "Add a Printify token from the account that owns the target shop.",
      failureStage: "token_inspection",
      baseUrl: PRINTIFY_BASE_URL,
      authHeaderFormat: "Bearer",
      requestTimeoutMs: timeoutMs,
      tokenInfo,
    };
  }

  try {
    const resp = await axios.get(`${PRINTIFY_BASE_URL}/shops.json`, getHeaders(trimmedKey, timeoutMs));
    const shops = Array.isArray(resp.data) ? resp.data : [];
    const connectedShop = shops.find((shop: any) => String(shop.id) === String(shopId));
    const accessibleShops = sanitizeAccessibleShops(shops);

    if (!connectedShop) {
      return {
        keyValid: true,
        connected: false,
        shopName: "",
        shops,
        shopFound: false,
        accessibleShops,
        connectionError: shops.length > 0
          ? `The token is valid, but shop ${shopId} is not accessible from this account.`
          : "The token is valid, but Printify returned no accessible shops for this account.",
        authFailureCode: shops.length > 0 ? "shop_not_found" : "no_accessible_shops",
        authFailureHint: shops.length > 0
          ? `Use one of the accessible shops returned by Printify or generate a token from the account that owns shop ${shopId}.`
          : "This token did not return any shops. Verify the account really has a Printify shop and that the token belongs to that account.",
        failureStage: "shop_match",
        baseUrl: PRINTIFY_BASE_URL,
        authHeaderFormat: "Bearer",
        requestTimeoutMs: timeoutMs,
        tokenInfo,
      };
    }

    return {
      keyValid: true,
      connected: Boolean(connectedShop),
      shopName: connectedShop?.title || "",
      shops,
      shopFound: true,
      accessibleShops,
      connectionError: "",
      authFailureCode: "",
      authFailureHint: "",
      failureStage: "shop_match",
      baseUrl: PRINTIFY_BASE_URL,
      authHeaderFormat: "Bearer",
      requestTimeoutMs: timeoutMs,
      tokenInfo,
    };
  } catch (error: any) {
    const failure = classifyPrintifyConnectionFailure(error, tokenInfo, timeoutMs);
    return {
      ...failure,
      connected: false,
      shopName: "",
      shops: [],
      shopFound: false,
      accessibleShops: [],
      baseUrl: PRINTIFY_BASE_URL,
      authHeaderFormat: "Bearer",
      requestTimeoutMs: timeoutMs,
      tokenInfo,
    };
  }
}

export {
  PRINTIFY_BASE_URL,
  PRINTIFY_CATALOG_BASE_URL,
  PRINTIFY_TIMEOUT_MS,
  fetchBlueprints,
  fetchMockups,
  fetchPreflightMockups,
  fetchPreflightVariants,
  fetchProviders,
  fetchVariants,
  getApiKey,
  getDesignData,
  getDefaultStore,
  getFirstWorkingPrintifyGet,
  getHeaders,
  getHeadersForStore,
  getPrintifyRetryOptions,
  getRecentSeoMemory,
  getShopId,
  getStoreById,
  getStores,
  getTemplates,
  inspectPrintifyToken,
  isSafeModeEnabled,
  validateConnection,
};
