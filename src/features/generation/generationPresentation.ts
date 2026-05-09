import type { CSSProperties } from "react";
import type { Design } from "../../types";

export type GenerationPreviewMode = "thumb" | "raw" | "failed";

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
  backgroundColor: "#f5f5f4",
  backgroundImage:
    "linear-gradient(45deg, rgba(24,24,27,0.06) 25%, transparent 25%), linear-gradient(-45deg, rgba(24,24,27,0.06) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(24,24,27,0.06) 75%), linear-gradient(-45deg, transparent 75%, rgba(24,24,27,0.06) 75%)",
  backgroundSize: "24px 24px",
  backgroundPosition: "0 0, 0 12px, 12px -12px, -12px 0px",
};

export const getDesignGroupKey = (design: Design) =>
  [
    design.idea?.trim().toLowerCase() || "",
    design.niche_branch?.trim().toLowerCase() || design.niche?.trim().toLowerCase() || "",
    design.commercial_angle?.trim().toLowerCase() || "",
    design.creative_direction?.trim().toLowerCase() || "",
  ].join("::");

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
