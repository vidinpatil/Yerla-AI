import type { Router } from "express";
import { PrintifyService } from "../services/printifyService.ts";
import { normalizePrintifyMockups } from "../services/printifyMockups.ts";
import { getEnrichedVariants } from "../services/variantService.ts";
import { buildBlueprintImageFallbackMockups } from "../services/printify/support.ts";
import {
  extractMockupViews,
  extractPrintAreas,
  getFirstWorkingPrintifyGet,
  toArray,
} from "./printifySupport.ts";

const PRINTIFY_BASE_URL = "https://api.printify.com/v1";
const PRINTIFY_CATALOG_BASE_URL = `${PRINTIFY_BASE_URL}/catalog`;

export function registerPrintifyCatalogRoutes(router: Router) {
  router.get("/printify/blueprints", async (_req, res) => {
    try {
      const storeId = Number((_req.query as any)?.storeId || 0) || null;
      const auth = PrintifyService.getHeadersForStore(storeId);
      const resp = await getFirstWorkingPrintifyGet(
        [
          `${PRINTIFY_CATALOG_BASE_URL}/blueprints.json`,
          `${PRINTIFY_CATALOG_BASE_URL}/blueprints`,
          `${PRINTIFY_BASE_URL}/blueprints.json`,
        ],
        auth,
      );

      res.json(toArray(resp.data, ["data", "blueprints"]));
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get("/printify/blueprints/:blueprintId/providers", async (req, res) => {
    try {
      const storeId = Number(req.query.storeId || 0) || null;
      const auth = PrintifyService.getHeadersForStore(storeId);
      const resp = await getFirstWorkingPrintifyGet(
        [
          `${PRINTIFY_CATALOG_BASE_URL}/blueprints/${req.params.blueprintId}/print_providers.json`,
          `${PRINTIFY_CATALOG_BASE_URL}/blueprints/${req.params.blueprintId}/print_providers`,
          `${PRINTIFY_BASE_URL}/blueprints/${req.params.blueprintId}/print_providers.json`,
        ],
        auth,
      );

      res.json(toArray(resp.data, ["data", "print_providers"]));
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get("/printify/blueprints/:blueprintId/providers/:providerId/variants", async (req, res) => {
    try {
      const { blueprintId, providerId } = req.params;
      const storeId = Number(req.query.storeId || 0) || null;
      const auth = PrintifyService.getHeadersForStore(storeId);
      const [variants, variantsRes] = await Promise.all([
        getEnrichedVariants(blueprintId, providerId, storeId),
        getFirstWorkingPrintifyGet(
          [
            `${PRINTIFY_CATALOG_BASE_URL}/blueprints/${blueprintId}/print_providers/${providerId}/variants.json`,
            `${PRINTIFY_CATALOG_BASE_URL}/blueprints/${blueprintId}/print_providers/${providerId}/variants`,
            `${PRINTIFY_BASE_URL}/blueprints/${blueprintId}/print_providers/${providerId}/variants.json`,
          ],
          auth,
        ),
      ]);

      res.json({
        variants,
        printAreas: extractPrintAreas(variantsRes.data),
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get("/printify/blueprints/:blueprintId/providers/:providerId/mockups", async (req, res) => {
    try {
      const { blueprintId, providerId } = req.params;
      const storeId = Number(req.query.storeId || 0) || null;
      const auth = PrintifyService.getHeadersForStore(storeId);
      const variants = await getEnrichedVariants(blueprintId, providerId, storeId);
      const providerVariantIds = variants.map((variant) => Number(variant.id));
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
        rawMockups = extractMockupViews(mockupsRes.data);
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

      res.json({
        images: normalizePrintifyMockups(
          rawMockups,
          providerVariantIds,
        ),
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });
}
