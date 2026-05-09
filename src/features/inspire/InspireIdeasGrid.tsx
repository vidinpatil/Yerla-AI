import React from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Download,
  CheckCircle2,
  LoaderCircle,
  RefreshCcw,
  Image as ImageIcon,
  MessageSquare,
  Wand2,
  WandSparkles,
  FolderHeart,
  Info,
  Paintbrush,
  ShieldCheck,
} from "lucide-react";

type InspireIdeasGridProps = {
  ideas: any[];
  approvedIdeaIds: Set<number>;
  riskColor: (risk: string) => string;
  onGenerateImage: (index: number) => void;
  onApproveDesign: (index: number) => void;
  onSetIdeaRefinement: (index: number, value: string) => void;
  onOpenGallery: (savedDesignId?: number | null) => void;
  onOpenPublish: (savedDesignId?: number | null) => void;
  onDeepCleanIdea: (index: number) => void;
  onOpenBackgroundEditor: (index: number) => void;
};

export function InspireIdeasGrid({
  ideas,
  approvedIdeaIds,
  riskColor,
  onGenerateImage,
  onApproveDesign,
  onSetIdeaRefinement,
  onOpenGallery,
  onOpenPublish,
  onDeepCleanIdea,
  onOpenBackgroundEditor,
}: InspireIdeasGridProps) {
  return (
    <AnimatePresence>
      {ideas.length > 0 && (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-white/8" />
            <span className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Generated Designs</span>
            <div className="h-px flex-1 bg-white/8" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {ideas.map((idea, index) => {
              const isApproved = Boolean(idea.savedDesignId) || approvedIdeaIds.has(index);

              return (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.05 }}
                  className={`group relative glass rounded-3xl border overflow-hidden flex flex-col transition-all duration-300 hover:shadow-2xl hover:shadow-purple-500/10 hover:-translate-y-1 ${
                    isApproved ? "border-emerald-500/40 bg-emerald-500/3" : "border-white/5"
                  }`}
                >
                  <div className="bg-white relative flex items-center justify-center overflow-hidden" style={{ height: "260px" }}>
                    {idea.imageUrl ? (
                      <img src={idea.imageUrl} alt={idea.slogan} className="w-full h-full object-contain transition-transform duration-500 group-hover:scale-105" />
                    ) : idea.batchQueued ? (
                      <div className="flex flex-col items-center gap-2 text-sky-400">
                        <LoaderCircle size={34} className="animate-spin opacity-80" />
                        <span className="text-xs font-bold uppercase tracking-wider">Queued Remotely</span>
                        <span className="text-[10px] text-zinc-500">Waiting for Gemini Batch result</span>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-zinc-700">
                        <ImageIcon size={40} className="opacity-20" />
                        <span className="text-xs font-medium opacity-40">Awaiting Generation</span>
                      </div>
                    )}

                    <div className="absolute top-3 left-3 flex flex-col gap-2">
                      <div className={`text-[9px] font-bold px-2 py-1 rounded-lg border backdrop-blur-md uppercase tracking-wider ${riskColor(idea.trademark_risk)}`}>
                        AI Risk: {idea.trademark_risk}
                      </div>
                      {idea.commercial_angle && (
                        <div className="text-[9px] font-bold px-2 py-1 rounded-lg border backdrop-blur-md uppercase tracking-wider bg-purple-500/10 text-purple-300 border-purple-500/20">
                          {idea.commercial_angle.replace(/_/g, " ")}
                        </div>
                      )}
                      {idea.batchQueued && !idea.imageUrl && (
                        <div className="text-[9px] font-bold px-2 py-1 rounded-lg border backdrop-blur-md uppercase tracking-wider bg-sky-500/10 text-sky-300 border-sky-500/20">
                          Batch Queued
                        </div>
                      )}
                      {idea.commercial_logic && (
                        <div className="group/logic relative">
                          <div className="p-1.5 bg-black/40 backdrop-blur-md border border-white/10 rounded-lg text-zinc-400 hover:text-white transition-colors cursor-help">
                            <Info size={14} />
                          </div>
                          <div className="absolute left-0 top-full mt-2 w-64 p-3 bg-zinc-900 border border-white/10 rounded-xl shadow-2xl opacity-0 invisible group-hover/logic:opacity-100 group-hover/logic:visible transition-all z-50 text-[11px] leading-relaxed text-zinc-300">
                            <p className="font-bold text-purple-400 mb-1 uppercase tracking-wider">Commercial Logic</p>
                            {idea.commercial_logic}
                          </div>
                        </div>
                      )}
                    </div>

                    {idea.isGeneratingImage && (
                      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
                        <div className="relative">
                          <LoaderCircle className="animate-spin text-purple-400" size={40} />
                          <Wand2 className="absolute inset-0 m-auto text-purple-300 opacity-50" size={16} />
                        </div>
                        <span className="text-[10px] text-purple-300 font-bold uppercase tracking-widest animate-pulse">Crafting Masterpiece...</span>
                      </div>
                    )}

                    {isApproved && (
                      <div className="absolute top-3 right-3 bg-emerald-500 text-white p-1.5 rounded-xl shadow-lg shadow-emerald-500/40">
                        <CheckCircle2 size={18} />
                      </div>
                    )}
                  </div>

                  <div className="p-5 flex flex-col gap-4 flex-1">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-purple-400 bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 rounded-full uppercase tracking-wider">
                          {idea.style}
                        </span>
                        <span className="text-[10px] font-bold text-zinc-500">
                          IP SCORE: {Math.round(idea.originality_score * 100)}%
                        </span>
                      </div>
                      <h3 className="font-bold text-lg text-zinc-100 leading-tight group-hover:text-purple-300 transition-colors">
                        "{idea.slogan}"
                      </h3>
                      <p className="text-xs text-zinc-500 leading-relaxed line-clamp-2 italic">"{idea.creative_direction}"</p>
                      {idea.niche_branch && <p className="text-[11px] text-zinc-400 leading-relaxed">Branch: {idea.niche_branch}</p>}
                      {idea.buyer_hook && <p className="text-[11px] text-zinc-500 leading-relaxed">Buyer: {idea.buyer_hook}</p>}
                    </div>

                    {!isApproved && (
                      <div className="relative group/input">
                        <div className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600 group-focus-within/input:text-purple-400 transition-colors">
                          <MessageSquare size={14} />
                        </div>
                        <input
                          type="text"
                          value={idea.refinementText || ""}
                          onChange={(e) => onSetIdeaRefinement(index, e.target.value)}
                          placeholder="Surgical tweak (e.g. 'make it vintage')..."
                          className="w-full bg-white/3 border border-white/5 rounded-xl pl-9 pr-3 py-2 text-[11px] text-zinc-300 placeholder-zinc-700 focus:outline-none focus:border-purple-500/30 focus:bg-white/5 transition-all"
                        />
                      </div>
                    )}

                    <div className="flex gap-2 mt-auto pt-2">
                      {!idea.imageUrl && idea.batchQueued ? (
                        <button
                          disabled
                          className="flex-1 py-2.5 bg-sky-500/10 text-sky-300 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 border border-sky-500/20 cursor-wait"
                        >
                          <LoaderCircle className="animate-spin" size={14} /> Waiting for Batch
                        </button>
                      ) : !idea.imageUrl ? (
                        <button
                          onClick={() => onGenerateImage(index)}
                          disabled={idea.isGeneratingImage}
                          className="flex-1 py-2.5 bg-purple-500 hover:bg-purple-400 active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-purple-500/20"
                        >
                          {idea.isGeneratingImage ? (
                            <>
                              <LoaderCircle className="animate-spin" size={14} />Generating...
                            </>
                          ) : (
                            <>
                              <Wand2 size={14} /> Generate Design
                            </>
                          )}
                        </button>
                      ) : isApproved ? (
                        <div className="flex-1 flex gap-2">
                          <button
                            onClick={() => onOpenGallery(idea.savedDesignId)}
                            className="flex-1 py-2.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 border border-emerald-500/20"
                          >
                            <FolderHeart size={14} /> View in Gallery
                          </button>
                          <button
                            onClick={() => onOpenPublish(idea.savedDesignId)}
                            className="flex-1 py-2.5 bg-blue-500/10 hover:bg-blue-500/20 text-blue-300 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 border border-blue-500/20"
                          >
                            <ShieldCheck size={14} /> Open Publish
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            onClick={() => onApproveDesign(index)}
                            className="flex-1 py-2.5 bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-white text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
                          >
                            <CheckCircle2 size={14} /> Approve & Save
                          </button>
                          <button
                            onClick={() => onGenerateImage(index)}
                            disabled={idea.isGeneratingImage}
                            className="p-2.5 bg-white/5 hover:bg-white/10 text-zinc-400 rounded-xl transition-all border border-white/10"
                            title="Regenerate with Refinement"
                          >
                            <RefreshCcw size={14} className={idea.isGeneratingImage ? "animate-spin" : ""} />
                          </button>
                        </>
                      )}

                      {idea.imageUrl && (
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => onDeepCleanIdea(index)}
                            disabled={idea.isGeneratingImage}
                            title="Deep Clean Background (Triple-Engine Pipeline)"
                            className="px-3 py-2.5 bg-purple-500/10 hover:bg-purple-500/25 active:scale-95 text-purple-400 border border-purple-500/20 rounded-xl transition-all flex items-center justify-center"
                          >
                            {idea.isGeneratingImage ? <LoaderCircle className="animate-spin" size={14} /> : <WandSparkles size={14} />}
                          </button>
                          <button
                            onClick={() => onOpenBackgroundEditor(index)}
                            disabled={idea.isGeneratingImage}
                            title="Open Manual Background Editor"
                            className="px-3 py-2.5 bg-amber-500/10 hover:bg-amber-500/25 active:scale-95 text-amber-300 border border-amber-500/20 rounded-xl transition-all flex items-center justify-center"
                          >
                            <Paintbrush size={14} />
                          </button>
                          <a
                            href={`/api/download?url=${encodeURIComponent(idea.imageUrl)}&filename=inspire_${index + 1}.png`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-2.5 bg-white/5 hover:bg-white/10 text-zinc-500 hover:text-white border border-white/10 rounded-xl transition-all flex items-center justify-center"
                            title="Download PNG"
                          >
                            <Download size={14} />
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
