import { assessKeywordBatchUi, getBatchStatePresentation } from "../../utils/marketUi";
import { keywordBranchLegend } from "./keywordsPresentation";

type KeywordsBatchReviewPanelProps = {
  keywordBatchAssessment: ReturnType<typeof assessKeywordBatchUi>;
  keywordBatchPresentation: ReturnType<typeof getBatchStatePresentation>;
};

export function KeywordsBatchReviewPanel({
  keywordBatchAssessment,
  keywordBatchPresentation,
}: KeywordsBatchReviewPanelProps) {
  return (
    <>
      <div className={`rounded-2xl border p-4 ${keywordBatchPresentation.panelClass}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Current Branch Review</p>
            <p className="text-sm text-zinc-300 mt-1">{keywordBatchPresentation.summary}</p>
          </div>
          <span
            className={`text-[10px] font-bold px-2.5 py-1 rounded-full border uppercase tracking-wider ${keywordBatchPresentation.chipClass}`}
          >
            {keywordBatchPresentation.label}
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          <div className={`rounded-xl border px-3 py-2 ${keywordBatchPresentation.metricClass}`}>
            <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Visible Phrases</p>
            <p className="text-lg font-bold mt-1">{keywordBatchAssessment.actualCount}</p>
          </div>
          <div className={`rounded-xl border px-3 py-2 ${keywordBatchPresentation.metricClass}`}>
            <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Unique Branches</p>
            <p className="text-lg font-bold mt-1">{keywordBatchAssessment.uniqueBranches}</p>
          </div>
          <div className={`rounded-xl border px-3 py-2 ${keywordBatchPresentation.metricClass}`}>
            <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">Commercial Angles</p>
            <p className="text-lg font-bold mt-1">{keywordBatchAssessment.uniqueAngles}</p>
          </div>
          <div className="rounded-xl border px-3 py-2 bg-white/3 border-white/8 text-zinc-200">
            <p className="text-[9px] font-bold uppercase tracking-widest text-zinc-500">How to Use This</p>
            <p className="text-xs leading-relaxed mt-1 text-zinc-300">
              Start with strong branches, test exploratory ones deliberately, and treat watch branches as backup lanes.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {keywordBranchLegend.map((item) => (
          <div
            key={item.label}
            className={`rounded-full border px-3 py-1.5 text-[10px] font-bold tracking-wider ${item.chipClass}`}
            title={item.summary}
          >
            {item.label}
          </div>
        ))}
      </div>
    </>
  );
}
