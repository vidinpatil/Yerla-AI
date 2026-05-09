import { Image as ImageIcon, TrendingUp } from "lucide-react";
import type { Design, Trend } from "../../types";
import { getRecentStatusClass } from "./dashboardPresentation";

type DashboardHighlightsSectionProps = {
  topTrends: Trend[];
  recentDesigns: Design[];
};

export function DashboardHighlightsSection({ topTrends, recentDesigns }: DashboardHighlightsSectionProps) {
  return (
    <div className="grid grid-cols-2 gap-8">
      <section className="glass rounded-3xl p-6 border-white/5">
        <h3 className="font-bold mb-4 flex items-center gap-2">
          <TrendingUp size={18} /> High Potential Trends
        </h3>
        <div className="space-y-3">
          {topTrends.length === 0 && <p className="text-zinc-600 text-sm text-center py-4">No trends yet. Run a scan to get started.</p>}
          {topTrends.map((trend) => (
            <div key={trend.id} className="flex flex-col p-3 bg-white/5 rounded-xl border border-white/5 gap-1">
              <div className="flex items-center justify-between">
                <div className="flex flex-col">
                  <span className="font-medium">{trend.topic}</span>
                  <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">{trend.source}</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-16 bg-zinc-800 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500" style={{ width: `${trend.opportunity_score * 100}%` }} />
                  </div>
                  <span className="text-xs font-bold">{(trend.opportunity_score * 100).toFixed(0)}%</span>
                </div>
              </div>
              {trend.sell_reason && <p className="text-[10px] text-zinc-400 italic leading-relaxed pl-0.5">{trend.sell_reason}</p>}
            </div>
          ))}
        </div>
      </section>

      <section className="glass rounded-3xl p-6 border-white/5">
        <h3 className="font-bold mb-4 flex items-center gap-2">
          <ImageIcon size={18} /> Recent Designs
        </h3>
        <div className="space-y-3">
          {recentDesigns.length === 0 && <p className="text-zinc-600 text-sm text-center py-4">No designs yet. Generate ideas to get started.</p>}
          {recentDesigns.map((design) => (
            <div key={design.id} className="flex items-center gap-4 p-3 bg-white/5 rounded-xl border border-white/5">
              <div className="w-10 h-10 bg-zinc-800 rounded-lg overflow-hidden flex-shrink-0">
                {design.image_url ? (
                  <img src={design.image_url} className="w-full h-full object-cover" />
                ) : (
                  <ImageIcon className="w-full h-full p-2 text-zinc-700" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate text-sm">{design.idea}</p>
                <p className="text-[10px] text-zinc-500 truncate uppercase tracking-widest">{design.niche}</p>
              </div>
              <span className={`text-[9px] font-bold px-2 py-0.5 rounded uppercase ${getRecentStatusClass(design.status)}`}>
                {design.status.replace("_", " ")}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
