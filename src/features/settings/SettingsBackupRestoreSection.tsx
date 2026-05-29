import React from "react";
import {
  CheckCircle,
  Database,
  Download,
  LoaderCircle,
  TriangleAlert,
  Upload,
} from "lucide-react";

type SettingsBackupRestoreSectionProps = {
  handleBackup: () => Promise<boolean>;
  backupStatus: "idle" | "success" | "error";
  restoring: boolean;
  handleRestore: (file: File) => void;
};

// Extracted from SettingsMaintenanceSection so it can sit beside the SEO Models
// card in a 2-column layout. The `h-full` + flex column structure lets the two
// cards stretch to match each other's height regardless of which has more
// vertical content.
export function SettingsBackupRestoreSection({
  handleBackup,
  backupStatus,
  restoring,
  handleRestore,
}: SettingsBackupRestoreSectionProps) {
  return (
    <div className="glass p-8 rounded-3xl border-white/5">
      <h3 className="text-xl font-bold flex items-center gap-2 mb-2">
        <Database className="text-emerald-500" size={20} />
        Config Backup & Restore
      </h3>
      <p className="text-zinc-500 text-sm mb-6">
        Save your Gemini keys, Printify stores, product templates, and app settings (including SEO model order) to a single
        file. Restore them anytime without re-typing — older NANA POD APP backups are also accepted.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-5 bg-white/3 border border-white/8 rounded-2xl space-y-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-500/10 rounded-xl text-emerald-400">
              <Download size={18} />
            </div>
            <div>
              <p className="font-bold text-sm">Download Config Backup</p>
              <p className="text-[11px] text-zinc-500">Keys, stores, templates, settings</p>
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
        <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-3">What&apos;s included in config backup</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {[
            { icon: "KEY", label: "Gemini API Keys", sub: "All except Default" },
            { icon: "AI", label: "AI Access Keys", sub: "yerla_* external tokens" },
            { icon: "SHOP", label: "Printify Stores", sub: "API keys & shop IDs" },
            { icon: "TPL", label: "Product Templates", sub: "All saved templates" },
            { icon: "SEO", label: "SEO Models", sub: "Listing + vision order" },
            { icon: "MODE", label: "Speed Mode", sub: "Free / batch / paid" },
            { icon: "SAFE", label: "Publish Safety", sub: "Safe-mode toggle" },
            { icon: "URL", label: "AI Access URL", sub: "Public base URL" },
          ].map((item) => (
            <div key={item.label} className="text-center p-2 rounded-xl bg-white/3 border border-white/5">
              <div className="text-[10px] font-black tracking-[0.2em] text-zinc-500 mb-1.5">{item.icon}</div>
              <p className="text-[10px] font-bold text-zinc-300 leading-tight">{item.label}</p>
              <p className="text-[9px] text-zinc-600 leading-tight mt-0.5">{item.sub}</p>
            </div>
          ))}
        </div>
        <p className="text-[10px] text-zinc-600 mt-3">
          Does not include trend history, generated files, gallery state, or publish history.
        </p>
      </div>
    </div>
  );
}
