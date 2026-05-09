import { LoaderCircle } from "lucide-react";
import { RingTimer } from "../../components/RingTimer";
import { getCommercialAngleShortLabel } from "../../constants/commercialAngles";
import { getConceptPresentation } from "../../utils/marketUi";
import { GenerationVariantCard } from "./GenerationVariantCard";
import type { GenerationPageController } from "./useGenerationPageController";

type GenerationDesignGroupsProps = {
  controller: GenerationPageController;
};

export function GenerationDesignGroups({ controller }: GenerationDesignGroupsProps) {
  const {
    fireWithRing,
    groupedDesigns,
    handleGenerateMoreVariant,
    isImageGenerationActive,
    modeTimers,
    processingKeys,
  } = controller;

  return (
    <div className="flex flex-col gap-4">
      {groupedDesigns.map(([groupKey, variants]) => {
        const first = variants[0];
        const ipScore = first.originality_score > 1 ? first.originality_score : first.originality_score * 100;
        const ipColor = ipScore >= 85 ? "text-emerald-400" : ipScore >= 70 ? "text-yellow-400" : "text-red-400";
        const riskColor =
          first.trademark_risk === "Low"
            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
            : first.trademark_risk === "Medium"
              ? "bg-orange-500/10 text-orange-400 border-orange-500/20"
              : "bg-red-500/10 text-red-400 border-red-500/20";
        const anyGenerating = variants.some((design) => isImageGenerationActive(design));
        const variantProcessingKey = `variant-create-${first.id}`;
        const isCreatingVariant = processingKeys.has(variantProcessingKey);
        const variantTimerKey = `variant_${first.id}`;
        const designState = getConceptPresentation(Number(first.brief_score || 0), first.trademark_risk);

        return (
          <div
            key={groupKey}
            className={`glass spring-card rounded-2xl border p-5 flex gap-5 items-start ${designState.cardClass}`}
          >
            <div className="shrink-0 flex flex-col gap-2" style={{ width: "220px", minWidth: "220px" }}>
              <div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wider ${designState.chipClass}`}
                  >
                    {designState.label}
                  </span>
                  {first.branch_family && (
                    <span className="text-[10px] font-bold text-violet-300 bg-violet-500/10 border border-violet-500/20 px-2 py-0.5 rounded-full tracking-wider">
                      {first.branch_family}
                    </span>
                  )}
                  {first.commercial_angle && (
                    <span className="text-[10px] font-bold text-blue-300 bg-blue-500/10 border border-blue-500/20 px-2 py-0.5 rounded-full uppercase tracking-wider">
                      {getCommercialAngleShortLabel(first.commercial_angle)}
                    </span>
                  )}
                  {first.niche_branch && first.niche_branch !== first.niche && (
                    <span className="text-[10px] font-bold text-zinc-300 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full tracking-wider">
                      {first.niche_branch}
                    </span>
                  )}
                  {first.creative_direction && (
                    <span className="text-[10px] font-bold text-cyan-300 bg-cyan-500/10 border border-cyan-500/20 px-2 py-0.5 rounded-full uppercase tracking-wider">
                      {first.creative_direction}
                    </span>
                  )}
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wider ${riskColor}`}>
                    AI Risk: {first.trademark_risk}
                  </span>
                  <span className={`text-[10px] font-bold ${ipColor}`}>IP {ipScore.toFixed(0)}%</span>
                  {first.critic_score != null && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wider ${
                        first.critic_score >= 9
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          : first.critic_score >= 7
                            ? "bg-blue-500/10 text-blue-400 border-blue-500/20"
                            : "bg-zinc-500/10 text-zinc-500 border-zinc-500/20"
                      }`}
                    >
                      * {first.critic_score.toFixed(1)}
                    </span>
                  )}
                </div>

                <h3 className="font-bold text-base leading-snug mb-1 line-clamp-3">{first.idea}</h3>
                <p className="text-[10px] text-zinc-500 uppercase tracking-widest mb-2">{first.niche}</p>

                {(first.buyer_hook || Number(first.brief_score || 0) > 0) && (
                  <div className={`p-2 border rounded-lg mb-2 ${designState.panelClass}`}>
                    <div className="flex items-center justify-between gap-3 mb-1">
                      <p className="text-[9px] font-bold text-zinc-200 uppercase tracking-widest">Why This Could Sell</p>
                      {Number(first.brief_score || 0) > 0 && (
                        <span className="text-[9px] font-bold text-zinc-200">
                          {Math.round((first.brief_score > 1 ? first.brief_score / 100 : first.brief_score) * 100)}%
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-zinc-500 leading-relaxed mb-1.5">{designState.summary}</p>
                    {first.buyer_hook && (
                      <p className="text-[10px] text-zinc-300 leading-relaxed line-clamp-3">{first.buyer_hook}</p>
                    )}
                  </div>
                )}

                {first.style_reason && (
                  <div className="p-2 bg-emerald-500/5 border border-emerald-500/15 rounded-lg">
                    <p className="text-[9px] font-bold text-emerald-400 uppercase tracking-widest mb-0.5">Why these styles</p>
                    <p className="text-[10px] text-zinc-400 leading-relaxed line-clamp-3">{first.style_reason}</p>
                  </div>
                )}
              </div>

              <div className="mt-2 flex flex-col gap-2">
                <span className="text-xs text-zinc-500 font-bold uppercase tracking-widest">
                  {variants.length} variant{variants.length > 1 ? "s" : ""}
                </span>
                <button
                  onClick={() => fireWithRing(variantTimerKey, () => handleGenerateMoreVariant(first))}
                  disabled={anyGenerating || isCreatingVariant}
                  className="flex flex-col items-center justify-center gap-1.5 py-3 px-4 bg-white/5 hover:bg-emerald-500/10 border-2 border-dashed border-white/15 hover:border-emerald-500/40 text-zinc-500 hover:text-emerald-400 rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed group spring-card"
                >
                  {isCreatingVariant ? (
                    <>
                      <LoaderCircle className="animate-spin" size={20} />
                      <span className="text-xs font-bold uppercase tracking-wider">Preparing...</span>
                    </>
                  ) : modeTimers[variantTimerKey] > 0 ? (
                    <>
                      <RingTimer timerKey={variantTimerKey} size={20} />
                      <span className="text-xs font-bold uppercase tracking-wider">{modeTimers[variantTimerKey]}s...</span>
                    </>
                  ) : (
                    <>
                      <div className="relative w-7 h-7">
                        <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-current rounded-full -translate-y-1/2 group-hover:scale-x-110 transition-transform" />
                        <div className="absolute left-1/2 top-0 bottom-0 w-0.5 bg-current rounded-full -translate-x-1/2 group-hover:scale-y-110 transition-transform" />
                      </div>
                      <span className="text-xs font-bold uppercase tracking-wider">Generate New Variant</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex gap-4 flex-wrap items-start">
              {variants.map((design) => (
                <GenerationVariantCard key={design.id} controller={controller} design={design} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
