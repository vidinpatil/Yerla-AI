import React from "react";
import { Layers } from "lucide-react";

type TrendBatchReviewProps = {
  trendsLength: number;
  latestScanTrendsLength: number;
  selectedNichesLength: number;
  onBulkExpand: () => void;
  onUseForAutomation: () => void;
  activeTrendBatchLabel: string;
  trendBatchAssessment: {
    actualCount: number;
    strongCount: number;
    workableCount: number;
    state: "strong" | "workable" | "thin";
  };
  trendBatchPresentation: {
    summary: string;
    label: string;
    panelClass: string;
    chipClass: string;
    metricClass: string;
  };
};

export function TrendBatchReview({
  trendsLength,
  latestScanTrendsLength,
  selectedNichesLength,
  onBulkExpand,
  onUseForAutomation,
  activeTrendBatchLabel,
  trendBatchAssessment,
  trendBatchPresentation,
}: TrendBatchReviewProps) {
  return (
    <>
      <div className="flex items-center justify-between px-2">
        <div className="flex items-center gap-4">
          <p className="text-xs font-bold text-zinc-500 uppercase tracking-widest">Found {trendsLength} Potential Opportunities</p>
          <div className="h-4 w-px bg-white/10" />
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[10px] font-bold text-emerald-400 uppercase">Live Market Data</span>
          </div>
          {latestScanTrendsLength > 0 && (
            <>
              <div className="h-4 w-px bg-white/10" />
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-blue-400" />
                <span className="text-[10px] font-bold text-blue-300 uppercase">Latest Scan: {latestScanTrendsLength}</span>
              </div>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onBulkExpand}
            disabled={selectedNichesLength === 0}
            className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 text-zinc-300 rounded-xl border border-white/10 transition-all text-xs font-bold disabled:opacity-50"
          >
            <Layers size={14} />
            Expand Selected ({selectedNichesLength})
          </button>
          <button
            onClick={onUseForAutomation}
            disabled={selectedNichesLength === 0}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 rounded-xl border border-emerald-400/20 transition-all text-xs font-bold disabled:opacity-50"
          >
            <Layers size={14} />
            Use Selected For Automation
          </button>
        </div>
      </div>

      <div className={`rounded-2xl border p-4 ${trendBatchPresentation.panelClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">{activeTrendBatchLabel}</p>
            <p className="text-sm text-zinc-300 mt-1">{trendBatchPresentation.summary}</p>
          </div>
          <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border uppercase tracking-wider ${trendBatchPresentation.chipClass}`}>
            {trendBatchPresentation.label}
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          <div className={`rounded-xl border px-3 py-2 ${trendBatchPresentation.metricClass}`}>
            <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Visible Trends</p>
            <p className="text-lg font-bold mt-1">{trendBatchAssessment.actualCount}</p>
          </div>
          <div className={`rounded-xl border px-3 py-2 ${trendBatchPresentation.metricClass}`}>
            <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Strong Fits</p>
            <p className="text-lg font-bold mt-1">{trendBatchAssessment.strongCount}</p>
          </div>
          <div className={`rounded-xl border px-3 py-2 ${trendBatchPresentation.metricClass}`}>
            <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Workable Fits</p>
            <p className="text-lg font-bold mt-1">{trendBatchAssessment.workableCount}</p>
          </div>
          <div className="rounded-xl border px-3 py-2 bg-white/3 border-white/8 text-zinc-200">
            <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Next Step</p>
            <p className="text-xs leading-relaxed mt-1 text-zinc-300">
              {trendBatchAssessment.state === "thin"
                ? "Run another scan or broaden the topic before expanding everything."
                : trendBatchAssessment.state === "workable"
                  ? "Deep dive or expand only the best-looking trend fits first."
                  : "Start with the strongest fits and expand into buyer branches."}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
