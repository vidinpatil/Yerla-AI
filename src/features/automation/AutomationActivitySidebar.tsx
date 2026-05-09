import React from "react";
import { AlertCircle } from "lucide-react";
import type { AutomationStatusResponse } from "../../types";
import {
  BRIEF_STATE_LABELS,
  COMPLETION_MODE_LABELS,
  ORIGIN_LABELS,
  SOURCE_MODE_LABELS,
  formatTimestamp,
  getBriefStateChipClass,
  getOriginChipClass,
} from "./automationUi";

type Props = {
  deferredStatus: AutomationStatusResponse;
  loading: boolean;
};

export default function AutomationActivitySidebar({ deferredStatus, loading }: Props) {
  return (
    <div className="glass rounded-3xl p-6 border border-white/10 space-y-4 min-w-0 overflow-hidden">
      <div>
        <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Run Log</p>
        <p className="text-sm text-zinc-500 mt-1">Live updates appear here while the automation keeps using the existing manual workflow underneath.</p>
      </div>

      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4 max-h-[520px] overflow-y-auto overflow-x-hidden space-y-2 min-w-0">
        {loading ? (
          <p className="text-sm text-zinc-500">Loading automation status...</p>
        ) : deferredStatus.run.recentLogs.length === 0 ? (
          <p className="text-sm text-zinc-500">No automation activity yet. Save your settings and use Morning Trigger Switch when you are ready.</p>
        ) : (
          deferredStatus.run.recentLogs.map((line, index) => (
            <div key={`${line}-${index}`} className="text-sm text-zinc-300 break-words whitespace-pre-wrap border-b border-white/5 pb-2 last:border-b-0 last:pb-0 min-w-0">
              {line}
            </div>
          ))
        )}
      </div>

      {deferredStatus.run.lastError && (
        <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-200 flex gap-2">
          <AlertCircle size={16} className="mt-0.5 shrink-0" />
          <span>{deferredStatus.run.lastError}</span>
        </div>
      )}

      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4 space-y-3">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Approval Queue</p>
          <p className="text-sm text-zinc-500 mt-1">Automation-created designs waiting for your manual approval before any optional publish queueing.</p>
        </div>
        {deferredStatus.approvalQueue.length === 0 ? (
          <p className="text-sm text-zinc-500">No approved designs are waiting in the automation queue right now.</p>
        ) : (
          deferredStatus.approvalQueue.map((item) => (
            <div key={item.id} className="rounded-xl border border-white/10 bg-white/5 px-3 py-3 min-w-0 overflow-hidden">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-zinc-100 break-words min-w-0">{item.idea}</p>
                <span className="text-[11px] uppercase tracking-[0.18em] text-zinc-500 font-bold">{item.product_type}</span>
              </div>
              <p className="text-xs text-zinc-500 mt-2">
                Approved at {formatTimestamp(item.created_at)} {" • "} Publish status: {item.publish_status || "not queued"}
              </p>
            </div>
          ))
        )}
      </div>

      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4 space-y-3">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Run History</p>
          <p className="text-sm text-zinc-500 mt-1">Recent automation runs so you can see what was tried, what finished, and where failures happened.</p>
        </div>
        {deferredStatus.history.length === 0 ? (
          <p className="text-sm text-zinc-500">No completed automation runs yet.</p>
        ) : (
          deferredStatus.history.map((run) => (
            <div key={run.id} className="rounded-xl border border-white/10 bg-white/5 px-3 py-3 space-y-2 min-w-0 overflow-hidden">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-zinc-100 break-words min-w-0">#{run.id} {run.seedTopic || "Untitled run"}</p>
                <span className="text-[11px] uppercase tracking-[0.18em] text-zinc-500 font-bold">{run.status.replace(/_/g, " ")}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                <span>{run.productType} {" • "} {formatTimestamp(run.startedAt)}</span>
                <span className="inline-flex rounded-full border border-white/10 bg-zinc-950/70 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-300">
                  {SOURCE_MODE_LABELS[run.trendSourceMode]}
                </span>
                <span className="inline-flex rounded-full border border-white/10 bg-zinc-950/70 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-300">
                  {COMPLETION_MODE_LABELS[run.completionMode]}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-xs">
                <div className="rounded-lg bg-zinc-950/60 px-2 py-2"><span className="text-zinc-500 block">Trends</span><span className="font-semibold">{run.scannedTrends}</span></div>
                <div className="rounded-lg bg-zinc-950/60 px-2 py-2"><span className="text-zinc-500 block">Keywords</span><span className="font-semibold">{run.exploredKeywords}</span></div>
                <div className="rounded-lg bg-zinc-950/60 px-2 py-2"><span className="text-zinc-500 block">Ideas</span><span className="font-semibold">{run.savedIdeas}</span></div>
                <div className="rounded-lg bg-zinc-950/60 px-2 py-2"><span className="text-zinc-500 block">{run.completionMode === "quality_target" ? "Ready" : "Images"}</span><span className="font-semibold">{run.completionMode === "quality_target" ? run.readyImages : run.generatedImages}</span></div>
              </div>
              {run.completionMode === "quality_target" && (
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg bg-zinc-950/60 px-2 py-2"><span className="text-zinc-500 block">Attempts</span><span className="font-semibold">{run.attemptedImages}</span></div>
                  <div className="rounded-lg bg-zinc-950/60 px-2 py-2"><span className="text-zinc-500 block">Weak</span><span className="font-semibold">{run.weakReviewImages}</span></div>
                  <div className="rounded-lg bg-zinc-950/60 px-2 py-2"><span className="text-zinc-500 block">Broken</span><span className="font-semibold">{run.brokenImages}</span></div>
                </div>
              )}
              {run.trendPlan.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {run.trendPlan.slice(0, 4).map((item) => (
                    <div
                      key={`${run.id}-${item.topic}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-zinc-950/70 px-2 py-1 text-[10px] font-semibold text-zinc-200"
                    >
                      <span className={`inline-flex rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${getOriginChipClass(item.origin)}`}>
                        {ORIGIN_LABELS[item.origin]}
                      </span>
                      <span className={`inline-flex rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${getBriefStateChipClass(item.briefState)}`}>
                        {BRIEF_STATE_LABELS[item.briefState]}
                      </span>
                      <span className="truncate max-w-[180px]">{item.topic}</span>
                    </div>
                  ))}
                  {run.trendPlan.length > 4 && (
                    <span className="inline-flex rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-semibold text-zinc-300">
                      +{run.trendPlan.length - 4} more
                    </span>
                  )}
                </div>
              )}
              {(run.stageMessage || run.lastError) && (
                <p className={`text-xs break-words whitespace-pre-wrap ${run.lastError ? "text-red-300" : "text-zinc-400"}`}>
                  {run.lastError || run.stageMessage}
                </p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
