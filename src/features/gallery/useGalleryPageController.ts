import React from "react";
import { useStore } from "../../store/useStore";
import type { Design, PrintifyPreflight, PrintifySeoOverrideMap, SeoContent, SeoPreview } from "../../types";
import { getPrintifyPreflight, getPrintifySeoPreview } from "../../services/api";
import { fetchWithRetry } from "../../utils/fetchWithRetry";
import { getConceptPresentation } from "../../utils/marketUi";
import {
  GALLERY_PREVIEW_SURFACE_STORAGE_KEY,
  getApprovedConceptSummary,
  type GalleryPreviewSurfaceMode,
} from "./galleryHelpers";

type SeoDraftEditor = {
  title: string;
  description: string;
  bulletPointsText: string;
  tagsText: string;
  dirty?: boolean;
};

function buildSeoDraftEditor(seo: SeoContent): SeoDraftEditor {
  return {
    title: seo.title || "",
    description: seo.description || "",
    bulletPointsText: (seo.bullet_points || []).join("\n"),
    tagsText: (seo.tags || []).join(", "),
    dirty: false,
  };
}

function splitBulletPoints(value: string) {
  return String(value || "")
    .split(/\n+/)
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function splitTags(value: string) {
  return String(value || "")
    .split(/[\n,;|]+/)
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function buildSeoOverrideKey(template: { id?: number; storeId?: number | null }) {
  return `${Number(template.storeId || 0)}:${Number(template.id || 0)}`;
}

export function useGalleryPageController() {
  const {
    designs,
    printifyJobs,
    publishingIds,
    printifyConfig,
    modeTimers,
    fireWithRing,
    handlePublishToPrintify,
    handleDownloadDesign,
    handleGenerateSaferVariant,
    addToast,
    openBackgroundEditor,
    processingKeys,
    processingIds,
    galleryFocusDesignId,
    galleryFocusPublish,
    setGalleryFocus,
    incrementActiveModals,
    decrementActiveModals,
    publishedDesigns,
    hasMorePublished,
    fetchPublishedDesigns,
    fetchDesigns,
    fetchStats,
  } = useStore();

  const [selectedDesign, setSelectedDesign] = React.useState<Design | null>(null);
  const [previewSurfaceModes, setPreviewSurfaceModes] = React.useState<Record<number, GalleryPreviewSurfaceMode>>({});
  const [safeVariantStyle, setSafeVariantStyle] = React.useState("");
  const [publishTarget, setPublishTarget] = React.useState<Design | null>(null);
  const [publishPreflight, setPublishPreflight] = React.useState<PrintifyPreflight | null>(null);
  const [loadingPreflight, setLoadingPreflight] = React.useState(false);
  const [confirmingPublish, setConfirmingPublish] = React.useState(false);
  const [selectedPublishStoreIds, setSelectedPublishStoreIds] = React.useState<number[]>([]);
  const [selectedPublishTemplateIds, setSelectedPublishTemplateIds] = React.useState<number[]>([]);
  const [seoPreviewState, setSeoPreviewState] = React.useState<Record<number, {
    loading: boolean;
    error?: string;
    preview?: SeoPreview;
    draft?: SeoDraftEditor;
  }>>({});

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(GALLERY_PREVIEW_SURFACE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, GalleryPreviewSurfaceMode>;
      const next: Record<number, GalleryPreviewSurfaceMode> = {};
      for (const [key, value] of Object.entries(parsed)) {
        if (value === "light" || value === "grey" || value === "dark" || value === "white" || value === "black") {
          const id = Number(key);
          if (Number.isFinite(id) && id > 0) next[id] = value;
        }
      }
      setPreviewSurfaceModes(next);
    } catch {
      // Ignore malformed persisted preview state.
    }
  }, []);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(GALLERY_PREVIEW_SURFACE_STORAGE_KEY, JSON.stringify(previewSurfaceModes));
    } catch {
      // Ignore persistence failures.
    }
  }, [previewSurfaceModes]);

  React.useEffect(() => {
    setSafeVariantStyle(selectedDesign?.style || "");
  }, [selectedDesign?.id, selectedDesign?.style]);

  React.useEffect(() => {
    if (selectedDesign) {
      incrementActiveModals();
      return () => decrementActiveModals();
    }
  }, [selectedDesign, incrementActiveModals, decrementActiveModals]);

  React.useEffect(() => {
    if (!selectedDesign) return;
    const refreshed = designs.find((design) => design.id === selectedDesign.id);
    if (refreshed && refreshed !== selectedDesign) {
      setSelectedDesign(refreshed);
    }
  }, [designs, selectedDesign]);

  const openPublishPreflight = React.useCallback(
    async (design: Design) => {
      setPublishTarget(design);
      setPublishPreflight(null);
      setSelectedPublishStoreIds([]);
      setSelectedPublishTemplateIds([]);
      setSeoPreviewState({});
      setLoadingPreflight(true);

      try {
        const data = await getPrintifyPreflight(design.id);
        setPublishPreflight(data);
        const publishableTemplates = (data.templates || []).filter((template) => template.publishable !== false);
        const storeIds = Array.from(
          new Set(
            publishableTemplates
              .map((template) => Number(template.storeId || 0))
              .filter((id) => id > 0),
          ),
        );
        const templateIds = publishableTemplates.map((template) => Number(template.id)).filter((id) => id > 0);
        setSelectedPublishStoreIds(storeIds);
        setSelectedPublishTemplateIds(templateIds);
      } catch (error: any) {
        addToast(error.message || "Preflight check failed", "error");
        setPublishTarget(null);
      } finally {
        setLoadingPreflight(false);
      }
    },
    [addToast],
  );

  React.useEffect(() => {
    if (!galleryFocusDesignId) return;
    const focusedDesign = designs.find((design) => design.id === galleryFocusDesignId);
    if (!focusedDesign) return;

    if (galleryFocusPublish) {
      void openPublishPreflight(focusedDesign);
    } else {
      setSelectedDesign(focusedDesign);
    }

    setGalleryFocus(null, false);
  }, [designs, galleryFocusDesignId, galleryFocusPublish, openPublishPreflight, setGalleryFocus]);

  const filteredDesigns = React.useMemo(
    () => designs.filter((design) => design.status === "approved" && design.image_url),
    [designs],
  );

  const selectedDesignState = React.useMemo(
    () =>
      selectedDesign ? getConceptPresentation(Number(selectedDesign.brief_score || 0), selectedDesign.trademark_risk) : null,
    [selectedDesign],
  );

  const approvedConceptSummary = React.useMemo(
    () => getApprovedConceptSummary(filteredDesigns),
    [filteredDesigns],
  );

  const openPublishPreflightWithRing = React.useCallback(
    (design: Design) => {
      fireWithRing(`publish_${design.id}`, () => {
        void openPublishPreflight(design);
      });
    },
    [fireWithRing, openPublishPreflight],
  );

  const selectDesign = React.useCallback((design: Design) => {
    setSelectedDesign(design);
  }, []);

  const setPreviewSurfaceModeForDesign = React.useCallback((designId: number, mode: GalleryPreviewSurfaceMode) => {
    setPreviewSurfaceModes((prev) => {
      if (prev[designId] === mode) return prev;
      return { ...prev, [designId]: mode };
    });
  }, []);

  const downloadDesign = React.useCallback(
    (design: Design) => {
      void handleDownloadDesign(design);
    },
    [handleDownloadDesign],
  );

  const loadMorePublished = React.useCallback(() => {
    void fetchPublishedDesigns(false);
  }, [fetchPublishedDesigns]);

  const togglePublishStore = React.useCallback(
    (storeId: number) => {
      setSelectedPublishStoreIds((prev) => {
        const willEnable = !prev.includes(storeId);
        const next = prev.includes(storeId) ? prev.filter((id) => id !== storeId) : [...prev, storeId];
        const nextStoreTemplateIds = (publishPreflight?.templates || [])
          .filter((template) => next.includes(Number(template.storeId || 0)) && template.publishable !== false)
          .map((template) => Number(template.id));
        const allowedTemplateIds = new Set(nextStoreTemplateIds);

        setSelectedPublishTemplateIds((current) => {
          const filtered = current.filter((id) => allowedTemplateIds.has(id));
          if (!willEnable) return filtered;
          return Array.from(new Set([...filtered, ...nextStoreTemplateIds]));
        });

        return next;
      });
    },
    [publishPreflight],
  );

  const togglePublishTemplate = React.useCallback((templateId: number) => {
    const template = (publishPreflight?.templates || []).find((entry) => Number(entry.id) === Number(templateId));
    if (template && template.publishable === false) return;
    setSelectedPublishTemplateIds((prev) =>
      prev.includes(templateId) ? prev.filter((id) => id !== templateId) : [...prev, templateId],
    );
  }, [publishPreflight]);

  const resetPublishSelection = React.useCallback(() => {
    const templates = publishPreflight?.templates || [];
    const publishableTemplates = templates.filter((template) => template.publishable !== false);
    setSelectedPublishStoreIds(
      Array.from(new Set(publishableTemplates.map((template) => Number(template.storeId || 0)).filter((id) => id > 0))),
    );
    setSelectedPublishTemplateIds(publishableTemplates.map((template) => Number(template.id)).filter((id) => id > 0));
  }, [publishPreflight]);

  const closePublishPreflight = React.useCallback(() => {
    setPublishTarget(null);
    setPublishPreflight(null);
    setSelectedPublishStoreIds([]);
    setSelectedPublishTemplateIds([]);
    setSeoPreviewState({});
  }, []);

  const confirmPublish = React.useCallback(async () => {
    if (!publishTarget) return;
    setConfirmingPublish(true);

    try {
      const seoOverrides: PrintifySeoOverrideMap = {};
      for (const template of publishPreflight?.templates || []) {
        const templateId = Number(template.id);
        if (!selectedPublishTemplateIds.includes(templateId) || template.publishable === false) continue;
        const draft = seoPreviewState[templateId]?.draft;
        if (!draft) continue;
        seoOverrides[buildSeoOverrideKey(template)] = {
          title: draft.title,
          description: draft.description,
          bullet_points: splitBulletPoints(draft.bulletPointsText),
          tags: splitTags(draft.tagsText),
        };
      }

      const queued = await handlePublishToPrintify(publishTarget, {
        storeIds: selectedPublishStoreIds,
        templateIds: selectedPublishTemplateIds,
        seoOverrides,
      });
      if (!queued) return;
      setPublishTarget(null);
      setPublishPreflight(null);
      setSelectedPublishStoreIds([]);
      setSelectedPublishTemplateIds([]);
      setSeoPreviewState({});
    } finally {
      setConfirmingPublish(false);
    }
  }, [handlePublishToPrintify, publishPreflight, publishTarget, selectedPublishStoreIds, selectedPublishTemplateIds, seoPreviewState]);

  const previewTemplateSeo = React.useCallback(async (templateId: number) => {
    if (!publishTarget) return;
    const template = (publishPreflight?.templates || []).find((entry) => Number(entry.id) === Number(templateId));
    if (!template) return;

    setSeoPreviewState((prev) => ({
      ...prev,
      [templateId]: {
        ...(prev[templateId] || {}),
        loading: true,
        error: "",
      },
    }));

    try {
      const preview = await getPrintifySeoPreview(publishTarget.id, {
        templateId,
        storeId: template.storeId || null,
      });
      setSeoPreviewState((prev) => ({
        ...prev,
        [templateId]: { loading: false, preview, draft: buildSeoDraftEditor(preview.seo) },
      }));
    } catch (error: any) {
      setSeoPreviewState((prev) => ({
        ...prev,
        [templateId]: { loading: false, error: error.message || "SEO preview failed" },
      }));
      addToast(error.message || "SEO preview failed", "error");
    }
  }, [addToast, publishPreflight, publishTarget]);

  const updateSeoDraft = React.useCallback((templateId: number, field: keyof Omit<SeoDraftEditor, "dirty">, value: string) => {
    setSeoPreviewState((prev) => {
      const current = prev[templateId];
      if (!current?.draft) return prev;
      return {
        ...prev,
        [templateId]: {
          ...current,
          draft: {
            ...current.draft,
            [field]: value,
            dirty: true,
          },
        },
      };
    });
  }, []);

  const closeSelectedDesign = React.useCallback(() => {
    setSelectedDesign(null);
  }, []);

  const [deletingDesignId, setDeletingDesignId] = React.useState<number | null>(null);
  // The delete-confirm dialog is in-app (GalleryDeleteConfirmDialog), styled to
  // match the rest of the UI. We track its open state here so the modal can render
  // unconditionally and animate cleanly. Native window.confirm() is avoided so the
  // visual flow stays consistent and Tauri builds get a fully in-app dialog.
  const [deleteConfirmOpen, setDeleteConfirmOpen] = React.useState(false);

  // Opens the in-app confirmation dialog. The actual destructive call only fires
  // when the user clicks "Yes, Delete" inside the dialog (which calls confirmDeleteSelectedDesign).
  const requestDeleteSelectedDesign = React.useCallback(() => {
    if (!selectedDesign) return;
    setDeleteConfirmOpen(true);
  }, [selectedDesign]);

  const cancelDeleteSelectedDesign = React.useCallback(() => {
    if (deletingDesignId !== null) return; // Don't allow cancel mid-flight.
    setDeleteConfirmOpen(false);
  }, [deletingDesignId]);

  // Hard-delete: removes the DB row, the image file on disk, related printify_jobs
  // + batch_image_jobs, and any cached SEO preview for this design. Backend refuses
  // if a publish job is currently active — message surfaced to the user via toast.
  const confirmDeleteSelectedDesign = React.useCallback(async () => {
    if (!selectedDesign) return;
    const designId = Number(selectedDesign.id);
    if (!Number.isFinite(designId) || designId <= 0) return;

    setDeletingDesignId(designId);
    try {
      const res = await fetchWithRetry(`/api/designs/${designId}`, { method: "DELETE" });
      if (!res.ok) {
        let message = "Failed to delete design";
        try {
          const body = await res.json();
          message = body?.error || message;
        } catch {}
        throw new Error(message);
      }
      addToast("Design deleted.", "success");
      setDeleteConfirmOpen(false);
      setSelectedDesign(null);
      await Promise.all([fetchDesigns(), fetchPublishedDesigns(true), fetchStats()]);
    } catch (error: any) {
      addToast(error?.message || "Could not delete design", "error");
    } finally {
      setDeletingDesignId(null);
    }
  }, [addToast, fetchDesigns, fetchPublishedDesigns, fetchStats, selectedDesign]);

  const downloadSelectedDesign = React.useCallback(() => {
    if (!selectedDesign) return;
    void handleDownloadDesign(selectedDesign);
  }, [handleDownloadDesign, selectedDesign]);

  const openBackgroundEditorForSelectedDesign = React.useCallback(() => {
    if (!selectedDesign) return;
    if (!selectedDesign.image_url) {
      addToast("This design does not have an image to edit yet.", "error");
      return;
    }
    openBackgroundEditor({
      title: selectedDesign.idea || `Design ${selectedDesign.id}`,
      fileName: `approved_design_${selectedDesign.id}.png`,
      imageUrl: selectedDesign.image_url,
      saveTarget: { type: "approved-design", designId: selectedDesign.id },
    });
  }, [addToast, openBackgroundEditor, selectedDesign]);

  const openSelectedDesignPublish = React.useCallback(() => {
    if (!selectedDesign) return;
    void openPublishPreflight(selectedDesign);
  }, [openPublishPreflight, selectedDesign]);

  const generateSaferVariantForSelectedDesign = React.useCallback(() => {
    if (!selectedDesign) return;
    void handleGenerateSaferVariant(selectedDesign, safeVariantStyle || selectedDesign.style);
  }, [handleGenerateSaferVariant, safeVariantStyle, selectedDesign]);

  return {
    approvedConceptSummary,
    confirmPublish,
    confirmingPublish,
    detailModalProps: {
      selectedDesign,
      selectedDesignState,
      safeVariantStyle,
      setSafeVariantStyle,
      processingKeys,
      processingIds,
      publishingIds,
      printifyConfig,
      onClose: closeSelectedDesign,
      onDownload: downloadSelectedDesign,
      onOpenBackgroundEditor: openBackgroundEditorForSelectedDesign,
      onOpenPublish: openSelectedDesignPublish,
      onGenerateSaferVariant: generateSaferVariantForSelectedDesign,
      onDeleteDesign: requestDeleteSelectedDesign,
      isDeleting: deletingDesignId !== null && deletingDesignId === selectedDesign?.id,
      previewSurfaceMode: selectedDesign ? (previewSurfaceModes[selectedDesign.id] || "grey") : "grey",
      onPreviewSurfaceModeChange: (mode: GalleryPreviewSurfaceMode) => {
        if (!selectedDesign) return;
        setPreviewSurfaceModeForDesign(selectedDesign.id, mode);
      },
    },
    filteredDesigns,
    gridProps: {
      designs: filteredDesigns,
      printifyJobs,
      publishingIds,
      printifyConfig,
      modeTimers,
      previewSurfaceModes,
      onSelectDesign: selectDesign,
      onDownloadDesign: downloadDesign,
      onOpenPublishPreflight: openPublishPreflightWithRing,
    },
    deleteConfirmProps: {
      isOpen: deleteConfirmOpen,
      designName: String(selectedDesign?.idea || `Design ${selectedDesign?.id || ""}`),
      isDeleting: deletingDesignId !== null && deletingDesignId === selectedDesign?.id,
      onConfirm: confirmDeleteSelectedDesign,
      onCancel: cancelDeleteSelectedDesign,
    },
    hasMorePublished,
    loadingPreflight,
    publishModalProps: {
      publishTarget,
      publishPreflight,
      loadingPreflight,
      confirmingPublish,
      selectedStoreIds: selectedPublishStoreIds,
      selectedTemplateIds: selectedPublishTemplateIds,
      seoPreviewState,
      onToggleStore: togglePublishStore,
      onToggleTemplate: togglePublishTemplate,
      onResetSelection: resetPublishSelection,
      onPreviewSeo: previewTemplateSeo,
      onSeoDraftChange: updateSeoDraft,
      onClose: closePublishPreflight,
      onConfirm: confirmPublish,
    },
    publishedHistoryProps: {
      publishedDesigns,
      hasMorePublished,
      previewSurfaceModes,
      onLoadMore: loadMorePublished,
      onSelectDesign: selectDesign,
    },
  };
}

export type GalleryPageController = ReturnType<typeof useGalleryPageController>;
