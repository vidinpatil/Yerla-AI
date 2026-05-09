import { db } from "../db.ts";
import { inspectPrintifyToken, PRINTIFY_BASE_URL, PRINTIFY_TIMEOUT_MS } from "./serviceCore.ts";
import type { PrintifyConnectionStatus } from "./serviceTypes.ts";
import {
  getProductTypeLabel,
  loadImageBuffer,
  normalizeMarketplace,
  parseStoredJson,
  resolvePublishPlacementConfig,
  summarizePricePreview,
} from "./support.ts";
import {
  getPublishedTargetForTemplate,
  loadPublishedTemplateTargetsForDesign,
} from "./publishTargets.ts";

type BuildPublishPreflightDeps = {
  getDesignData(designId: number): any;
  isSafeModeEnabled(): boolean;
  getTemplates(activeOnly?: boolean, storeIds?: number[]): any[];
  getStoreById(storeId?: number | string | null): any;
  validateConnection(apiKey: string, shopId: string, timeoutMs?: number): Promise<PrintifyConnectionStatus>;
  fetchPreflightVariants(blueprintId: string | number, providerId: string | number, storeId?: number | string | null): Promise<{ variants: any[]; printAreas: any[] }>;
  fetchPreflightMockups(
    blueprintId: string | number,
    providerId: string | number,
    providerVariantIds: number[],
    storeId?: number | string | null,
  ): Promise<any[]>;
  fetchBlueprints(storeId?: number | string | null): Promise<any[]>;
  fetchProviders(blueprintId: string | number, storeId?: number | string | null): Promise<any[]>;
  fetchVariants(blueprintId: string | number, providerId: string | number, storeId?: number | string | null): Promise<{ variants: any[]; printAreas: any[] }>;
  fetchMockups(
    blueprintId: string | number,
    providerId: string | number,
    providerVariantIds: number[],
    storeId?: number | string | null,
  ): Promise<any[]>;
};

async function buildPublishPreflight(
  designId: number,
  options: { storeIds?: number[]; templateIds?: number[] } | undefined,
  deps: BuildPublishPreflightDeps,
) {
  const designData = deps.getDesignData(designId);
  const safeMode = deps.isSafeModeEnabled();
  const activeJobCount = (db.prepare("SELECT COUNT(*) as c FROM printify_jobs WHERE status NOT IN ('complete', 'error', 'retried')").get() as any)?.c || 0;
  const checks: Array<{ key: string; label: string; status: "ok" | "warn" | "error"; message: string }> = [];
  const templates: any[] = [];
  const summary = {
    activeTemplates: 0,
    readyTemplates: 0,
    warningTemplates: 0,
    errorTemplates: 0,
    pendingJobs: activeJobCount,
  };

  if (!designData) {
    return {
      ready: false,
      safeMode,
      design: null,
      summary,
      checks: [{ key: "design", label: "Design", status: "error", message: "Design not found." }],
      templates,
    };
  }

  const imageInfo = loadImageBuffer(designData.image_url, designId);
  const requestedStoreIds = Array.isArray(options?.storeIds) ? options.storeIds : [];
  const requestedTemplateIds = Array.isArray(options?.templateIds) ? options.templateIds : [];
  const activeTemplates = deps.getTemplates(true, requestedStoreIds).filter((template: any) => (
    requestedTemplateIds.length === 0 || requestedTemplateIds.includes(Number(template.id))
  ));
  const publishedTargets = loadPublishedTemplateTargetsForDesign(designId);
  summary.activeTemplates = activeTemplates.length;
  const storesById = new Map<number, any>();
  for (const template of activeTemplates) {
    const store = deps.getStoreById(template.store_id);
    if (store) storesById.set(Number(store.id), store);
  }
  const storeConnections = new Map<number, any>();
  for (const store of storesById.values()) {
    storeConnections.set(store.id, await deps.validateConnection(store.api_key, store.shop_id));
  }

  if (storesById.size === 0) {
    checks.push({
      key: "connection",
      label: "Printify stores",
      status: "error",
      message: "No active Printify templates are configured for the selected stores.",
    });
  } else {
    for (const store of storesById.values()) {
      const connection = storeConnections.get(store.id);
      checks.push({
        key: `connection_store_${store.id}`,
        label: `Printify store: ${store.name || `Store ${store.id}`}`,
        status: connection?.connected ? "ok" : "error",
        message: connection?.connected
          ? `Connected to ${connection.shopName || store.shop_name || `shop ${store.shop_id}`}. Marketplace: ${store.marketplace}.`
          : connection?.connectionError || "Printify store is not connected.",
      });
    }
  }

  checks.push({
    key: "image",
    label: "Design image",
    status: imageInfo.exists ? "ok" : "error",
    message: imageInfo.exists
      ? imageInfo.isRemote
        ? "Design image is remote and reachable through the stored URL."
        : `Design image found at ${imageInfo.fullPath}.`
      : "Design image file is missing from disk.",
  });

  checks.push({
    key: "templates",
    label: "Active templates",
    status: activeTemplates.length > 0 ? "ok" : "error",
    message: activeTemplates.length > 0
      ? `${activeTemplates.length} active template${activeTemplates.length === 1 ? "" : "s"} ready for publish.`
      : "No active Printify templates are configured.",
  });

  if (safeMode) {
    checks.push({
      key: "safe_mode",
      label: "Safe publish mode",
      status: activeJobCount > 0 ? "warn" : "ok",
      message: activeJobCount > 0
        ? `Safe mode is on. ${activeJobCount} publish job${activeJobCount === 1 ? "" : "s"} are already queued, and this design will wait its turn.`
        : "Safe mode is on. Publish jobs are queued and processed one at a time.",
    });
  } else {
    checks.push({
      key: "safe_mode",
      label: "Safe publish mode",
      status: "warn",
      message: "Safe mode is off. Jobs can still be queued, but queue protection is lighter.",
    });
  }

  if (imageInfo.exists && activeTemplates.length > 0) {
    for (const template of activeTemplates) {
      try {
        const store = deps.getStoreById(template.store_id);
        if (!store) throw new Error("Template store is missing.");
        const storeConnection = storeConnections.get(store.id);
        if (!storeConnection?.connected) {
          throw new Error(storeConnection?.connectionError || `Store ${store.name || store.id} is not connected.`);
        }

        const { variants: allVariants, printAreas } = await deps.fetchPreflightVariants(template.blueprint_id, template.print_provider_id, store.id);
        const selectedVariants = template.variant_ids.length > 0
          ? allVariants.filter((variant: any) => template.variant_ids.includes(Number(variant.id)))
          : allVariants;
        const mockups = await deps.fetchPreflightMockups(
          template.blueprint_id,
          template.print_provider_id,
          selectedVariants.map((variant: any) => Number(variant.id)),
          store.id,
        );
        const selectedMockups = template.mockup_ids.length > 0
          ? mockups.filter((mockup: any) => template.mockup_ids.includes(String(mockup.id)))
          : mockups;
        const fallbackPreviewSelections = selectedMockups.filter((mockup: any) => mockup.source === "blueprint_image_fallback");
        const catalogPreviewSelections = selectedMockups.filter((mockup: any) => mockup.source !== "blueprint_image_fallback");
        const pricePreview = summarizePricePreview(selectedVariants, template, template.price_markup);
        const warnings: string[] = [];
        const errors: string[] = [];
        const baseFallbackRows = pricePreview.filter((row) => row.costSource === "base");
        const unknownRows = pricePreview.filter((row) => row.costSource === "unknown" || row.cost <= 0 || row.price <= 0);
        const placementConfig = resolvePublishPlacementConfig({
          template,
          printAreas,
          designSettings: parseStoredJson<Record<string, number>>(template.design_settings, {}),
          designData,
        });
        const placement = placementConfig.placement;
        const designSettings = placementConfig.designSettings;
        const publishedTarget = getPublishedTargetForTemplate(template, publishedTargets);
        const alreadyPublished = Boolean(publishedTarget);

        if (!selectedVariants.length) {
          errors.push("No publishable variants are selected for this template.");
        }

        if (unknownRows.length > 0) {
          errors.push(`Pricing is missing for ${unknownRows.map((row) => row.size).join(", ")}.`);
        }

        if (baseFallbackRows.length > 0) {
          warnings.push(`Manual size cost is missing for ${baseFallbackRows.map((row) => row.size).join(", ")}. Base fallback pricing will be used.`);
        }

        if (!selectedMockups.length) {
          warnings.push("No explicit preview refs are selected. Yerla will use all available preview refs locally, and Printify will generate its default product images.");
        }
        if (template.mockup_ids.length > 0) {
          warnings.push(
            fallbackPreviewSelections.length > 0
              ? "Selected preview images are blueprint catalog fallbacks. Printify's public API does not expose selectable mockup IDs for this blueprint/provider, so these do not sync back as selected mockups in Printify."
              : "Printify auto-generates product images for created products. Selected preview views help Yerla preflight coverage and default-variant choice, but they do not sync back as an exact selected mockup set in Printify."
          );
        }

        const scale = Number(designSettings.scale ?? 1);
        const x = Number(designSettings.x ?? 0.5);
        const y = Number(designSettings.y ?? 0.5);

        if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
          errors.push("Design placement coordinates are outside Printify's expected 0-1 range.");
        } else if (x < 0.15 || x > 0.85 || y < 0.15 || y > 0.85) {
          warnings.push("Design placement is close to the edge of the print area.");
        }

        if (Number.isFinite(scale) && scale > 1.15) {
          warnings.push("Design scale is aggressive and may crop on some products.");
        }

        if (placement !== template.placement) {
          warnings.push(`Requested placement "${template.placement}" will fall back to "${placement}".`);
        }
        if (placementConfig.overrideApplied) {
          warnings.push(placementConfig.overrideReason);
        }
        if (alreadyPublished) {
          warnings.push(
            publishedTarget?.productId
              ? `Already published as Printify product ${publishedTarget.productId}. This target will be skipped unless you choose a different template.`
              : "Already published by an older job. This target will be skipped unless you choose a different template.",
          );
        }

        const status = errors.length > 0 ? "error" : warnings.length > 0 ? "warn" : "ok";
        if (status === "ok" && !alreadyPublished) summary.readyTemplates += 1;
        if (status === "warn") summary.warningTemplates += 1;
        if (status === "error") summary.errorTemplates += 1;
        const previewSourceSummary =
          selectedMockups.length === 0
            ? "none"
            : fallbackPreviewSelections.length === selectedMockups.length
            ? "fallback_only"
            : catalogPreviewSelections.length === selectedMockups.length
            ? "catalog_only"
            : "mixed";

        templates.push({
          id: template.id,
          name: template.name,
          storeId: store.id,
          storeName: store.name,
          marketplace: store.marketplace,
          blueprintId: Number(template.blueprint_id),
          providerId: Number(template.print_provider_id),
          variantCount: selectedVariants.length,
          mockupCount: selectedMockups.length,
          previewSourceSummary,
          placement,
          pricePreview,
          warnings,
          errors,
          status,
          alreadyPublished,
          publishedProductId: publishedTarget?.productId || "",
          publishable: !alreadyPublished && status !== "error",
        });
      } catch (error: any) {
        summary.errorTemplates += 1;
        templates.push({
          id: template.id,
          name: template.name,
          storeId: Number(template.store_id || 0) || null,
          storeName: String(template.store_name || ""),
          marketplace: normalizeMarketplace(template.marketplace),
          blueprintId: Number(template.blueprint_id),
          providerId: Number(template.print_provider_id),
          variantCount: 0,
          mockupCount: 0,
          placement: template.placement || "front",
          pricePreview: [],
          warnings: [],
          errors: [error.message || "Failed to inspect template."],
          status: "error",
          alreadyPublished: false,
          publishedProductId: "",
          publishable: false,
        });
      }
    }
  }

  const publishableCount = templates.filter((template) => template.publishable).length;
  if (activeTemplates.length > 0 && publishableCount === 0 && summary.errorTemplates === 0) {
    checks.push({
      key: "published_targets",
      label: "Publish targets",
      status: "error",
      message: "Every selected template target has already been published for this design.",
    });
  }

  const ready = checks.every((check) => check.status !== "error") && publishableCount > 0;

  return {
    ready,
    safeMode,
    design: {
      id: designData.id,
      idea: designData.idea,
      imageUrl: designData.image_url,
      style: designData.style || "",
    },
    summary,
    checks,
    templates,
  };
}

async function runDiagnostics(
  preferredBlueprintId: number,
  preferredProviderId: number,
  storeId: number | string | null | undefined,
  deps: BuildPublishPreflightDeps,
) {
  const textKeyCount = (db.prepare(`
    SELECT COUNT(*) as c
    FROM api_keys
    WHERE status = 'active' AND is_verified = 1 AND key_type IN ('text', 'all')
  `).get() as any)?.c || 0;
  const imageKeyCount = (db.prepare(`
    SELECT COUNT(*) as c
    FROM api_keys
    WHERE status = 'active' AND is_verified = 1 AND key_type IN ('image', 'all')
  `).get() as any)?.c || 0;

  const store = deps.getStoreById(storeId);
  const connection: PrintifyConnectionStatus = store
    ? await deps.validateConnection(store.api_key, store.shop_id)
    : {
        keyValid: false,
        connected: false,
        shopName: "",
        shops: [],
        shopFound: false,
        accessibleShops: [],
        connectionError: "Printify store not configured.",
        authFailureCode: "store_not_configured",
        authFailureHint: "Add and verify a Printify store before running diagnostics.",
        failureStage: "store_lookup",
        baseUrl: PRINTIFY_BASE_URL,
        authHeaderFormat: "Bearer",
        requestTimeoutMs: PRINTIFY_TIMEOUT_MS,
        tokenInfo: inspectPrintifyToken(String(store?.api_key || "")),
      };
  const diagnostics: any = {
    timestamp: new Date().toISOString(),
    safeMode: deps.isSafeModeEnabled(),
    gemini: {
      textReady: textKeyCount > 0,
      imageReady: imageKeyCount > 0,
      textKeyCount,
      imageKeyCount,
    },
    printify: {
      configured: Boolean(store?.api_key?.trim() && store?.shop_id?.trim()),
      connected: Boolean(connection.connected),
      shopId: store?.shop_id || "",
      shopName: connection.shopName || store?.shop_name || "",
      storeId: store?.id || null,
      storeName: store?.name || "",
      marketplace: store?.marketplace || "generic",
      error: connection.connectionError || "",
      authFailureCode: connection.authFailureCode || "",
      authFailureHint: connection.authFailureHint || "",
      failureStage: connection.failureStage || "",
      baseUrl: connection.baseUrl || PRINTIFY_BASE_URL,
      authHeaderFormat: connection.authHeaderFormat || "Bearer",
      requestTimeoutMs: Number(connection.requestTimeoutMs || PRINTIFY_TIMEOUT_MS),
      accessibleShops: Array.isArray(connection.accessibleShops) ? connection.accessibleShops : [],
      tokenInfo: connection.tokenInfo || inspectPrintifyToken(String(store?.api_key || "")),
      blueprintCount: 0,
      providerCount: 0,
      variantCount: 0,
      mockupCount: 0,
      preferredBlueprintAvailable: false,
      preferredProviderAvailable: false,
    },
  };

  if (!connection.connected) {
    return diagnostics;
  }

  const blueprints = await deps.fetchBlueprints(store?.id);
  diagnostics.printify.blueprintCount = blueprints.length;
  diagnostics.printify.preferredBlueprintAvailable = blueprints.some((blueprint: any) => Number(blueprint.id) === Number(preferredBlueprintId));

  if (!diagnostics.printify.preferredBlueprintAvailable) {
    return diagnostics;
  }

  const providers = await deps.fetchProviders(preferredBlueprintId, store?.id);
  diagnostics.printify.providerCount = providers.length;
  diagnostics.printify.preferredProviderAvailable = providers.some((provider: any) => Number(provider.id) === Number(preferredProviderId));

  if (!diagnostics.printify.preferredProviderAvailable) {
    return diagnostics;
  }

  const { variants } = await deps.fetchVariants(preferredBlueprintId, preferredProviderId, store?.id);
  const mockups = await deps.fetchMockups(preferredBlueprintId, preferredProviderId, variants.map((variant: any) => Number(variant.id)), store?.id);
  diagnostics.printify.variantCount = variants.length;
  diagnostics.printify.mockupCount = mockups.length;
  return diagnostics;
}

export { buildPublishPreflight, runDiagnostics };
