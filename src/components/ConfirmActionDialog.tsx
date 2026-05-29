import React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { LoaderCircle, TriangleAlert } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type ConfirmActionTone = "danger" | "warning";

type ConfirmListItem = string;

export type ConfirmActionDialogProps = {
  isOpen: boolean;
  title: string;
  description?: React.ReactNode;
  highlightName?: string;
  icon?: LucideIcon;
  tone?: ConfirmActionTone;
  confirmLabel: string;
  cancelLabel?: string;
  workingLabel?: string;
  isWorking?: boolean;
  willRemove?: ConfirmListItem[];
  willKeep?: ConfirmListItem[];
  onConfirm: () => void;
  onCancel: () => void;
};

// Reusable in-app confirmation dialog. Replaces every native window.confirm()
// in the app so the visual style stays consistent and so dialogs render properly
// inside Tauri builds (native confirm sometimes does not). Style mirrors
// SettingsCacheDialog / GalleryDeleteConfirmDialog.
//
// Two tones:
//   danger  - destructive actions (delete, revoke) - red gradient
//   warning - reversible but cautionary (clear cache, etc.) - amber/orange
export function ConfirmActionDialog({
  isOpen,
  title,
  description,
  highlightName,
  icon: Icon = TriangleAlert,
  tone = "danger",
  confirmLabel,
  cancelLabel = "Cancel",
  workingLabel,
  isWorking = false,
  willRemove,
  willKeep,
  onConfirm,
  onCancel,
}: ConfirmActionDialogProps) {
  if (typeof document === "undefined") return null;

  React.useEffect(() => {
    if (!isOpen) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isWorking) {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isOpen, isWorking, onCancel]);

  const palette = tone === "warning"
    ? {
        cardBorder: "border-amber-500/25",
        cardShadow: "shadow-amber-500/10",
        gradientBar: "bg-gradient-to-r from-amber-600 via-amber-500 to-yellow-400",
        iconWrap: "bg-amber-500/12 border-amber-500/20 text-amber-400",
        confirmBtn: "bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-yellow-400 shadow-amber-500/20",
        listBorder: "border-amber-500/15",
        listBg: "bg-amber-500/6",
        listLabel: "text-amber-400",
        listDot: "bg-amber-500/70",
      }
    : {
        cardBorder: "border-red-500/25",
        cardShadow: "shadow-red-500/10",
        gradientBar: "bg-gradient-to-r from-red-600 via-red-500 to-orange-400",
        iconWrap: "bg-red-500/12 border-red-500/20 text-red-400",
        confirmBtn: "bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-orange-500 shadow-red-500/20",
        listBorder: "border-red-500/15",
        listBg: "bg-red-500/6",
        listLabel: "text-red-400",
        listDot: "bg-red-500/70",
      };

  const truncatedName = highlightName ? String(highlightName).slice(0, 80) : null;
  const hasLists = Array.isArray(willRemove) || Array.isArray(willKeep);

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={isWorking ? undefined : onCancel}
            className="absolute inset-0 bg-black/85 backdrop-blur-md"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 24 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 24 }}
            transition={{ type: "spring", stiffness: 450, damping: 22, mass: 0.75 }}
            className={`relative w-full max-w-lg glass rounded-3xl overflow-hidden border shadow-2xl ${palette.cardBorder} ${palette.cardShadow}`}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-action-title"
          >
            <div className={`h-1 w-full ${palette.gradientBar}`} />

            <div className="p-8 flex flex-col gap-7">
              <div className="flex items-start gap-5">
                <div className={`p-3.5 rounded-2xl flex-shrink-0 border ${palette.iconWrap}`}>
                  {isWorking ? <LoaderCircle size={32} className="animate-spin" /> : <Icon size={32} />}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 id="confirm-action-title" className="text-2xl font-display font-bold tracking-tight">
                    {title}
                  </h3>
                  {(description || truncatedName) && (
                    <p className="text-zinc-400 text-sm mt-1.5 leading-relaxed">
                      {truncatedName && (
                        <span className="font-semibold text-zinc-200">"{truncatedName}"</span>
                      )}
                      {truncatedName && description ? " " : null}
                      {description}
                    </p>
                  )}
                </div>
              </div>

              {hasLists && (
                <div className={`grid gap-3 ${willRemove && willKeep ? "grid-cols-2" : "grid-cols-1"}`}>
                  {Array.isArray(willRemove) && willRemove.length > 0 && (
                    <div className={`p-4 rounded-2xl space-y-2.5 border ${palette.listBg} ${palette.listBorder}`}>
                      <p className={`text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 ${palette.listLabel}`}>
                        <TriangleAlert size={10} /> Will be removed
                      </p>
                      {willRemove.map((item) => (
                        <div key={item} className="flex items-start gap-2 text-xs text-zinc-400">
                          <div className={`w-1.5 h-1.5 rounded-full ${palette.listDot} flex-shrink-0 mt-1.5`} />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {Array.isArray(willKeep) && willKeep.length > 0 && (
                    <div className="p-4 bg-emerald-500/6 border border-emerald-500/15 rounded-2xl space-y-2.5">
                      <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest flex items-center gap-1.5">
                        <TriangleAlert size={10} /> Will NOT be touched
                      </p>
                      {willKeep.map((item) => (
                        <div key={item} className="flex items-start gap-2 text-xs text-zinc-400">
                          <div className="w-1.5 h-1.5 rounded-full bg-emerald-500/70 flex-shrink-0 mt-1.5" />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={onCancel}
                  disabled={isWorking}
                  className="flex-1 py-3 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {cancelLabel}
                </button>
                <button
                  type="button"
                  onClick={onConfirm}
                  disabled={isWorking}
                  className={`flex-1 py-3 font-bold rounded-xl transition-all flex items-center justify-center gap-2 text-white shadow-lg disabled:opacity-50 disabled:cursor-wait ${palette.confirmBtn}`}
                >
                  {isWorking ? (
                    <>
                      <LoaderCircle className="animate-spin" size={18} />
                      {workingLabel || "Working..."}
                    </>
                  ) : (
                    <>
                      <Icon size={18} />
                      {confirmLabel}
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
