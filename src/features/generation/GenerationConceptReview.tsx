import type { GenerationConceptSummary } from "./generationPresentation";

type GenerationConceptReviewProps = {
  conceptSummary: GenerationConceptSummary;
  pendingDesignCount: number;
};

export function GenerationConceptReview({
  conceptSummary,
  pendingDesignCount,
}: GenerationConceptReviewProps) {
  if (pendingDesignCount === 0) {
    return null;
  }

  return (
    <div className="rounded-2xl border border-white/8 bg-white/3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Concept Review</p>
          <p className="text-sm text-zinc-300 mt-1">
            Strong concepts are the safest approvals, watch concepts need more judgment, and risk review items should be treated carefully.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full border bg-emerald-500/10 text-emerald-300 border-emerald-500/20">
            Strong {conceptSummary.strong}
          </span>
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full border bg-amber-500/10 text-amber-300 border-amber-500/20">
            Watch {conceptSummary.watch}
          </span>
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full border bg-red-500/10 text-red-300 border-red-500/20">
            Risk {conceptSummary.risk}
          </span>
        </div>
      </div>
    </div>
  );
}
