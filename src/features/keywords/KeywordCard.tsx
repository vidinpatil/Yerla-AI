import { ExternalLink, LoaderCircle, RefreshCcw } from "lucide-react";
import { RingTimer } from "../../components/RingTimer";
import { getCommercialAngleShortLabel } from "../../constants/commercialAngles";
import type { Keyword } from "../../types";
import { getKeywordCardPresentation } from "./keywordsPresentation";

type KeywordCardProps = {
  keyword: Keyword;
  modeTimers: Record<string, number>;
  processingKeys: Set<string>;
  onGenerateIdeas: (keyword: Keyword) => void;
};

export function KeywordCard({ keyword, modeTimers, processingKeys, onGenerateIdeas }: KeywordCardProps) {
  const {
    actionLabel,
    branchSellability,
    branchState,
    compColor,
    compDot,
    demand,
    exploratory,
    highPotential,
    isGift,
    lowCompetition,
    momentum,
    oppBar,
    oppBg,
    oppColor,
    oppPct,
    showDetails,
    weakCreativeSeed,
  } = getKeywordCardPresentation(keyword);
  const timerKey = `ideas_${keyword.id}`;
  const timerValue = modeTimers[timerKey] || 0;
  const isProcessing = processingKeys.has(`ideas-${keyword.id}`);

  return (
    <div className={`glass spring-card rounded-2xl border transition-all ${branchState.cardClass}`}>
      <div className="flex flex-wrap xl:flex-nowrap items-center gap-4 p-4">
        <div className={`flex flex-col items-center px-3 py-2 rounded-xl border shrink-0 w-16 ${oppBg}`}>
          <span className="text-[8px] font-bold text-zinc-500 uppercase">Opp</span>
          <span className={`text-lg font-black leading-none ${oppColor}`}>{oppPct}%</span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <span className="text-[9px] font-bold text-zinc-500 uppercase tracking-widest truncate">{keyword.parent_topic}</span>
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full border shrink-0 ${branchState.chipClass}`}>
              {branchState.label}
            </span>
            {isGift && (
              <span className="text-[9px] font-bold bg-pink-500/10 text-pink-400 border border-pink-500/20 px-1.5 py-0.5 rounded-full shrink-0">
                Giftable
              </span>
            )}
            {weakCreativeSeed && (
              <span className="text-[9px] font-bold bg-zinc-500/10 text-zinc-300 border border-zinc-500/20 px-1.5 py-0.5 rounded-full shrink-0">
                Coverage
              </span>
            )}
          </div>
          <h3 className="font-bold text-base leading-tight">{keyword.phrase}</h3>
          {keyword.buyer_hook && (
            <p className="text-[11px] text-zinc-400 leading-relaxed mt-1 line-clamp-2">{keyword.buyer_hook}</p>
          )}
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            {exploratory && (
              <span className="text-[9px] font-bold bg-amber-500/10 text-amber-300 border border-amber-500/20 px-1.5 py-0.5 rounded-full">
                Exploratory
              </span>
            )}
            {keyword.branch_family && (
              <span className="text-[9px] font-bold bg-violet-500/10 text-violet-300 border border-violet-500/20 px-1.5 py-0.5 rounded-full">
                {keyword.branch_family}
              </span>
            )}
            {keyword.commercial_angle && (
              <span className="text-[9px] font-bold bg-blue-500/10 text-blue-300 border border-blue-500/20 px-1.5 py-0.5 rounded-full">
                {getCommercialAngleShortLabel(keyword.commercial_angle)}
              </span>
            )}
            {keyword.niche_branch && keyword.niche_branch !== keyword.phrase && (
              <span className="text-[9px] text-zinc-500 bg-white/5 border border-white/8 px-1.5 py-0.5 rounded-full">
                {keyword.niche_branch}
              </span>
            )}
          </div>
        </div>

        <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border shrink-0 ${compColor}`}>
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${compDot}`} />
          <span className="text-[10px] font-bold uppercase tracking-wider">{keyword.competition_level}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="text-center px-2">
            <p className="text-[7px] text-zinc-500 font-bold uppercase">Demand</p>
            <p className="text-xs font-bold">{(demand * 10).toFixed(1)}</p>
          </div>
          <div className="w-px h-6 bg-white/10" />
          <div className="text-center px-2">
            <p className="text-[7px] text-zinc-500 font-bold uppercase">Low Comp</p>
            <p className="text-xs font-bold text-emerald-400">{(lowCompetition * 10).toFixed(1)}</p>
          </div>
          <div className="w-px h-6 bg-white/10" />
          <div className="text-center px-2">
            <p className="text-[7px] text-zinc-500 font-bold uppercase">Momentum</p>
            <p className="text-xs font-bold text-blue-400">{(momentum * 10).toFixed(1)}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href={`https://www.amazon.com/s?k=${encodeURIComponent(keyword.phrase)}&rh=n%3A7141123011`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 px-3 py-2 bg-white/5 hover:bg-orange-500/10 border border-white/10 hover:border-orange-500/30 text-zinc-400 hover:text-orange-400 text-xs font-bold rounded-xl transition-all"
          >
            <ExternalLink size={12} />
            Amazon
          </a>
          <button
            onClick={() => onGenerateIdeas(keyword)}
            disabled={isProcessing}
            className={`px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 ${highPotential ? "btn-primary" : "bg-yellow-500/10 hover:bg-yellow-500/20 text-yellow-300 border border-yellow-500/20 shadow-lg shadow-yellow-500/5"}`}
          >
            {timerValue > 0 ? (
              <RingTimer timerKey={timerKey} size={14} />
            ) : isProcessing ? (
              <LoaderCircle className="animate-spin" size={13} />
            ) : (
              <RefreshCcw size={13} />
            )}
            {timerValue > 0 ? `${timerValue}s` : actionLabel}
          </button>
        </div>
      </div>

      {showDetails && (
        <div className="px-4 pb-4 pt-0">
          <div className={`rounded-2xl border p-4 space-y-3 ${branchState.panelClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">Why This Could Sell</p>
              <span className={`text-[9px] font-bold px-2 py-1 rounded-full border uppercase tracking-wider ${branchState.chipClass}`}>
                {branchState.label}
              </span>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">{branchState.summary}</p>
            <div className="flex flex-wrap gap-4">
              {!highPotential && (
                <div className="flex-1 min-w-[220px] flex items-start gap-2 px-3 py-2 bg-yellow-500/5 border border-yellow-500/15 rounded-xl text-xs">
                  <span className="shrink-0 mt-0.5 text-yellow-400">!</span>
                  <span className="text-yellow-100/80 leading-relaxed">
                    This keyword is weaker than the top entries, but you can still generate concepts if you want to test a contrarian angle.
                  </span>
                </div>
              )}
              {keyword.buyer_hook && (
                <div className="flex-1 min-w-[220px] flex items-start gap-2 px-3 py-2 bg-violet-500/5 border border-violet-500/15 rounded-xl text-xs">
                  <span className="shrink-0 mt-0.5 text-violet-300">Buyer</span>
                  <span className="text-zinc-300 leading-relaxed">{keyword.buyer_hook}</span>
                </div>
              )}
              {keyword.competition_reason && (
                <div className={`flex-1 min-w-[220px] flex items-start gap-2 px-3 py-2 rounded-xl border text-xs ${compColor}`}>
                  <span className={`w-1.5 h-1.5 rounded-full mt-1 shrink-0 ${compDot}`} />
                  <span className="text-zinc-400 leading-relaxed">{keyword.competition_reason}</span>
                </div>
              )}
              {keyword.commercial_angle_reason && (
                <div className="flex-1 min-w-[220px] flex items-start gap-2 px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-xs">
                  <span className="shrink-0 mt-0.5 text-blue-300">Angle</span>
                  <span className="text-zinc-300 leading-relaxed">{keyword.commercial_angle_reason}</span>
                </div>
              )}
              {keyword.best_design_angle && (
                <div className="flex-1 min-w-[220px] flex items-start gap-2 px-3 py-2 bg-blue-500/5 border border-blue-500/15 rounded-xl text-xs">
                  <span className="shrink-0 mt-0.5 text-blue-300">Idea</span>
                  <span className="text-zinc-300 leading-relaxed">{keyword.best_design_angle}</span>
                </div>
              )}
              {keyword.branch_sellability_score != null && (
                <div className="flex-1 min-w-[220px] flex items-start gap-2 px-3 py-2 bg-emerald-500/5 border border-emerald-500/15 rounded-xl text-xs">
                  <span className="shrink-0 mt-0.5 text-emerald-300">Brief</span>
                  <span className="text-zinc-300 leading-relaxed">
                    Branch sellability {(branchSellability * 100).toFixed(0)}% based on buyer fit, competition gap, and wearable design potential.
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="h-0.5 w-full bg-zinc-800/50 rounded-b-2xl overflow-hidden">
        <div className={`h-full ${oppBar} transition-all duration-700`} style={{ width: `${oppPct}%` }} />
      </div>
    </div>
  );
}
