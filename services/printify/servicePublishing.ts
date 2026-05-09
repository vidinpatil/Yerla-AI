import axios from "axios";
import { db } from "../db.ts";
import { JobQueue, JobStatus, type Job } from "../jobQueue.ts";
import { log } from "../logger.ts";
import { calculateVariantPrice, resolveTemplateCost as resolvePricingCost } from "../printifyPricing.ts";
import { selectDefaultVariantIdFromMockups } from "../printifyMockups.ts";
import { safeJsonParse, withRetry } from "../utils.ts";
import { getPrintifyRetryOptions, PRINTIFY_BASE_URL } from "./serviceCore.ts";
import {
  buildProductDescription,
  getProductTypeLabel,
  loadImageBuffer,
  normalizeMarketplace,
  parseStoredJson,
  resolvePublishPlacementConfig,
} from "./support.ts";
import {
  getPublishedTargetForTemplate,
  loadPublishedTemplateTargetsForDesign,
  publishedTargetsToSiblingSeoRows,
} from "./publishTargets.ts";
import { getSeoOverrideForTemplate } from "./seoOverrides.ts";

type PublishSeoResult = {
  seo: {
    title: string;
    description: string;
    bullet_points: string[];
    tags: string[];
  };
  marketplace: string;
};

type ProcessPublishJobDeps = {
  getDesignData(designId: number): any;
  getTemplates(activeOnly?: boolean, storeIds?: number[]): any[];
  getStoreById(storeId?: number | string | null): any;
  getHeadersForStore(storeOrId?: any, timeoutMs?: number): any;
  fetchVariants(blueprintId: string | number, providerId: string | number, storeId?: number | string | null): Promise<{ variants: any[]; printAreas: any[] }>;
  fetchMockups(
    blueprintId: string | number,
    providerId: string | number,
    providerVariantIds: number[],
    storeId?: number | string | null,
  ): Promise<any[]>;
  generateSeo(
    designData: any,
    template: any,
    signalBreakdown: any,
    options?: {
      store?: any;
      siblingSeoRows?: Array<{ title?: string | null; tags?: unknown; slogan?: string | null }>;
      imageBuffer?: Buffer | null;
      imageMimeType?: string | null;
    },
  ): Promise<PublishSeoResult>;
};

async function processPublishJob(job: Job, deps: ProcessPublishJobDeps) {
  const jobId = job.id;
  const designId = job.design_id;
  const templateResults: any[] = [];
  const productIds: any[] = [];
  const siblingSeoRows: Array<{ title?: string | null; tags?: unknown; slogan?: string | null }> = [];
  let seoSnapshotSaved = false;

  const setStep = (step: JobStatus) => {
    JobQueue.updateJobStatus(jobId, step);
    log("info", "PUBLISH", `Job ${jobId} -> ${step}`);
  };

  const persistTemplateResults = () => {
    db.prepare("UPDATE printify_jobs SET template_results = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
      .run(JSON.stringify(templateResults), jobId);
  };

  try {
    setStep(JobStatus.VALIDATING);

    const designData = deps.getDesignData(designId);
    if (!designData) throw new Error("Design not found");

    const templateFilterIds = safeJsonParse(job.template_filter_ids || "[]", []) as number[];
    const storeFilterIds = safeJsonParse(job.store_filter_ids || "[]", []) as number[];
    const activeTemplates = deps.getTemplates(true, storeFilterIds).filter((template: any) => (
      templateFilterIds.length === 0 || templateFilterIds.includes(Number(template.id))
    ));
    if (!activeTemplates.length) throw new Error("No active Printify templates configured.");

    const publishedTargets = loadPublishedTemplateTargetsForDesign(designId, jobId);
    siblingSeoRows.push(...publishedTargetsToSiblingSeoRows(publishedTargets));
    const templatesToProcess: any[] = [];
    for (const template of activeTemplates) {
      const publishedTarget = getPublishedTargetForTemplate(template, publishedTargets);
      if (publishedTarget) {
        templateResults.push({
          store_id: Number(template.store_id || 0) || publishedTarget.storeId || null,
          store_name: String(template.store_name || publishedTarget.storeName || ""),
          marketplace: normalizeMarketplace(template.marketplace || publishedTarget.marketplace),
          template_id: template.id,
          template_name: template.name,
          status: "skipped",
          product_id: publishedTarget.productId || undefined,
          reason: publishedTarget.productId
            ? `Already published as Printify product ${publishedTarget.productId}.`
            : "Already published by an older successful job.",
        });
        continue;
      }
      templatesToProcess.push(template);
    }
    if (templateResults.length) {
      persistTemplateResults();
    }
    if (!templatesToProcess.length) {
      throw new Error("No new Printify template targets remain for this design.");
    }

    const signalBreakdown = designData.signal_breakdown
      ? (typeof designData.signal_breakdown === "string" ? safeJsonParse(designData.signal_breakdown, null) : designData.signal_breakdown)
      : null;
    const seoOverrides = parseStoredJson<Record<string, any>>(job.seo_overrides_json, {});

    setStep(JobStatus.UPLOADING_IMAGE);
    const imageInfo = loadImageBuffer(designData.image_url, designId);
    let imageBuffer: Buffer | null = imageInfo.imageBuffer;
    let imageMimeType = "image/png";
    const fileName = imageInfo.fileName;

    if (String(designData.image_url || "").startsWith("http")) {
      const imgRes = await axios.get(designData.image_url, { responseType: "arraybuffer", proxy: false });
      imageBuffer = Buffer.from(imgRes.data);
      imageMimeType = String(imgRes.headers?.["content-type"] || "image/png");
    }

    if (!imageBuffer) throw new Error("Failed to load design image.");
    setStep(JobStatus.CREATING_PRODUCTS);
    const uploadedImageIdsByStore = new Map<number, { auth: any; shopId: string; printifyImageId: string }>();

    for (const template of templatesToProcess) {
      try {
        const store = deps.getStoreById(template.store_id);
        if (!store) throw new Error("Template store is missing.");
        const auth = deps.getHeadersForStore(store);
        const shopId = String(store.shop_id || "").trim();
        if (!shopId) throw new Error(`Printify shop ID is missing for store ${store.name || store.id}.`);

        let uploadInfo = uploadedImageIdsByStore.get(store.id);
        if (!uploadInfo) {
          setStep(JobStatus.UPLOADING_IMAGE);
          const uploadRes = await withRetry(() => axios.post(`${PRINTIFY_BASE_URL}/uploads/images.json`, {
            file_name: fileName,
            contents: imageBuffer!.toString("base64"),
          }, auth), 3, `uploadImage:store:${store.id}`, getPrintifyRetryOptions());
          uploadInfo = {
            auth,
            shopId,
            printifyImageId: String(uploadRes.data.id),
          };
          uploadedImageIdsByStore.set(store.id, uploadInfo);
          setStep(JobStatus.CREATING_PRODUCTS);
        }

        const { variants: allVariants, printAreas } = await deps.fetchVariants(template.blueprint_id, template.print_provider_id, store.id);
        const selectedVariantsSource = template.variant_ids.length > 0
          ? allVariants.filter((variant: any) => template.variant_ids.includes(Number(variant.id)))
          : allVariants;
        const selectedVariantsAll = selectedVariantsSource.map((variant: any) => {
          const cost = resolvePricingCost(variant, template.manual_costs, Number(template.base_cost || 0));
          const price = calculateVariantPrice(cost, template.price_markup);
          return {
            id: Number(variant.id),
            price,
            is_enabled: true,
            is_default: false,
          };
        });
        const selectedVariants = selectedVariantsAll.slice(0, 100);
        if (selectedVariantsAll.length > 100) {
          templateResults.push({
            template_id: template.id,
            template_name: template.name,
            status: "warn",
            warning: `Variant list truncated from ${selectedVariantsAll.length} to 100 (Printify limit).`,
          });
        }

        if (!selectedVariants.length) {
          templateResults.push({ template_id: template.id, template_name: template.name, status: "error", error: "No variants selected" });
          persistTemplateResults();
          continue;
        }

        const mockups = await deps.fetchMockups(
          template.blueprint_id,
          template.print_provider_id,
          selectedVariants.map((variant: any) => Number(variant.id)),
          store.id,
        );
        const selectedMockups = template.mockup_ids.length > 0
          ? mockups.filter((mockup: any) => template.mockup_ids.includes(String(mockup.id)))
          : mockups;

        const defaultVariantId = selectDefaultVariantIdFromMockups(
          template.mockup_ids.length > 0 ? template.mockup_ids : selectedMockups.map((mockup: any) => mockup.id),
          selectedMockups,
          selectedVariants.map((variant: any) => variant.id),
        );
        if (defaultVariantId !== null) {
          for (const variant of selectedVariants) {
            variant.is_default = variant.id === defaultVariantId;
          }
        }

        setStep(JobStatus.GENERATING_SEO);
        const seoOverride = getSeoOverrideForTemplate(seoOverrides, template);
        const seoResult = seoOverride
          ? {
              seo: seoOverride,
              marketplace: normalizeMarketplace(store.marketplace || template.marketplace),
            }
          : await deps.generateSeo(designData, template, signalBreakdown, {
              store,
              siblingSeoRows,
              imageBuffer,
              imageMimeType,
            });
        const { seo: seoContent, marketplace } = seoResult;

        if (!seoSnapshotSaved) {
          db.prepare("UPDATE printify_jobs SET seo_title=?, seo_description=?, seo_bullet_points=?, seo_tags=? WHERE id = ?").run(
            seoContent.title,
            seoContent.description,
            JSON.stringify(seoContent.bullet_points),
            JSON.stringify(seoContent.tags),
            jobId,
          );
          seoSnapshotSaved = true;
        }

        const placementConfig = resolvePublishPlacementConfig({
          template,
          printAreas,
          designSettings: parseStoredJson<Record<string, number>>(template.design_settings, {}),
          designData,
        });
        const designSettings = placementConfig.designSettings;
        const placement = placementConfig.placement;
        const productType = getProductTypeLabel(template);
        const productPayload = {
          title: seoContent.title.substring(0, 140),
          description: buildProductDescription(seoContent),
          blueprint_id: Number(template.blueprint_id),
          print_provider_id: Number(template.print_provider_id),
          variants: selectedVariants,
          print_areas: [{
            variant_ids: selectedVariants.map((variant: any) => variant.id),
            placeholders: [{
              position: placement,
              images: [{
                id: uploadInfo.printifyImageId,
                x: designSettings.x ?? 0.5,
                y: designSettings.y ?? 0.5,
                scale: designSettings.scale ?? 1,
                angle: 0,
              }],
            }],
          }],
          tags: seoContent.tags,
        };

        log("info", "PUBLISH", `Creating Printify draft for template ${template.name} (${template.id}) on store ${store.name || store.id}`, {
          jobId,
          designId,
          storeId: store.id,
          storeName: store.name,
          marketplace,
          blueprintId: template.blueprint_id,
          providerId: template.print_provider_id,
          variantCount: selectedVariants.length,
          placement,
          placementOverride: placementConfig.overrideApplied ? placementConfig.overrideReason : null,
        });

        const productRes = await withRetry(
          () => axios.post(`${PRINTIFY_BASE_URL}/shops/${uploadInfo.shopId}/products.json`, productPayload, uploadInfo.auth),
          3,
          "createProduct",
          getPrintifyRetryOptions(),
        );
        productIds.push(productRes.data.id);
        siblingSeoRows.push({
          title: seoContent.title,
          tags: seoContent.tags,
          slogan: designData.idea,
        });
        templateResults.push({
          store_id: store.id,
          store_name: store.name,
          marketplace,
          template_id: template.id,
          template_name: template.name,
          product_type: productType,
          status: "success",
          product_id: productRes.data.id,
          variant_count: selectedVariants.length,
          seo_title: seoContent.title.substring(0, 140),
          seo_description: seoContent.description,
          seo_tags: seoContent.tags,
        });
        persistTemplateResults();
      } catch (templateErr: any) {
        log("error", "PUBLISH", `Template ${template.id} failed`, templateErr.message);
        templateResults.push({
          store_id: Number(template.store_id || 0) || null,
          store_name: String(template.store_name || ""),
          marketplace: normalizeMarketplace(template.marketplace),
          template_id: template.id,
          template_name: template.name,
          status: "error",
          error: templateErr.message,
        });
        persistTemplateResults();
      }
    }

    const finalStatus = productIds.length > 0 ? JobStatus.COMPLETE : JobStatus.ERROR;
    db.prepare(`
      UPDATE printify_jobs
      SET status = ?, printify_product_id = ?, completed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(finalStatus, productIds.join(","), jobId);

    log(
      finalStatus === JobStatus.COMPLETE ? "info" : "warn",
      "PUBLISH",
      finalStatus === JobStatus.COMPLETE
        ? `Job ${jobId} completed with ${productIds.length} draft product(s).`
        : `Job ${jobId} finished without any draft products.`,
    );
  } catch (error: any) {
    log("error", "PUBLISH", `Job ${jobId} failed`, error.message);
    JobQueue.updateJobStatus(jobId, JobStatus.ERROR, error.message);
  }
}

export { processPublishJob };
