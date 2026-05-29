import type { CSSProperties } from "react";
import type { Design } from "../../types";
import { getConceptPresentation } from "../../utils/marketUi";

export type GalleryPreviewSurfaceMode = "light" | "grey" | "dark" | "white" | "black";
export const GALLERY_PREVIEW_SURFACE_STORAGE_KEY = "yerla.gallery.previewSurfaceModes";

export function getPreviewSurfaceStyle(mode: GalleryPreviewSurfaceMode = "grey"): CSSProperties {
  if (mode === "white") {
    return { backgroundColor: "#ffffff" };
  }
  if (mode === "black") {
    return { backgroundColor: "#000000" };
  }
  if (mode === "light") {
    return {
      backgroundColor: "#d9dde3",
      backgroundImage:
        "linear-gradient(45deg, rgba(255,255,255,0.22) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.22) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.22) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.22) 75%)",
      backgroundSize: "22px 22px",
      backgroundPosition: "0 0, 0 11px, 11px -11px, -11px 0px",
    };
  }
  if (mode === "dark") {
    return {
      backgroundColor: "#1e2228",
      backgroundImage:
        "linear-gradient(45deg, rgba(255,255,255,0.045) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.045) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.045) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.045) 75%)",
      backgroundSize: "22px 22px",
      backgroundPosition: "0 0, 0 11px, 11px -11px, -11px 0px",
    };
  }

  return {
    backgroundColor: "#2b2f35",
    backgroundImage:
      "linear-gradient(45deg, rgba(255,255,255,0.06) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.06) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.06) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.06) 75%)",
    backgroundSize: "22px 22px",
    backgroundPosition: "0 0, 0 11px, 11px -11px, -11px 0px",
  };
}

export const getThumbUrl = (url: string | null) => {
  if (!url) return "";
  if (url.startsWith("http")) return url;
  return `/api/thumbnails?url=${encodeURIComponent(url)}`;
};

export function getImageQualityPresentation(design: Design) {
  if (design.image_quality_state === "weak_review") {
    return {
      label: "Weak Review",
      chipClass: "bg-amber-500/10 text-amber-300 border-amber-500/20",
      summary: design.image_quality_review?.reasons?.[0] || "Approved manually, but the image was flagged for extra visual review.",
    };
  }
  if (design.image_quality_state === "broken") {
    return {
      label: "Broken",
      chipClass: "bg-red-500/10 text-red-300 border-red-500/20",
      summary: design.image_quality_review?.reasons?.[0] || "This image failed the merch quality gate.",
    };
  }
  if (design.image_quality_state === "ready") {
    return {
      label: "Quality Ready",
      chipClass: "bg-cyan-500/10 text-cyan-300 border-cyan-500/20",
      summary: "This image passed the current merch quality gate.",
    };
  }
  return null;
}

export function getGalleryDetailImageState(design: Design, previewFailed = false) {
  const hasImage = Boolean(design.image_url);
  const qualityReason = design.image_quality_review?.reasons?.[0] || null;
  const isBroken = design.image_quality_state === "broken";

  if (hasImage && !previewFailed) {
    return {
      showImage: true,
      title: "",
      detail: "",
      canDownload: true,
      canOpenBackgroundEditor: true,
      canPublish: !isBroken,
    };
  }

  if (!hasImage && isBroken) {
    return {
      showImage: false,
      title: "Image generation failed",
      detail: qualityReason || "This design does not currently have a usable generated image.",
      canDownload: false,
      canOpenBackgroundEditor: false,
      canPublish: false,
    };
  }

  if (!hasImage) {
    return {
      showImage: false,
      title: "No image available",
      detail: "This design does not have a generated image yet.",
      canDownload: false,
      canOpenBackgroundEditor: false,
      canPublish: false,
    };
  }

  return {
    showImage: false,
    title: "Preview unavailable",
    detail: qualityReason || "The browser could not load this image preview. You can still download the PNG or retry later.",
    canDownload: true,
    canOpenBackgroundEditor: true,
    canPublish: !isBroken,
  };
}

export function getApprovedConceptSummary(designs: Design[]) {
  return designs.reduce(
    (acc, design) => {
      const state = getConceptPresentation(Number(design.brief_score || 0), design.trademark_risk).label;
      if (state === "Strong Concept") acc.strong += 1;
      else if (state === "Risk Review") acc.risk += 1;
      else acc.watch += 1;
      return acc;
    },
    { strong: 0, watch: 0, risk: 0 },
  );
}

export function getPublishStepLabel(status: string) {
  const stepLabel: Record<string, string> = {
    processing: "Starting...",
    generating_seo: "Writing SEO...",
    uploading_image: "Uploading...",
    creating_products: "Creating drafts...",
  };

  return stepLabel[status] || "Publishing...";
}
