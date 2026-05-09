import React from "react";
import {
  LoaderCircle,
  Pause,
  Play,
  RefreshCcw,
  Save,
  Square,
  WandSparkles,
} from "lucide-react";
import type { RunActionName } from "./automationUi";

type Props = {
  draftDirty: boolean;
  saveDisabled: boolean;
  startDisabled: boolean;
  stopDisabled: boolean;
  retryRunDisabled: boolean;
  canPause: boolean;
  canResume: boolean;
  canRetry: boolean;
  canAbandon: boolean;
  runActionPending: RunActionName | null;
  saving: boolean;
  triggering: boolean;
  stopping: boolean;
  onSaveSettings: () => void | Promise<unknown>;
  onStartAutomation: () => void | Promise<unknown>;
  onStopAutomation: () => void | Promise<unknown>;
  onPauseAutomation: () => void;
  onResumeAutomation: () => void;
  onRetryStep: () => void;
  onRetryRun: () => void;
  onAbandonRun: () => void;
};

export default function AutomationControlsBar({
  draftDirty,
  saveDisabled,
  startDisabled,
  stopDisabled,
  retryRunDisabled,
  canPause,
  canResume,
  canRetry,
  canAbandon,
  runActionPending,
  saving,
  triggering,
  stopping,
  onSaveSettings,
  onStartAutomation,
  onStopAutomation,
  onPauseAutomation,
  onResumeAutomation,
  onRetryStep,
  onRetryRun,
  onAbandonRun,
}: Props) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-2">
        <p className="text-xs uppercase tracking-[0.22em] text-emerald-400 font-bold">Automation Lab</p>
        <h2 className="text-2xl font-display font-bold">Morning Trigger Switch</h2>
        <p className="text-sm text-zinc-400 max-w-3xl">
          This uses the same tested flow you already trust: trend scan, keyword expansion, idea generation, image generation,
          and it keeps pushing through fresh trend waves until the image stop count is reached, then stops for manual approval before optional publish queueing.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onSaveSettings}
          disabled={saveDisabled}
          className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-bold transition disabled:opacity-50 disabled:pointer-events-none disabled:cursor-not-allowed cursor-pointer active:scale-[0.99] touch-manipulation flex items-center gap-2"
        >
          {saving ? <LoaderCircle size={14} className="animate-spin" /> : <Save size={14} />}
          {saving ? "Saving..." : draftDirty ? "Save Settings" : "Saved"}
        </button>
        <button
          type="button"
          onClick={onStartAutomation}
          disabled={startDisabled}
          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-bold transition disabled:opacity-50 disabled:pointer-events-none disabled:cursor-not-allowed cursor-pointer active:scale-[0.99] touch-manipulation flex items-center gap-2"
        >
          {triggering ? <LoaderCircle size={14} className="animate-spin" /> : <Play size={14} />}
          {triggering ? "Starting..." : "Morning Trigger Switch"}
        </button>
        <button
          type="button"
          onClick={onStopAutomation}
          disabled={stopDisabled}
          className="px-4 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/20 text-red-300 text-sm font-bold transition disabled:opacity-50 disabled:pointer-events-none disabled:cursor-not-allowed cursor-pointer active:scale-[0.99] touch-manipulation flex items-center gap-2"
        >
          {stopping ? <LoaderCircle size={14} className="animate-spin" /> : <Square size={14} />}
          {stopping ? "Stopping..." : "Stop Automation"}
        </button>
        <button
          type="button"
          onClick={onPauseAutomation}
          disabled={!canPause || runActionPending !== null}
          className="px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/20 text-amber-200 text-sm font-bold transition disabled:opacity-50 disabled:pointer-events-none disabled:cursor-not-allowed cursor-pointer active:scale-[0.99] touch-manipulation flex items-center gap-2"
        >
          {runActionPending === "pause" ? <LoaderCircle size={14} className="animate-spin" /> : <Pause size={14} />}
          {runActionPending === "pause" ? "Pausing..." : "Pause"}
        </button>
        <button
          type="button"
          onClick={onResumeAutomation}
          disabled={!canResume || runActionPending !== null}
          className="px-4 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/20 text-sky-200 text-sm font-bold transition disabled:opacity-50 disabled:pointer-events-none disabled:cursor-not-allowed cursor-pointer active:scale-[0.99] touch-manipulation flex items-center gap-2"
        >
          {runActionPending === "resume" ? <LoaderCircle size={14} className="animate-spin" /> : <Play size={14} />}
          {runActionPending === "resume" ? "Resuming..." : "Resume"}
        </button>
        <button
          type="button"
          onClick={onRetryStep}
          disabled={!canRetry || runActionPending !== null}
          className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-bold transition disabled:opacity-50 disabled:pointer-events-none disabled:cursor-not-allowed cursor-pointer active:scale-[0.99] touch-manipulation flex items-center gap-2"
        >
          {runActionPending === "retry-step" ? <LoaderCircle size={14} className="animate-spin" /> : <WandSparkles size={14} />}
          {runActionPending === "retry-step" ? "Retrying..." : "Retry Step"}
        </button>
        <button
          type="button"
          onClick={onRetryRun}
          disabled={retryRunDisabled}
          className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-sm font-bold transition disabled:opacity-50 disabled:pointer-events-none disabled:cursor-not-allowed cursor-pointer active:scale-[0.99] touch-manipulation flex items-center gap-2"
        >
          {runActionPending === "retry-run" ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCcw size={14} />}
          {runActionPending === "retry-run" ? "Retrying..." : "Retry Run"}
        </button>
        <button
          type="button"
          onClick={onAbandonRun}
          disabled={!canAbandon || runActionPending !== null}
          className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-sm font-bold transition disabled:opacity-50 disabled:pointer-events-none disabled:cursor-not-allowed cursor-pointer active:scale-[0.99] touch-manipulation"
        >
          {runActionPending === "close-run" ? "Closing..." : "Close Run"}
        </button>
      </div>
    </div>
  );
}
