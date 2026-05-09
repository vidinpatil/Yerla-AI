import React from 'react';

type GalleryApprovedSummaryProps = {
  strong: number;
  watch: number;
  risk: number;
};

export function GalleryApprovedSummary({ strong, watch, risk }: GalleryApprovedSummaryProps) {
  return (
    <div className="rounded-2xl border border-white/8 bg-white/3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Approved Concept Review</p>
          <p className="text-sm text-zinc-300 mt-1">
            Strong concepts are the cleanest publish candidates, watch concepts need a little more judgment, and risk review items should be handled carefully.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full border bg-emerald-500/10 text-emerald-300 border-emerald-500/20">
            Strong {strong}
          </span>
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full border bg-amber-500/10 text-amber-300 border-amber-500/20">
            Watch {watch}
          </span>
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full border bg-red-500/10 text-red-300 border-red-500/20">
            Risk {risk}
          </span>
        </div>
      </div>
    </div>
  );
}
