import type { Router } from "express";
import { Type } from "@google/genai";
import { callTextGemini } from "../services/gemini.ts";
import { normalizeUnitScore as normalizeScore } from "../services/normalize.ts";
import { safeJsonParse } from "../services/utils.ts";
import { styleNames } from "../src/constants/styleGuide.ts";
import { log } from "../services/logger.ts";
import {
  applyTrademarkChecksToIdeas,
  buildInspireAnalysisPrompt,
  buildInspiredIdeasPrompt,
  normalizeInspiredIdea,
  normalizeWhitespace,
} from "./inspireSupport.ts";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isRecoverableInspireError(error: any) {
  const message = normalizeWhitespace(String(error?.message || error || "")).toLowerCase();
  return (
    message.includes("503") ||
    message.includes("502") ||
    message.includes("504") ||
    message.includes("overload") ||
    message.includes("high demand") ||
    message.includes("currently unavailable") ||
    message.includes("unavailable") ||
    message.includes("service unavailable") ||
    message.includes("timed out") ||
    message.includes("timeout") ||
    message.includes("temporary server error") ||
    message.includes("internal error") ||
    message.includes("socket hang up") ||
    message.includes("econnreset") ||
    message.includes("enotfound") ||
    message.includes("econnrefused") ||
    message.includes("fetch failed")
  );
}

export function registerInspireAnalysisRoutes(router: Router) {
  router.post("/inspire/analyze", async (req: any, res) => {
    const { imageBase64, mimeType = "image/png", userIdea = "", quantity: rawQuantity = 5 } = req.body;

    if (!imageBase64) {
      return res.status(400).json({ error: "imageBase64 is required" });
    }

    // Clamp 1-100. Single Gemini call can reliably return ~100 well-formed idea objects;
    // beyond that the JSON response tends to truncate or skip fields, hurting quality.
    // If the user ever needs more than 100 in one go, the UI should run multiple analyses.
    const numericQuantity = Number(rawQuantity);
    const quantity = Number.isFinite(numericQuantity)
      ? Math.max(1, Math.min(100, Math.round(numericQuantity)))
      : 5;

    log("info", "INSPIRE", `Enhanced analysis requested. userIdea="${userIdea || "none"}" quantity=${quantity}`);

    try {
      const generateInspireAnalysis = async () => {
        const analysis = await callTextGemini(async (ai) => {
          const result = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [{
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: imageBase64,
                  },
                },
                {
                  text: buildInspireAnalysisPrompt(),
                },
              ],
            }],
            config: { responseMimeType: "application/json" },
          });
          return safeJsonParse(result.text, null);
        });

        if (!analysis) throw new Error("Failed to analyze image");

        const ideas = await callTextGemini(async (ai) => {
          const result = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            // Pass BOTH the uploaded image AND the analysis text. Previously this step
            // ran on the text summary alone — losing subtle visual cues (the animal's
            // pose, the color rhythm, line-weight). With the image attached, the model
            // can brainstorm ideas that match the visual mood while picking DIFFERENT
            // subjects, animals, and slogans per the buildInspiredIdeasPrompt rules.
            contents: [{
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: imageBase64,
                  },
                },
                {
                  text: buildInspiredIdeasPrompt(analysis, userIdea, quantity),
                },
              ],
            }],
            config: {
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    slogan: { type: Type.STRING },
                    niche_branch: { type: Type.STRING },
                    commercial_angle: { type: Type.STRING },
                    secondary_commercial_angle: { type: Type.STRING },
                    commercial_angle_reason: { type: Type.STRING },
                    buyer_hook: { type: Type.STRING },
                    visual_description: { type: Type.STRING },
                    creative_direction: { type: Type.STRING },
                    style: { type: Type.STRING, enum: styleNames },
                    style_reason: { type: Type.STRING },
                    humor_angle: { type: Type.STRING },
                    emotional_hook: { type: Type.STRING },
                    why_it_sells: { type: Type.STRING },
                    commercial_logic: { type: Type.STRING },
                    originality_score: { type: Type.NUMBER },
                    trademark_risk: { type: Type.STRING, enum: ["Low", "Medium", "High"] },
                  },
                  required: [
                    "slogan",
                    "niche_branch",
                    "commercial_angle",
                    "commercial_angle_reason",
                    "buyer_hook",
                    "visual_description",
                    "creative_direction",
                    "style",
                    "style_reason",
                    "commercial_logic",
                    "originality_score",
                    "trademark_risk",
                  ],
                },
              },
            },
          });
          return { analysis, ideas: safeJsonParse(result.text, []) };
        });

        return ideas;
      };

      let analysis: any = null;
      let ideas: any[] = [];
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const result = await generateInspireAnalysis();
          analysis = result.analysis;
          ideas = Array.isArray(result.ideas) ? result.ideas : [];
          if (!analysis || ideas.length === 0) {
            throw new Error("Inspire analysis returned no ideas");
          }
          break;
        } catch (error: any) {
          if (attempt >= 1 || !isRecoverableInspireError(error)) throw error;
          log("warn", "INSPIRE", `Retrying live Inspire analysis after transient failure: ${error.message}`);
          await sleep(5000);
        }
      }

      const normalizedIdeas = Array.isArray(ideas)
        ? ideas.map((i: any) => ({
            ...normalizeInspiredIdea(i, analysis),
            originality_score: normalizeScore(i.originality_score, 0.45),
          }))
        : [];
      const legallyCheckedIdeas = await applyTrademarkChecksToIdeas(normalizedIdeas);

      res.json({ analysis, ideas: legallyCheckedIdeas });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });
}
