import type { Router } from "express";
import fs from "fs";
import path from "path";
import { Modality, HarmCategory, HarmBlockThreshold } from "@google/genai";
import { db } from "../services/db.ts";
import { emitDataUpdate } from "../services/dataEvents.ts";
import { log } from "../services/logger.ts";
import { DesignService } from "../services/designService.ts";
import { triggerBatchPoll } from "../services/batchPoller.ts";
import { callGeminiWithRotation as callImageGemini, getSpeedMode, submitImageBatchJob } from "../services/gemini.ts";
import { getStoredImageModel } from "../services/imageModel.ts";
import { processImage } from "../services/imagePipeline.ts";
import { normalizeGeneratedImageToPng } from "../services/design/imageSupport.ts";
import { uploadsDir, approvedDesignsDir } from "../services/paths.ts";
import { getCommercialAngleLabel } from "../src/constants/commercialAngles.ts";
import { checkTrademark } from "./keys.ts";
import {
  buildFallbackInspireImagePrompts,
  buildPrimaryInspireImagePrompt,
  ensureInspireKeywordContext,
  getRiskRank,
  normalizeInspiredIdea,
  resolveInspireApprovedPaths,
  normalizeWhitespace,
} from "./inspireSupport.ts";

export function registerInspireImageRoutes(router: Router) {
  router.post("/inspire/generate-image", async (req: any, res) => {
    const {
      idea,
      style,
      visual_description,
      creative_direction,
      style_reason,
      analysis,
      refinementText,
      aspectRatio = "1:1",
      userDirection = "",
      referenceImageBase64,
      referenceMimeType = "image/png",
      niche_branch,
      commercial_angle,
      secondary_commercial_angle,
      commercial_angle_reason,
      buyer_hook,
    } = req.body;

    if (!idea) return res.status(400).json({ error: "idea is required" });

    try {
      const promptParams = {
        idea,
        style,
        analysis,
        visual_description,
        creative_direction,
        style_reason,
        userDirection,
        refinementText,
        niche_branch,
        commercial_angle,
        secondary_commercial_angle,
        commercial_angle_reason,
        buyer_hook,
      };

      if (getSpeedMode() === "batch") {
        const inspireIdea = normalizeInspiredIdea({
          slogan: idea,
          style,
          visual_description,
          creative_direction,
          style_reason,
          niche_branch,
          commercial_angle,
          secondary_commercial_angle,
          commercial_angle_reason,
          buyer_hook,
          commercial_logic: commercial_angle_reason || analysis?.sell_reason || "",
          originality_score: 1,
          trademark_risk: "Low",
        }, analysis);
        const keywordId = ensureInspireKeywordContext(analysis, inspireIdea);
        const keywordContext = db.prepare(`
          SELECT branch_family, buyer_hook, branch_sellability_score
          FROM keywords
          WHERE id = ?
          LIMIT 1
        `).get(keywordId) as any;
        const prompt = buildPrimaryInspireImagePrompt(promptParams);

        let designId: number | null = null;
        try {
          designId = Number(db.prepare(`
            INSERT INTO designs (
              keyword_id, idea, niche_branch, commercial_angle, style, creative_direction, style_reason,
              prompt, aspect_ratio, composition_layout, status, originality_score, trademark_risk,
              branch_family, buyer_hook, brief_score
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)
          `).run(
            keywordId,
            idea,
            inspireIdea.niche_branch,
            inspireIdea.commercial_angle,
            style,
            creative_direction || visual_description || null,
            inspireIdea.style_reason,
            prompt,
            aspectRatio,
            normalizeWhitespace(analysis?.composition_layout || "Centered Apparel Graphic"),
            Number(inspireIdea.originality_score || 0),
            String(inspireIdea.trademark_risk || "Low"),
            keywordContext?.branch_family || getCommercialAngleLabel(inspireIdea.commercial_angle),
            keywordContext?.buyer_hook || inspireIdea.buyer_hook || analysis?.buyer_persona || null,
            keywordContext?.branch_sellability_score ?? 0,
          ).lastInsertRowid);

          const batchJobId = await submitImageBatchJob({
            prompt,
            aspectRatio,
            referenceImageBase64,
            referenceMimeType,
            imageModel: getStoredImageModel(),
          });

          db.prepare(`
            INSERT INTO batch_image_jobs (
              design_id,
              automation_run_id,
              batch_job_id,
              status
            ) VALUES (?, NULL, ?, 'pending')
          `).run(designId, batchJobId);

          db.prepare(`
            UPDATE designs
            SET status = 'batch_queued'
            WHERE id = ?
          `).run(designId);

          emitDataUpdate({ designs: true, stats: true, reason: "inspire_batch_image_submitted" });
          triggerBatchPoll();
          return res.json({ success: true, queued: true, batchJobId, designId, imageUrl: null });
        } catch (error: any) {
          if (designId) {
            db.prepare("DELETE FROM batch_image_jobs WHERE design_id = ?").run(designId);
            db.prepare("DELETE FROM designs WHERE id = ? AND status != 'approved'").run(designId);
          }
          throw error;
        }
      }

      const result = await callImageGemini(async (ai) => {
        const imageModel = getStoredImageModel();
        const buildContents = (prompt: string) => referenceImageBase64
          ? [{
              role: "user",
              parts: [
                { inlineData: { mimeType: referenceMimeType, data: referenceImageBase64 } },
                { text: prompt },
              ],
            }]
          : { parts: [{ text: prompt }] };

        const generateWithModel = async (prompt: string) => ai.models.generateContent({
          model: imageModel,
          contents: buildContents(prompt),
          config: {
            responseModalities: [Modality.IMAGE],
            imageConfig: { aspectRatio: aspectRatio as any },
            safetySettings: [{ category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH }],
          },
        });

        const hasImageData = (response: any) => {
          const parts = response?.candidates?.[0]?.content?.parts || [];
          return parts.some((part: any) => part.inlineData?.data);
        };

        const extractValidImageBuffer = async (response: any) => {
          const parts = response?.candidates?.[0]?.content?.parts || [];
          for (const part of parts) {
            if (!part.inlineData?.data) continue;
            const candidateBuffer = Buffer.from(part.inlineData.data, "base64");
            try {
              return await normalizeGeneratedImageToPng(candidateBuffer, "Inspire image generation");
            } catch {
              continue;
            }
          }
          return null;
        };

        let response = await generateWithModel(buildPrimaryInspireImagePrompt(promptParams));

        if (!hasImageData(response)) {
          log("info", "INSPIRE", "Attempt 1 failed, trying apparel-focused fallback...");
          const fallbackPrompts = buildFallbackInspireImagePrompts(promptParams);
          response = await generateWithModel(fallbackPrompts[0]);

          if (!hasImageData(response)) {
            log("info", "INSPIRE", "Attempt 2 failed, trying slogan-centric fallback...");
            response = await generateWithModel(fallbackPrompts[1]);
          }

          if (!hasImageData(response)) {
            log("info", "INSPIRE", "Attempt 3 failed, last resort...");
            response = await generateWithModel(fallbackPrompts[2]);
          }
        }

        const buffer = await extractValidImageBuffer(response);
        if (!buffer) throw new Error("All image generation attempts failed");

        const safeName = idea.toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "").substring(0, 40);
        const fileName = `inspire_${safeName}_${Date.now()}.png`;
        const filePath = path.join(uploadsDir, fileName);

        await processImage(buffer, { aspectRatio, exportPath: filePath, cleanupMode: "solid-white" });
        return `/generated/${fileName}`;
      });

      res.json({ success: true, imageUrl: result });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  router.post("/inspire/approve", async (req: any, res) => {
    const {
      designId,
      idea,
      style,
      visual_description,
      creative_direction,
      style_reason,
      imageUrl,
      analysis,
      originality_score,
      trademark_risk,
      userDirection = "",
      niche_branch,
      commercial_angle,
      secondary_commercial_angle,
      commercial_angle_reason,
      buyer_hook,
    } = req.body;

    if (!idea || !imageUrl) return res.status(400).json({ error: "idea and imageUrl are required" });

    try {
      const trademark = await checkTrademark(idea);
      if (getRiskRank(trademark?.risk_level) >= getRiskRank("High")) {
        return res.status(400).json({
          error: "This Inspire design still looks too close to protected wording. Please refine the direction and regenerate.",
          trademark,
        });
      }

      const inspireIdea = normalizeInspiredIdea({
        slogan: idea,
        style,
        visual_description,
        creative_direction,
        style_reason,
        originality_score,
        trademark_risk: trademark?.risk_level || trademark_risk || "Low",
        niche_branch,
        commercial_angle,
        secondary_commercial_angle,
        commercial_angle_reason,
        buyer_hook,
        commercial_logic: commercial_angle_reason || analysis?.sell_reason || "",
      }, analysis);
      const keywordId = ensureInspireKeywordContext(analysis, inspireIdea);
      const keywordContext = db.prepare(`
        SELECT branch_family, buyer_hook, branch_sellability_score
        FROM keywords
        WHERE id = ?
        LIMIT 1
      `).get(keywordId) as any;

      const { fileName, sourcePath, destPath } = resolveInspireApprovedPaths(imageUrl);

      if (!fs.existsSync(approvedDesignsDir)) fs.mkdirSync(approvedDesignsDir, { recursive: true });
      if (!fs.existsSync(sourcePath)) {
        return res.status(400).json({ error: "The generated Inspire image is missing. Regenerate it before approving." });
      }
      if (sourcePath !== destPath) {
        fs.copyFileSync(sourcePath, destPath);
      }

      const approvalPrompt = `Inspired by uploaded reference. Visual style: ${analysis?.visual_style || "N/A"}. Niche branch: ${inspireIdea.niche_branch}. Commercial angle: ${getCommercialAngleLabel(inspireIdea.commercial_angle)}. Buyer: ${analysis?.buyer_persona || inspireIdea.buyer_hook || "N/A"}. Direction: ${creative_direction || visual_description || "N/A"}.${userDirection ? ` User direction: ${userDirection}.` : ""} Slogan: ${idea}`;
      const requestedDesignId = Number(designId);
      const existingDesign = Number.isFinite(requestedDesignId) && requestedDesignId > 0
        ? (db.prepare("SELECT id, aspect_ratio FROM designs WHERE id = ? LIMIT 1").get(requestedDesignId) as any)
        : null;

      let approvedDesignId = 0;
      if (existingDesign) {
        db.prepare(`
          UPDATE designs
          SET keyword_id = ?,
              idea = ?,
              niche_branch = ?,
              commercial_angle = ?,
              style = ?,
              creative_direction = ?,
              style_reason = ?,
              prompt = ?,
              image_url = ?,
              aspect_ratio = ?,
              composition_layout = ?,
              status = 'approved',
              originality_score = ?,
              trademark_risk = ?,
              branch_family = ?,
              buyer_hook = ?,
              brief_score = ?,
              exported_path = ?
          WHERE id = ?
        `).run(
          keywordId,
          idea,
          inspireIdea.niche_branch,
          inspireIdea.commercial_angle,
          style,
          creative_direction || visual_description || null,
          inspireIdea.style_reason,
          approvalPrompt,
          `/approved/${fileName}`,
          existingDesign.aspect_ratio || "1:1",
          normalizeWhitespace(analysis?.composition_layout || "Centered Apparel Graphic"),
          originality_score || 0,
          trademark?.risk_level || trademark_risk || "Low",
          keywordContext?.branch_family || getCommercialAngleLabel(inspireIdea.commercial_angle),
          keywordContext?.buyer_hook || inspireIdea.buyer_hook || analysis?.buyer_persona || null,
          keywordContext?.branch_sellability_score ?? 0,
          destPath,
          requestedDesignId,
        );
        approvedDesignId = requestedDesignId;
      } else {
        const result = db.prepare(`
          INSERT INTO designs (
            keyword_id, idea, niche_branch, commercial_angle, style, creative_direction, style_reason,
            prompt, image_url, aspect_ratio, composition_layout, status, originality_score, trademark_risk,
            branch_family, buyer_hook, brief_score, exported_path
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '1:1', ?, 'approved', ?, ?, ?, ?, ?, ?)
        `).run(
          keywordId,
          idea,
          inspireIdea.niche_branch,
          inspireIdea.commercial_angle,
          style,
          creative_direction || visual_description || null,
          inspireIdea.style_reason,
          approvalPrompt,
          `/approved/${fileName}`,
          normalizeWhitespace(analysis?.composition_layout || "Centered Apparel Graphic"),
          originality_score || 0,
          trademark?.risk_level || trademark_risk || "Low",
          keywordContext?.branch_family || getCommercialAngleLabel(inspireIdea.commercial_angle),
          keywordContext?.buyer_hook || inspireIdea.buyer_hook || analysis?.buyer_persona || null,
          keywordContext?.branch_sellability_score ?? 0,
          destPath,
        );
        approvedDesignId = Number(result.lastInsertRowid);
      }

      emitDataUpdate({ stats: true, designs: true, publishedDesigns: true, reason: "inspire_design_approved" });
      res.json({ success: true, designId: approvedDesignId, trademark });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  router.post("/inspire/deep-clean", async (req: any, res) => {
    try {
      const { imageUrl } = req.body;
      if (!imageUrl) return res.status(400).json({ error: "imageUrl is required" });
      const result = await DesignService.deepCleanImageByUrl(imageUrl);
      res.json({ success: true, imageUrl: result });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  router.post("/inspire/refine-upload", async (req: any, res) => {
    const { imageBase64, refineMask } = req.body;

    if (!imageBase64) {
      return res.status(400).json({ error: "imageBase64 is required" });
    }

    try {
      log("info", "INSPIRE", "AI Refinement & Upscale requested for manual upload");

      const initialBuffer = Buffer.from(imageBase64, "base64");
      const cleanedBuffer = await processImage(initialBuffer, {
        aspectRatio: "1:1",
        refineMask,
        cleanupMode: "precision",
      });
      const cleanedBase64 = cleanedBuffer.toString("base64");

      const refinedResult = await callImageGemini(async (ai) => {
        const imageModel = getStoredImageModel();
        const response = await ai.models.generateContent({
          model: imageModel,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: "image/png",
                  data: cleanedBase64,
                },
              },
              {
                text: `Refine and upscale this apparel graphic.
              - Sharpen all details and enhance textures.
              - Ensure high-resolution (4K quality) precision.
              - The output must be a clean, professional graphic isolated on a pure white background.
              - Do not add any extra elements or text, just improve the existing design's clarity and precision.
              - Perfect for high-end print-on-demand products.`,
              },
            ],
          },
          config: {
            responseModalities: [Modality.IMAGE],
            imageConfig: { aspectRatio: "1:1" },
            safetySettings: [{ category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_ONLY_HIGH }],
          },
        });

        const part = response.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data);
        if (!part) throw new Error("AI Refinement failed to generate an image");
        return Buffer.from(part.inlineData.data, "base64");
      });

      const fileName = `refined_upload_${Date.now()}.png`;
      const filePath = path.join(uploadsDir, fileName);
      await processImage(refinedResult, { aspectRatio: "1:1", exportPath: filePath, cleanupMode: "precision" });

      res.json({
        success: true,
        imageUrl: `/generated/${fileName}`,
        idea: {
          slogan: "Refined Original",
          visual_description: "AI-Refined and upscaled version of your manual upload.",
          creative_direction: "Enhanced details, sharpened edges, and high-resolution textures.",
          style: "Refined",
          style_reason: "User requested high-precision refinement of original asset.",
          commercial_logic: "Premium quality asset ready for production.",
          originality_score: 1.0,
          trademark_risk: "Low",
        },
      });
    } catch (error: any) {
      log("error", "INSPIRE", `Refinement failed: ${error.message}`);
      res.status(500).json({ error: error.message });
    }
  });
}
