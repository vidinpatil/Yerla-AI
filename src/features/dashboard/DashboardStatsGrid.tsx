import { CheckCircle, Image as ImageIcon, Search, TrendingUp } from "lucide-react";
import type { Stats } from "../../types";

type DashboardStatsGridProps = {
  stats: Stats;
  batchPendingJobs: number;
};

export function DashboardStatsGrid({ stats, batchPendingJobs }: DashboardStatsGridProps) {
  return (
    <div className="grid grid-cols-4 gap-6">
      <div className="glass rounded-3xl p-6 border-white/5">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-emerald-500/10 rounded-xl text-emerald-500">
            <TrendingUp size={20} />
          </div>
          <span className="text-sm font-medium text-zinc-400">Total Trends</span>
        </div>
        <p className="text-4xl font-display font-bold">{stats.trendsCount}</p>
      </div>
      <div className="glass rounded-3xl p-6 border-white/5">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-blue-500/10 rounded-xl text-blue-500">
            <Search size={20} />
          </div>
          <span className="text-sm font-medium text-zinc-400">Niches Analyzed</span>
        </div>
        <p className="text-4xl font-display font-bold">{stats.keywordsCount}</p>
      </div>
      <div className="glass rounded-3xl p-6 border-white/5">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-purple-500/10 rounded-xl text-purple-500">
            <ImageIcon size={20} />
          </div>
          <span className="text-sm font-medium text-zinc-400">Total Generated</span>
        </div>
        <p className="text-4xl font-display font-bold">{stats.generatedImagesCount}</p>
        {batchPendingJobs > 0 && (
          <p className="text-xs text-sky-300 mt-2 uppercase tracking-[0.18em] font-bold">
            {batchPendingJobs} remote batch job{batchPendingJobs === 1 ? "" : "s"} pending
          </p>
        )}
      </div>
      <div className="glass rounded-3xl p-6 border-emerald-500/20">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-emerald-500/10 rounded-xl text-emerald-500">
            <CheckCircle className="text-emerald-500" size={20} />
          </div>
          <span className="text-sm font-medium text-zinc-400">Approved Designs</span>
        </div>
        <p className="text-4xl font-display font-bold text-emerald-400">{stats.approvedCount}</p>
      </div>
    </div>
  );
}
