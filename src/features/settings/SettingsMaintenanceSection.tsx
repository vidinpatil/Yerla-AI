import React from "react";
import {
  CheckCircle,
  Database,
  Download,
  LoaderCircle,
  RefreshCcw,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  Upload,
} from "lucide-react";

type SettingsMaintenanceSectionProps = {
  handleBackup: () => Promise<boolean>;
  backupStatus: "idle" | "success" | "error";
  restoring: boolean;
  handleRestore: (file: File) => void;
  openCacheDialog: (type: "ui" | "media") => void;
  openFullResetDialog: () => void;
  printifyConfig: any;
  toggleSafeMode: () => Promise<void>;
};

export function SettingsMaintenanceSection({
  handleBackup,
  backupStatus,
  restoring,
  handleRestore,
  openCacheDialog,
  openFullResetDialog,
  printifyConfig,
  toggleSafeMode,
}: SettingsMaintenanceSectionProps) {
  return (
    <>
      <div className="glass p-8 rounded-3xl border-white/5">
        <h3 className="text-xl font-bold flex items-center gap-2 mb-2">
          <Database className="text-emerald-500" size={20} />
          Config Backup & Restore
        </h3>
        <p className="text-zinc-500 text-sm mb-6">
          Save your API keys, Printify configuration, and templates to a file. Restore them anytime without re-typing,
          including older compatible NANA POD APP config backups.
        </p>
        <div className="grid grid-cols-2 gap-4">
          <div className="p-5 bg-white/3 border border-white/8 rounded-2xl space-y-3">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-emerald-500/10 rounded-xl text-emerald-400">
                <Download size={18} />
              </div>
              <div>
                <p className="font-bold text-sm">Download Config Backup</p>
                <p className="text-[11px] text-zinc-500">Keys, Printify config, templates</p>
              </div>
            </div>
            <button
              onClick={() => {
                void handleBackup();
              }}
              className={`w-full py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 ${
                backupStatus === "success"
                  ? "bg-emerald-500/20 border border-emerald-500/30 text-emerald-400"
                  : backupStatus === "error"
                    ? "bg-red-500/20 border border-red-500/30 text-red-400"
                    : "bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/20 text-emerald-400"
              }`}
            >
              {backupStatus === "success" ? (
                <>
                  <CheckCircle size={16} /> Backup Downloaded!
                </>
              ) : backupStatus === "error" ? (
                <>
                  <TriangleAlert size={16} /> Backup Failed
                </>
              ) : (
                <>
                  <Download size={16} /> Download Config Backup (.json)
                </>
              )}
            </button>
            <p className="text-[10px] text-zinc-600 text-center">Saves to your Downloads folder</p>
          </div>

          <div className="p-5 bg-white/3 border border-white/8 rounded-2xl space-y-3">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-500/10 rounded-xl text-blue-400">
                <Upload size={18} />
              </div>
              <div>
                <p className="font-bold text-sm">Restore Config Backup</p>
                <p className="text-[11px] text-zinc-500">Upload a YERLA AI or legacy NANA POD APP .json file</p>
              </div>
            </div>
            <label
              className={`w-full py-2.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                restoring
                  ? "bg-blue-500/10 border border-blue-500/20 text-blue-400 opacity-50 cursor-wait"
                  : "bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/20 text-blue-400"
              }`}
            >
              {restoring ? (
                <>
                  <LoaderCircle size={16} className="animate-spin" /> Restoring...
                </>
              ) : (
                <>
                  <Upload size={16} /> Choose Config Backup
                </>
              )}
              <input
                type="file"
                accept=".json"
                className="hidden"
                disabled={restoring}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleRestore(file);
                  e.target.value = "";
                }}
              />
            </label>
            <p className="text-[10px] text-zinc-600 text-center">Merges with existing data, will not delete anything</p>
          </div>
        </div>

        <div className="mt-4 p-4 bg-zinc-800/40 rounded-2xl border border-zinc-700/50">
          <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">What&apos;s included in config backup</p>
          <div className="grid grid-cols-3 gap-2">
            {[
              { icon: "KEY", label: "Gemini API Keys", sub: "All except Default" },
              { icon: "SHOP", label: "Printify Config", sub: "API key & Shop ID" },
              { icon: "TPL", label: "Product Templates", sub: "All saved templates" },
            ].map((item) => (
              <div key={item.label} className="text-center p-2">
                <div className="text-xs font-black tracking-[0.2em] text-zinc-500 mb-2">{item.icon}</div>
                <p className="text-[10px] font-bold text-zinc-300">{item.label}</p>
                <p className="text-[9px] text-zinc-600">{item.sub}</p>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-zinc-600 mt-3">
            Does not include trend history, generated files, gallery state, or publish history.
          </p>
        </div>
      </div>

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
