import React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle, Database, Download, LoaderCircle, Trash2, TriangleAlert } from "lucide-react";
import { FullResetDialogState } from "./types";

type SettingsFullResetDialogProps = {
  fullResetDialog: FullResetDialogState | null;
  closeFullResetDialog: () => void;
  goToFullResetStep: (step: 1 | 2 | 3) => void;
  markFullResetBackupHandled: () => Promise<void>;
  skipFullResetBackup: () => void;
  setFullResetDialog: React.Dispatch<React.SetStateAction<FullResetDialogState | null>>;
  runFullReset: () => Promise<void>;
  handleReloadAfterFullReset: () => void;
};

export function SettingsFullResetDialog({
  fullResetDialog,
  closeFullResetDialog,
  goToFullResetStep,
  markFullResetBackupHandled,
  skipFullResetBackup,
  setFullResetDialog,
  runFullReset,
  handleReloadAfterFullReset,
}: SettingsFullResetDialogProps) {
  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {fullResetDialog && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeFullResetDialog}
            className="absolute inset-0 bg-black/90 backdrop-blur-md"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 24 }}
            transition={{ type: "spring", stiffness: 420, damping: 24, mass: 0.8 }}
            className="relative w-full max-w-2xl glass rounded-3xl overflow-hidden border border-red-500/25 shadow-2xl shadow-red-500/10"
          >
            <div className="h-1 w-full bg-gradient-to-r from-red-700 via-red-500 to-orange-400" />

            <div className="p-8 flex flex-col gap-6">
              <div className="flex items-start gap-5">
                <div
                  className={`p-3.5 rounded-2xl border ${
                    fullResetDialog.phase === "success"
                      ? "bg-emerald-500/12 border-emerald-500/20 text-emerald-400"
                      : "bg-red-500/12 border-red-500/20 text-red-400"
                  }`}
                >
                  {fullResetDialog.phase === "success" ? (
                    <CheckCircle size={32} />
                  ) : fullResetDialog.phase === "error" ? (
                    <TriangleAlert size={32} />
                  ) : fullResetDialog.phase === "running" || fullResetDialog.phase === "loading" ? (
                    <LoaderCircle size={32} className="animate-spin" />
                  ) : (
                    <Database size={32} />
                  )}
                </div>
                <div className="flex-1">
                  <h3 className="text-2xl font-display font-bold tracking-tight">Full System Reset</h3>
                  <p className="text-zinc-400 text-sm mt-1.5 leading-relaxed">
                    {fullResetDialog.phase === "loading"
                      ? "Inspecting the reset scope safely before you continue."
                      : fullResetDialog.phase === "running"
                        ? (fullResetDialog.message || "Resetting the app safely...")
                        : fullResetDialog.phase === "success"
                          ? (fullResetDialog.message || "Full reset complete.")
                          : fullResetDialog.phase === "error"
                            ? (fullResetDialog.message || "Full reset failed.")
                            : "This wipes runtime data for a real fresh-start feel, then rebuilds the minimum safe baseline so the app still opens normally."}
                  </p>
                  {fullResetDialog.detail && <p className="text-zinc-500 text-xs mt-2 leading-relaxed">{fullResetDialog.detail}</p>}
                </div>
              </div>

              {fullResetDialog.phase === "confirm" && (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { step: 1 as const, label: "Review" },
                      { step: 2 as const, label: "Backup" },
                      { step: 3 as const, label: "Confirm" },
                    ].map((item) => {
                      const active = fullResetDialog.step === item.step;
                      const complete = fullResetDialog.step > item.step;
                      return (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => {
                            if (
                              item.step === 1 ||
                              (item.step === 2 && fullResetDialog.preview?.canRunNow) ||
                              (item.step === 3 && fullResetDialog.backupHandled)
                            ) {
                              goToFullResetStep(item.step);
                            }
                          }}
                          className={`px-4 py-3 rounded-2xl border text-sm font-bold transition-all ${
                            active
                              ? "border-red-500/30 bg-red-500/12 text-red-200"
                              : complete
                                ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-300"
                                : "border-white/10 bg-white/5 text-zinc-400"
                          }`}
                        >
                          {item.step}. {item.label}
                        </button>
                      );
                    })}
                  </div>

                  {fullResetDialog.step === 1 && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="p-4 rounded-2xl border border-white/8 bg-white/3">
                          <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">Runtime Files</p>
                          <p className="text-2xl font-display font-bold">{fullResetDialog.preview?.runtimeFiles ?? 0}</p>
                          <p className="text-xs text-zinc-500 mt-1">Files inside generated, approved, and thumbnail data folders.</p>
                        </div>
                        <div className="p-4 rounded-2xl border border-white/8 bg-white/3">
                          <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">Runtime Folders</p>
                          <p className="text-2xl font-display font-bold">{fullResetDialog.preview?.runtimeFolders ?? 0}</p>
                          <p className="text-xs text-zinc-500 mt-1">Nested runtime folders that will be cleared and recreated empty.</p>
                        </div>
                        <div
                          className={`p-4 rounded-2xl border ${
                            fullResetDialog.preview?.canRunNow ? "border-emerald-500/20 bg-emerald-500/8" : "border-yellow-500/20 bg-yellow-500/8"
                          }`}
                        >
                          <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">Safety Gate</p>
                          <p className={`text-sm font-bold ${fullResetDialog.preview?.canRunNow ? "text-emerald-300" : "text-yellow-300"}`}>
                            {fullResetDialog.preview?.canRunNow
                              ? "Ready to run"
                              : `${fullResetDialog.preview?.activePublishJobs ?? 0} active publish job(s) blocking reset`}
                          </p>
                          <p className="text-xs text-zinc-500 mt-1">Finish or clear active Printify jobs before wiping the app state.</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="p-4 bg-red-500/6 border border-red-500/15 rounded-2xl space-y-2.5">
                          <p className="text-[10px] font-black text-red-400 uppercase tracking-widest flex items-center gap-1.5">
                            <Trash2 size={10} /> Will be cleared
                          </p>
                          {(fullResetDialog.preview?.willClear || []).map((item) => (
                            <div key={item} className="flex items-start gap-2 text-xs text-zinc-400">
                              <div className="w-1.5 h-1.5 mt-1.5 rounded-full bg-red-500/70 flex-shrink-0" />
                              <span>{item}</span>
                            </div>
                          ))}
                        </div>
                        <div className="p-4 bg-emerald-500/6 border border-emerald-500/15 rounded-2xl space-y-2.5">
                          <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
                            <CheckCircle size={10} /> Will be kept
                          </p>
                          {(fullResetDialog.preview?.willKeep || []).map((item) => (
                            <div key={item} className="flex items-start gap-2 text-xs text-zinc-400">
                              <div className="w-1.5 h-1.5 mt-1.5 rounded-full bg-emerald-500/70 flex-shrink-0" />
                              <span>{item}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {fullResetDialog.step === 2 && (
                    <div className="space-y-4">
                      <div className="p-4 rounded-2xl border border-white/8 bg-white/3">
                        <p className="font-bold text-sm">Optional config backup</p>
                        <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                          This backup saves API keys, settings, and templates only. It does not include trends, images, gallery state, or publish history.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <button
                          onClick={() => {
                            void markFullResetBackupHandled();
                          }}
                          className="w-full py-3 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 bg-emerald-500/15 hover:bg-emerald-500/20 border border-emerald-500/20 text-emerald-300"
                        >
                          <Download size={16} /> Download Config Backup
                        </button>
                        <button
                          onClick={skipFullResetBackup}
                          className="w-full py-3 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300"
                        >
                          <TriangleAlert size={16} /> Skip Backup and Continue
                        </button>
                      </div>
                      <div className="p-4 rounded-2xl border border-white/8 bg-white/3">
                        <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-2">Baseline after reset</p>
                        <div className="space-y-2">
                          {(fullResetDialog.preview?.baselineAfterReset || []).map((item) => (
                            <div key={item} className="flex items-start gap-2 text-xs text-zinc-400">
                              <div className="w-1.5 h-1.5 mt-1.5 rounded-full bg-emerald-500/70 flex-shrink-0" />
                              <span>{item}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {fullResetDialog.step === 3 && (
                    <div className="space-y-4">
                      <div className="p-4 rounded-2xl border border-red-500/20 bg-red-500/8">
                        <p className="font-bold text-sm text-red-200">Final confirmation</p>
                        <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                          Type <span className="font-black text-red-300">{fullResetDialog.preview?.confirmationText || "FULL RESET"}</span> exactly to wipe the runtime state and rebuild a fresh baseline.
                        </p>
                      </div>
                      <label className="block space-y-2">
                        <span className="text-[10px] font-black uppercase tracking-widest text-zinc-500">Confirmation phrase</span>
                        <input
                          value={fullResetDialog.confirmationInput}
                          onChange={(e) =>
                            setFullResetDialog((prev) => (prev ? { ...prev, confirmationInput: e.target.value } : prev))
                          }
                          placeholder={fullResetDialog.preview?.confirmationText || "FULL RESET"}
                          className="w-full h-12 px-4 rounded-2xl bg-black/30 border border-white/10 outline-none focus:border-red-500/35 text-white"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        {Object.entries(fullResetDialog.preview?.tableCounts || {})
                          .slice(0, 6)
                          .map(([key, value]) => (
                            <div key={key} className="px-4 py-3 rounded-2xl border border-white/8 bg-white/3">
                              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-500 mb-1">{key.replace(/_/g, " ")}</p>
                              <p className="text-sm font-bold">{value}</p>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {(fullResetDialog.phase === "loading" || fullResetDialog.phase === "running") && (
                <div className="space-y-4">
                  <div className="p-4 bg-white/4 border border-white/8 rounded-2xl">
                    <div className="flex items-center justify-between text-xs font-bold uppercase tracking-widest text-zinc-500 mb-3">
                      <span>Working</span>
                      <span>{fullResetDialog.phase === "loading" ? "Previewing Scope" : "Resetting Runtime Data"}</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/6 overflow-hidden">
                      <motion.div
                        className="h-full bg-gradient-to-r from-red-600 via-red-400 to-orange-300"
                        initial={{ x: "-100%" }}
                        animate={{ x: ["-100%", "100%"] }}
                        transition={{ repeat: Infinity, duration: 1.1, ease: "easeInOut" }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {(fullResetDialog.phase === "success" || fullResetDialog.phase === "error") && (
                <div className="space-y-4">
                  {fullResetDialog.phase === "success" && (
                    <>
                      <div className="p-4 rounded-2xl border border-white/8 bg-white/3 space-y-2">
                        <p className="text-xs text-zinc-400">
                          Removed {fullResetDialog.result?.filesRemoved ?? 0} file(s)
                          {typeof fullResetDialog.result?.directoriesRemoved === "number" ? ` and ${fullResetDialog.result?.directoriesRemoved} folder(s)` : ""}.
                        </p>
                        <p className="text-xs text-zinc-400">
                          Runtime tables were cleared, IDs were reset, and the baseline was rebuilt safely.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {(fullResetDialog.result?.baselineRestored || []).map((item) => (
                          <div key={item} className="px-4 py-3 rounded-2xl border border-emerald-500/15 bg-emerald-500/8 text-xs text-emerald-200">
                            {item}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                  {fullResetDialog.phase === "error" && (
                    <div className="p-4 rounded-2xl border border-white/8 bg-white/3">
                      <p className="text-xs text-zinc-400">
                        The app code was left untouched. You can safely close this dialog and try again after clearing any active publish jobs.
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-3">
                {fullResetDialog.phase === "confirm" && (
                  <>
                    <button
                      onClick={closeFullResetDialog}
                      className="flex-1 py-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold transition-all"
                    >
                      Cancel
                    </button>

                    {fullResetDialog.step === 1 && (
                      <button
                        disabled={!fullResetDialog.preview?.canRunNow}
                        onClick={() => goToFullResetStep(2)}
                        className="flex-1 py-3 rounded-xl bg-gradient-to-r from-red-700 to-red-600 hover:from-red-600 hover:to-orange-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold transition-all"
                      >
                        Continue to Backup
                      </button>
                    )}

                    {fullResetDialog.step === 2 && (
                      <>
                        <button
                          onClick={() => goToFullResetStep(1)}
                          className="flex-1 py-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold transition-all"
                        >
                          Back
                        </button>
                        <button
                          disabled={!fullResetDialog.backupHandled}
                          onClick={() => goToFullResetStep(3)}
                          className="flex-1 py-3 rounded-xl bg-gradient-to-r from-red-700 to-red-600 hover:from-red-600 hover:to-orange-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold transition-all"
                        >
                          Continue to Confirm
                        </button>
                      </>
                    )}

                    {fullResetDialog.step === 3 && (
                      <>
                        <button
                          onClick={() => goToFullResetStep(2)}
                          className="flex-1 py-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold transition-all"
                        >
                          Back
                        </button>
                        <button
                          onClick={() => {
                            void runFullReset();
                          }}
                          className="flex-1 py-3 rounded-xl bg-gradient-to-r from-red-700 to-red-600 hover:from-red-600 hover:to-orange-500 text-white font-bold transition-all flex items-center justify-center gap-2"
                        >
                          <Trash2 size={18} />
                          Run Full Reset
                        </button>
                      </>
                    )}
                  </>
                )}

                {(fullResetDialog.phase === "loading" || fullResetDialog.phase === "running") && (
                  <button
                    disabled
                    className="flex-1 py-3 rounded-xl border border-white/10 bg-white/5 text-zinc-400 font-bold opacity-70 cursor-wait flex items-center justify-center gap-2"
                  >
                    <LoaderCircle className="animate-spin" size={18} />
                    Working...
                  </button>
                )}

                {fullResetDialog.phase === "success" && (
                  <>
                    <button
                      onClick={closeFullResetDialog}
                      className="flex-1 py-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold transition-all"
                    >
                      Stay Here
                    </button>
                    <button
                      onClick={handleReloadAfterFullReset}
                      className="flex-1 py-3 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
                    >
                      <CheckCircle size={18} />
                      Reload Fresh
                    </button>
                  </>
                )}

                {fullResetDialog.phase === "error" && (
                  <button
                    onClick={closeFullResetDialog}
                    className="flex-1 py-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold transition-all"
                  >
                    Done
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
