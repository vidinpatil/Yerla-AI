import { normalizeUnitScore } from "@/services/normalize";
import type { DataSlice } from "../slices/types";
import { buildPrompt } from "../../constants/styleGuide";
import { fetchWithRetry } from "../../utils/fetchWithRetry";
import { SliceGet, SliceSet } from "./types";
import {
  buildBulkImageSummary,
  createActiveBulkImageGenerationState,
  EMPTY_BULK_IMAGE_GENERATION_STATE,
  getBulkImageConcurrencyLimit,
  runBulkImageGenerationQueue,
  selectPendingImageDesigns,
} from "./bulkImageGeneration";

const QUOTA_LIMIT = 500;

function getImageModelBadge(model: string) {
  return model === "gemini-3.1-flash-image-preview" ? "NB2" : "NB";
}

function summarizeImageErrorMessage(error: unknown) {
  const message = String((error as any)?.message || error || "").toLowerCase();
  if (message.includes("timed out after")) return "Gemini timed out.";
  if (message.includes("no valid image data") || message.includes("returned no image")) return "No image returned.";
  if (message.includes("rate limited") || message.includes("quota")) return "Gemini rate limited.";
  return "Image failed.";
}

export function createDesignActions(
  set: SliceSet,
  get: SliceGet
): Pick<
  DataSlice,
  | "handleGenerateIdeas"
  | "handleGenerateImage"
  | "handleDeepClean"
  | "setDesignRefinement"
  | "handleGenerateSaferVariant"
  | "handleGenerateAllImages"
  | "cancelGenerateAllImages"
  | "handleApprove"
  | "handleReject"
  | "handlePublishToPrintify"
  | "handleDownloadDesign"
> {
  return {
    handleGenerateIdeas: async (keyword) => {
      const { stats, addToast, fetchDesigns, fetchStats, setActiveTab, setProcessingKeys, addBackgroundTask, updateBackgroundTask } = get();
      if (stats.quotaUsed >= QUOTA_LIMIT) {
        addToast("Daily quota reached.", "error");
        return;
      }
      const taskId = `ideas-${keyword.id}`;
      const processingKey = `ideas-${keyword.id}`;
      addBackgroundTask({
        id: taskId,
        name: `Ideas: ${keyword.phrase}`,
        progress: 10,
        status: "active",
        message: "Loading keyword context...",
      });
      setProcessingKeys((prev) => new Set(prev).add(processingKey));
      try {
        updateBackgroundTask(taskId, {
          progress: 30,
          message: "Generating strategic design ideas...",
        });
        const res = await fetchWithRetry("/api/generate/ideas", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            keywordId: keyword.id,
            niche: keyword.phrase,
            nicheBranch: keyword.niche_branch,
            branchFamily: keyword.branch_family,
            buyerPersona: keyword.buyer_persona,
            buyerHook: keyword.buyer_hook,
            commercialAngle: keyword.commercial_angle,
            secondaryCommercialAngle: keyword.secondary_commercial_angle,
            commercialAngleReason: keyword.commercial_angle_reason,
            bestDesignAngle: keyword.best_design_angle,
            branchSellabilityScore: keyword.branch_sellability_score,
            exploratoryFlag: keyword.exploratory_flag,
            competitionReason: keyword.competition_reason,
            isGiftable: keyword.gifting_potential,
            productType: keyword.product_type,
          }),
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || err.message || "Failed to generate ideas");
        }

        const data = await res.json();
        const ideas = Array.isArray(data) ? data : (data.ideas || []);
        const batchAssessment = Array.isArray(data) ? null : data.batchAssessment;

        const normalizedIdeas = ideas.map((idea: any) => ({
          ...idea,
          originality_score: normalizeUnitScore(idea.originality_score, 0.45),
          critic_score: normalizeUnitScore(idea.critic_score, 0.45),
          brief_sellability_score: normalizeUnitScore(idea.brief_sellability_score, 0.55),
          relatability_score: normalizeUnitScore(idea.relatability_score, 0.55),
          wearability_score: normalizeUnitScore(idea.wearability_score, 0.55),
          humor_naturalness_score: normalizeUnitScore(idea.humor_naturalness_score, 0.55),
          trademark_risk: idea.trademark_risk || "Low",
        }));

        const candidateIdeas = normalizedIdeas.slice(0, 10);
        if (candidateIdeas.length === 0) {
          addToast("No design ideas were generated for this keyword.", "error");
          return;
        }

        let savedCount = 0;
        let riskyCount = 0;

        updateBackgroundTask(taskId, {
          progress: 65,
          message: "Saving strongest ideas to the generation board...",
        });

        for (const idea of candidateIdeas) {
          const style = idea.best_style || (Array.isArray(idea.styles) && idea.styles[0]) || "Boho Wildflower";
          if (!style) continue;
          const prompt = buildPrompt(idea, style, { niche: keyword.phrase, productType: keyword.product_type });
          const designRes = await fetchWithRetry("/api/designs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              keywordId: keyword.id,
              idea: idea.slogan,
              niche_branch: idea.niche_branch || keyword.niche_branch || keyword.phrase,
              branch_family: idea.branch_family || keyword.branch_family || null,
              commercial_angle: idea.commercial_angle || keyword.commercial_angle || null,
              buyer_hook: idea.buyer_hook || keyword.buyer_hook || null,
              buyer_truth_used: idea.buyer_truth_used || null,
              humor_mechanism: idea.humor_mechanism || null,
              purchase_reason: idea.purchase_reason || null,
              composition_layout: idea.composition_layout || null,
              style,
              creative_direction: idea.creative_direction || null,
              style_reason: idea.style_reason || null,
              prompt,
              originality_score: idea.originality_score || 0,
              trademark_risk: idea.trademark_risk || "Low",
              brief_score: idea.brief_sellability_score ?? keyword.branch_sellability_score ?? 0,
              critic_score: idea.critic_score ?? null,
            }),
          });
          if (!designRes.ok) {
            const err = await designRes.json();
            throw new Error(err.error || err.message || "Failed to save generated design");
          }
          const designData = await designRes.json() as { id?: number; trademark?: { risk_level?: string } };
          if (designData.id) {
            savedCount++;
            if ((designData.trademark?.risk_level || idea.trademark_risk) === "High") {
              riskyCount++;
            }
          }
        }

        updateBackgroundTask(taskId, {
          progress: 90,
          message: batchAssessment?.state === "thin"
            ? "Refreshing a thinner, more exploratory batch..."
            : "Refreshing generation results...",
        });
        await fetchDesigns();
        await fetchStats();
        setActiveTab("generation");
        updateBackgroundTask(taskId, {
          progress: 100,
          status: "complete",
          message: `Saved ${savedCount} design idea${savedCount === 1 ? "" : "s"}.`,
        });
        const baseMessage = riskyCount > 0
          ? `Saved ${savedCount} ideas. ${riskyCount} are high-risk and now show warnings plus safer-similar options.`
          : `Saved ${savedCount} ideas. Review them and choose which ones to turn into images.`;
        const batchMessage = batchAssessment?.state === "thin"
          ? `${baseMessage} This batch is more exploratory than usual, so focus on the top few concepts first.`
          : batchAssessment?.state === "workable"
            ? `${baseMessage} This batch is workable, but still a bit softer than a top-tier run.`
            : baseMessage;
        addToast(batchMessage, "success");
      } catch (error: any) {
        updateBackgroundTask(taskId, {
          progress: 100,
          status: "error",
          message: error.message || "Idea generation failed.",
        });
        addToast(error.message, "error");
        console.error(error);
      } finally {
        setProcessingKeys((prev) => {
          const next = new Set(prev);
          next.delete(processingKey);
          return next;
        });
      }
    },

    handleGenerateImage: async (design, options = {}) => {
      const {
        refresh = true,
        toast = true,
        aspectRatio: aspectRatioOverride,
        promptMode: promptModeOverride,
        imageModel: imageModelOverride,
      } = options;
      const {
        stats,
        addToast,
        generationAspectRatio,
        promptMode,
        imageModel,
        fetchDesigns,
        fetchStats,
        setProcessingIds,
        addBackgroundTask,
        updateBackgroundTask,
      } = get();
      const resolvedAspectRatio = aspectRatioOverride || generationAspectRatio;
      const resolvedPromptMode = promptModeOverride || promptMode;
      const resolvedImageModel = imageModelOverride || imageModel;
      const modelBadge = getImageModelBadge(resolvedImageModel);
      if (stats.quotaUsed >= QUOTA_LIMIT) {
        addToast("Daily quota reached.", "error");
        return { ok: false, queued: false, error: "Daily quota reached." };
      }

      const taskId = `image-${design.id}`;
      addBackgroundTask({
        id: taskId,
        name: `Generating: ${design.idea}`,
        progress: 15,
        status: "active",
        message: `${modelBadge} Prep`,
      });

      setProcessingIds((prev) => new Set(prev).add(design.id));
      const slowTimers = [
        window.setTimeout(() => updateBackgroundTask(taskId, { message: `${modelBadge} Wait` }), 45000),
        window.setTimeout(() => updateBackgroundTask(taskId, { message: `${modelBadge} Slow` }), 105000),
        window.setTimeout(() => updateBackgroundTask(taskId, { message: `${modelBadge} Long` }), 180000),
      ];

      try {
        if (design.refinement_text) {
          const refinementResponse = await fetchWithRetry(`/api/designs/${design.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ refinement_text: design.refinement_text }),
          });
          if (!refinementResponse.ok) {
            const err = await refinementResponse.json().catch(() => ({}));
            throw new Error(err?.error || err?.message || "Failed to save refinement before image generation");
          }
        }

        updateBackgroundTask(taskId, {
          progress: 45,
          message: `${modelBadge} Send`,
        });

        const res = await fetchWithRetry("/api/generate/image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            designId: design.id,
            prompt: design.prompt,
            aspectRatio: resolvedAspectRatio,
            promptMode: resolvedPromptMode,
            imageModel: resolvedImageModel,
            keywordId: design.keyword_id,
            niche: design.niche,
            refinement_text: design.refinement_text,
            productType: design.product_type,
          }),
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || err.message || "Failed to generate image");
        }
        const data = await res.json() as {
          queued?: boolean;
          batchJobId?: string;
          imageUrl?: string | null;
          imageQualityState?: 'ready' | 'weak_review' | 'broken' | null;
          imageQualityScore?: number;
          imageQualityReasons?: string[];
        };

        updateBackgroundTask(taskId, {
          progress: 90,
          message: `${modelBadge} Done`,
        });

        if (toast) {
          addToast(
            data.queued
              ? "Queued."
              : data.imageQualityState === "weak_review"
                ? "Needs review."
                : data.imageQualityState === "broken"
                  ? "Flagged broken."
                : "Image ready.",
            data.imageQualityState === "weak_review" || data.imageQualityState === "broken" ? "info" : "success"
          );
        }
        if (refresh) {
          await fetchDesigns();
          await fetchStats();
        }

        updateBackgroundTask(taskId, {
          progress: 100,
          status: data.imageQualityState === "broken" ? "error" : "complete",
          message: data.queued
            ? `${modelBadge} Queued`
            : data.imageQualityState === "weak_review"
              ? `${modelBadge} Review`
              : data.imageQualityState === "broken"
                ? `${modelBadge} Broken`
              : `${modelBadge} Done`,
        });
        return {
          ok: true,
          queued: Boolean(data.queued),
          imageUrl: data.imageUrl ?? null,
          imageQualityState: data.imageQualityState ?? null,
          imageQualityScore: data.imageQualityScore,
          imageQualityReasons: data.imageQualityReasons,
        };
      } catch (error: any) {
        const shortError = summarizeImageErrorMessage(error);
        updateBackgroundTask(taskId, {
          progress: 100,
          status: "error",
          message: `${modelBadge} Fail`,
        });
        if (toast) {
          addToast(shortError, "error");
        }
        console.error(error);
        return {
          ok: false,
          queued: false,
          error: shortError,
        };
      } finally {
        slowTimers.forEach((timer) => window.clearTimeout(timer));
        setProcessingIds((prev) => {
          const next = new Set(prev);
          next.delete(design.id);
          return next;
        });
      }
    },

    handleDeepClean: async (design) => {
      const { addToast, fetchDesigns, fetchPublishedDesigns, setProcessingIds, addBackgroundTask, updateBackgroundTask } = get();
      const taskId = `deep-clean-${design.id}`;
      addBackgroundTask({
        id: taskId,
        name: `Deep Clean: ${design.idea}`,
        progress: 15,
        status: "active",
        message: "Preparing image cleanup...",
      });
      setProcessingIds((prev) => new Set(prev).add(design.id));
      try {
        updateBackgroundTask(taskId, {
          progress: 55,
          message: "Running precision background cleanup...",
        });
        const res = await fetchWithRetry(`/api/designs/${design.id}/deep-clean`, {
          method: "POST",
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || err.message || "Failed to deep clean image");
        }
        updateBackgroundTask(taskId, {
          progress: 90,
          message: "Refreshing cleaned image...",
        });
        addToast("Image deep cleaned successfully!", "success");
        await fetchDesigns();
        if (design.status === "approved") {
          await fetchPublishedDesigns(true);
        }
        updateBackgroundTask(taskId, {
          progress: 100,
          status: "complete",
          message: "Deep clean finished.",
        });
      } catch (error: any) {
        updateBackgroundTask(taskId, {
          progress: 100,
          status: "error",
          message: error.message || "Deep clean failed.",
        });
        addToast(error.message, "error");
      } finally {
        setProcessingIds((prev) => {
          const next = new Set(prev);
          next.delete(design.id);
          return next;
        });
      }
    },

    setDesignRefinement: (designId, refinement) => {
      set((state) => ({
        designs: state.designs.map((d) =>
          d.id === designId ? { ...d, refinement_text: refinement } : d
        ),
      }));
    },

    handleGenerateSaferVariant: async (design, styleOverride) => {
      const { setProcessingKeys, fetchDesigns, fetchStats, addToast, setActiveTab } = get();
      const processingKey = `safe-${design.id}`;
      setProcessingKeys((prev) => new Set(prev).add(processingKey));
      try {
        const res = await fetchWithRetry(`/api/designs/${design.id}/safer-variant`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ styleOverride }),
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || err.message || "Failed to create safer similar variant");
        }

        const data = await res.json() as {
          design?: any;
          trademark?: { risk_level?: string };
        };

        await fetchDesigns();
        await fetchStats();
        const riskLevel = data.trademark?.risk_level || "Low";
        addToast(
          riskLevel === "High"
            ? "Created a similar variant, but it is still high risk. Review it carefully."
            : `Created a safer similar variant (${riskLevel} risk).`,
          riskLevel === "High" ? "info" : "success"
        );
        setActiveTab("generation");
      } catch (error: any) {
        addToast(error.message, "error");
        console.error(error);
      } finally {
        setProcessingKeys((prev) => {
          const next = new Set(prev);
          next.delete(processingKey);
          return next;
        });
      }
    },

    handleGenerateAllImages: async () => {
      const {
        designs,
        speedMode,
        handleGenerateImage,
        fetchDesigns,
        fetchStats,
        addToast,
        setLoading,
        addBackgroundTask,
        updateBackgroundTask,
        setBulkImageGeneration,
        generationAspectRatio,
        promptMode,
        imageModel,
      } = get();
      if (get().bulkImageGeneration.active) return;

      const pendingDesigns = selectPendingImageDesigns(designs);
      if (pendingDesigns.length === 0) return;

      const bulkAspectRatio = generationAspectRatio;
      const bulkPromptMode = promptMode;
      const bulkImageModel = imageModel;
      const taskId = "bulk-generate";
      setBulkImageGeneration(createActiveBulkImageGenerationState(pendingDesigns.length));
      addBackgroundTask({
        id: taskId,
        name: "Bulk Generate Images",
        progress: 0,
        status: "active",
        message: `Starting ${pendingDesigns.length} image job${pendingDesigns.length === 1 ? "" : "s"}...`,
      });

      setLoading(true);
      try {
        const result = await runBulkImageGenerationQueue({
          designs: pendingDesigns,
          concurrencyLimit: getBulkImageConcurrencyLimit(speedMode),
          isCancelRequested: () => get().bulkImageGeneration.cancelRequested,
          generateImage: (design) => handleGenerateImage(design, {
            refresh: false,
            toast: false,
            aspectRatio: bulkAspectRatio,
            promptMode: bulkPromptMode,
            imageModel: bulkImageModel,
          }),
          onProgress: (progressState) => {
            setBulkImageGeneration((prev) => ({
              ...prev,
              processed: progressState.processed,
              generated: progressState.generated,
              queued: progressState.queued,
              failed: progressState.failed,
            }));
            const cancelling = get().bulkImageGeneration.cancelRequested;
            updateBackgroundTask(taskId, {
              progress: Math.min(95, Math.round((progressState.processed / pendingDesigns.length) * 100)),
              message: cancelling
                ? `${progressState.processed}/${pendingDesigns.length} processed. Cancelling remaining jobs after the current image${speedMode === "free" ? "" : "s"} finish...`
                : `${progressState.processed}/${pendingDesigns.length} image job${pendingDesigns.length === 1 ? "" : "s"} processed`,
            });
          },
        });
        await fetchDesigns();
        await fetchStats();
        const summary = buildBulkImageSummary(result);
        updateBackgroundTask(taskId, {
          progress: 100,
          status: summary.taskStatus,
          message: summary.message,
        });
        addToast(summary.message, summary.toastType);
      } catch (error: any) {
        updateBackgroundTask(taskId, {
          progress: 100,
          status: "error",
          message: error?.message || "Bulk image generation failed.",
        });
        addToast(error?.message || "Bulk image generation failed.", "error");
      } finally {
        setLoading(false);
        setBulkImageGeneration(EMPTY_BULK_IMAGE_GENERATION_STATE);
      }
    },

    cancelGenerateAllImages: () => {
      const { setBulkImageGeneration } = get();
      setBulkImageGeneration((prev) => prev.active
        ? { ...prev, cancelRequested: true }
        : prev
      );
    },

    handleApprove: async (design) => {
      const { setApprovingIds, addToast, fetchDesigns, fetchStats, fetchPublishedDesigns } = get();
      setApprovingIds((prev) => new Set(prev).add(design.id));
      try {
        const res = await fetchWithRetry(`/api/designs/${design.id}/approve`, { method: "POST" });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err?.error || err?.message || "Failed to approve design");
        }
        addToast("Design approved!", "success");
        await Promise.allSettled([
          fetchDesigns(),
          fetchStats(),
          fetchPublishedDesigns(true),
        ]);
      } catch (e: any) {
        addToast("Failed to approve: " + e.message, "error");
      } finally {
        setApprovingIds((prev) => {
          const next = new Set(prev);
          next.delete(design.id);
          return next;
        });
      }
    },

    handleReject: async (design) => {
      const { setRejectingIds, addToast, fetchDesigns, fetchStats, fetchPublishedDesigns } = get();
      setRejectingIds((prev) => new Set(prev).add(design.id));
      try {
        const res = await fetchWithRetry(`/api/designs/${design.id}/reject`, { method: "POST" });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err?.error || err?.message || "Failed to reject design");
        }
        addToast("Design rejected", "info");
        await Promise.allSettled([
          fetchDesigns(),
          fetchStats(),
          design.status === "approved" ? fetchPublishedDesigns(true) : Promise.resolve(),
        ]);
      } catch (e: any) {
        addToast("Failed to reject: " + e.message, "error");
      } finally {
        setRejectingIds((prev) => {
          const next = new Set(prev);
          next.delete(design.id);
          return next;
        });
      }
    },

    handlePublishToPrintify: async (design, options = {}) => {
      const {
        printifyConfig,
        addToast,
        setActiveTab,
        setPublishingIds,
        fetchPrintifyData,
        addBackgroundTask,
        updateBackgroundTask,
      } = get();
      if (!printifyConfig?.connected) {
        addToast("Please configure Printify settings first.", "error");
        setActiveTab("printify");
        return false;
      }
      const taskId = `publish-${design.id}`;
      addBackgroundTask({
        id: taskId,
        name: `Queue Publish: ${design.idea}`,
        progress: 15,
        status: "active",
        message: "Adding this design to the Printify queue...",
      });
      setPublishingIds((prev) => new Set(prev).add(design.id));
      try {
        const res = await fetchWithRetry(`/api/printify/publish/${design.id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            storeIds: options.storeIds || [],
            templateIds: options.templateIds || [],
            seoOverrides: options.seoOverrides || {},
          }),
        });
        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || err.message || "Failed to publish to Printify");
        }
        const data = await res.json();
        const queuedMessage = data?.message || "Draft publish job queued. Live progress will continue below.";
        updateBackgroundTask(taskId, {
          progress: 100,
          status: "complete",
          message: queuedMessage,
        });
        addToast(queuedMessage, "success");
        await fetchPrintifyData();
        return true;
      } catch (e: any) {
        updateBackgroundTask(taskId, {
          progress: 100,
          status: "error",
          message: e.message || "Failed to queue Printify draft.",
        });
        addToast(e.message, "error");
        return false;
      } finally {
        setPublishingIds((prev) => {
          const next = new Set(prev);
          next.delete(design.id);
          return next;
        });
      }
    },

    handleDownloadDesign: async (design) => {
      const { addToast } = get();
      if (!design.image_url) return;
      try {
        const response = await fetch(design.image_url);
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `design-${design.id}.png`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
      } catch {
        addToast("Failed to download image", "error");
      }
    },
  };
}
