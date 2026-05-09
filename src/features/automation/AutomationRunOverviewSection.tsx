import React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Copy,
  ExternalLink,
  History,
  Layers3,
  LoaderCircle,
  Sparkles,
  Target,
} from "lucide-react";
import ManualUploadZone from "../../components/ManualUploadZone";
import type { AutomationSettings, AutomationStatusResponse } from "../../types";
import {
  type AutomationToastTone,
  BRIEF_STATE_LABELS,
  COMPLETION_MODE_LABELS,
  ORIGIN_LABELS,
  SOURCE_MODE_LABELS,
  STATUS_LABELS,
  formatTimestamp,
  getBriefStateChipClass,
  getOriginChipClass,
  getTrendStatusChipClass,
} from "./automationUi";

type Props = {
  draft: AutomationSettings;
  deferredStatus: AutomationStatusResponse;
  progress: number;
  runStatusLabel: string;
  runTargetGoal: number;
  runTrendPlan: AutomationStatusResponse["run"]["trendPlan"];
  onCopyPrompt: (designId: number) => void | Promise<void>;
  onToast: (message: string, tone: AutomationToastTone) => void;
};

export default function AutomationRunOverviewSection({
  draft,
  deferredStatus,
  progress,
  runStatusLabel,
  runTargetGoal,
  runTrendPlan,
  onCopyPrompt,
  onToast,
}: Props) {
  return (
    <div className="glass rounded-3xl p-6 border border-white/10 space-y-4 min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Run Status</p>
          <h3 className="text-xl font-display font-bold mt-1 capitalize">{runStatusLabel}</h3>
          <p className="text-sm text-zinc-500 mt-1">
            Stage: {deferredStatus.run.stage || "idle"} {" • "} {COMPLETION_MODE_LABELS[deferredStatus.run.completionMode || draft.completionMode]}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm">
          <p className="text-zinc-500">Current Product</p>
          <p className="font-bold">{deferredStatus.productProfile.label}</p>
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Live Progress</p>
            <p className="text-sm text-zinc-400 mt-1">
              {deferredStatus.run.status === "waiting_batch_results"
                ? "Automation has submitted remote image jobs and is waiting for them to finish."
                : deferredStatus.run.status === "waiting_manual_images"
                  ? "Automation has paused at the image step and is waiting for your manual upload plus normal approval."
                  : deferredStatus.run.isActive
                    ? "Automation is actively moving through the tested workflow."
                    : "Automation is idle until you trigger a run."}
            </p>
            {deferredStatus.run.stageMessage && (
              <p className="text-sm text-emerald-200 mt-2">{deferredStatus.run.stageMessage}</p>
            )}
            {deferredStatus.run.completionMode === "quality_target" && (
              <p className="text-sm text-zinc-300 mt-2">
                Ready progress: {deferredStatus.run.readyImages}/{runTargetGoal} {" • "} Attempts used: {deferredStatus.run.attemptedImages}/{deferredStatus.settings.maxAttempts ?? 0}
              </p>
            )}
            {deferredStatus.run.pendingBatchJobs > 0 && (
              <p className="text-sm text-sky-200 mt-2">
                {deferredStatus.run.pendingBatchJobs} remote batch image job{deferredStatus.run.pendingBatchJobs === 1 ? "" : "s"} still running.
              </p>
            )}
          </div>
          <span className="text-sm font-bold text-zinc-200">{progress}%</span>
        </div>
        <div className="h-3 rounded-full bg-white/5 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-white/5 px-3 py-2">
            <span className="text-zinc-500 block text-xs uppercase tracking-[0.16em] font-bold">Started</span>
            <span className="text-zinc-200">{formatTimestamp(deferredStatus.run.startedAt)}</span>
          </div>
          <div className="rounded-xl bg-white/5 px-3 py-2">
            <span className="text-zinc-500 block text-xs uppercase tracking-[0.16em] font-bold">Last Update</span>
            <span className="text-zinc-200">{formatTimestamp(deferredStatus.run.updatedAt)}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: "Trends", value: deferredStatus.run.scannedTrends, icon: Sparkles },
          { label: "Keywords", value: deferredStatus.run.exploredKeywords, icon: Clock3 },
          { label: "Ideas Saved", value: deferredStatus.run.savedIdeas, icon: CheckCircle2 },
          {
            label: deferredStatus.run.completionMode === "quality_target" ? "Ready" : "Images",
            value: deferredStatus.run.completionMode === "quality_target" ? deferredStatus.run.readyImages : deferredStatus.run.generatedImages,
            icon: Sparkles,
          },
          ...(deferredStatus.run.completionMode === "quality_target"
            ? [
                { label: "Attempts", value: deferredStatus.run.attemptedImages, icon: Target },
                { label: "Weak Review", value: deferredStatus.run.weakReviewImages, icon: AlertCircle },
                { label: "Broken", value: deferredStatus.run.brokenImages, icon: AlertCircle },
              ]
            : []),
          { label: "Batch Queued", value: deferredStatus.run.queuedBatchImages, icon: LoaderCircle },
          { label: "Pending Jobs", value: deferredStatus.run.pendingBatchJobs, icon: Clock3 },
          { label: "Approved", value: deferredStatus.run.approvedDesigns, icon: CheckCircle2 },
          { label: "Publish Queued", value: deferredStatus.run.queuedPublishes, icon: ExternalLink },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-3">
              <div className="flex items-center gap-2 text-zinc-500 text-xs uppercase tracking-[0.18em] font-bold">
                <Icon size={13} />
                {item.label}
              </div>
              <p className="mt-2 text-2xl font-display font-bold">{item.value}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-4">
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold mb-2">Latest Trend</p>
          <p className="text-sm text-zinc-200 font-semibold">{deferredStatus.run.latestTrendTopic || "No trend selected yet"}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-4">
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold mb-2">Latest Keyword</p>
          <p className="text-sm text-zinc-200 font-semibold">{deferredStatus.run.latestKeywordPhrase || "No keyword explored yet"}</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-4">
          <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold mb-2">Latest Idea</p>
          <p className="text-sm text-zinc-200 font-semibold">{deferredStatus.run.latestIdeaText || "No idea saved yet"}</p>
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Trend Queue</p>
            <p className="text-sm text-zinc-400 mt-1">
              {SOURCE_MODE_LABELS[deferredStatus.run.trendSourceMode || draft.trendSourceMode]} keeps the source of truth visible for every explored trend.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-zinc-200">
            <Layers3 size={12} />
            {SOURCE_MODE_LABELS[deferredStatus.run.trendSourceMode || draft.trendSourceMode]}
          </span>
        </div>
        {deferredStatus.run.pendingBatchJobs > 0 && (
          <div className="rounded-xl border border-sky-500/20 bg-sky-500/10 px-3 py-3 text-sm text-sky-100">
            Batch mode is active for this run. Queued image jobs continue remotely and the automation run will move forward automatically when they finish.
          </div>
        )}

        {runTrendPlan.length === 0 ? (
          <p className="text-sm text-zinc-500">No trend queue has been prepared yet.</p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {runTrendPlan.map((item) => (
              <div key={`${item.topic}-${item.origin}`} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-zinc-100">{item.topic}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex rounded-full border px-2 py-1 text-[11px] font-bold ${getOriginChipClass(item.origin)}`}>
                      {ORIGIN_LABELS[item.origin]}
                    </span>
                    <span className={`inline-flex rounded-full border px-2 py-1 text-[11px] font-bold ${getBriefStateChipClass(item.briefState)}`}>
                      {BRIEF_STATE_LABELS[item.briefState]}
                    </span>
                    <span className={`inline-flex rounded-full border px-2 py-1 text-[11px] font-bold ${getTrendStatusChipClass(item.status)}`}>
                      {STATUS_LABELS[item.status]}
                    </span>
                  </div>
                </div>
                {item.note && (
                  <p className="text-xs leading-relaxed text-zinc-400">{item.note}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Waiting for Your Images</p>
            <p className="text-sm text-zinc-400 mt-1">
              Manual mode pauses at the image step. Upload the image here, then use the same normal Approve button in Generation to resume automation.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/20 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-100">
            {deferredStatus.manualUploadQueue.length} pending
          </span>
        </div>

        {deferredStatus.manualUploadQueue.length === 0 ? (
          <p className="text-sm text-zinc-500">
            {draft.imageMode === "manual"
              ? "No manual-upload items are waiting right now."
              : "Switch Image Mode to Manual Upload Mode when you want automation to pause for your own images."}
          </p>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            {deferredStatus.manualUploadQueue.map((item) => (
              <div key={item.id} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-zinc-100">#{item.id} {item.idea}</p>
                    <p className="text-xs text-zinc-500 mt-1">{item.product_type} {" • "} {formatTimestamp(item.created_at)}</p>
                  </div>
                  <span className="inline-flex rounded-full border border-white/10 bg-zinc-950/70 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-300">
                    {item.image_url ? "Uploaded" : "Needs Upload"}
                  </span>
                </div>

                {item.prompt && (
                  <div className="rounded-xl border border-white/10 bg-black/20 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-400">Prompt</p>
                      <button
                        type="button"
                        onClick={() => onCopyPrompt(item.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] font-bold text-zinc-200 transition hover:bg-white/10"
                      >
                        <Copy size={11} />
                        Copy Final Prompt
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-300 line-clamp-5">{item.prompt}</p>
                  </div>
                )}

                {item.image_url && (
                  <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-3 py-3 text-xs leading-relaxed text-emerald-100">
                    Image uploaded. Use the normal Approve action in Generation to resume automation and continue product creation.
                  </div>
                )}

                <ManualUploadZone
                  designId={item.id}
                  addToast={onToast}
                  // Mirror the GenerationVariantCard behaviour: when the
                  // automation design already has an image, switch the
                  // labels to "Replace Image" so the user understands the
                  // upload will overwrite the current one rather than
                  // create a fresh entry. The backend endpoint
                  // /api/designs/:id/upload-image already overwrites in
                  // both states, so this is purely a labelling fix.
                  replaceMode={Boolean(item.image_url)}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold">Today</p>
            <p className="text-sm text-zinc-400 mt-1">Quick daily operator view for the automation layer.</p>
          </div>
          <History size={16} className="text-zinc-500" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: "Runs", value: deferredStatus.dailySummary.runsToday },
            { label: "Images", value: deferredStatus.dailySummary.imagesToday },
            { label: "Approvals", value: deferredStatus.dailySummary.approvalsToday },
            { label: "Queued", value: deferredStatus.dailySummary.queuedPublishesToday },
            { label: "Failures", value: deferredStatus.dailySummary.failuresToday },
          ].map((item) => (
            <div key={item.label} className="rounded-xl bg-white/5 px-3 py-3">
              <p className="text-[11px] uppercase tracking-[0.18em] text-zinc-500 font-bold">{item.label}</p>
              <p className="text-lg font-display font-bold mt-2">{item.value}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-zinc-900/70 px-4 py-4">
        <p className="text-xs uppercase tracking-[0.18em] text-zinc-500 font-bold mb-2">How This Stays Safe</p>
        <ul className="space-y-2 text-sm text-zinc-400">
          <li>It reuses the current tested trend, keyword, idea, image, and publish endpoints instead of inventing a separate workflow.</li>
          <li>It stops at generated images and waits for your manual approval before publish queueing.</li>
          <li>Template selection is job-specific, so automation does not need to mutate your global Printify template setup.</li>
        </ul>
      </div>
    </div>
  );
}
