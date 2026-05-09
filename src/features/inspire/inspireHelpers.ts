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
