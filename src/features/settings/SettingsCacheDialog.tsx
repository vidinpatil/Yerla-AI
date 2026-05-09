import React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle, LoaderCircle, RefreshCcw, Trash2, TriangleAlert } from "lucide-react";
import { CacheDialogState } from "./types";

type SettingsCacheDialogProps = {
  cacheDialog: CacheDialogState | null;
  closeCacheDialog: () => void;
  runCacheAction: () => Promise<void>;
  handleReloadAfterUiClear: () => void;
};

export function SettingsCacheDialog({
  cacheDialog,
  closeCacheDialog,
  runCacheAction,
  handleReloadAfterUiClear,
}: SettingsCacheDialogProps) {
  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {cacheDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeCacheDialog}
            className="absolute inset-0 bg-black/85 backdrop-blur-md"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 24 }}
            transition={{ type: "spring", stiffness: 450, damping: 22, mass: 0.75 }}
            className={`relative w-full max-w-lg glass rounded-3xl overflow-hidden border shadow-2xl ${
              cacheDialog.type === "ui"
                ? "border-blue-500/25 shadow-blue-500/10"
                : "border-orange-500/25 shadow-orange-500/10"
            }`}
          >
            <div
              className={`h-1 w-full ${
                cacheDialog.type === "ui"
                  ? "bg-gradient-to-r from-blue-600 via-cyan-400 to-blue-300"
                  : "bg-gradient-to-r from-orange-600 via-orange-400 to-yellow-300"
              }`}
            />

            <div className="p-8 flex flex-col gap-7">
              <div className="flex items-start gap-5">
                <div
                  className={`p-3.5 rounded-2xl flex-shrink-0 border ${
                    cacheDialog.phase === "success"
                      ? "bg-emerald-500/12 border-emerald-500/20 text-emerald-400"
                      : cacheDialog.phase === "error"
                        ? "bg-red-500/12 border-red-500/20 text-red-400"
                        : cacheDialog.type === "ui"
                          ? "bg-blue-500/12 border-blue-500/20 text-blue-400"
                          : "bg-orange-500/12 border-orange-500/20 text-orange-400"
                  }`}
                >
                  {cacheDialog.phase === "success" ? (
                    <CheckCircle size={32} />
                  ) : cacheDialog.phase === "error" ? (
                    <TriangleAlert size={32} />
                  ) : cacheDialog.phase === "running" ? (
                    <LoaderCircle size={32} className="animate-spin" />
                  ) : cacheDialog.type === "ui" ? (
                    <RefreshCcw size={32} />
                  ) : (
                    <Trash2 size={32} />
                  )}
                </div>
                <div>
                  <h3 className="text-2xl font-display font-bold tracking-tight">
                    {cacheDialog.type === "ui" ? "Clear UI Cache" : "Clear Media Cache"}
                  </h3>
                  <p className="text-zinc-400 text-sm mt-1.5 leading-relaxed">
                    {cacheDialog.phase === "confirm"
                      ? cacheDialog.type === "ui"
                        ? "This resets remembered local app preferences and session-like UI memory. Your real saved data stays safe."
                        : "This clears only thumbnail previews so the app can regenerate them fresh later. Your real work stays safe."
                      : cacheDialog.message}
                  </p>
                  {cacheDialog.detail && <p className="text-zinc-500 text-xs mt-2 leading-relaxed">{cacheDialog.detail}</p>}
                </div>
              </div>

              {cacheDialog.phase === "confirm" && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 bg-red-500/6 border border-red-500/15 rounded-2xl space-y-2.5">
                    <p className="text-[10px] font-black text-red-400 uppercase tracking-widest flex items-center gap-1.5">
                      <Trash2 size={10} /> Will be cleared
                    </p>
                    {(cacheDialog.type === "ui"
                      ? ["Remembered tab state", "Theme and local UI preferences", "Saved search/product choices", "Session-like local app memory"]
                      : ["Thumbnail preview files", "Safe image preview cache", "Regenerable thumbnail folders"]
                    ).map((item) => (
                      <div key={item} className="flex items-center gap-2 text-xs text-zinc-400">
                        <div className="w-1.5 h-1.5 rounded-full bg-red-500/70 flex-shrink-0" />
                        {item}
                      </div>
                    ))}
                  </div>
                  <div className="p-4 bg-emerald-500/6 border border-emerald-500/15 rounded-2xl space-y-2.5">
                    <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
                      <CheckCircle size={10} /> Will be kept
                    </p>
                    {["Gemini API keys", "Printify settings & templates", "Approved designs", "Generated artwork", "Database records"].map((item) => (
                      <div key={item} className="flex items-center gap-2 text-xs text-zinc-400">
                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-500/70 flex-shrink-0" />
                        {item}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {cacheDialog.phase === "running" && (
                <div className="space-y-4">
                  <div className="p-4 bg-white/4 border border-white/8 rounded-2xl">
                    <div className="flex items-center justify-between text-xs font-bold uppercase tracking-widest text-zinc-500 mb-3">
                      <span>Working</span>
                      <span>{cacheDialog.type === "ui" ? "Local Cache" : "Thumbnail Cache"}</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/6 overflow-hidden">
                      <motion.div
                        className={`h-full ${
                          cacheDialog.type === "ui"
                            ? "bg-gradient-to-r from-blue-500 via-cyan-400 to-blue-300"
                            : "bg-gradient-to-r from-orange-500 via-yellow-400 to-orange-300"
                        }`}
                        initial={{ x: "-100%" }}
                        animate={{ x: ["-100%", "100%"] }}
                        transition={{ repeat: Infinity, duration: 1.2, ease: "easeInOut" }}
                      />
                    </div>
                  </div>
                  <p className="text-xs text-zinc-500">
                    {cacheDialog.type === "ui"
                      ? "Preparing a clean local app state. Saved backend data remains untouched."
                      : "Removing only safe preview-cache files. Artwork and templates remain untouched."}
                  </p>
                </div>
              )}

              {(cacheDialog.phase === "success" || cacheDialog.phase === "error") && (
                <div className="p-4 rounded-2xl border border-white/8 bg-white/3 space-y-2">
                  {cacheDialog.phase === "success" && cacheDialog.type === "media" && (
                    <p className="text-xs text-zinc-400">
                      Removed {cacheDialog.filesRemoved ?? 0} file(s)
                      {typeof cacheDialog.directoriesRemoved === "number" ? ` and ${cacheDialog.directoriesRemoved} folder(s)` : ""}.
                    </p>
                  )}
                  {cacheDialog.phase === "success" && cacheDialog.type === "ui" && (
                    <p className="text-xs text-zinc-400">Your local app memory is cleared. Reloading applies the fresh state immediately.</p>
                  )}
                  {cacheDialog.phase === "error" && (
                    <p className="text-xs text-zinc-400">Nothing important was removed. You can safely cancel and try again later.</p>
                  )}
                </div>
              )}

              <div className="flex gap-3">
                {cacheDialog.phase === "confirm" && (
                  <>
                    <button
                      onClick={closeCacheDialog}
                      className="flex-1 py-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold transition-all"
                    >
                      No, Keep It
                    </button>
                    <button
                      onClick={() => {
                        void runCacheAction();
                      }}
                      className={`flex-1 py-3 font-bold rounded-xl transition-all flex items-center justify-center gap-2 text-white ${
                        cacheDialog.type === "ui"
                          ? "bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-500 hover:to-cyan-400 shadow-lg shadow-blue-500/20"
                          : "bg-gradient-to-r from-orange-600 to-orange-500 hover:from-orange-500 hover:to-yellow-400 shadow-lg shadow-orange-500/20"
                      }`}
                    >
                      {cacheDialog.type === "ui" ? (
                        <>
                          <RefreshCcw size={18} /> Yes, Clear UI Cache
                        </>
                      ) : (
                        <>
                          <Trash2 size={18} /> Yes, Clear Media Cache
                        </>
                      )}
                    </button>
                  </>
                )}

                {cacheDialog.phase === "running" && (
                  <button
                    disabled
                    className="flex-1 py-3 rounded-xl border border-white/10 bg-white/5 text-zinc-400 font-bold transition-all opacity-70 cursor-wait flex items-center justify-center gap-2"
                  >
                    <LoaderCircle className="animate-spin" size={18} />
                    Working...
                  </button>
                )}

                {cacheDialog.phase === "success" && cacheDialog.type === "ui" && (
                  <>
                    <button
                      onClick={closeCacheDialog}
                      className="flex-1 py-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold transition-all"
                    >
                      Reload Later
                    </button>
                    <button
                      onClick={handleReloadAfterUiClear}
                      className="flex-1 py-3 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
                    >
                      <CheckCircle size={18} />
                      Reload Now
                    </button>
                  </>
                )}

                {((cacheDialog.phase === "success" && cacheDialog.type === "media") || cacheDialog.phase === "error") && (
                  <button
                    onClick={closeCacheDialog}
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
