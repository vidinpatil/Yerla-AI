import React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  BarChart2,
  Layers,
  LoaderCircle,
  Palette,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { safeJsonParse } from "../../utils/safeJsonParse";
import { getTrendPresentation, isPositiveTrendSignal } from "./trendPresentation";

type TrendExpandedDetailModalProps = {
  trend: any;
  processingKeys: Set<string>;
  onClose: () => void;
  onUseForAutomation: (trend: any) => void | Promise<void>;
  onExpandKeywords: (trend: any) => void | Promise<void>;
};

export function TrendExpandedDetailModal({
  trend,
  processingKeys,
  onClose,
  onUseForAutomation,
  onExpandKeywords,
}: TrendExpandedDetailModalProps) {
  const detail = trend ? getTrendPresentation(trend) : null;

  if (!detail) {
    return <AnimatePresence mode="wait" />;
  }
  if (typeof document === "undefined") {
    return null;
  }

  const evidence = trend?.is_deep_dive === 1 && trend?.deep_dive_evidence ? safeJsonParse(trend.deep_dive_evidence) : null;
  const style = trend?.is_deep_dive === 1 && trend?.visual_style_guide ? safeJsonParse(trend.visual_style_guide) : null;
  const patterns = trend?.is_deep_dive === 1 && trend?.winning_patterns ? safeJsonParse(trend.winning_patterns) : null;
  const safePatterns = Array.isArray(patterns) ? patterns.filter(Boolean) : [];

  return createPortal(
    <AnimatePresence mode="wait">
      {trend && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-8 bg-black/80 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            className="w-full max-w-4xl bg-zinc-900 border border-white/10 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
          >
            <div className="p-6 border-b border-white/5 flex items-center justify-between bg-white/2">
              <div className="flex items-center gap-4">
                <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-lg font-black ${detail.qualification.panelClass}`}>
                  {detail.qualification.shortCode}
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white">{trend.topic}</h3>
                  <div className="flex flex-wrap items-center gap-3 mt-1">
                    <span className={`text-xs font-bold uppercase tracking-widest ${detail.probColor}`}>{detail.prob.toFixed(0)}% Sell Probability</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wider ${detail.qualification.chipClass}`}>
                      {detail.qualification.label}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border uppercase tracking-wider ${detail.merchBriefPresentation.chipClass}`}>
                      {detail.merchBriefPresentation.label}
                    </span>
                    <span className="text-zinc-600">|</span>
                    <span className="text-xs text-zinc-500 font-medium">{trend.source}</span>
                  </div>
                </div>
              </div>
              <motion.button
                onClick={onClose}
                whileTap={{ scale: 0.85, rotate: -10 }}
                whileHover={{ scale: 1.1 }}
                transition={{ type: "spring", stiffness: 600, damping: 18 }}
                className="p-2 text-zinc-500 hover:text-white transition-colors"
              >
                <X size={24} />
              </motion.button>
            </div>

            <div className="flex-1 overflow-y-auto p-8 space-y-8 custom-scrollbar">
              {detail.signalItems.length > 0 && (
                <div className="space-y-4">
                  <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-2">
                    <BarChart2 size={12} /> Real-Time Market Signals
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {detail.signalItems.map((item) => (
                      <div
                        key={item.key}
                        className={`p-3 rounded-xl border ${isPositiveTrendSignal(item.value) ? "bg-emerald-500/5 border-emerald-500/20" : "bg-white/3 border-white/5"}`}
                      >
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md border ${isPositiveTrendSignal(item.value) ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300" : "bg-white/5 border-white/10 text-zinc-500"}`}>
                            {item.token}
                          </span>
                          <span className="text-[9px] font-bold text-zinc-400 uppercase tracking-widest">{item.label}</span>
                          {isPositiveTrendSignal(item.value) ? (
                            <span className="ml-auto text-emerald-400 text-xs font-bold">✓</span>
                          ) : (
                            <span className="ml-auto text-zinc-600 text-xs font-bold">✕</span>
                          )}
                        </div>
                        <p className={`text-xs leading-relaxed ${isPositiveTrendSignal(item.value) ? "text-zinc-300" : "text-zinc-600"}`}>
                          {item.value}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {evidence && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[9px] font-bold text-blue-400 uppercase tracking-widest">Verified Hard Evidence</p>
                    <div className="flex items-center gap-1.5 px-2 py-0.5 bg-blue-500/10 rounded-full border border-blue-500/20">
                      <Sparkles size={10} className="text-blue-400" />
                      <span className="text-[9px] font-bold text-blue-400 uppercase">Deep Dive Verified</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 bg-white/3 border border-white/8 rounded-xl space-y-1">
                      <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest">Amazon US Data</span>
                      <p className="text-xs text-zinc-300 leading-relaxed font-medium">{evidence.amazon}</p>
                    </div>
                    <div className="p-3 bg-white/3 border border-white/8 rounded-xl space-y-1">
                      <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest">Etsy US Data</span>
                      <p className="text-xs text-zinc-300 leading-relaxed font-medium">{evidence.etsy}</p>
                    </div>
                    <div className="p-3 bg-white/3 border border-white/8 rounded-xl space-y-1">
                      <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest">Social Proof (US)</span>
                      <p className="text-xs text-zinc-300 leading-relaxed font-medium">{evidence.social}</p>
                    </div>
                    <div className="p-3 bg-white/3 border border-white/8 rounded-xl space-y-1">
                      <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest">Search Trends (US)</span>
                      <p className="text-xs text-zinc-300 leading-relaxed font-medium">{evidence.google_trends || evidence.trends}</p>
                    </div>
                  </div>
                  {evidence.source_proof && (
                    <div className="p-4 bg-emerald-500/5 border border-emerald-500/10 rounded-2xl space-y-3">
                      <div className="flex items-center gap-2 text-emerald-400">
                        <ShieldCheck size={16} />
                        <p className="text-[10px] font-bold uppercase tracking-widest">Verifiable US Market Proof</p>
                      </div>
                      <div className="text-[11px] text-emerald-300/70 italic leading-relaxed font-mono bg-black/20 p-3 rounded-xl border border-white/5">
                        {evidence.source_proof}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {style && (
                <div className="p-4 bg-emerald-500/5 border border-emerald-500/15 rounded-xl space-y-3">
                  <p className="text-[9px] font-bold text-emerald-400 uppercase tracking-widest flex items-center gap-2">
                    <Palette size={12} /> Visual Style & Aesthetic Guide
                  </p>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <span className="text-[8px] font-bold text-zinc-500 uppercase">Typography</span>
                      <p className="text-xs text-zinc-300">{style.typography}</p>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[8px] font-bold text-zinc-500 uppercase">Colors</span>
                      <p className="text-xs text-zinc-300">{Array.isArray(style.colors) ? style.colors.join(", ") : style.colors}</p>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[8px] font-bold text-zinc-500 uppercase">Composition</span>
                      <p className="text-xs text-zinc-300">{style.composition}</p>
                    </div>
                    <div className="space-y-1">
                      <span className="text-[8px] font-bold text-zinc-500 uppercase">Graphics</span>
                      <p className="text-xs text-zinc-300">{style.graphics || style.elements}</p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-emerald-500/10">
                    <span className="text-[8px] font-bold text-zinc-500 uppercase">Overall Vibe</span>
                    <p className="text-xs text-emerald-400/80 italic mt-0.5">{style.overall_vibe}</p>
                  </div>
                </div>
              )}

              {safePatterns.length > 0 && (
                <div className="p-4 bg-violet-500/5 border border-violet-500/15 rounded-xl space-y-3">
                  <p className="text-[9px] font-bold text-violet-400 uppercase tracking-widest flex items-center gap-2">
                    <Layers size={12} /> Competitor Pattern Cheat Sheet
                  </p>
                  <div className="grid grid-cols-1 gap-3">
                    {safePatterns.map((pattern: any, index: number) => (
                      <div key={`${pattern.pattern_name || "pattern"}-${index}`} className="p-3 rounded-xl border border-white/8 bg-white/3 space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-widest text-violet-300">
                          {pattern.pattern_name || `Pattern ${index + 1}`}
                        </p>
                        <p className="text-xs text-zinc-200 leading-relaxed">{pattern.description}</p>
                        {pattern.evidence && <p className="text-[11px] text-zinc-500 italic leading-relaxed">{pattern.evidence}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(trend.sell_reason || detail.qualification) && (
                <div className={`p-4 border rounded-xl space-y-3 ${detail.qualification.panelClass}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-300">Why This Could Sell</p>
                    <span className={`text-[10px] font-bold px-2 py-1 rounded-full border uppercase tracking-wider ${detail.qualification.chipClass}`}>
                      {detail.qualification.label}
                    </span>
                  </div>
                  <p className="text-sm text-zinc-200 leading-relaxed">{trend.sell_reason || detail.qualification.summary}</p>
                  <p className="text-[11px] text-zinc-500 leading-relaxed">{detail.qualification.summary}</p>
                </div>
              )}

              <div className="space-y-3">
                <p className="text-[9px] font-bold text-violet-300 uppercase tracking-widest">Trend Qualification</p>
                <div className={`p-3 rounded-xl border ${detail.qualification.panelClass}`}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[10px] font-bold text-zinc-200 uppercase tracking-wider">Qualification Verdict</span>
                    <span className={`text-[10px] font-bold px-2 py-1 rounded-full border uppercase tracking-wider ${detail.qualification.chipClass}`}>
                      {detail.qualification.label}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed mt-2">{detail.qualification.summary}</p>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-violet-500/5 border border-violet-500/15 p-3 rounded-xl text-center">
                    <p className="text-[9px] text-zinc-500 font-bold uppercase">Merchability</p>
                    <p className="text-sm font-bold text-violet-300 mt-0.5">{detail.merchabilityPct}%</p>
                  </div>
                  <div className="bg-cyan-500/5 border border-cyan-500/15 p-3 rounded-xl text-center">
                    <p className="text-[9px] text-zinc-500 font-bold uppercase">Expandability</p>
                    <p className="text-sm font-bold text-cyan-300 mt-0.5">{detail.expandabilityPct}%</p>
                  </div>
                  <div className="bg-emerald-500/5 border border-emerald-500/15 p-3 rounded-xl text-center">
                    <p className="text-[9px] text-zinc-500 font-bold uppercase">Topic Strength</p>
                    <p className="text-sm font-bold text-emerald-300 mt-0.5">{detail.topicStrengthPct}%</p>
                  </div>
                </div>
                {detail.riskFlags.length > 0 && (
                  <div className="p-3 bg-amber-500/5 border border-amber-500/15 rounded-xl space-y-2">
                    <p className="text-[9px] font-bold text-amber-300 uppercase tracking-widest">Risk Flags</p>
                    <div className="flex flex-wrap gap-2">
                      {detail.riskFlags.map((flag: string, index: number) => (
                        <span
                          key={`${flag}-${index}`}
                          className="text-[10px] font-bold px-2 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-200"
                        >
                          {flag.replace(/_/g, " ")}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {trend.buyer_persona && (
                <div className="p-4 bg-blue-500/5 border border-blue-500/15 rounded-xl">
                  <p className="text-[9px] font-bold text-blue-400 uppercase tracking-widest mb-1.5">Buyer Persona</p>
                  <p className="text-sm text-zinc-400 leading-relaxed italic">{trend.buyer_persona}</p>
                </div>
              )}

              {detail.merchBrief && (
                <div className="p-4 bg-emerald-500/5 border border-emerald-500/15 rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[9px] font-bold text-emerald-300 uppercase tracking-widest">Merch Brief</p>
                    <span className={`text-[10px] font-bold px-2 py-1 rounded-full border uppercase tracking-wider ${detail.merchBriefPresentation.chipClass}`}>
                      {detail.merchBriefPresentation.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-500">Buyer World</p>
                      <p className="text-sm text-zinc-200">{detail.merchBrief.coreBuyerWorld}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-500">Brief Score</p>
                      <p className="text-sm text-zinc-200">{Math.round((detail.merchBrief.briefScore || 0) * 100)}%</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-500">Emotional Hooks</p>
                      <div className="flex flex-wrap gap-2">
                        {detail.merchBrief.emotionalHooks.slice(0, 3).map((item: string) => (
                          <span key={item} className="text-[10px] font-semibold px-2 py-1 rounded-full bg-white/5 border border-white/10 text-zinc-200">
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-500">Phrase Lanes</p>
                      <div className="flex flex-wrap gap-2">
                        {detail.merchBrief.phraseLanes.slice(0, 3).map((item: string) => (
                          <span key={item} className="text-[10px] font-semibold px-2 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-200">
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-500">Visual Lanes</p>
                      <div className="flex flex-wrap gap-2">
                        {detail.merchBrief.visualLanes.slice(0, 2).map((item: string) => (
                          <span key={item} className="text-[10px] font-semibold px-2 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-200">
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <p className="text-[8px] font-bold uppercase tracking-widest text-zinc-500">Guardrail</p>
                      <p className="text-xs leading-relaxed text-zinc-300">
                        {detail.merchBrief.copyGuardrails[0] || detail.merchBrief.avoidList[0] || "Keep phrasing merchable and buyer-clear."}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div className="bg-white/5 p-3 rounded-xl text-center">
                  <p className="text-[9px] text-zinc-500 font-bold uppercase">Demand</p>
                  <p className="text-sm font-bold mt-0.5">
                    {(trend.demand_score > 10 ? trend.demand_score / 10 : trend.demand_score * 10).toFixed(1)}/10
                  </p>
                </div>
                <div className="bg-white/5 p-3 rounded-xl text-center">
                  <p className="text-[9px] text-zinc-500 font-bold uppercase">Competition</p>
                  <p className="text-sm font-bold text-emerald-400 mt-0.5">
                    {(trend.competition_score > 10 ? trend.competition_score / 10 : trend.competition_score * 10).toFixed(1)}/10
                  </p>
                </div>
                <div className="bg-white/5 p-3 rounded-xl text-center">
                  <p className="text-[9px] text-zinc-500 font-bold uppercase">Momentum</p>
                  <p className="text-sm font-bold text-blue-400 mt-0.5">
                    {(trend.momentum_score > 10 ? trend.momentum_score / 10 : trend.momentum_score * 10).toFixed(1)}/10
                  </p>
                </div>
              </div>

              <button
                onClick={() => {
                  void onUseForAutomation(trend);
                  onClose();
                }}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 font-semibold transition-colors"
              >
                <Target size={16} />
                Use This Trend For Automation
              </button>

              <button
                onClick={() => {
                  void onExpandKeywords(trend);
                  onClose();
                }}
                disabled={processingKeys.has(`expand-${trend.id}`)}
                className="btn-primary w-full flex items-center justify-center gap-2"
              >
                {processingKeys.has(`expand-${trend.id}`) ? <LoaderCircle className="animate-spin" size={18} /> : <ArrowRight size={18} />}
                Expand into Buyer Branches
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
