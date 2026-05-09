import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { Eye, ChevronDown, ChevronUp, RefreshCcw } from "lucide-react";

type InspireAnalysisPanelProps = {
  analysis: any;
  showAnalysis: boolean;
  setShowAnalysis: (value: boolean) => void;
  displayedAnalysisConfidence: number;
  ideasLength: number;
  handleAnalyze: () => void;
  isAnalyzing: boolean;
};

export function InspireAnalysisPanel({
  analysis,
  showAnalysis,
  setShowAnalysis,
  displayedAnalysisConfidence,
  ideasLength,
  handleAnalyze,
  isAnalyzing,
}: InspireAnalysisPanelProps) {
  return (
    <div className="space-y-4">
      <AnimatePresence>
        {analysis && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass rounded-2xl border border-purple-500/20 overflow-hidden"
          >
            <button
              onClick={() => setShowAnalysis(!showAnalysis)}
              className="w-full flex items-center justify-between p-4 hover:bg-white/3 transition-colors"
            >
              <div className="flex items-center gap-2">
                <Eye className="text-purple-400" size={16} />
                <span className="font-bold text-sm text-zinc-200">Design Analysis</span>
                <span className="text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/30 px-2 py-0.5 rounded-full font-bold">
                  {Math.round(displayedAnalysisConfidence * 100)}% confident
                </span>
              </div>
              {showAnalysis ? <ChevronUp size={16} className="text-zinc-500" /> : <ChevronDown size={16} className="text-zinc-500" />}
            </button>

            <AnimatePresence>
              {showAnalysis && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div className="px-4 pb-4 grid grid-cols-2 gap-2.5">
                    {[
                      { label: "Visual Style", value: analysis.visual_style },
                      { label: "Layout Structure", value: analysis.composition_layout },
                      { label: "Humor Type", value: analysis.humor_type },
                      { label: "Emotional Angle", value: analysis.emotional_angle },
                      { label: "Buyer Persona", value: analysis.buyer_persona },
                      { label: "Niche", value: analysis.niche },
                      { label: "Slogan Style", value: analysis.slogan_style },
                      { label: "Typography", value: analysis.typography_feel },
                      { label: "Composition", value: analysis.composition },
                      { label: "Protected Elements To Avoid", value: analysis.protected_elements_to_avoid },
                      { label: "Reference IP Risk", value: analysis.reference_ip_risk },
                    ].map((item) => (
                      <div key={item.label} className="bg-white/3 rounded-xl p-2.5">
                        <p className="text-[9px] font-bold text-zinc-600 uppercase tracking-wider mb-0.5">{item.label}</p>
                        <p className="text-xs text-zinc-300 leading-snug">{item.value || "-"}</p>
                      </div>
                    ))}
                    <div className="col-span-2 bg-white/3 rounded-xl p-2.5">
                      <p className="text-[9px] font-bold text-zinc-600 uppercase tracking-wider mb-1.5">Color Palette</p>
                      <div className="flex items-center gap-2 flex-wrap">
                        {(analysis.color_palette || []).map((color: string, index: number) => (
                          <span key={index} className="flex items-center gap-1.5 text-xs text-zinc-300 bg-white/5 px-2 py-1 rounded-lg border border-white/10">
                            <span
                              className="w-3 h-3 rounded-full border border-white/20 shrink-0"
                              style={{ backgroundColor: color.startsWith("#") ? color : undefined, opacity: color.startsWith("#") ? 1 : 0.5 }}
                            />
                            {color}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="col-span-2 bg-emerald-500/5 border border-emerald-500/15 rounded-xl p-2.5">
                      <p className="text-[9px] font-bold text-emerald-500 uppercase tracking-wider mb-0.5">Why It Sells</p>
                      <p className="text-xs text-zinc-300 leading-snug">{analysis.sell_reason}</p>
                    </div>
                    {analysis.copyright_safety_notes && (
                      <div className="col-span-2 bg-yellow-500/5 border border-yellow-500/15 rounded-xl p-2.5">
                        <p className="text-[9px] font-bold text-yellow-400 uppercase tracking-wider mb-0.5">Copyright Safety Notes</p>
                        <p className="text-xs text-zinc-300 leading-snug">{analysis.copyright_safety_notes}</p>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {ideasLength > 0 && (
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-zinc-300">{ideasLength} Original Ideas Generated</span>
          <button
            onClick={handleAnalyze}
            disabled={isAnalyzing}
            className="flex items-center gap-1.5 text-xs text-purple-400 hover:text-purple-300 font-bold transition-colors"
          >
            <RefreshCcw size={13} /> Regenerate
          </button>
        </div>
      )}

      {isAnalyzing && (
        <div className="space-y-3">
          {[1, 2, 3].map((index) => (
            <div key={index} className="glass rounded-2xl border border-white/5 p-4 animate-pulse">
              <div className="h-4 bg-white/10 rounded w-3/4 mb-2" />
              <div className="h-3 bg-white/5 rounded w-full mb-1" />
              <div className="h-3 bg-white/5 rounded w-2/3" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
