import React from "react";
import { motion } from "motion/react";
import { ChevronRight, LoaderCircle, Sparkles, Target } from "lucide-react";
import { getTrendPresentation } from "./trendPresentation";

type TrendCardGridProps = {
  trendDisplayItems: any[];
  selectedNiches: number[];
  setSelectedNiches: (value: number[]) => void;
  processingKeys: Set<string>;
  setExpandedTrend: (trend: any) => void;
  fireWithRing: (id: string, run: () => void | Promise<void>) => void;
  onUseForAutomation: (trend: any) => void | Promise<void>;
  onExpandKeywords: (trend: any) => void | Promise<void>;
};

export function TrendCardGrid({
  trendDisplayItems,
  selectedNiches,
  setSelectedNiches,
  processingKeys,
  setExpandedTrend,
  fireWithRing,
  onUseForAutomation,
  onExpandKeywords,
}: TrendCardGridProps) {
  return (
    <div className="grid grid-cols-3 gap-4 items-start">
      {trendDisplayItems.map((item: any) => {
        if (item.__divider) {
          return (
            <div key={item.id} className="col-span-3 pt-3">
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-white/10" />
                <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-zinc-500">{item.label}</span>
                <div className="h-px flex-1 bg-white/10" />
              </div>
            </div>
          );
        }

        const trend = item;
        const detail = getTrendPresentation(trend);

        return (
          <motion.div
            key={trend.id}
            layoutId={`trend-${trend.id}`}
            className={`group bg-zinc-900/50 border rounded-2xl overflow-hidden transition-all flex flex-col h-full ${detail.qualification.cardClass}`}
          >
            <div className="p-4 flex-1 space-y-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selectedNiches.includes(trend.id)}
                    onChange={(event) => {
                      if (event.target.checked) {
                        setSelectedNiches([...selectedNiches, trend.id]);
                        return;
                      }
                      setSelectedNiches(selectedNiches.filter((id) => id !== trend.id));
                    }}
                    className="w-4 h-4 rounded border-white/10 bg-white/5 text-emerald-500 focus:ring-emerald-500/20"
                  />
                  <span
                    className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest truncate max-w-[180px]"
                    title={trend.source}
                  >
                    {trend.source}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded-full border uppercase tracking-wider ${detail.qualification.chipClass}`}>
                    {detail.qualification.label}
                  </span>
                  {trend.is_deep_dive === 1 && (
                    <div className="flex items-center gap-1 px-1.5 py-0.5 bg-blue-500/10 rounded-full border border-blue-500/20">
                      <Sparkles size={8} className="text-blue-400" />
                      <span className="text-[8px] font-bold text-blue-400 uppercase">Verified</span>
                    </div>
                  )}
                </div>
              </div>

              <h4 className="font-bold text-zinc-100 leading-tight group-hover:text-white transition-colors line-clamp-2 min-h-[2.5rem]">
                {trend.topic}
              </h4>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[9px] font-bold bg-violet-500/10 text-violet-300 border border-violet-500/20 px-1.5 py-0.5 rounded-full">
                  Merch {detail.merchabilityPct}%
                </span>
                <span className="text-[9px] font-bold bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 px-1.5 py-0.5 rounded-full">
                  Expand {detail.expandabilityPct}%
                </span>
                <span className="text-[9px] font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 px-1.5 py-0.5 rounded-full">
                  Strength {detail.topicStrengthPct}%
                </span>
                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border ${detail.merchBriefPresentation.chipClass}`}>
                  {detail.merchBriefPresentation.label}
                </span>
                {detail.riskFlags.length > 0 && (
                  <span className="text-[9px] font-bold bg-amber-500/10 text-amber-300 border border-amber-500/20 px-1.5 py-0.5 rounded-full">
                    {detail.riskFlags.length} flag{detail.riskFlags.length === 1 ? "" : "s"}
                  </span>
                )}
              </div>

              <div className={`p-3 rounded-xl border ${detail.qualification.panelClass}`}>
                <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-400 mb-1.5">Why This Could Sell</p>
                <p className="text-[11px] text-zinc-300 leading-relaxed line-clamp-3">
                  {trend.sell_reason || detail.qualification.summary}
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-zinc-500 font-bold uppercase">Sell Probability</span>
                  <span className={`font-bold ${detail.probColor}`}>{detail.prob.toFixed(0)}%</span>
                </div>
                <div className="h-1 bg-white/5 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${detail.prob}%` }}
                    className={`h-full ${detail.probBar}`}
                  />
                </div>
              </div>

              {detail.cardSignals.length > 0 && (
                <div className="flex items-center gap-1 flex-wrap">
                  {detail.cardSignals.map((signal) => (
                    <span
                      key={signal.key}
                      className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md border transition-opacity ${
                        signal.positive
                          ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300 opacity-100"
                          : "bg-white/5 border-white/10 text-zinc-600 opacity-60"
                      }`}
                    >
                      {signal.token}
                    </span>
                  ))}
                  <span className="text-[9px] text-zinc-500 font-bold ml-1">
                    {detail.positiveSignalCount}/{detail.cardSignals.length}
                  </span>
                </div>
              )}
            </div>

            <div className="p-3 bg-white/2 border-t border-white/5 flex items-center gap-2">
              <button
                onClick={(event) => {
                  event.stopPropagation();
                  setExpandedTrend(trend);
                }}
                className="flex-1 py-2 bg-white/5 hover:bg-white/10 text-zinc-300 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2"
              >
                <Target size={12} />
                View Intelligence
              </button>
              <button
                onClick={(event) => {
                  event.stopPropagation();
                  fireWithRing(`armAutomation_${trend.id}`, () => {
                    void onUseForAutomation(trend);
                  });
                }}
                className="p-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 hover:text-emerald-100 rounded-lg transition-all"
                title="Use this trend for automation"
              >
                <Sparkles size={14} />
              </button>
              <button
                onClick={(event) => {
                  event.stopPropagation();
                  fireWithRing(`expand_${trend.id}`, () => onExpandKeywords(trend));
                }}
                disabled={processingKeys.has(`expand-${trend.id}`)}
                className="p-2 bg-emerald-500/10 hover:bg-emerald-500 text-emerald-400 hover:text-black rounded-lg transition-all disabled:opacity-50"
              >
                {processingKeys.has(`expand-${trend.id}`) ? <LoaderCircle className="animate-spin" size={14} /> : <ChevronRight size={14} />}
              </button>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
