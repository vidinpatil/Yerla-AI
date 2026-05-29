export function getDisplayedAnalysisConfidence(analysis: any) {
  const raw = Number(analysis?.confidence);
  if (Number.isFinite(raw)) {
    if (raw > 1 && raw <= 10) return Math.max(0, Math.min(1, raw / 10));
    if (raw > 10 && raw <= 100) return Math.max(0, Math.min(1, raw / 100));
    return Math.max(0, Math.min(1, raw));
  }

  const completenessChecks = [
    String(analysis?.visual_style || "").trim(),
    String(analysis?.composition_layout || "").trim(),
    String(analysis?.buyer_persona || "").trim(),
    String(analysis?.niche || "").trim(),
    String(analysis?.sell_reason || "").trim(),
    Array.isArray(analysis?.color_palette) && analysis.color_palette.length > 0 ? "palette" : "",
  ];
  const completeness = completenessChecks.filter(Boolean).length / completenessChecks.length;
  return Math.max(0, Math.min(1, 0.35 + (completeness * 0.45)));
}

export function getRiskColor(risk: string) {
  if (risk === "Low") return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
  if (risk === "Medium") return "bg-yellow-500/10 text-yellow-400 border-yellow-500/20";
  return "bg-red-500/10 text-red-400 border-red-500/20";
}

// Resize a base64 image down to a small square thumbnail for persistence in localStorage.
// localStorage caps ~5-10MB per origin, so storing full-size base64 uploads would blow that
// after ~5 sessions. A 240×240 JPEG thumbnail at quality 0.78 is typically 8-25 KB — fine
// to keep dozens of sessions in history. Returns "" on failure so callers can fall back
// to displaying just the filename.
export async function makeInspireThumbnail(
  base64DataUrl: string,
  maxDim = 240,
): Promise<string> {
  if (!base64DataUrl) return "";

  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.onload = () => {
        try {
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || maxDim) * scale));
          const h = Math.max(1, Math.round((img.height || maxDim) * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) return resolve("");
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        } catch {
          resolve("");
        }
      };
      img.onerror = () => resolve("");
      const src = base64DataUrl.startsWith("data:")
        ? base64DataUrl
        : `data:image/png;base64,${base64DataUrl}`;
      img.src = src;
    } catch {
      resolve("");
    }
  });
}

export function reconcileInspireIdeasWithDesigns(ideas: any[], designs: any[]) {
  let changed = false;

  const nextIdeas = ideas.map((idea) => {
    const generatedDesignId = Number(idea?.generatedDesignId || 0);
    if (!generatedDesignId) return idea;

    const design = designs.find((item) => Number(item?.id) === generatedDesignId);
    if (!design) return idea;

    if (design.image_url && design.image_url !== idea.imageUrl) {
      changed = true;
      return {
        ...idea,
        imageUrl: design.image_url,
        batchQueued: false,
        isGeneratingImage: false,
      };
    }

    if (idea.batchQueued && design.status !== 'batch_queued') {
      changed = true;
      return {
        ...idea,
        batchQueued: false,
        isGeneratingImage: false,
      };
    }

    return idea;
  });

  return changed ? nextIdeas : ideas;
}
