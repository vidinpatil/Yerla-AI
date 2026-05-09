import React from "react";
import { useStore } from "../../store/useStore";
import type { Design, PrintifyPreflight, PrintifySeoOverrideMap, SeoContent, SeoPreview } from "../../types";
import { getPrintifyPreflight, getPrintifySeoPreview } from "../../services/api";
import { getConceptPresentation } from "../../utils/marketUi";
import { getApprovedConceptSummary } from "./galleryHelpers";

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
  } = useStore();

  const [selectedDesign, setSelectedDesign] = React.useState<Design | null>(null);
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
    setSafeVariantStyle(selectedDesign?.style || "");
  }, [selectedDesign?.id, selectedDesign?.style]);

  React.useEffect(() => {
    if (selectedDesign) {
      incrementActiveModals();
      return () => decrementActiveModals();
    }
  }, [selectedDesign, incrementActiveModals, decrementActiveModals]);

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
    },
    filteredDesigns,
    gridProps: {
      designs: filteredDesigns,
      printifyJobs,
      publishingIds,
      printifyConfig,
      modeTimers,
      onSelectDesign: selectDesign,
      onDownloadDesign: downloadDesign,
      onOpenPublishPreflight: openPublishPreflightWithRing,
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
      onLoadMore: loadMorePublished,
      onSelectDesign: selectDesign,
    },
  };
}

export type GalleryPageController = ReturnType<typeof useGalleryPageController>;
