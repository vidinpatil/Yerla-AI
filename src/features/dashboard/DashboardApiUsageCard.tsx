import { Database } from "lucide-react";
import type { ApiKey, Stats } from "../../types";

type DashboardApiUsageCardProps = {
  activeUsableKey?: ApiKey;
  stats: Stats;
};

export function DashboardApiUsageCard({ activeUsableKey, stats }: DashboardApiUsageCardProps) {
  return (
    <div className="glass rounded-3xl p-6 border-emerald-500/20">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-emerald-500/10 rounded-xl">
            <Database className="text-emerald-500" size={24} />
          </div>
          <div>
            <p className="text-xs text-zinc-500 font-bold uppercase tracking-widest">Active API Key</p>
            <p className="text-lg font-bold text-zinc-100">{activeUsableKey?.label || "None Active"}</p>
          </div>
        </div>
        <div className="text-right space-y-1">
          <p className="text-xs text-zinc-500 font-bold uppercase tracking-widest">Today&apos;s Usage</p>
          {stats.userKeyCount === 0 ? (
            <p className="text-sm text-zinc-600">No keys</p>
          ) : (
            <div className="flex gap-3 text-xs font-bold">
              <span className="text-blue-400">T:{stats.textUsed}</span>
              <span className="text-purple-400">I:{stats.imageUsed}</span>
              <span className="text-orange-400">S:{stats.seoUsed}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
