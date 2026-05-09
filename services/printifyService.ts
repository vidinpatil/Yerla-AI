import type { Job } from "./jobQueue.ts";
import {
  fetchBlueprints,
  fetchMockups,
  fetchPreflightMockups,
  fetchPreflightVariants,
  fetchProviders,
  fetchVariants,
  getApiKey,
  getDesignData,
  getDefaultStore,
  getHeaders,
  getHeadersForStore,
  getRecentSeoMemory,
  getShopId,
  getStoreById,
  getStores,
  getTemplates,
  inspectPrintifyToken,
  isSafeModeEnabled,
  validateConnection,
} from "./printify/serviceCore.ts";
import { buildPublishPreflight, runDiagnostics } from "./printify/servicePreflight.ts";
import { processPublishJob } from "./printify/servicePublishing.ts";
import {
  buildSeoPreview,
  generateSeo,
  getMarketplaceSeoPolicy,
  normalizeSeoSignature,
} from "./printify/serviceSeo.ts";
export { normalizeSeoContentForListing } from "./printify/seoNormalizer.ts";
export { inspectPrintifyToken } from "./printify/serviceCore.ts";
export type { PrintifyConnectionStatus } from "./printify/serviceTypes.ts";

export class PrintifyService {
  private static getDesignData(designId: number) {
    return getDesignData(designId);
  }

  private static getRecentSeoMemory(productTypeKey: string, designId: number) {
    return getRecentSeoMemory(productTypeKey, designId);
  }

  private static normalizeSeoSignature(value: unknown) {
    return normalizeSeoSignature(value);
  }

  private static getMarketplaceSeoPolicy(marketplace: string) {
    return getMarketplaceSeoPolicy(marketplace);
  }

  static getStores(activeOnly = false) {
    return getStores(activeOnly);
  }

  static getDefaultStore() {
    return getDefaultStore();
  }

  static getStoreById(storeId?: number | string | null) {
    return getStoreById(storeId);
  }

  static getApiKey(): string {
    return getApiKey();
  }

  static getShopId(): string {
    return getShopId();
  }

  static isSafeModeEnabled(): boolean {
    return isSafeModeEnabled();
  }

  static getHeaders(apiKey?: string, timeoutMs?: number) {
    return getHeaders(apiKey, timeoutMs);
  }

  static getHeadersForStore(storeOrId?: any, timeoutMs?: number) {
    return getHeadersForStore(storeOrId, timeoutMs);
  }

  static getTemplates(activeOnly = false, storeIds: number[] = []) {
    return getTemplates(activeOnly, storeIds);
  }

  static async fetchBlueprints(storeId?: number | string | null) {
    return fetchBlueprints(storeId);
  }

  static async fetchProviders(blueprintId: string | number, storeId?: number | string | null) {
    return fetchProviders(blueprintId, storeId);
  }

  static async fetchVariants(blueprintId: string | number, providerId: string | number, storeId?: number | string | null) {
    return fetchVariants(blueprintId, providerId, storeId);
  }

  static async fetchMockups(blueprintId: string | number, providerId: string | number, providerVariantIds: number[], storeId?: number | string | null) {
    return fetchMockups(blueprintId, providerId, providerVariantIds, storeId);
  }

  private static async fetchPreflightVariants(blueprintId: string | number, providerId: string | number, storeId?: number | string | null) {
    return fetchPreflightVariants(
      blueprintId,
      providerId,
      storeId,
      (resolvedBlueprintId, resolvedProviderId, resolvedStoreId) => this.fetchVariants(resolvedBlueprintId, resolvedProviderId, resolvedStoreId),
    );
  }

  private static async fetchPreflightMockups(blueprintId: string | number, providerId: string | number, providerVariantIds: number[], storeId?: number | string | null) {
    return fetchPreflightMockups(
      blueprintId,
      providerId,
      providerVariantIds,
      storeId,
      (resolvedBlueprintId, resolvedProviderId, resolvedVariantIds, resolvedStoreId) =>
        this.fetchMockups(resolvedBlueprintId, resolvedProviderId, resolvedVariantIds, resolvedStoreId),
    );
  }

  static async validateConnection(apiKey: string, shopId: string, timeoutMs?: number) {
    return validateConnection(apiKey, shopId, timeoutMs);
  }

  static async buildPublishPreflight(designId: number, options?: { storeIds?: number[]; templateIds?: number[] }) {
    return buildPublishPreflight(designId, options, {
      getDesignData: (resolvedDesignId) => this.getDesignData(resolvedDesignId),
      isSafeModeEnabled: () => this.isSafeModeEnabled(),
      getTemplates: (activeOnly, storeIds) => this.getTemplates(activeOnly, storeIds),
      getStoreById: (storeId) => this.getStoreById(storeId),
      validateConnection: (apiKey, shopId, timeoutMs) => this.validateConnection(apiKey, shopId, timeoutMs),
      fetchPreflightVariants: (blueprintId, providerId, storeId) => this.fetchPreflightVariants(blueprintId, providerId, storeId),
      fetchPreflightMockups: (blueprintId, providerId, providerVariantIds, storeId) => this.fetchPreflightMockups(blueprintId, providerId, providerVariantIds, storeId),
      fetchBlueprints: (storeId) => this.fetchBlueprints(storeId),
      fetchProviders: (blueprintId, storeId) => this.fetchProviders(blueprintId, storeId),
      fetchVariants: (blueprintId, providerId, storeId) => this.fetchVariants(blueprintId, providerId, storeId),
      fetchMockups: (blueprintId, providerId, providerVariantIds, storeId) => this.fetchMockups(blueprintId, providerId, providerVariantIds, storeId),
    });
  }

  static async runDiagnostics(preferredBlueprintId = 12, preferredProviderId = 39, storeId?: number | string | null) {
    return runDiagnostics(preferredBlueprintId, preferredProviderId, storeId, {
      getDesignData: (resolvedDesignId) => this.getDesignData(resolvedDesignId),
      isSafeModeEnabled: () => this.isSafeModeEnabled(),
      getTemplates: (activeOnly, storeIds) => this.getTemplates(activeOnly, storeIds),
      getStoreById: (resolvedStoreId) => this.getStoreById(resolvedStoreId),
      validateConnection: (apiKey, shopId, timeoutMs) => this.validateConnection(apiKey, shopId, timeoutMs),
      fetchPreflightVariants: (blueprintId, providerId, resolvedStoreId) => this.fetchPreflightVariants(blueprintId, providerId, resolvedStoreId),
      fetchPreflightMockups: (blueprintId, providerId, providerVariantIds, resolvedStoreId) => this.fetchPreflightMockups(blueprintId, providerId, providerVariantIds, resolvedStoreId),
      fetchBlueprints: (resolvedStoreId) => this.fetchBlueprints(resolvedStoreId),
      fetchProviders: (blueprintId, resolvedStoreId) => this.fetchProviders(blueprintId, resolvedStoreId),
      fetchVariants: (blueprintId, providerId, resolvedStoreId) => this.fetchVariants(blueprintId, providerId, resolvedStoreId),
      fetchMockups: (blueprintId, providerId, providerVariantIds, resolvedStoreId) => this.fetchMockups(blueprintId, providerId, providerVariantIds, resolvedStoreId),
    });
  }

  static async processPublishJob(job: Job) {
    return processPublishJob(job, {
      getDesignData: (designId) => this.getDesignData(designId),
      getTemplates: (activeOnly, storeIds) => this.getTemplates(activeOnly, storeIds),
      getStoreById: (storeId) => this.getStoreById(storeId),
      getHeadersForStore: (storeOrId, timeoutMs) => this.getHeadersForStore(storeOrId, timeoutMs),
      fetchVariants: (blueprintId, providerId, storeId) => this.fetchVariants(blueprintId, providerId, storeId),
      fetchMockups: (blueprintId, providerId, providerVariantIds, storeId) => this.fetchMockups(blueprintId, providerId, providerVariantIds, storeId),
      generateSeo: (designData, template, signalBreakdown, options) => (this as any).generateSeo(designData, template, signalBreakdown, options),
    });
  }

  static async buildSeoPreview(designId: number, templateId?: number | null, storeId?: number | null) {
    return buildSeoPreview(designId, templateId, storeId, {
      getDesignData: (resolvedDesignId) => this.getDesignData(resolvedDesignId),
      getStoreById: (resolvedStoreId) => this.getStoreById(resolvedStoreId),
      generateSeo: (designData, template, signalBreakdown, options) => (this as any).generateSeo(designData, template, signalBreakdown, options),
    });
  }

  private static async generateSeo(
    designData: any,
    template: any,
    signalBreakdown: any,
    options?: {
      store?: any;
      siblingSeoRows?: Array<{ title?: string | null; tags?: unknown; slogan?: string | null }>;
      imageBuffer?: Buffer | null;
      imageMimeType?: string | null;
    },
  ) {
    return generateSeo(designData, template, signalBreakdown, options, {
      getStoreById: (storeId) => this.getStoreById(storeId),
      getRecentSeoMemory: (productTypeKey, designId) => this.getRecentSeoMemory(productTypeKey, designId),
      normalizeSeoSignature: (value) => (this as any).normalizeSeoSignature(value),
      getMarketplaceSeoPolicy: (marketplace) => (this as any).getMarketplaceSeoPolicy(marketplace),
    });
  }
}
