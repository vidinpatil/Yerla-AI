import React from "react";
import {
  Database,
  RefreshCcw,
  ShieldCheck,
  Trash2,
} from "lucide-react";

type SettingsMaintenanceSectionProps = {
  openCacheDialog: (type: "ui" | "media") => void;
  openFullResetDialog: () => void;
  printifyConfig: any;
  toggleSafeMode: () => Promise<void>;
};

// The Config Backup & Restore card was extracted into
// SettingsBackupRestoreSection so it can sit beside the SEO Models card in a
// 2-column grid. This component now owns only the maintenance / safety / reset
// sub-sections.
export function SettingsMaintenanceSection({
  openCacheDialog,
  openFullResetDialog,
  printifyConfig,
  toggleSafeMode,
}: SettingsMaintenanceSectionProps) {
  return (
    <>
      <div className="glass p-8 rounded-3xl border-white/5">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <h3 className="text-xl font-bold flex items-center gap-2">
              <Trash2 className="text-orange-400" size={20} />
              Cache Controls
            </h3>
            <p className="text-zinc-500 text-sm mt-1">
              Clear only safe local cache layers without touching important saved data.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 bg-white/3 border border-white/8 rounded-2xl space-y-3">
            <div>
              <p className="font-bold text-sm">Clear UI Cache</p>
              <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
                Resets local app memory like remembered tabs, theme, search topic, and session-like preferences. Does not
                touch API keys, templates, approved designs, or database data.
              </p>
            </div>
            <button
              onClick={() => openCacheDialog("ui")}
              className="w-full py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200"
            >
              <RefreshCcw size={16} /> Clear UI Cache
            </button>
          </div>

          <div className="p-5 bg-white/3 border border-white/8 rounded-2xl space-y-3">
            <div>
              <p className="font-bold text-sm">Clear Media Cache</p>
              <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
                Clears only thumbnail preview cache. Approved designs, generated artwork, Printify templates, and saved
                settings stay untouched.
              </p>
            </div>
            <button
              onClick={() => openCacheDialog("media")}
              className="w-full py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 bg-orange-500/10 hover:bg-orange-500/15 border border-orange-500/20 text-orange-300"
            >
              <Trash2 size={16} /> Clear Media Cache
            </button>
          </div>
        </div>
      </div>

      <div className="glass p-8 rounded-3xl border-red-500/20">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <h3 className="text-xl font-bold flex items-center gap-2">
              <Database className="text-red-400" size={20} />
              Full System Reset
            </h3>
            <p className="text-zinc-500 text-sm mt-1">
              A protected 3-step reset that wipes runtime data for a true fresh-start feel without deleting the app code
              itself.
            </p>
          </div>
          <div className="px-3 py-1.5 rounded-xl border border-red-500/20 bg-red-500/10 text-[10px] font-bold uppercase tracking-widest text-red-300">
            3-Step Protected
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-5">
          {[
            {
              title: "Step 1",
              text: "Review exactly what will be erased and what will be preserved.",
            },
            {
              title: "Step 2",
              text: "Optionally download a config backup before the wipe.",
            },
            {
              title: "Step 3",
              text: "Type the confirmation phrase, then rebuild a clean baseline safely.",
            },
          ].map((item) => (
            <div key={item.title} className="p-4 rounded-2xl bg-white/3 border border-white/8">
              <p className="font-bold text-sm">{item.title}</p>
              <p className="text-xs text-zinc-500 mt-1 leading-relaxed">{item.text}</p>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-4 rounded-2xl border border-red-500/15 bg-red-500/5 px-5 py-4">
          <div>
            <p className="font-bold text-sm text-zinc-100">Factory-fresh runtime reset</p>
            <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
              Clears trends, keywords, designs, jobs, templates, settings, keys, generated files, approved exports, and
              cache, then recreates a safe empty baseline.
            </p>
          </div>
          <button
            onClick={openFullResetDialog}
            className="shrink-0 px-5 py-3 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 bg-red-500/15 hover:bg-red-500/20 border border-red-500/25 text-red-300"
          >
            <Trash2 size={16} /> Start Full Reset
          </button>
        </div>
      </div>

      <div className="glass p-8 rounded-3xl border-emerald-500/20">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <h3 className="text-xl font-bold flex items-center gap-2">
              <ShieldCheck className="text-emerald-500" size={20} />
              Printify Publish Safety
            </h3>
            <p className="text-zinc-500 text-sm mt-1">
              Keep this on if you want queued draft publishes to run one by one automatically, with cleaner retries and
              fewer accidental queue spikes.
            </p>
          </div>
          <button
            onClick={() => {
              void toggleSafeMode();
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all border ${
              (printifyConfig?.safeMode ?? true)
                ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                : "bg-yellow-500/10 border-yellow-500/25 text-yellow-300"
            }`}
          >
            {(printifyConfig?.safeMode ?? true) ? "Safe Mode On" : "Safe Mode Off"}
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-8">
          {[
            {
              title: "Preflight first",
              text: "Gallery publish now checks connection, image, template readiness, pricing coverage, and queue safety before anything is sent.",
            },
            {
              title: "One active job",
              text: "When safe mode is on, publish requests still queue up, but the queue processes one draft job at a time and blocks duplicate active jobs for the same design.",
            },
            {
              title: "Cleaner retries",
              text: "Retry stays available for failed jobs, but the app avoids stacking duplicate active jobs for the same design.",
            },
          ].map((item) => (
            <div key={item.title} className="p-4 rounded-2xl bg-white/3 border border-white/8">
              <p className="font-bold text-sm">{item.title}</p>
              <p className="text-xs text-zinc-500 mt-1 leading-relaxed">{item.text}</p>
            </div>
          ))}
        </div>

        <h3 className="text-xl font-bold flex items-center gap-2 mb-4">
          <RefreshCcw className="text-emerald-500" size={20} />
          Troubleshooting
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-sm">
          <div className="space-y-2">
            <p className="font-bold text-zinc-200">API Key Not Valid?</p>
            <p className="text-zinc-500 leading-relaxed">
              If a key is marked as <span className="text-red-400 font-bold">Invalid</span>, it means the key was rejected by
              Google. Please delete it and add a fresh key from your{" "}
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noreferrer"
                className="text-emerald-400 hover:underline"
              >
                Google AI Studio Dashboard
              </a>
              .
            </p>
          </div>
          <div className="space-y-2">
            <p className="font-bold text-zinc-200">All Keys Exhausted?</p>
            <p className="text-zinc-500 leading-relaxed">
              If all keys are <span className="text-orange-400 font-bold">Exhausted</span>, you have reached your daily free
              limit. You can add more keys to increase your total quota, or use the <b>Reset All</b> button above if you
              believe this is an error.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
