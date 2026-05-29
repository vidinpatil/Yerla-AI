import type { CSSProperties } from "react";
import type { Design } from "../../types";

export type GenerationPreviewMode = "thumb" | "raw" | "failed";
export type GenerationPreviewSurfaceMode = "light" | "grey" | "dark" | "white" | "black";
export const GENERATION_PREVIEW_SURFACE_STORAGE_KEY = "yerla.generation.previewSurfaceModes";

export type GenerationConceptSummary = {
  strong: number;
  watch: number;
  risk: number;
};

type ImageQualityPresentation = {
  label: string;
  chipClass: string;
  summary: string;
};

export const getThumbUrl = (url: string | null) => {
  if (!url) return "";
  if (url.startsWith("http")) return url;
  return `/api/thumbnails?url=${encodeURIComponent(url)}`;
};

export const previewSurfaceStyle: CSSProperties = {
  backgroundColor: "#14151a",
  backgroundImage:
    "linear-gradient(45deg, rgba(255,255,255,0.055) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.055) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.055) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.055) 75%)",
  backgroundSize: "18px 18px",
  backgroundPosition: "0 0, 0 9px, 9px -9px, -9px 0",
};

export function getGenerationPreviewSurfaceStyle(
  mode: GenerationPreviewSurfaceMode = "dark",
): CSSProperties {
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
  if (mode === "grey") {
    return {
      backgroundColor: "#2b2f35",
      backgroundImage:
        "linear-gradient(45deg, rgba(255,255,255,0.06) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.06) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.06) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.06) 75%)",
      backgroundSize: "22px 22px",
      backgroundPosition: "0 0, 0 11px, 11px -11px, -11px 0px",
    };
  }
  return previewSurfaceStyle;
}

export const getDesignGroupKey = (design: Design) =>
  [
    design.idea?.trim().toLowerCase() || "",
    design.niche_branch?.trim().toLowerCase() || design.niche?.trim().toLowerCase() || "",
    design.commercial_angle?.trim().toLowerCase() || "",
    design.creative_direction?.trim().toLowerCase() || "",
  ].join("::");

export const isManualUploadedDesign = (design: Design) =>
  design.keyword_id == null
  && String(design.style || "").trim().toLowerCase() === "manual upload";

export const getImageQualityPresentation = (design: Design): ImageQualityPresentation | null => {
  const state = design.image_quality_state;
  if (state === "weak_review") {
    return {
      label: "Weak Review",
      chipClass: "bg-amber-500/10 text-amber-300 border-amber-500/20",
      summary: design.image_quality_review?.reasons?.[0] || "Generated image needs manual visual review before publish.",
    };
  }
  if (state === "broken") {
    return {
      label: "Broken",
      chipClass: "bg-red-500/10 text-red-300 border-red-500/20",
      summary: design.image_quality_review?.reasons?.[0] || "Generated image failed the merch quality gate.",
    };
  }
  if (state === "ready") {
    return {
      label: "Quality Ready",
      chipClass: "bg-cyan-500/10 text-cyan-300 border-cyan-500/20",
      summary: "Image passed the current merch quality gate.",
    };
  }
  return null;
};
