import React from "react";
import { Search } from "lucide-react";

export function TrendEmptyState() {
  return (
    <div className="py-20 text-center space-y-4 bg-white/2 border border-dashed border-white/10 rounded-3xl">
      <div className="w-16 h-16 bg-zinc-800 rounded-2xl flex items-center justify-center mx-auto text-zinc-600 border border-white/5 shadow-[0_16px_40px_rgba(0,0,0,0.16)]">
        <Search size={32} />
      </div>
      <div className="space-y-2">
        <p className="text-zinc-200 font-semibold text-xl">No trends found yet</p>
        <p className="text-zinc-600 text-sm max-w-xl mx-auto">
          Enter a topic, choose a product type, and click Scan Trends to begin your research.
        </p>
      </div>
    </div>
  );
}
