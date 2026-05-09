import React from "react";
import { Search, TrendingUp, Zap } from "lucide-react";
import { RingTimer } from "../../components/RingTimer";

type ProductTypeOption = {
  value: string;
  label: string;
};

type TrendPageHeaderProps = {
  searchPlaceholder: string;
  searchTopic: string;
  setSearchTopic: (value: string) => void;
  resolvedProductType: string;
  setProductType: (value: string) => void;
  productTypeOptions: readonly ProductTypeOption[];
  fireScan: () => void;
  fireDeepDive: () => void;
  modeTimers: Record<string, number>;
  trendsLength: number;
};

export function TrendPageHeader({
  searchPlaceholder,
  searchTopic,
  setSearchTopic,
  resolvedProductType,
  setProductType,
  productTypeOptions,
  fireScan,
  fireDeepDive,
  modeTimers,
  trendsLength,
}: TrendPageHeaderProps) {
  return (
    <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4">
      <div className="space-y-1 max-w-xl">
        <h2 className="text-2xl font-display font-bold tracking-tight text-white flex items-center gap-3">
          <TrendingUp className="text-emerald-400 shrink-0" size={18} />
          Trend Research
        </h2>
        <p className="text-zinc-500 text-sm max-w-xl">
          Discover merch-ready, expandable niches with better odds of turning into wearable designs people actually buy.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3 xl:justify-end">
        <div className="flex items-center gap-2 p-1.5 bg-white/5 rounded-2xl border border-white/10 shadow-[0_14px_32px_rgba(0,0,0,0.16)]">
          <div className="pl-3 text-zinc-500">
            <Search size={15} />
          </div>
          <input
            type="text"
            placeholder={searchPlaceholder}
            value={searchTopic}
            onChange={(e) => setSearchTopic(e.target.value)}
            className="bg-transparent border-none focus:ring-0 text-sm px-0 w-72 text-zinc-200 placeholder:text-zinc-600"
          />
          <select
            value={resolvedProductType}
            onChange={(e) => setProductType(e.target.value)}
            className="bg-zinc-800/90 border border-white/10 rounded-xl text-xs font-bold text-zinc-300 focus:ring-0 mr-1 min-w-[110px] h-9"
          >
            {productTypeOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <button
            onClick={fireScan}
            disabled={modeTimers["scanTrends"] > 0}
            className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black rounded-xl transition-all flex items-center gap-2 font-bold text-sm disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-emerald-500/20"
          >
            {modeTimers["scanTrends"] > 0 ? <RingTimer timerKey="scanTrends" size={14} /> : <Search size={14} />}
            Scan Trends
          </button>
        </div>

        <button
          onClick={fireDeepDive}
          disabled={modeTimers["deepDive"] > 0 || trendsLength === 0}
          className="px-4 py-2 bg-blue-500 hover:bg-blue-400 text-white rounded-2xl transition-all flex items-center justify-center gap-2 font-bold text-sm shadow-lg shadow-blue-500/20 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {modeTimers["deepDive"] > 0 ? <RingTimer timerKey="deepDive" size={14} /> : <Zap size={14} />}
          Deep Dive Analysis
        </button>
      </div>
    </div>
  );
}
