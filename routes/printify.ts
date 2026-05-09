import { Router } from "express";
import { registerPrintifyCatalogRoutes } from "./printifyCatalogRoutes.ts";
import { registerPrintifyConfigRoutes } from "./printifyConfigRoutes.ts";
import { registerPrintifyPublishRoutes } from "./printifyPublishRoutes.ts";

const router = Router();

registerPrintifyConfigRoutes(router);
registerPrintifyCatalogRoutes(router);
registerPrintifyPublishRoutes(router);

export { parseStoredJson, buildBlueprintImageFallbackMockups } from "../services/printify/support.ts";
export { serializeJsonField, maskApiKey, toArray, extractPrintAreas, extractMockupViews } from "./printifySupport.ts";

export default router;
