import React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { LoaderCircle, Trash2, TriangleAlert } from "lucide-react";

type GalleryDeleteConfirmDialogProps = {
  isOpen: boolean;
  designName: string;
  isDeleting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

// In-app confirmation dialog for deleting a design from the Gallery. Replaces the
// native window.confirm() so the visual style matches the rest of the app and so
// it renders properly inside Tauri builds (native confirm sometimes does not).
//
// Style mirrors SettingsCacheDialog (same glass card, animations, and red accent
// for destructive intent), so the user gets a consistent feel.
export function GalleryDeleteConfirmDialog({
  isOpen,
  designName,
  isDeleting,
  onConfirm,
  onCancel,
}: GalleryDeleteConfirmDialogProps) {
  if (typeof document === "undefined") return null;

  // Esc closes the dialog (unless we're mid-delete — don't let the user cancel
  // a request that's already in flight on the server).
  React.useEffect(() => {
    if (!isOpen) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isDeleting) {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isOpen, isDeleting, onCancel]);

  const truncatedName = String(designName || "this design").slice(0, 80);

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={isDeleting ? undefined : onCancel}
            className="absolute inset-0 bg-black/85 backdrop-blur-md"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 24 }}
            transition={{ type: "spring", stiffness: 450, damping: 22, mass: 0.75 }}
            className="relative w-full max-w-lg glass rounded-3xl overflow-hidden border border-red-500/25 shadow-2xl shadow-red-500/10"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-confirm-title"
          >
            <div className="h-1 w-full bg-gradient-to-r from-red-600 via-red-500 to-orange-400" />

            <div className="p-8 flex flex-col gap-7">
              <div className="flex items-start gap-5">
                <div className="p-3.5 rounded-2xl flex-shrink-0 border bg-red-500/12 border-red-500/20 text-red-400">
                  {isDeleting ? (
                    <LoaderCircle size={32} className="animate-spin" />
                  ) : (
                    <Trash2 size={32} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 id="delete-confirm-title" className="text-2xl font-display font-bold tracking-tight">
                    Delete this design?
                  </h3>
                  <p className="text-zinc-400 text-sm mt-1.5 leading-relaxed">
                    <span className="font-semibold text-zinc-200">"{truncatedName}"</span> will be permanently removed from your local app.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-4 bg-red-500/6 border border-red-500/15 rounded-2xl space-y-2.5">
                  <p className="text-[10px] font-black text-red-400 uppercase tracking-widest flex items-center gap-1.5">
                    <Trash2 size={10} /> Will be removed
                  </p>
                  {[
                    "The design row from your gallery",
                    "The image file from disk",
                    "Local Printify publish-job history",
                    "Cached SEO preview for this design",
                  ].map((item) => (
                    <div key={item} className="flex items-start gap-2 text-xs text-zinc-400">
                      <div className="w-1.5 h-1.5 rounded-full bg-red-500/70 flex-shrink-0 mt-1.5" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
                <div className="p-4 bg-amber-500/6 border border-amber-500/15 rounded-2xl space-y-2.5">
                  <p className="text-[10px] font-black text-amber-400 uppercase tracking-widest flex items-center gap-1.5">
                    <TriangleAlert size={10} /> Will NOT be removed
                  </p>
                  {[
                    "Printify drafts you've already pushed (those stay on Printify itself)",
                    "Other designs in your gallery",
                    "Your Gemini / Printify settings",
                  ].map((item) => (
                    <div key={item} className="flex items-start gap-2 text-xs text-zinc-400">
                      <div className="w-1.5 h-1.5 rounded-full bg-amber-500/70 flex-shrink-0 mt-1.5" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={onCancel}
                  disabled={isDeleting}
                  className="flex-1 py-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={onConfirm}
                  disabled={isDeleting}
                  className="flex-1 py-3 font-bold rounded-xl transition-all flex items-center justify-center gap-2 text-white bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-orange-500 shadow-lg shadow-red-500/20 disabled:opacity-50 disabled:cursor-wait"
                >
                  {isDeleting ? (
                    <>
                      <LoaderCircle className="animate-spin" size={18} />
                      Deleting...
                    </>
                  ) : (
                    <>
                      <Trash2 size={18} />
                      Yes, Delete
                    </>
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
