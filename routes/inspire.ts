import { Router } from "express";
import { registerInspireAnalysisRoutes } from "./inspireAnalysisRoutes.ts";
import { registerInspireImageRoutes } from "./inspireImageRoutes.ts";

const router = Router();

registerInspireAnalysisRoutes(router);
registerInspireImageRoutes(router);

export {
  buildInspireKeywordScores,
  buildInspireVisualStyleGuide,
  canonicalizeTopic,
  estimateGiftingPotential,
  getInspireAnalysisConfidence,
  getRiskRank,
  normalizeInspiredIdea,
  normalizeWhitespace,
} from "./inspireSupport.ts";

export default router;
