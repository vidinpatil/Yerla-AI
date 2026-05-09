import React from "react";
import { styleNames } from "../../constants/styleGuide";
import type { Design } from "../../types";
import { fetchWithRetry } from "../../utils/fetchWithRetry";
import { getConceptPresentation } from "../../utils/marketUi";
import { useStore } from "../../store/useStore";
import {
  getDesignGroupKey,
  type GenerationConceptSummary,
  type GenerationPreviewMode,
} from "./generationPresentation";

export type GenerationGroupEntry = [string, Design[]];

export function useGenerationPageController() {
  const {
    backgroundTasks,
    designs,
    loading,
    processingIds,
    processingKeys,
    setProcessingKeys,
    setProcessingIds,
    approvingIds,
    generationAspectRatio,
    setGenerationAspectRatio,
    promptMode,
    setPromptMode,
    imageModel,
    setImageModel,
    bulkImageGeneration,
    cancelGenerateAllImages,
    modeTimers,
    speedMode,
    fireWithRing,
    addToast,
    openBackgroundEditor,
    updateBackgroundTask,
    handleGenerateAllImages,
    handleGenerateImage,
    handleGenerateSaferVariant,
    handleApprove,
    handleReject,
    handleDeepClean,
    setDesignRefinement,
  } = useStore();

  const [safeVariantStyles, setSafeVariantStyles] = React.useState<Record<number, string>>({});
  const [previewModes, setPreviewModes] = React.useState<Record<number, GenerationPreviewMode>>({});

  const isImageGenerationActive = React.useCallback((design: Design) => {
    const imageTask = backgroundTasks.find((task) => task.id === `image-${design.id}`);
    if (!processingIds.has(design.id) || imageTask?.status !== "active") return false;
    if (design.status === "batch_queued") return false;
    if (design.image_quality_state === "broken") return false;
    return true;
  }, [backgroundTasks, processingIds]);

  React.useEffect(() => {
    const staleGenerationIds = Array.from(processingIds).filter((id) => {
      const design = designs.find((entry) => entry.id === id);
      if (!design) return false;
      const imageTask = backgroundTasks.find((task) => task.id === `image-${id}`);
      if (imageTask?.status !== "active") return false;
      return design.status === "batch_queued" || design.image_quality_state === "broken";
    });

    if (staleGenerationIds.length === 0) return;

    staleGenerationIds.forEach((id) => {
      const design = designs.find((entry) => entry.id === id);
      if (!design) return;
      updateBackgroundTask(`image-${id}`, {
        progress: 100,
        status: design.image_quality_state === "broken" ? "error" : "complete",
        message: design.image_quality_state === "broken" ? "Stopped" : "Queued",
      });
    });

    setProcessingIds((prev) => {
      const next = new Set(prev);
      staleGenerationIds.forEach((id) => next.delete(id));
      return next;
    });
  }, [backgroundTasks, designs, processingIds, setProcessingIds, updateBackgroundTask]);

  const copyPrompt = React.useCallback(
    async (design: Design) => {
      try {
        const params = new URLSearchParams({
          promptMode,
          aspectRatio: design.image_url ? (design.aspect_ratio || generationAspectRatio) : generationAspectRatio,
        });
        const response = await fetchWithRetry(`/api/designs/${design.id}/final-image-prompt?${params.toString()}`);
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload?.error || "Failed to build final prompt");
        }
        const payload = await response.json();
        const finalPrompt = String(payload?.finalPrompt || "").trim();
        if (!finalPrompt) throw new Error("Final prompt was empty");
        await navigator.clipboard.writeText(finalPrompt);
        addToast(`${payload?.promptMode === "compact" ? "Compact" : "Full"} Gemini prompt copied.`, "success");
      } catch (error: any) {
        addToast(error?.message || "Failed to copy final Gemini prompt.", "error");
      }
    },
    [addToast, generationAspectRatio, promptMode],
  );

  const setSafeVariantStyle = React.useCallback((designId: number, style: string) => {
    setSafeVariantStyles((prev) => ({ ...prev, [designId]: style }));
  }, []);

  const getSafeVariantStyle = React.useCallback(
    (design: Design) => safeVariantStyles[design.id] || design.style || styleNames[0],
    [safeVariantStyles],
  );

  const handleGenerateMoreVariant = React.useCallback(
    async (design: Design) => {
      const processingKey = `variant-create-${design.id}`;
      setProcessingKeys((prev) => {
        const next = new Set(prev);
        next.add(processingKey);
        return next;
      });

      try {
        const response = await fetchWithRetry("/api/designs/variant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ parentId: design.id }),
        });

        if (!response.ok) {
          throw new Error("Failed to create variant");
        }

        const variant = (await response.json()) as Design;
        await handleGenerateImage(variant);
      } catch (error: any) {
        addToast(error.message, "error");
      } finally {
        setProcessingKeys((prev) => {
          const next = new Set(prev);
          next.delete(processingKey);
          return next;
        });
      }
    },
    [addToast, handleGenerateImage, setProcessingKeys],
  );

  const handlePreviewError = React.useCallback(
    (designId: number, previewMode: GenerationPreviewMode, imageUrl: string | null) => {
      setPreviewModes((prev) => ({
        ...prev,
        [designId]: previewMode === "thumb" && imageUrl ? "raw" : "failed",
      }));
    },
    [],
  );

  const pendingGenerationDesigns = React.useMemo(
    () => designs.filter((design) => design.status === "pending" && !design.image_url),
    [designs],
  );

  const pendingDesigns = React.useMemo(
    () => designs.filter((design) => design.status === "pending" || design.status === "batch_queued"),
    [designs],
  );

  const groupedDesigns = React.useMemo<GenerationGroupEntry[]>(() => {
    const groups: Record<string, Design[]> = {};
    pendingDesigns.forEach((design) => {
      const groupKey = getDesignGroupKey(design);
      if (!groups[groupKey]) {
        groups[groupKey] = [];
      }
      groups[groupKey].push(design);
    });
    return Object.entries(groups);
  }, [pendingDesigns]);

  const conceptSummary = React.useMemo<GenerationConceptSummary>(
    () =>
      groupedDesigns.reduce(
        (acc, [, variants]) => {
          const first = variants[0];
          const state = getConceptPresentation(Number(first.brief_score || 0), first.trademark_risk).label;
          if (state === "Strong Concept") acc.strong += 1;
          else if (state === "Risk Review") acc.risk += 1;
          else acc.watch += 1;
          return acc;
        },
        { strong: 0, watch: 0, risk: 0 },
      ),
    [groupedDesigns],
  );

  const openBackgroundEditorForDesign = React.useCallback((design: Design) => {
    if (!design.image_url) {
      addToast("This design does not have an image to edit yet.", "error");
      return;
    }

    openBackgroundEditor({
      title: design.idea || `Design ${design.id}`,
      fileName: `design_${design.id}.png`,
      imageUrl: design.image_url,
      saveTarget: { type: "design", designId: design.id },
    });
  }, [addToast, openBackgroundEditor]);

  return {
    addToast,
    approvingIds,
    backgroundTasks,
    bulkImageGeneration,
    cancelGenerateAllImages,
    conceptSummary,
    copyPrompt,
    designs,
    fireWithRing,
    generationAspectRatio,
    promptMode,
    imageModel,
    getSafeVariantStyle,
    groupedDesigns,
    handleApprove,
    handleDeepClean,
    handleGenerateAllImages,
    handleGenerateImage,
    handleGenerateMoreVariant,
    handleGenerateSaferVariant,
    handlePreviewError,
    handleReject,
    loading,
    modeTimers,
    isImageGenerationActive,
    openBackgroundEditorForDesign,
    pendingDesigns,
    pendingGenerationDesigns,
    previewModes,
    processingIds,
    processingKeys,
    setDesignRefinement,
    setGenerationAspectRatio,
    setPromptMode,
    setImageModel,
    setSafeVariantStyle,
    speedMode,
  };
}

export type GenerationPageController = ReturnType<typeof useGenerationPageController>;
