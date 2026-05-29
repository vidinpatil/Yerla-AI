import React from "react";
import { useStore } from "../../store/useStore";
import { fetchWithRetry } from "../../utils/fetchWithRetry";
import { InspireAnalysisPanel } from "./InspireAnalysisPanel";
import { InspireIdeasGrid } from "./InspireIdeasGrid";
import { InspireUploadPanel } from "./InspireUploadPanel";
import {
  getDisplayedAnalysisConfidence,
  getRiskColor,
  makeInspireThumbnail,
  reconcileInspireIdeasWithDesigns,
} from "./inspireHelpers";
import { useInspireCanvasController } from "./useInspireCanvasController";

type InspireUploadPanelProps = React.ComponentProps<typeof InspireUploadPanel>;
type InspireAnalysisPanelProps = React.ComponentProps<typeof InspireAnalysisPanel>;
type InspireIdeasGridProps = React.ComponentProps<typeof InspireIdeasGrid>;

export function useInspirePageController() {
  const {
    addToast,
    addBackgroundTask,
    updateBackgroundTask,
    generationAspectRatio,
    setActiveTab,
    setGalleryFocus,
    fetchDesigns,
    fetchStats,
    fetchPublishedDesigns,
    designs,
    uploadedImage,
    setUploadedImage,
    uploadedMime,
    uploadedFileName,
    userIdea,
    setUserIdea,
    quantity,
    setQuantity,
    openBackgroundEditor,
    isAnalyzing,
    setIsAnalyzing,
    analysis,
    setAnalysis,
    ideas,
    setIdeas,
    showAnalysis,
    setShowAnalysis,
    approvedIdeaIds,
    setApprovedIdeaIds,
    resetInspire,
    setIdeaRefinement,
    handleRefineUpload,
    isRefining,
    refineMask,
    setRefineMask,
    inspireSessions,
    currentSessionId,
    addInspireSession,
    selectInspireSession,
    removeInspireSession,
    updateCurrentSessionIdeas,
  } = useStore();

  const displayedAnalysisConfidence = React.useMemo(
    () => (analysis ? getDisplayedAnalysisConfidence(analysis) : 0),
    [analysis],
  );

  const canvasController = useInspireCanvasController({
    uploadedImage,
    uploadedMime,
    analysis,
    ideasLength: ideas.length,
    refineMask,
    addToast,
    setUploadedImage,
    setAnalysis,
    setIdeas,
    setApprovedIdeaIds,
    setRefineMask,
    setShowAnalysis,
  });

  React.useEffect(() => {
    if (ideas.length === 0) return;
    setIdeas((prev) => reconcileInspireIdeasWithDesigns(prev, designs));
  }, [designs, ideas.length, setIdeas]);

  // Mirror live `ideas` state into the active session so that generated images,
  // approvals, refinements, etc. survive when the user clicks away to a previous
  // session and back. Without this, switching sessions would lose progress.
  React.useEffect(() => {
    if (!currentSessionId) return;
    if (ideas.length === 0) return;
    updateCurrentSessionIdeas(ideas);
  }, [ideas, currentSessionId, updateCurrentSessionIdeas]);

  const handleAnalyze = React.useCallback(async () => {
    if (!uploadedImage) {
      addToast("Please upload a design image first", "error");
      return;
    }

    setIsAnalyzing(true);
    // Note: do NOT wipe analysis/ideas here. The previous batch stays on screen until
    // the new one is ready; then the previous batch is preserved as a session in history.
    setApprovedIdeaIds(new Set());
    const taskId = "inspire-analyze";
    addBackgroundTask({
      id: taskId,
      name: "Inspire Analyze",
      progress: 10,
      status: "active",
      message: "Uploading reference image...",
    });

    try {
      updateBackgroundTask(taskId, {
        progress: 35,
        message: "Analyzing style, audience, and commercial signals...",
      });
      const res = await fetchWithRetry("/api/inspire/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: uploadedImage,
          mimeType: uploadedMime,
          userIdea: userIdea.trim(),
          quantity,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Analysis failed");
      }

      updateBackgroundTask(taskId, {
        progress: 75,
        message: "Generating original Inspire concepts...",
      });
      const data = await res.json();
      // Build a small (~10-20KB) thumbnail for persistence. Full base64 uploads are
      // multi-MB and would blow localStorage after a handful of sessions.
      const thumbnail = await makeInspireThumbnail(uploadedImage).catch(() => "");
      const session = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: Date.now(),
        uploadedFileName,
        uploadedThumbnail: thumbnail,
        userIdea: userIdea.trim(),
        analysis: data.analysis,
        ideas: data.ideas || [],
      };
      addInspireSession(session);
      // selectInspireSession is called inside addInspireSession via setting currentSessionId,
      // but we still need to mirror analysis + ideas into the live editing state explicitly
      // for the current render pass.
      setAnalysis(data.analysis);
      setIdeas(data.ideas || []);
      setShowAnalysis(true);
      updateBackgroundTask(taskId, {
        progress: 100,
        status: "complete",
        message: `Generated ${data.ideas?.length || 0} Inspire idea${(data.ideas?.length || 0) === 1 ? "" : "s"}.`,
      });
      addToast(`Analysis complete! Generated ${data.ideas?.length || 0} original ideas.`, "success");
    } catch (error: any) {
      updateBackgroundTask(taskId, {
        progress: 100,
        status: "error",
        message: error.message || "Inspire analysis failed.",
      });
      addToast(error.message, "error");
    } finally {
      setIsAnalyzing(false);
    }
  }, [
    addBackgroundTask,
    addInspireSession,
    addToast,
    quantity,
    setAnalysis,
    setApprovedIdeaIds,
    setIdeas,
    setIsAnalyzing,
    setShowAnalysis,
    updateBackgroundTask,
    uploadedFileName,
    uploadedImage,
    uploadedMime,
    userIdea,
  ]);

  const handleGenerateImage = React.useCallback(
    async (index: number) => {
      const idea = ideas[index];
      if (!idea) return;
      const taskId = `inspire-image-${index}`;

      setIdeas((prev) =>
        prev.map((item, ideaIndex) => (ideaIndex === index ? { ...item, isGeneratingImage: true } : item)),
      );
      addBackgroundTask({
        id: taskId,
        name: `Inspire Image: ${idea.slogan}`,
        progress: 15,
        status: "active",
        message: "Preparing reference-aware image prompt...",
      });

      try {
        updateBackgroundTask(taskId, {
          progress: 45,
          message: "Generating image from reference and buyer context...",
        });
        const res = await fetchWithRetry("/api/inspire/generate-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            idea: idea.slogan,
            niche_branch: idea.niche_branch,
            commercial_angle: idea.commercial_angle,
            secondary_commercial_angle: idea.secondary_commercial_angle,
            commercial_angle_reason: idea.commercial_angle_reason,
            buyer_hook: idea.buyer_hook,
            style: idea.style,
            visual_description: idea.visual_description,
            creative_direction: idea.creative_direction,
            style_reason: idea.style_reason,
            analysis,
            refinementText: idea.refinementText,
            userDirection: userIdea.trim(),
            referenceImageBase64: uploadedImage,
            referenceMimeType: uploadedMime,
            aspectRatio: generationAspectRatio,
          }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || "Image generation failed");
        }

        const data = await res.json();
        setIdeas((prev) =>
          prev.map((item, ideaIndex) =>
            ideaIndex === index
              ? {
                  ...item,
                  imageUrl: data.imageUrl ?? null,
                  generatedDesignId: data.designId ? Number(data.designId) : item.generatedDesignId,
                  queuedBatchJobId: data.batchJobId || null,
                  batchQueued: Boolean(data.queued),
                  isGeneratingImage: false,
                }
              : item,
          ),
        );
        updateBackgroundTask(taskId, {
          progress: 100,
          status: "complete",
          message: data.queued ? "Inspire image queued in remote batch mode." : "Inspire image generated successfully.",
        });
        addToast(data.queued ? "Image queued in batch mode. It will appear here when ready." : "Image generated!", "success");
      } catch (error: any) {
        setIdeas((prev) =>
          prev.map((item, ideaIndex) =>
            ideaIndex === index ? { ...item, isGeneratingImage: false, batchQueued: false } : item,
          ),
        );
        updateBackgroundTask(taskId, {
          progress: 100,
          status: "error",
          message: error.message || "Inspire image generation failed.",
        });
        addToast(error.message, "error");
      }
    },
    [
      addBackgroundTask,
      addToast,
      analysis,
      generationAspectRatio,
      ideas,
      setIdeas,
      updateBackgroundTask,
      uploadedImage,
      uploadedMime,
      userIdea,
    ],
  );

  const handleApproveDesign = React.useCallback(
    async (index: number) => {
      const idea = ideas[index];
      if (!idea || !idea.imageUrl || idea.savedDesignId || idea.isApproving) return;
      const taskId = `inspire-approve-${index}`;

      // Mark this specific idea as approving so the button can show a spinner.
      // Each idea has its own flag, so multiple approvals can run concurrently.
      setIdeas((prev) =>
        prev.map((item, ideaIndex) => (ideaIndex === index ? { ...item, isApproving: true } : item)),
      );

      try {
        addBackgroundTask({
          id: taskId,
          name: `Approve Inspire: ${idea.slogan}`,
          progress: 20,
          status: "active",
          message: "Running AI IP risk assessment...",
        });
        const res = await fetchWithRetry("/api/inspire/approve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            idea: idea.slogan,
            niche_branch: idea.niche_branch,
            commercial_angle: idea.commercial_angle,
            secondary_commercial_angle: idea.secondary_commercial_angle,
            commercial_angle_reason: idea.commercial_angle_reason,
            buyer_hook: idea.buyer_hook,
            designId: idea.generatedDesignId,
            style: idea.style,
            visual_description: idea.visual_description,
            creative_direction: idea.creative_direction,
            style_reason: idea.style_reason,
            imageUrl: idea.imageUrl,
            analysis,
            originality_score: idea.originality_score,
            trademark_risk: idea.trademark_risk,
            userDirection: userIdea.trim(),
          }),
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || "Failed to save to Gallery");
        }

        updateBackgroundTask(taskId, {
          progress: 70,
          message: "Saving approved design and publish metadata...",
        });
        const data = await res.json();
        setApprovedIdeaIds((prev) => new Set([...prev, index]));
        setIdeas((prev) =>
          prev.map((item, ideaIndex) =>
            ideaIndex === index
              ? { ...item, savedDesignId: Number(data.designId), isApproving: false }
              : item,
          ),
        );
        await Promise.allSettled([fetchDesigns(), fetchStats(), fetchPublishedDesigns(true)]);
        updateBackgroundTask(taskId, {
          progress: 100,
          status: "complete",
          message: "Approved and saved to Gallery.",
        });
        addToast("Design saved to Gallery! You can now push it to Printify.", "success");
      } catch (error: any) {
        setIdeas((prev) =>
          prev.map((item, ideaIndex) =>
            ideaIndex === index ? { ...item, isApproving: false } : item,
          ),
        );
        updateBackgroundTask(taskId, {
          progress: 100,
          status: "error",
          message: error.message || "Inspire approval failed.",
        });
        addToast(error.message, "error");
      }
    },
    [
      addBackgroundTask,
      addToast,
      analysis,
      fetchDesigns,
      fetchPublishedDesigns,
      fetchStats,
      ideas,
      setApprovedIdeaIds,
      setIdeas,
      updateBackgroundTask,
      userIdea,
    ],
  );

  const openGallery = React.useCallback(
    (savedDesignId?: number | null) => {
      if (savedDesignId) {
        setGalleryFocus(savedDesignId, false);
      }
      setActiveTab("gallery");
    },
    [setActiveTab, setGalleryFocus],
  );

  const openPublish = React.useCallback(
    (savedDesignId?: number | null) => {
      if (savedDesignId) {
        setGalleryFocus(savedDesignId, true);
      }
      setActiveTab("gallery");
    },
    [setActiveTab, setGalleryFocus],
  );

  const openBackgroundEditorForUpload = React.useCallback(() => {
    if (!uploadedImage) {
      addToast("Upload an image before opening the editor.", "error");
      return;
    }

    openBackgroundEditor({
      title: uploadedFileName || "Inspire Upload",
      fileName: uploadedFileName || "inspire-upload.png",
      imageBase64: uploadedImage,
      mimeType: uploadedMime,
      saveTarget: { type: "inspire-upload" },
    });
  }, [addToast, openBackgroundEditor, uploadedFileName, uploadedImage, uploadedMime]);

  const openBackgroundEditorForIdea = React.useCallback((index: number) => {
    const idea = ideas[index];
    if (!idea?.imageUrl) {
      addToast("Generate an image before opening the editor.", "error");
      return;
    }

    const designId = Number(idea.savedDesignId || idea.generatedDesignId || 0);
    openBackgroundEditor({
      title: idea.slogan || `Inspire Idea ${index + 1}`,
      fileName: `inspire_${index + 1}.png`,
      imageUrl: idea.imageUrl,
      saveTarget: designId > 0 ? { type: "design", designId } : { type: "download-only" },
    });
  }, [addToast, ideas, openBackgroundEditor]);

  const uploadPanelProps: InspireUploadPanelProps = {
    fileInputRef: canvasController.fileInputRef,
    canvasRef: canvasController.canvasRef,
    uploadedImage,
    uploadedMime,
    uploadedFileName,
    isDragging: canvasController.isDragging,
    setIsDragging: (value) => canvasController.setIsDragging(value),
    handleDrop: canvasController.handleDrop,
    handleFileInput: canvasController.handleFileInput,
    openFileDialog: canvasController.openFileDialog,
    resetInspire,
    clearCanvas: canvasController.clearCanvas,
    startDrawing: canvasController.startDrawing,
    draw: canvasController.draw,
    stopDrawing: canvasController.stopDrawing,
    activeTool: canvasController.activeTool,
    setActiveTool: (value) => canvasController.setActiveTool(value),
    drawMode: canvasController.drawMode,
    setDrawMode: (value) => canvasController.setDrawMode(value),
    brushSize: canvasController.brushSize,
    setBrushSize: (value) => canvasController.setBrushSize(value),
    userIdea,
    setUserIdea,
    quantity,
    setQuantity,
    onOpenBackgroundEditor: openBackgroundEditorForUpload,
    handleAnalyze,
    handleRefineUpload,
    isAnalyzing,
    isRefining,
  };

  const analysisPanelProps: InspireAnalysisPanelProps = {
    analysis,
    showAnalysis,
    setShowAnalysis,
    displayedAnalysisConfidence,
    ideasLength: ideas.length,
    handleAnalyze,
    isAnalyzing,
  };

  const ideasGridProps: InspireIdeasGridProps = {
    ideas,
    approvedIdeaIds,
    riskColor: getRiskColor,
    onGenerateImage: handleGenerateImage,
    onApproveDesign: handleApproveDesign,
    onSetIdeaRefinement: setIdeaRefinement,
    onOpenGallery: openGallery,
    onOpenPublish: openPublish,
    onOpenBackgroundEditor: openBackgroundEditorForIdea,
  };

  // History strip props — passed to the new InspireSessionsHistory component.
  const sessionsHistoryProps = {
    sessions: inspireSessions,
    currentSessionId,
    onSelect: selectInspireSession,
    onRemove: removeInspireSession,
  };

  return {
    analysisPanelProps,
    ideasGridProps,
    // Don't show "empty state" if we have prior sessions to surface.
    showEmptyState: !uploadedImage && !isAnalyzing && ideas.length === 0 && inspireSessions.length === 0,
    uploadPanelProps,
    sessionsHistoryProps,
  };
}

export type InspirePageController = ReturnType<typeof useInspirePageController>;
