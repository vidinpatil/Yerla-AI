import axios from "axios";
import { db } from "../services/db.ts";
import { PrintifyService, inspectPrintifyToken } from "../services/printifyService.ts";
import { normalizeMarketplace, normalizeStoreRow, normalizeTemplateRow } from "../services/printify/support.ts";

const CONFIG_VALIDATION_TIMEOUT_MS = 8000;

export function serializeJsonField(value: unknown, fallback: string): string {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "string") {
    try {
      JSON.parse(value);
      return value;
    } catch {
      return JSON.stringify(value);
    }
  }

  try {
    return JSON.stringify(value);
  } catch {
    return fallback;
  }
}

export function maskApiKey(apiKey: string): string {
  const trimmed = String(apiKey || "").trim();
  if (!trimmed) return "";
  if (trimmed.length <= 8) return `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`;
  return `${trimmed.slice(0, 4)}********${trimmed.slice(-4)}`;
}

export function toArray<T>(value: unknown, nestedKeys: string[] = []): T[] {
  if (Array.isArray(value)) return value as T[];

  if (value && typeof value === "object") {
    for (const key of nestedKeys) {
      const nested = (value as Record<string, unknown>)[key];
      if (Array.isArray(nested)) return nested as T[];
    }
  }

  return [];
}

export function extractPrintAreas(value: unknown): any[] {
  if (value && typeof value === "object" && Array.isArray((value as any).print_areas)) {
    return (value as any).print_areas;
  }

  return [];
}

export function extractMockupViews(value: unknown): any[] {
  return toArray<any>(value, ["data", "views", "mockups", "images"]);
}

export async function getFirstWorkingPrintifyGet(urls: string[], auth: Record<string, unknown>) {
  let lastError: any = null;

  for (const url of urls) {
    try {
      return await axios.get(url, auth);
    } catch (error: any) {
      lastError = error;
      if (error?.response?.status === 404) continue;
      throw error;
    }
  }

  throw lastError || new Error("Printify resource not found.");
}

export function loadTemplates() {
  const templates = db.prepare(`
    SELECT
      t.*,
      s.name as store_name,
      s.shop_id as store_shop_id,
      s.shop_name as store_shop_name,
      s.marketplace as marketplace
    FROM printify_templates t
    LEFT JOIN printify_stores s ON s.id = t.store_id
    ORDER BY t.created_at DESC, t.id DESC
  `).all() as any[];
  return templates.map((template) => normalizeTemplateRow(template));
}

export function loadStores() {
  const stores = db.prepare(`
    SELECT *
    FROM printify_stores
    ORDER BY is_default DESC, is_active DESC, created_at DESC, id DESC
  `).all() as any[];
  return stores.map((store) => {
    const normalized = normalizeStoreRow(store);
    return {
      id: normalized.id,
      name: normalized.name,
      shop_id: normalized.shop_id,
      shop_name: normalized.shop_name,
      marketplace: normalized.marketplace,
      is_active: normalized.is_active,
      is_default: normalized.is_default,
      maskedKey: maskApiKey(store.api_key),
    };
  });
}

export function findDuplicateTemplate(storeId: unknown, blueprintId: unknown, providerId: unknown, excludeId?: number) {
  const sid = Number(storeId);
  const bid = Number(blueprintId);
  const pid = Number(providerId);
  if (!Number.isFinite(sid) || sid <= 0 || !Number.isFinite(bid) || bid <= 0 || !Number.isFinite(pid) || pid <= 0) return null;

  const duplicate = db.prepare(`
    SELECT id, name, store_id, blueprint_id, print_provider_id
    FROM printify_templates
    WHERE store_id = ? AND blueprint_id = ? AND print_provider_id = ?
      ${excludeId ? "AND id != ?" : ""}
    ORDER BY id DESC
    LIMIT 1
  `).get(...(excludeId ? [sid, bid, pid, excludeId] : [sid, bid, pid])) as any;

  return duplicate || null;
}

export function getDefaultStoreId() {
  const row = db.prepare(`
    SELECT id
    FROM printify_stores
    ORDER BY is_default DESC, is_active DESC, created_at ASC, id ASC
    LIMIT 1
  `).get() as any;
  return Number(row?.id || 0) || null;
}

export async function buildConfigResponse() {
  const stores = loadStores();
  const templates = loadTemplates();
  const storesWithStatus = await Promise.all(stores.map(async (store) => {
    const storedRow = PrintifyService.getStoreById(store.id);
    const trimmedKey = String(storedRow?.api_key || "").trim();
    const trimmedShopId = String(store.shop_id || "").trim();
    let status: Awaited<ReturnType<typeof PrintifyService.validateConnection>> = {
      connected: false,
      keyValid: false,
      shopName: store.shop_name || "",
      shops: [],
      shopFound: false,
      connectionError: "",
      authFailureCode: "",
      authFailureHint: "",
      failureStage: "",
      baseUrl: "https://api.printify.com/v1",
      authHeaderFormat: "Bearer",
      accessibleShops: [],
      requestTimeoutMs: CONFIG_VALIDATION_TIMEOUT_MS,
      tokenInfo: inspectPrintifyToken(trimmedKey),
    };
    if (trimmedKey) {
      try {
        status = await PrintifyService.validateConnection(trimmedKey, trimmedShopId, CONFIG_VALIDATION_TIMEOUT_MS);
      } catch (error: any) {
        status = {
          ...status,
          connectionError: error?.message || "Printify validation failed during config refresh.",
          authFailureCode: "config_validation_error",
          authFailureHint: "Use Test Store or Diagnostics for a full live validation if this store keeps failing during the quick refresh.",
          failureStage: "config_refresh",
        };
      }
      if (status.shopName && status.shopName !== store.shop_name) {
        db.prepare("UPDATE printify_stores SET shop_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
          .run(status.shopName, store.id);
      }
    }
    return {
      ...store,
      shopName: status.shopName || store.shop_name || "",
      keyValid: Boolean(status.keyValid),
      connected: Boolean(status.connected),
      connectionError: status.connectionError || "",
      authFailureCode: status.authFailureCode || "",
      authFailureHint: status.authFailureHint || "",
      failureStage: status.failureStage || "",
      accessibleShops: Array.isArray(status.accessibleShops) ? status.accessibleShops : [],
      tokenInfo: status.tokenInfo || null,
    };
  }));
  const defaultStoreId = getDefaultStoreId();
  const defaultStore = storesWithStatus.find((store) => store.id === defaultStoreId) || storesWithStatus[0] || null;
  return {
    connected: storesWithStatus.some((store) => store.connected),
    keyValid: storesWithStatus.some((store) => store.keyValid),
    shopId: defaultStore?.shop_id || "",
    shopName: defaultStore?.shopName || defaultStore?.shop_name || "",
    maskedKey: defaultStore?.maskedKey || "",
    stores: storesWithStatus.map((store) => ({
      ...store,
      marketplace: normalizeMarketplace(store.marketplace),
    })),
    selectedStoreId: defaultStore?.id || null,
    templates,
    connectionError: defaultStore?.connectionError || "",
    authFailureCode: defaultStore?.authFailureCode || "",
    authFailureHint: defaultStore?.authFailureHint || "",
    safeMode: PrintifyService.isSafeModeEnabled(),
  };
}
